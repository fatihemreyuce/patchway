import { ApplicationShell, FrontendApplicationContribution, Message, Widget } from '@theia/core/lib/browser';
import { FrontendApplicationStateService } from '@theia/core/lib/browser/frontend-application-state';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { CommonMenus } from '@theia/core/lib/browser/common-menus';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { checklist, ITEMS, parseTour, place, STEPS, Target, TOUR_KEY, TourState } from '../common/tour.js';
import { AgentPanel } from './agent-panel.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';
import { TestService } from './test-service.js';
import { tr } from '../common/i18n.js';

const START: Command = { id: 'patchway.tour.start', category: 'Patchway', label: tr('Tanıtım turu') };
/** Tur sırasında arkada kalıp odak ve tıklama almayan bölgeler. */
const BEHIND = ['theia-app-shell', 'patchway-header', 'patchway-run', 'patchway-info'];

/** İlk açılışta dört adımlı tanıtım ve ardından "İlk görevin" listesi. */
@injectable()
export class Tour extends ReactWidget implements FrontendApplicationContribution, CommandContribution, MenuContribution {

    static readonly ID = 'patchway-tour';

    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(FrontendApplicationStateService) protected readonly appState: FrontendApplicationStateService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(TestService) protected readonly tests: TestService;

    /** -1 karşılama, adım numarası, `list` küçük liste. */
    protected stage: number | 'list' = -1;
    protected timer: number | undefined;

    @postConstruct()
    protected init(): void {
        this.id = Tour.ID;
        this.addClass('pw-tour');
        this.toDispose.push(this.tasks.onDidChange(() => this.check()));
        this.toDispose.push(this.tests.onDidChange(() => this.check()));
        const keys = (event: KeyboardEvent) => {
            if (!this.isAttached || this.stage === 'list' || document.querySelector('.dialogOverlay')) {
                return;
            }
            const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' && this.stage >= 0 ? -1 : 0;
            if (step || event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                this.go(step ? this.stage + step : STEPS.length);
            }
        };
        const resize = () => this.isAttached && this.position();
        window.addEventListener('keydown', keys, true);
        window.addEventListener('resize', resize);
        this.toDispose.push({
            dispose: () => {
                window.removeEventListener('keydown', keys, true);
                window.removeEventListener('resize', resize);
            },
        });
    }

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(START, { execute: () => this.start(), isEnabled: () => !!this.workspace.workspace });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction([...CommonMenus.HELP, '0_patchway'], { commandId: START.id });
    }

    /** Paneller yalnızca proje açıkken vardır; tur ilk proje açılışında başlar. */
    onStart(): void {
        this.appState.reachedState('ready').then(async () => {
            await this.workspace.ready;
            if (!this.workspace.workspace) {
                return;
            }
            const state = this.state;
            if (!state) {
                await this.start();
            } else if (!state.hidden && state.done.length < ITEMS.length) {
                this.go(STEPS.length);
            }
        });
    }

    protected get state(): TourState | undefined {
        return parseTour(window.localStorage.getItem(TOUR_KEY));
    }

    protected save(state: TourState): void {
        window.localStorage.setItem(TOUR_KEY, JSON.stringify(state));
    }

    async start(): Promise<void> {
        for (const id of ['files', TasksWidget.ID, AgentPanel.ID]) {
            await this.shell.revealWidget(id);
        }
        this.go(-1);
    }

    protected go(stage: number): void {
        const list = stage >= STEPS.length;
        if (list) {
            // Liste, turun bittiği veya atlandığı andan itibaren sayar.
            const previous = this.state;
            const finished = this.stage !== 'list' && this.isAttached;
            this.save(finished || !previous ? { since: new Date().toISOString(), done: [], hidden: false } : previous);
        }
        this.stage = list ? 'list' : stage;
        if (!this.isAttached) {
            Widget.attach(this, document.body);
        }
        this.node.dataset.stage = list ? 'list' : stage < 0 ? 'welcome' : 'step';
        BEHIND.forEach(id => {
            const element = document.getElementById(id);
            if (element) {
                element.inert = !list;
            }
        });
        window.clearInterval(this.timer);
        if (list) {
            // Ajan sekmesinin açılması olay bildirmez.
            this.timer = window.setInterval(() => this.check(), 1000);
            this.check();
        }
        this.update();
    }

    protected check(): void {
        const state = this.state;
        if (this.stage !== 'list' || !state) {
            return;
        }
        const tasks = this.tasks.state;
        const agent = this.shell.getWidgets('right').some(widget => widget instanceof AgentPanel && widget.hasTerminal);
        const now = checklist(state.since, {
            agent,
            tasks: tasks.kind === 'connected' ? tasks.tasks.map(task => ({
                startedAt: task.startedAt, decided: !!tasks.reviews[task.id]?.files.some(file => file.decision || Object.keys(file.hunks).length),
            })) : [],
            tests: this.tests.runs.map(run => run.startedAt),
        });
        // Bir kez yapılan madde geri alınmaz.
        const done = ITEMS.map(([item]) => item).filter(item => state.done.includes(item) || now.includes(item));
        if (done.length !== state.done.length) {
            this.save({ ...state, done });
            this.update();
        }
        if (state.hidden) {
            this.close();
        }
    }

    override close(): void {
        window.clearInterval(this.timer);
        if (this.isAttached) {
            Widget.detach(this);
        }
    }

    protected dismiss(): void {
        const state = this.state;
        if (state) {
            this.save({ ...state, hidden: true });
        }
        this.close();
    }

    protected override onUpdateRequest(message: Message): void {
        super.onUpdateRequest(message);
        // Kart çizildikten sonra ölçülüp yerleştirilir.
        window.setTimeout(() => {
            this.position();
            if (this.stage !== 'list') {
                this.node.querySelector<HTMLElement>('.pw-tour-main')?.focus();
            }
        }, 30);
    }

    protected element(target: Target): HTMLElement | null {
        const part = (id: string) => document.getElementById(id)?.closest<HTMLElement>('.part') ?? document.getElementById(id);
        return target === 'agent' ? document.getElementById('theia-right-content-panel')
            : target === 'changes' ? part(TasksWidget.ID) : target === 'dock' ? document.getElementById('patchway-run') : part('files');
    }

    protected position(): void {
        const spot = this.node.querySelector<HTMLElement>('.pw-tour-spot');
        const coach = this.node.querySelector<HTMLElement>('.pw-tour-coach');
        if (typeof this.stage !== 'number' || this.stage < 0 || !spot || !coach) {
            return;
        }
        const box = this.element(STEPS[this.stage].target)?.getBoundingClientRect();
        const target = box && box.width > 20 && box.height > 20 ? box : undefined;
        Object.assign(spot.style, target
            ? { left: `${target.left}px`, top: `${target.top}px`, width: `${target.width}px`, height: `${target.height}px` }
            : { left: '50%', top: '50%', width: '0', height: '0' });
        const at = place(target, { width: coach.offsetWidth, height: coach.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
        Object.assign(coach.style, { left: `${at.left}px`, top: `${at.top}px` });
        coach.style.setProperty('--arrow', `${at.arrow}px`);
        coach.dataset.side = at.side;
    }

    protected render(): React.ReactNode {
        if (this.stage === 'list') {
            return this.renderList();
        }
        return this.stage < 0 ? this.renderWelcome() : this.renderStep(this.stage);
    }

    protected renderWelcome(): React.ReactNode {
        const cards = [['sparkle', 'info', tr('Görev ver'), tr('Kendi ajanın, kendi hesabın. Patchway anahtar istemez.')],
            ['diff', 'purple', tr('İncele'), tr('Her değişikliği dosya veya bölüm olarak tut ya da geri al.')],
            ['check', 'ok', tr('Doğrula'), tr('Testi önce ve sonra çalıştırıp karşılaştır.')]];
        return <React.Fragment>
            <div className="pw-tour-shade" />
            <div className="pw-tour-welcome" role="dialog" aria-modal="true" aria-label={tr('Patchway’e hoş geldin')}>
                <span className="pw-tour-logo" aria-hidden="true" />
                <h1>{tr('Ajan yazar, sen karar verirsin')}</h1>
                <p>{tr('Patchway ajanının ne değiştirdiğini gösterir; tutarsın, geri alırsın ve testle doğrularsın.')}</p>
                <ul>{cards.map(([icon, tone, title, text]) => <li key={title} data-tone={tone}>
                    <i className={`codicon codicon-${icon}`} aria-hidden="true" /><b>{title}</b><small>{text}</small>
                </li>)}</ul>
                <div>
                    <button className="pw-tour-quiet" onClick={() => this.go(STEPS.length)}>{tr('Şimdilik atla')}</button>
                    <button className="pw-tour-main" onClick={() => this.go(0)}>{tr('1 dakikalık tura başla')}<span className="codicon codicon-arrow-right" aria-hidden="true" /></button>
                </div>
                <p className="pw-tour-keys">
                    <kbd aria-label={tr('Sol ok')}><span className="codicon codicon-chevron-left" aria-hidden="true" /></kbd>
                    <kbd aria-label={tr('Sağ ok')}><span className="codicon codicon-chevron-right" aria-hidden="true" /></kbd>
                    {tr('ile gez')}{' '}<i aria-hidden="true" /> <kbd>{tr('Esc')}</kbd>{' '}{tr('ile kapat')}
                </p>
            </div>
        </React.Fragment>;
    }

    protected renderStep(index: number): React.ReactNode {
        const step = STEPS[index];
        const last = index === STEPS.length - 1;
        return <React.Fragment>
            <div className="pw-tour-spot" />
            <div className="pw-tour-coach" role="dialog" aria-modal="true" aria-label={step.title}>
                <header data-tone={step.tone}>
                    <i className={`codicon codicon-${step.icon}`} aria-hidden="true" />
                    <div><small>{tr('ADIM')}{' '}{index + 1} / {STEPS.length}</small><h2>{step.title}</h2></div>
                </header>
                <p>{step.text}</p>
                <p className="pw-tour-tip"><b>{tr('İpucu')}</b><span>{step.tip}</span></p>
                <footer>
                    <span aria-hidden="true">{STEPS.map((other, i) => <i key={other.target} data-state={i === index ? 'on' : i < index ? 'past' : undefined} />)}</span>
                    <button className="pw-tour-quiet" onClick={() => this.go(STEPS.length)}>{tr('Atla')}</button>
                    {index > 0 && <button className="pw-tour-quiet pw-tour-back" onClick={() => this.go(index - 1)}>
                        <span className="codicon codicon-arrow-left" aria-hidden="true" />{tr('Geri')}
                    </button>}
                    <button className="pw-tour-main" onClick={() => this.go(index + 1)}>
                        {last ? tr('Bitir') : tr('İleri')}<span className={`codicon codicon-${last ? 'check' : 'arrow-right'}`} aria-hidden="true" />
                    </button>
                </footer>
            </div>
        </React.Fragment>;
    }

    protected renderList(): React.ReactNode {
        const done = this.state?.done ?? [];
        return <aside className="pw-tour-list" aria-label={tr('İlk görevin')}>
            <header>
                <b>{done.length === ITEMS.length ? tr('Hazırsın!') : tr('İlk görevin')}</b>
                <span>{done.length} / {ITEMS.length}</span>
                <button className="pw-tour-quiet" title={tr('Listeyi kapat')} aria-label={tr('Listeyi kapat')} onClick={() => this.dismiss()}>
                    <span className="codicon codicon-close" aria-hidden="true" />
                </button>
            </header>
            <div role="progressbar" aria-label={tr('Tamamlanan')} aria-valuemin={0} aria-valuemax={ITEMS.length} aria-valuenow={done.length}>
                <i style={{ width: `${done.length / ITEMS.length * 100}%` }} />
            </div>
            <ul>{ITEMS.map(([item, label]) => <li key={item} data-done={done.includes(item) || undefined}>
                <i className={done.includes(item) ? 'codicon codicon-check' : undefined} aria-hidden="true" /><span>{label}</span>
            </li>)}</ul>
        </aside>;
    }
}
