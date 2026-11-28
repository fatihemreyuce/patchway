import { ApplicationShell, Message, WidgetManager } from '@theia/core/lib/browser';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { MessageService } from '@theia/core/lib/common/message-service';
import { SelectionService } from '@theia/core/lib/common/selection-service';
import { UriSelection } from '@theia/core/lib/common/selection';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { EditorManager } from '@theia/editor/lib/browser';
import { EDITOR_CONTEXT_MENU } from '@theia/editor/lib/browser/editor-menu';
import * as monaco from '@theia/monaco-editor-core';
import { NAVIGATOR_CONTEXT_MENU } from '@theia/navigator/lib/browser/navigator-contribution';
import { Task } from '../common/events.js';
import { buildHistory, HistoryStep } from '../common/history.js';
import { agentOf } from '../common/scorecard.js';
import { resultsFor, TestStatus } from '../common/test-runs.js';
import { ReviewedFile, ReviewService } from './review-service.js';
import { SendToAgent } from './send-to-agent.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';
import { TestService } from './test-service.js';
import { locale, tr } from '../common/i18n.js';

export const OPEN_HISTORY: Command = { id: 'patchway.history.open', category: 'Patchway', label: tr('Dosyanın zaman şeridi') };
export interface HistoryOptions { uri: string }

const COLORS: Record<string, string> = { 'Claude Code': '#f09a5c', Codex: '#12bfae', 'Gemini CLI': '#a08cff', Antigravity: '#4f8cff' };
const OTHERS = ['#e0679b', '#d9b13b', '#5fb4e8', '#8cc152'];
const TEST: Record<TestStatus, [string, string]> = {
    passed: [tr('Test geçti'), 'ok'], failed: [tr('Test kaldı'), 'high'], cancelled: [tr('Test iptal'), 'mid'], 'not-run': [tr('Test çalışmadı'), 'mid'], unknown: [tr('Test belirsiz'), 'mid'],
};
const STEP_TIME = 1500;

interface Entry { task: Task; file: ReviewedFile }

/** Bir dosyanın görevler boyunca nasıl değiştiğini adım adım gösterir. */
@injectable()
export class HistoryWidget extends ReactWidget {

    static readonly ID = 'patchway-history';

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(TestService) protected readonly tests: TestService;
    @inject(ReviewService) protected readonly review: ReviewService;
    @inject(SendToAgent) protected readonly agent: SendToAgent;
    @inject(WidgetManager) protected readonly widgets: WidgetManager;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(MessageService) protected readonly messages: MessageService;

    protected uri: URI;
    protected path = '';
    /** Yüklenene kadar tanımsız. */
    protected steps: HistoryStep[] | undefined;
    protected error = '';
    protected entries = new Map<string, Entry>();
    protected names: Record<string, string> = {};
    protected at = 0;
    /** Adım sırasına göre renklendirilmiş satırlar. */
    protected readonly colored = new Map<number, string[]>();
    protected timer: number | undefined;
    protected generation = 0;

    @postConstruct()
    protected init(): void {
        this.addClass('pw-history-view');
        this.node.tabIndex = 0;
        this.title.closable = true;
        this.title.iconClass = 'codicon codicon-history';
        this.toDispose.push(this.tasks.onDidChange(() => this.load()));
        this.toDispose.push({ dispose: () => window.clearInterval(this.timer) });
        this.node.addEventListener('keydown', event => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                event.stopPropagation();
                this.go(this.at + (event.key === 'ArrowLeft' ? -1 : 1));
            }
        });
    }

    configure(options: HistoryOptions): void {
        this.uri = new URI(options.uri);
        this.id = `${HistoryWidget.ID}:${options.uri}`;
        this.title.label = tr('{0} · zaman şeridi', this.uri.path.base);
        this.title.caption = this.title.label;
        this.load();
    }

    protected async load(): Promise<void> {
        const generation = ++this.generation;
        const root = this.tasks.root;
        const state = this.tasks.state;
        if (!this.uri || state.kind === 'loading') {
            return;
        }
        try {
            this.path = root?.relative(this.uri)?.toString() ?? '';
            const entries: Entry[] = state.kind === 'connected' ? [...state.tasks].reverse().flatMap(task => {
                const file = state.reviews[task.id]?.files.find(candidate => candidate.path === this.path);
                return file ? [{ task, file }] : [];
            }) : [];
            const versions = [];
            for (const { task, file } of entries) {
                const content = await this.review.contents(root!, file);
                if ((file.before && content.before === undefined) || (file.after && content.after === undefined)) {
                    throw new Error(tr('Bu dosya metin olarak okunamıyor veya çok büyük.'));
                }
                versions.push({ id: task.id, before: content.before, after: content.after });
            }
            const current = root && await this.review.currentText(root, this.path);
            const names = await this.tasks.names();
            if (generation !== this.generation) {
                return;
            }
            const steps = buildHistory(versions, current);
            // Sondayken yeni adım gelirse sonda kalınır.
            const atEnd = !this.steps || this.at >= this.steps.length - 1;
            this.steps = steps;
            this.entries = new Map(entries.map(entry => [entry.task.id, entry]));
            this.names = names;
            this.at = atEnd ? Math.max(0, steps.length - 1) : Math.min(this.at, steps.length - 1);
            this.error = '';
            this.colored.clear();
            await this.colorize(this.at);
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
        this.update();
    }

    /** Editörün sözdizimi renkleri; renklendirilemezse düz metin gösterilir. */
    protected async colorize(index: number): Promise<void> {
        const step = this.steps?.[index];
        if (!step || this.colored.has(index)) {
            return;
        }
        const extension = this.uri.path.ext.toLowerCase();
        const language = monaco.languages.getLanguages().find(candidate => candidate.extensions?.includes(extension));
        if (language) {
            try {
                const html = await monaco.editor.colorize(step.rows.map(row => row.text).join('\n'), language.id, { tabSize: 4 });
                this.colored.set(index, html.split('<br/>'));
            } catch (error) {
                console.error('Satırlar renklendirilemedi', error);
            }
        }
    }

    protected go(index: number, playing = false): void {
        if (!playing) {
            window.clearInterval(this.timer);
        }
        if (!this.steps || index < 0 || index >= this.steps.length) {
            return;
        }
        this.at = index;
        this.update();
        this.colorize(index).then(() => this.update());
        window.setTimeout(() => this.node.querySelector('[data-state="added"], [data-state="removed"]')?.scrollIntoView({ block: 'nearest' }), 60);
    }

    protected play(): void {
        this.go(0);
        this.timer = window.setInterval(() => {
            if (this.at >= (this.steps?.length ?? 0) - 1) {
                window.clearInterval(this.timer);
            } else {
                this.go(this.at + 1, true);
            }
        }, STEP_TIME);
    }

    /** Adımı yapanın adı, başlığı ve rengi. */
    protected describe(step: HistoryStep): { who: string; title: string; color: string; entry?: Entry } {
        const entry = step.id ? this.entries.get(step.id) : undefined;
        if (!entry) {
            return step.kind === 'base' ? { who: tr('Önceden'), title: tr('ilk saklanan görevden önce'), color: '#7d87ad' }
                : { who: tr('Görev dışı'), title: tr('elle değişiklik veya geri alma'), color: '#8e9ac4' };
        }
        const who = agentOf(entry.task, this.names);
        const hash = [...who].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
        return { who, title: entry.task.title, color: COLORS[who] ?? OTHERS[hash % OTHERS.length], entry };
    }

    protected override onActivateRequest(message: Message): void {
        super.onActivateRequest(message);
        this.node.focus();
    }

    protected render(): React.ReactNode {
        if (this.error) {
            return <p className="pw-empty" role="alert">{this.error}</p>;
        }
        if (!this.steps) {
            return <p className="pw-empty">{tr('Yükleniyor…')}</p>;
        }
        if (!this.steps.length) {
            return <p className="pw-empty">{tr('Bu dosyayı saklanan görevlerden hiçbiri değiştirmemiş. Ajan değiştirince zaman şeridi burada oluşur.')}</p>;
        }
        const step = this.steps[this.at];
        const lines = this.colored.get(this.at);
        let number = 0;
        return <div className="pw-time">
            <div className="pw-time-code" aria-live="polite">
                {step.rows.map((row, i) => {
                    const owner = this.describe(this.steps![row.owner]);
                    return <div className="pw-time-line" key={`${this.at}:${i}`} data-state={row.state} style={{ '--who': owner.color } as React.CSSProperties}>
                        <span className="pw-time-no">{row.state === 'removed' ? '−' : ++number}</span>
                        {lines?.[i] !== undefined ? <span className="pw-time-text" dangerouslySetInnerHTML={{ __html: lines[i] || ' ' }} />
                            : <span className="pw-time-text">{row.text || ' '}</span>}
                        <span className="pw-time-tag">{row.state === 'removed' ? tr('bu adımda silindi') : `${owner.who} · ${owner.title}`}</span>
                    </div>;
                })}
                {!step.rows.length && <p className="pw-empty">{tr('Bu adımda dosya boş veya yok.')}</p>}
            </div>
            {this.renderStory(step)}
            {this.renderRail()}
        </div>;
    }

    protected renderStory(step: HistoryStep): React.ReactNode {
        const { who, title, color, entry } = this.describe(step);
        const clock = entry && new Date(entry.task.startedAt).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const result = entry && resultsFor(entry.task, this.tests.runs).after?.status;
        const decision = entry?.file.decision;
        const added = step.rows.findIndex(row => row.state === 'added');
        let from = 0;
        let to = 0;
        if (added >= 0) {
            const visible = (end: number) => step.rows.slice(0, end).filter(row => row.state !== 'removed').length;
            let last = added;
            while (step.rows[last + 1]?.state === 'added') {
                last++;
            }
            from = visible(added) + 1;
            to = visible(last + 1);
        }
        // Satır numaraları yalnızca son hâlde dosyadakilerle aynıdır.
        const latest = this.at === this.steps!.length - 1;
        return <article className="pw-time-story" style={{ '--who': color } as React.CSSProperties} aria-label={tr('Adımın ayrıntısı')}>
            <header><i aria-hidden="true">{who.slice(0, 2)}</i><div><b>{title}</b><small>{who}{clock ? ` · ${clock}` : ''}</small></div></header>
            {entry?.task.reply && <blockquote title={entry.task.reply}>{entry.task.reply}</blockquote>}
            <p>
                <span className="pw-chip" data-tone="ok">+{step.added}</span><span className="pw-chip" data-tone="high">−{step.removed}</span>
                {entry && <span className="pw-chip" data-tone={decision === 'kept' ? 'ok' : decision ? 'mid' : 'none'}>{decision === 'kept' ? tr('Tutuldu') : decision ? tr('Geri alındı') : tr('Karar bekliyor')}</span>}
                {result && <span className="pw-chip" data-tone={TEST[result][1]}>{TEST[result][0]}</span>}
            </p>
            {entry && <div>
                <button className="theia-button" onClick={() => this.rewind(entry.task)}><span className="codicon codicon-history" aria-hidden="true" />{tr('Görevden öncesine dön')}</button>
                <button className="theia-button secondary" onClick={() => this.review.showDiff(this.tasks.root!, entry.file)}><span className="codicon codicon-diff" aria-hidden="true" />{tr('Farkı gör')}</button>
                <button className="theia-button secondary" onClick={() => this.agent.note(this.path, latest && from ? { from, to } : undefined)}>
                    <span className="codicon codicon-comment" aria-hidden="true" />{tr('Ajana sor')}</button>
            </div>}
        </article>;
    }

    protected renderRail(): React.ReactNode {
        const steps = this.steps!;
        return <div className="pw-time-rail" aria-label={tr('Dosyanın zaman şeridi')}>
            <div>
                <button className="pw-time-play" title={tr('Baştan oynat')} aria-label={tr('Baştan oynat')} onClick={() => this.play()}><span className="codicon codicon-play" aria-hidden="true" /></button>
                <button title={tr('Önceki adım')} aria-label={tr('Önceki adım')} disabled={this.at === 0} onClick={() => this.go(this.at - 1)}><span className="codicon codicon-chevron-left" aria-hidden="true" /></button>
                <button title={tr('Sonraki adım')} aria-label={tr('Sonraki adım')} disabled={this.at === steps.length - 1} onClick={() => this.go(this.at + 1)}><span className="codicon codicon-chevron-right" aria-hidden="true" /></button>
                <h3>{tr('Bu dosya nasıl bu hâle geldi?')}<small>{this.at + 1} / {steps.length}{' '}{tr('· saklanan son görevler')}</small></h3>
            </div>
            <ol>{steps.map((step, i) => {
                const { who, title, color } = this.describe(step);
                return <li key={i} style={{ '--who': color, flexGrow: 2 + step.added } as React.CSSProperties}>
                    <button aria-current={i === this.at} data-past={i < this.at || undefined} title={`${who}: ${title}`} onClick={() => this.go(i)}>
                        <i aria-hidden="true" /><span>{title} · {who}</span>
                    </button>
                </li>;
            })}</ol>
        </div>;
    }

    /** Dönüş penceresi Değişiklikler bölümününkiyle aynıdır. */
    protected async rewind(task: Task): Promise<void> {
        const widget = await this.widgets.getOrCreateWidget<TasksWidget>(TasksWidget.ID);
        await widget.rewind(task);
    }
}

@injectable()
export class HistoryCommands implements CommandContribution, MenuContribution {

    @inject(WidgetManager) protected readonly widgets: WidgetManager;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(SelectionService) protected readonly selection: SelectionService;
    @inject(TasksService) protected readonly tasks: TasksService;

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(OPEN_HISTORY, {
            execute: async () => {
                const uri = this.target();
                if (!uri) {
                    return;
                }
                const widget = await this.widgets.getOrCreateWidget<HistoryWidget>(HistoryWidget.ID, { uri: uri.toString() });
                if (!widget.isAttached) {
                    await this.shell.addWidget(widget, { area: 'main' });
                }
                await this.shell.activateWidget(widget.id);
            },
            isEnabled: () => !!this.target(),
        });
    }

    /** Seçili dosya, yoksa açık editördeki; proje dışındakiler sayılmaz. */
    protected target(): URI | undefined {
        const selected = UriSelection.getUris(this.selection.selection)[0] ?? this.editors.currentEditor?.editor.uri;
        const relative = selected && this.tasks.root?.relative(selected)?.toString();
        return relative && selected!.path.ext !== '' ? selected : undefined;
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction([...EDITOR_CONTEXT_MENU, '0_patchway'], { commandId: OPEN_HISTORY.id });
        menus.registerMenuAction([...NAVIGATOR_CONTEXT_MENU, '0_patchway'], { commandId: OPEN_HISTORY.id });
        menus.registerMenuAction(['menubar', '4_view', '0_patchway'], { commandId: OPEN_HISTORY.id });
    }
}
