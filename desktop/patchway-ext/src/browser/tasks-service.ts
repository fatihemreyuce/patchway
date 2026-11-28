import { Emitter } from '@theia/core/lib/common/event';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { MANUAL_SESSION, Task, tasksFromLog } from '../common/events.js';
import { HOOK_SCRIPT } from '../common/hook-script.js';
import { addPatchwayHooks, patchwayHookStatus } from '../common/hook-settings.js';
import { Review, ReviewService } from './review-service.js';
import { ForbiddenService } from './forbidden-service.js';
import { NAMES_FILE, parseNames } from '../common/scorecard.js';
import { Maintenance } from '../common/protocol.js';
import { TestService } from './test-service.js';
import { tr } from '../common/i18n.js';
import { HookWaiting, hookWaiting } from '../common/waiting.js';

export type TasksState =
    | { kind: 'loading' }
    | { kind: 'no-folder' }
    | { kind: 'disconnected' }
    /**
     * Görev kaydı olan veya Claude Code'a bağlı proje. `claude`: hook'lar kurulu.
     * `outdated`: projedeki ayar veya betik eski bir Patchway sürümünden kalma.
     */
    | { kind: 'connected'; tasks: Task[]; reviews: Record<string, Review>; claude: boolean; outdated: boolean; waiting: HookWaiting[] };

@injectable()
export class TasksService {

    @inject(FileService) protected readonly files: FileService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(ReviewService) protected readonly review: ReviewService;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(TestService) protected readonly tests: TestService;
    @inject(ForbiddenService) protected readonly zone: ForbiddenService;

    /** İlk dosya kopyaları arka planda hazırlanıyor. */
    preparing = false;
    /** Elle başlatma veya bitirme sırasında kopya alınıyor. */
    marking = false;

    /** Sınırı kullanıcının verdiği, henüz bitmemiş görev. */
    get manualTask(): Task | undefined {
        return this.state.kind === 'connected'
            ? this.state.tasks.find(task => task.sessionId === MANUAL_SESSION && task.status === 'running') : undefined;
    }

    async mark(action: 'start' | 'stop', title = ''): Promise<void> {
        if (!this.root || this.marking) {
            return;
        }
        this.marking = true;
        this.changed.fire();
        try {
            await this.maintenance.manual(this.root.path.fsPath(), action, title);
            await this.watch();
        } finally {
            this.marking = false;
            await this.refresh();
        }
    }

    /** Süren elle görevi yapan ajanın adını kaydeder. */
    async nameTask(agent: string | undefined): Promise<void> {
        const before = this.manualTask?.before;
        if (agent && before) {
            const names = { ...await this.names(), [before]: agent };
            await this.files.write(this.root!.resolve(NAMES_FILE), JSON.stringify(names, undefined, 2) + '\n');
        }
    }

    async names(): Promise<Record<string, string>> {
        return parseNames(this.root && await this.text(this.root.resolve(NAMES_FILE)));
    }

    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;

    state: TasksState = { kind: 'loading' };
    root: URI | undefined;
    protected generation = 0;
    protected watching = false;

    @postConstruct()
    protected init(): void {
        this.start();
    }

    protected async start(): Promise<void> {
        const [root] = await this.workspace.roots;
        this.root = root?.resource;
        if (!this.root) {
            return this.publish({ kind: 'no-folder' });
        }
        this.files.onDidFilesChange(event => {
            if ([this.log, this.script, this.settings, this.root!.resolve('.patchway/decisions.json')].some(uri => event.contains(uri))) {
                this.refresh();
            }
        });
        await this.watch();
        await this.tests.load(this.root);
        await this.refresh();
        this.prepare();
    }

    protected async prepare(): Promise<void> {
        if (this.state.kind !== 'connected' || this.state.outdated) {
            return;
        }
        this.preparing = true;
        this.changed.fire();
        try {
            await this.maintenance.prepare(this.root!.path.fsPath());
        } catch (error) {
            console.error('Patchway ön hazırlığı yapılamadı', error);
        } finally {
            this.preparing = false;
            await this.refresh();
        }
    }

    /** İzleme yalnızca var olan bir klasörde başlayabilir; bağlantı kurulunca yeniden denenir. */
    protected async watch(): Promise<void> {
        const folder = this.root!.resolve('.patchway');
        if (!this.watching && await this.files.exists(folder)) {
            this.watching = true;
            this.files.watch(folder);
        }
    }

    protected get log(): URI { return this.root!.resolve('.patchway/events.jsonl'); }
    protected get script(): URI { return this.root!.resolve('.patchway/hook.mjs'); }
    protected get settings(): URI { return this.root!.resolve('.claude/settings.local.json'); }

    protected async text(uri: URI): Promise<string | undefined> {
        return await this.files.exists(uri) ? (await this.files.read(uri)).value : undefined;
    }

    async refresh(): Promise<void> {
        const generation = ++this.generation;
        try {
            const state = await this.read();
            // Geç biten eski okuma yenisinin üzerine yazmasın.
            if (generation === this.generation) {
                this.publish(state);
            }
        } catch (error) {
            console.error('Patchway görevleri okunamadı', error);
        }
    }

    protected async read(): Promise<TasksState> {
        const status = patchwayHookStatus(await this.text(this.settings));
        const log = await this.text(this.log);
        const claude = status !== 'none';
        if (!claude && log === undefined) {
            return { kind: 'disconnected' };
        }
        const script = claude ? (await this.text(this.script))?.replace(/\r\n/g, '\n') : undefined;
        const tasks = tasksFromLog(log ?? '');
        return {
            kind: 'connected',
            tasks,
            reviews: await this.review.reviews(this.root!, tasks),
            claude,
            outdated: claude && (status === 'outdated' || script !== HOOK_SCRIPT),
            waiting: hookWaiting(log ?? '', Date.now()),
        };
    }

    /** Hook betiğini ve Claude Code ayarını yazar veya günceller. Mevcut ayar okunamazsa hiçbir şey yazmaz. */
    async connect(): Promise<void> {
        if (!this.root) {
            return;
        }
        // Claude Code hook'u projede `node` komutuyla çalışır.
        if (!(await this.maintenance.commands(['node'])).node) {
            throw new Error(tr('Node.js bulunamadı. Claude Code bağlantısı için Node.js kurup Patchway’i yeniden aç.'));
        }
        const settings = addPatchwayHooks(await this.text(this.settings));
        await this.files.write(this.root.resolve('.patchway/.gitignore'), '*\n');
        await this.files.write(this.script, HOOK_SCRIPT);
        await this.files.write(this.settings, settings);
        await this.watch();
        await this.refresh();
        this.prepare();
    }

    /** Durum değişmeden görünümlerin yeniden çizilmesini ister. */
    notify(): void {
        this.changed.fire();
    }

    protected publish(state: TasksState): void {
        this.zone.running = state.kind === 'connected' ? state.tasks.find(task => task.status === 'running')?.id : undefined;
        this.state = state;
        this.changed.fire();
    }
}
