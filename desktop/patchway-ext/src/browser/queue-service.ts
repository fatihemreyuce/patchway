import { ApplicationShell, FrontendApplicationContribution } from '@theia/core/lib/browser';
import { Emitter } from '@theia/core/lib/common/event';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { Task } from '../common/events.js';
import {
    currentItem, matchTask, moveItem, nextItem, parseQueue, Queue, QUEUE_FILE, QueueAgent, QueueItem, QueueProblem, queueLine,
} from '../common/queue.js';
import { failurePrompt, failureReport, REPORT } from '../common/test-report.js';
import { TestRun } from '../common/test-runs.js';
import { tr } from '../common/i18n.js';
import { ForbiddenService } from './forbidden-service.js';
import { ManualTask } from './manual-task.js';
import { agentPanel } from './targets.js';
import { TasksService } from './tasks-service.js';
import { TestService } from './test-service.js';

/** Kuyruğu yürütür. Uygulama açılışında duraklatılmış başlar; kullanıcı başlatmadan yazı yazılmaz. */
@injectable()
export class QueueService implements FrontendApplicationContribution {

    @inject(FileService) protected readonly files: FileService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(TestService) readonly tests: TestService;
    @inject(ForbiddenService) protected readonly zone: ForbiddenService;
    @inject(ManualTask) protected readonly manual: ManualTask;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(MessageService) protected readonly messages: MessageService;

    queue: Queue = { items: [], auto: false };
    /** Sıradakiler başlatılıyor. */
    active = false;
    /** Başarısız görevin test sonucu; hata ajana bununla gönderilir. */
    protected failedRun: TestRun | undefined;
    protected loaded = false;
    protected working = false;
    protected saving: Promise<unknown> = Promise.resolve();
    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;

    onStart(): void {
        this.tasks.onDidChange(() => this.follow().catch(error => this.fail(error)));
    }

    async load(): Promise<void> {
        if (this.loaded || !this.tasks.root) {
            return;
        }
        this.loaded = true;
        const file = this.tasks.root.resolve(QUEUE_FILE);
        this.queue = parseQueue(await this.files.exists(file) ? (await this.files.read(file)).value : undefined);
        this.changed.fire();
    }

    protected update(change: Partial<Queue>): void {
        this.queue = { ...this.queue, ...change };
        this.changed.fire();
        const root = this.tasks.root!;
        const content = JSON.stringify(this.queue, undefined, 2) + '\n';
        this.saving = this.saving.then(async () => {
            await this.files.write(root.resolve('.patchway/.gitignore'), '*\n');
            await this.files.write(root.resolve(QUEUE_FILE), content);
        }).catch(error => console.error('Kuyruk kaydedilemedi', error));
    }

    protected patch(id: string, change: Partial<QueueItem>): void {
        this.update({ items: this.queue.items.map(item => item.id === id ? { ...item, ...change } : item) });
    }

    add(text: string, agent: QueueAgent): void {
        this.update({ items: [...this.queue.items, { id: crypto.randomUUID(), text: text.trim(), agent, status: 'waiting' }] });
    }

    remove(id: string): void {
        this.update({ items: this.queue.items.filter(item => item.id !== id) });
    }

    clearDone(): void {
        this.update({ items: this.queue.items.filter(item => item.status !== 'done') });
    }

    move(id: string, step: 1 | -1): void {
        this.update({ items: moveItem(this.queue.items, id, step) });
    }

    setAuto(auto: boolean): void {
        this.update({ auto });
    }

    pause(): void {
        this.active = false;
        this.changed.fire();
    }

    async start(): Promise<void> {
        this.active = true;
        this.changed.fire();
        await this.advance().catch(error => this.fail(error));
        await this.follow().catch(error => this.fail(error));
    }

    /** Kullanıcı görevi geçti saydı. */
    async accept(id: string): Promise<void> {
        this.patch(id, { status: 'done', problem: undefined });
        await this.start();
    }

    /** Kırılan testin hatasını aynı ajana gönderir; görev yeniden izlenir. */
    async retry(id: string): Promise<void> {
        const item = this.queue.items.find(candidate => candidate.id === id);
        const run = this.failedRun ?? this.tests.runs.at(-1);
        const root = this.tasks.root;
        if (!item || !run || !root) {
            return;
        }
        const state = this.tasks.state;
        const changed = state.kind === 'connected' && item.taskId ? state.reviews[item.taskId]?.files.map(file => file.path) ?? [] : [];
        this.active = true;
        try {
            await this.files.write(root.resolve(REPORT), failureReport(run, changed));
            await this.hand(item, failurePrompt(changed));
        } catch (error) {
            this.fail(error);
        }
    }

    protected fail(error: unknown): void {
        const current = currentItem(this.queue.items);
        this.active = false;
        if (current) {
            this.patch(current.id, { status: 'failed', problem: 'error' });
        }
        this.messages.error(tr('Kuyruk durdu: {0}', error instanceof Error ? error.message : String(error)));
    }

    /** Süren veya karar bekleyen görev yoksa sıradakini verir. */
    protected async advance(): Promise<void> {
        if (!this.active || this.working || currentItem(this.queue.items)) {
            return;
        }
        const item = nextItem(this.queue.items);
        if (!item) {
            this.pause();
            return;
        }
        await this.hand(item, item.text);
    }

    /** Claude Code görev sınırını kendisi bildirir; diğer ajanlarda elle görev açılır. */
    protected hooked(agent: QueueAgent): boolean {
        const state = this.tasks.state;
        return agent.logo === 'claude' && state.kind === 'connected' && state.claude && !state.outdated;
    }

    protected async hand(item: QueueItem, text: string): Promise<void> {
        this.working = true;
        try {
            const sent = queueLine(text);
            const hooked = this.hooked(item.agent);
            if (!hooked) {
                if (this.tasks.manualTask) {
                    this.pause();
                    this.messages.warn(tr('Kuyruk için önce süren görevi bitir.'));
                    return;
                }
                if (!await this.manual.begin(sent, item.agent.name)) {
                    this.pause();
                    return;
                }
            }
            this.patch(item.id, {
                status: hooked ? 'ready' : 'running',
                sent, handedAt: new Date().toISOString(), problem: undefined,
                taskId: hooked ? undefined : this.tasks.manualTask?.id,
            });
            const panel = await agentPanel(this.shell);
            if (!await panel.queued(item.agent, sent, this.queue.auto)) {
                throw new Error(tr('Ajan terminali açılamadı.'));
            }
        } finally {
            this.working = false;
        }
    }

    protected async follow(): Promise<void> {
        await this.load();
        const state = this.tasks.state;
        const item = currentItem(this.queue.items);
        if (state.kind !== 'connected' || !item || this.working) {
            return;
        }
        if (item.status === 'ready') {
            const task = matchTask(item, state.tasks);
            if (task) {
                this.patch(item.id, { status: 'running', taskId: task.id });
                await this.follow();
            }
        } else if (item.status === 'running') {
            const task = state.tasks.find(candidate => candidate.id === item.taskId);
            if (task?.status === 'review' && state.reviews[task.id]) {
                await this.finish(item, task);
            } else if (task?.status === 'interrupted') {
                this.stop(item, 'interrupted');
            }
        }
    }

    protected stop(item: QueueItem, problem: QueueProblem): void {
        this.active = false;
        this.patch(item.id, { status: 'failed', problem });
    }

    protected async finish(item: QueueItem, task: Task): Promise<void> {
        const state = this.tasks.state;
        const changed = state.kind === 'connected' ? state.reviews[task.id]?.files ?? [] : [];
        if (changed.some(file => this.zone.covers(file.path))) {
            return this.stop(item, 'forbidden');
        }
        if (!this.tests.command) {
            this.patch(item.id, { status: 'check' });
            return;
        }
        this.patch(item.id, { status: 'testing' });
        let run: TestRun | undefined;
        try {
            run = await this.tests.run();
        } catch (error) {
            this.messages.warn(error instanceof Error ? error.message : String(error));
        }
        if (!run) {
            this.patch(item.id, { status: 'check' });
        } else if (run.status !== 'passed') {
            this.failedRun = run;
            this.stop(item, 'tests');
        } else {
            this.patch(item.id, { status: 'done' });
            await this.advance();
        }
    }
}
