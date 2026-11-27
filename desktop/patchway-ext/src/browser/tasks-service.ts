import { Emitter } from '@theia/core/lib/common/event';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { Task, tasksFromLog } from '../common/events.js';
import { HOOK_SCRIPT } from '../common/hook-script.js';
import { addPatchwayHooks, patchwayHookStatus } from '../common/hook-settings.js';
import { Review, ReviewService } from './review-service.js';
import { Maintenance } from '../common/protocol.js';
import { TestService } from './test-service.js';

export type TasksState =
    | { kind: 'loading' }
    | { kind: 'no-folder' }
    | { kind: 'disconnected' }
    /** `outdated`: projedeki ayar veya betik eski bir Patchway sürümünden kalma. */
    | { kind: 'connected'; tasks: Task[]; reviews: Record<string, Review>; outdated: boolean };

@injectable()
export class TasksService {

    @inject(FileService) protected readonly files: FileService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(ReviewService) protected readonly review: ReviewService;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(TestService) protected readonly tests: TestService;

    /** İlk dosya kopyaları arka planda hazırlanıyor. */
    preparing = false;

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
        if (status === 'none') {
            return { kind: 'disconnected' };
        }
        const script = (await this.text(this.script))?.replace(/\r\n/g, '\n');
        const tasks = tasksFromLog(await this.text(this.log) ?? '');
        return {
            kind: 'connected',
            tasks,
            reviews: await this.review.reviews(this.root!, tasks),
            outdated: status === 'outdated' || script !== HOOK_SCRIPT,
        };
    }

    /** Hook betiğini ve Claude Code ayarını yazar veya günceller. Mevcut ayar okunamazsa hiçbir şey yazmaz. */
    async connect(): Promise<void> {
        if (!this.root) {
            return;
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
        this.state = state;
        this.changed.fire();
    }
}
