import { ApplicationShell } from '@theia/core/lib/browser';
import { Emitter } from '@theia/core/lib/common/event';
import { MessageService } from '@theia/core/lib/common/message-service';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { Task } from '../common/events.js';
import { buildPlanPrompt, oneLine, parseSaved, PLAN_FILE } from '../common/handoff.js';
import { Target } from './agent-panel.js';
import { Headless } from './headless.js';
import { ManualTask } from './manual-task.js';
import { Selected } from './message-writer.js';
import { RefereeService } from './referee-service.js';
import { agentPanel } from './targets.js';
import { TasksService } from './tasks-service.js';
import { tr } from '../common/i18n.js';

export interface Relay {
    task: string;
    planner?: Selected;
    builder?: Target;
    reviewer?: Selected;
    plan?: string;
    /** Yapıcıya verildiği an; sonrasındaki görev incelenir. */
    handed?: string;
}
const SKIP = ['.git', '.patchway', 'node_modules', 'dist', 'build', 'lib', 'out', 'target', '.venv', '__pycache__'];

/** Planlayan, yapan ve inceleyen ajanlar; her adımı kullanıcı başlatır. */
@injectable()
export class RelayModel {

    @inject(TasksService) readonly tasks: TasksService;
    @inject(Headless) protected readonly headless: Headless;
    @inject(RefereeService) readonly referee: RefereeService;
    @inject(ManualTask) protected readonly manual: ManualTask;
    @inject(FileService) protected readonly files: FileService;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(MessageService) protected readonly messages: MessageService;

    planning: string | undefined;
    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;

    protected get key(): string {
        return `patchway.relay:${this.tasks.root}`;
    }

    get state(): Relay {
        return { task: '', ...parseSaved<Relay>(window.localStorage.getItem(this.key)) };
    }

    set(change: Partial<Relay>): void {
        window.localStorage.setItem(this.key, JSON.stringify({ ...this.state, ...change }));
        this.changed.fire();
    }

    reset(): void {
        const { planner, builder, reviewer } = this.state;
        window.localStorage.setItem(this.key, JSON.stringify({ task: '', planner, builder, reviewer }));
        this.changed.fire();
    }

    async plan(): Promise<void> {
        const { task, planner } = this.state;
        if (!planner || this.planning || !await this.headless.consent(planner, 'plan', tr('görev metni ve dosya adları'))) {
            return;
        }
        this.planning = `plan-${Date.now()}`;
        this.changed.fire();
        try {
            const plan = await this.headless.ask(buildPlanPrompt(task, await this.names(this.tasks.root!)), planner, this.planning);
            if (!plan) {
                throw new Error(tr('Ajan boş yanıt verdi.'));
            }
            this.set({ plan, handed: undefined });
        } catch (error) {
            this.messages.error(tr('Plan yazılamadı: {0}', error instanceof Error ? error.message : error));
        } finally {
            this.planning = undefined;
            this.changed.fire();
        }
    }

    async cancel(): Promise<void> {
        if (this.planning) {
            await this.headless.cancel(this.planning);
        }
    }

    /** İçerik okunmaz; yalnızca dosya yolları toplanır. */
    protected async names(root: URI): Promise<string[]> {
        const found: string[] = [];
        const queue = [root];
        while (queue.length && found.length < 500) {
            for (const child of (await this.files.resolve(queue.shift()!)).children ?? []) {
                if (!child.isDirectory) {
                    found.push(root.relative(child.resource)!.toString());
                } else if (!SKIP.includes(child.resource.path.base)) {
                    queue.push(child.resource);
                }
            }
        }
        return found;
    }

    /** Planı dosyaya yazar, görevi başlatır ve yapıcının terminaline isteği bırakır. */
    async build(): Promise<boolean> {
        const { task, plan, builder } = this.state;
        if (!plan || !builder) {
            return false;
        }
        try {
            const root = this.tasks.root!;
            const ignore = root.resolve('.patchway/.gitignore');
            if (!await this.files.exists(ignore)) {
                await this.files.write(ignore, '*\n');
            }
            await this.files.write(root.resolve(PLAN_FILE), (tr('# Görev\n{0}\n\n# Plan\n{1}', task, plan) + '\n'));
            const handed = new Date().toISOString();
            // Claude Code bağlıysa görev sınırını kendi bildirir.
            const hooked = builder.logo === 'claude' && this.tasks.state.kind === 'connected' && this.tasks.state.claude;
            if (!hooked && !await this.manual.begin(oneLine(task).trim(), builder.name)) {
                return false;
            }
            this.set({ handed });
            const panel = await agentPanel(this.shell);
            panel.hand(builder, (tr('@{0} dosyasındaki planı uygula.', PLAN_FILE) + ' '));
            return true;
        } catch (error) {
            this.messages.error(tr('Yapıcıya verilemedi: {0}', error instanceof Error ? error.message : error));
            return false;
        }
    }

    /** Yapıcıya verildikten sonra başlayan en yeni görev. */
    get built(): Task | undefined {
        const { handed } = this.state;
        const state = this.tasks.state;
        if (!handed || state.kind !== 'connected') {
            return undefined;
        }
        // Süren elle görev yapıcıya verilmeden hemen önce başlamış olabilir.
        const from = Date.parse(handed) - 5 * 60 * 1000;
        return state.tasks.find(task => Date.parse(task.startedAt) >= from);
    }

    async inspect(): Promise<void> {
        const task = this.built;
        const { reviewer } = this.state;
        const state = this.tasks.state;
        const review = task && state.kind === 'connected' ? state.reviews[task.id] : undefined;
        if (!task || !review) {
            this.messages.info(tr('Önce yapıcının görevi bitsin (“Görevi bitir”).'));
        } else if (reviewer) {
            await this.referee.inspect(task, review, reviewer);
        }
    }
}
