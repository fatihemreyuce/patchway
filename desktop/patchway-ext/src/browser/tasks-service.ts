import { Emitter } from '@theia/core/lib/common/event';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { Task, tasksFromLog } from '../common/events.js';
import { HOOK_SCRIPT } from '../common/hook-script.js';
import { addPatchwayHooks, hasPatchwayHooks } from '../common/hook-settings.js';

export type TasksState =
    | { kind: 'loading' }
    | { kind: 'no-folder' }
    | { kind: 'disconnected' }
    | { kind: 'connected'; tasks: Task[] };

@injectable()
export class TasksService {

    @inject(FileService) protected readonly files: FileService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;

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
            if ([this.log, this.script, this.settings].some(uri => event.contains(uri))) {
                this.refresh();
            }
        });
        await this.watch();
        await this.refresh();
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
            const connected = hasPatchwayHooks(await this.text(this.settings)) && await this.files.exists(this.script);
            const state: TasksState = connected
                ? { kind: 'connected', tasks: tasksFromLog(await this.text(this.log) ?? '') }
                : { kind: 'disconnected' };
            // Geç biten eski okuma yenisinin üzerine yazmasın.
            if (generation === this.generation) {
                this.publish(state);
            }
        } catch (error) {
            console.error('Patchway görevleri okunamadı', error);
        }
    }

    /** Projeye hook betiğini ve Claude Code ayarını yazar. Mevcut ayar okunamazsa hiçbir şey yazmaz. */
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
    }

    protected publish(state: TasksState): void {
        this.state = state;
        this.changed.fire();
    }
}
