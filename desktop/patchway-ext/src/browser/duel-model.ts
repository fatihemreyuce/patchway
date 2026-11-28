import { ApplicationShell } from '@theia/core/lib/browser';
import { confirm } from './dialogs.js';
import { Emitter } from '@theia/core/lib/common/event';
import { MessageService } from '@theia/core/lib/common/message-service';
import { FileUri } from '@theia/core/lib/common/file-uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { TerminalWidget } from '@theia/terminal/lib/browser/base/terminal-widget';
import { oneLine, parseSaved } from '../common/handoff.js';
import { Duel, DuelFile, TestRunner } from '../common/protocol.js';
import { classify, Outcome } from '../common/test-runs.js';
import { Target } from './agent-panel.js';
import { agentPanel } from './targets.js';
import { TasksService } from './tasks-service.js';
import { TestService } from './test-service.js';
import { tr } from '../common/i18n.js';

export interface Contender {
    target: Target;
    folder: string;
    files?: DuelFile[];
    test?: Outcome | 'running';
}
export interface DuelState { task: string; base: string; contenders: Contender[] }

/** Aynı görevi iki ajana ayrı klasörlerde yaptırıp sonuçları karşılaştırır. */
@injectable()
export class DuelModel {

    @inject(Duel) protected readonly duel: Duel;
    @inject(TestRunner) protected readonly runner: TestRunner;
    @inject(TestService) readonly tests: TestService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(MessageService) protected readonly messages: MessageService;

    busy = false;
    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;
    protected readonly terminals = new Map<string, TerminalWidget>();

    protected get root(): string {
        return this.tasks.root!.path.fsPath();
    }

    protected key(name: string): string {
        return `patchway.duel${name}:${this.tasks.root}`;
    }

    get state(): DuelState | undefined {
        const saved = this.tasks.root && parseSaved<DuelState>(window.localStorage.getItem(this.key('')));
        return saved && Array.isArray(saved.contenders) ? saved : undefined;
    }

    /** Ajan adına göre kazanılan düello sayısı. */
    get wins(): Record<string, number> {
        return this.tasks.root && parseSaved<Record<string, number>>(window.localStorage.getItem(this.key('.wins'))) || {};
    }

    protected save(state: DuelState | undefined): void {
        if (state) {
            window.localStorage.setItem(this.key(''), JSON.stringify(state));
        } else {
            window.localStorage.removeItem(this.key(''));
        }
        this.changed.fire();
    }

    protected update(folder: string, change: Partial<Contender>): void {
        const state = this.state;
        if (state) {
            this.save({ ...state, contenders: state.contenders.map(other => other.folder === folder ? { ...other, ...change } : other) });
        }
    }

    protected async guard(run: () => Promise<void>): Promise<void> {
        if (this.busy) {
            return;
        }
        this.busy = true;
        this.changed.fire();
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        } finally {
            this.busy = false;
            this.changed.fire();
        }
    }

    start(task: string, chosen: Target[]): Promise<void> {
        return this.guard(async () => {
            const created = await this.duel.create(this.root, chosen.length);
            const contenders = chosen.map((target, i) => ({ target, folder: created.folders[i] }));
            this.save({ task, base: created.base, contenders });
            if (created.dirty) {
                this.messages.warn(tr('Düello son commit’ten başladı; commit edilmemiş değişikliklerin klasörlerde yok.'));
            }
            // Terminaller sırayla hazırlanır; biri beklerken ekran kullanılabilir.
            this.busy = false;
            this.changed.fire();
            for (const contender of contenders) {
                // Düello bu sırada bittiyse silinen klasörde terminal açılmaz.
                if (!this.state?.contenders.some(other => other.folder === contender.folder)) {
                    break;
                }
                await this.terminal(contender, oneLine(task));
            }
        });
    }

    /** Yarışmacının terminaline geçer; yoksa kendi klasöründe yeniden açar. */
    async terminal(contender: Contender, text = ''): Promise<void> {
        const panel = await agentPanel(this.shell);
        const open = this.terminals.get(contender.folder);
        if (open && !open.isDisposed) {
            open.activate();
            return;
        }
        const label = contender.folder.slice(-1).toUpperCase();
        const target = { ...contender.target, name: `${contender.target.name} · ${label}` };
        const terminal = await panel.hand(target, text, { cwd: FileUri.create(contender.folder).toString(), temporary: true });
        if (terminal) {
            this.terminals.set(contender.folder, terminal);
        }
    }

    refresh(): Promise<void> {
        return this.guard(async () => {
            const state = this.state!;
            for (const contender of state.contenders) {
                this.update(contender.folder, { files: await this.duel.changes(contender.folder, state.base) });
            }
        });
    }

    async test(contender: Contender): Promise<void> {
        const command = this.tests.command;
        if (!command) {
            return;
        }
        this.update(contender.folder, { test: 'running' });
        try {
            this.update(contender.folder, { test: classify(await this.runner.run(contender.folder, command, `duello-${Date.now()}`)) });
        } catch (error) {
            this.update(contender.folder, { test: { status: 'not-run' } });
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    }

    async apply(contender: Contender): Promise<boolean> {
        const confirmed = await confirm({
            tone: 'ok', icon: 'check', title: tr('{0} kazansın mı?', contender.target.name), lead: tr('Onun değişiklikleri ana projene uygulanır.'),
            facts: [{ icon: 'trash', title: tr('Düello klasörleri silinir'), text: tr('Diğer ajanın sonucu da gider.') },
                { icon: 'git-commit', title: tr('Commit atılmaz'), text: tr('Değişiklikleri sen inceleyip commit’lersin.') }],
            ok: tr('Uygula'), okIcon: 'check',
        });
        if (!confirmed) {
            return false;
        }
        let applied = false;
        await this.guard(async () => {
            await this.duel.apply(this.root, contender.folder, this.state!.base);
            const wins = this.wins;
            window.localStorage.setItem(this.key('.wins'), JSON.stringify({ ...wins, [contender.target.name]: (wins[contender.target.name] ?? 0) + 1 }));
            applied = true;
            await this.clean();
            this.messages.info(tr('{0} sonucu uygulandı.', contender.target.name));
        });
        return applied;
    }

    async finish(): Promise<void> {
        const confirmed = await confirm({
            tone: 'danger', icon: 'trash', title: tr('Düello bitsin mi?'), lead: tr('İki çalışma klasörü ve içlerindeki değişiklikler silinir.'),
            note: tr('Ana projene dokunulmaz'), cancel: tr('Düello sürsün'), ok: tr('Sil'), okIcon: 'trash',
        });
        if (confirmed) {
            await this.guard(() => this.clean());
        }
    }

    protected async clean(): Promise<void> {
        const folders = this.state?.contenders.map(contender => contender.folder) ?? [];
        for (const folder of folders) {
            this.terminals.get(folder)?.dispose();
            this.terminals.delete(folder);
        }
        // Kapanan terminalin klasörü bırakması beklenir.
        await new Promise(done => setTimeout(done, 1500));
        await this.duel.remove(this.root, folders);
        this.save(undefined);
    }
}
