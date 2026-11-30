import { ApplicationShell, BaseWidget, Message, PanelLayout, StorageService, Widget } from '@theia/core/lib/browser';
import { confirm } from './dialogs.js';
import { CommandService } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { TerminalService } from '@theia/terminal/lib/browser/base/terminal-service';
import { TerminalWidget } from '@theia/terminal/lib/browser/base/terminal-widget';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { cells, windowStart } from '../common/layouts.js';
import { Activity } from '../common/activity.js';
import { Agent, AGENTS, installedAgents, matchesAgent, installCommand } from '../common/agents.js';
import { PLATFORM } from '../common/platform.js';
import { Maintenance } from '../common/protocol.js';
import { ManualTask } from './manual-task.js';
import { CUSTOM_CHANGED, customCommands, saveCustomCommands } from './custom-commands.js';
import { SHELL_NAME, shellOptions } from './shell.js';
import { readSettings, SettingsStore } from './settings-store.js';
import { TasksService } from './tasks-service.js';
import { tr } from '../common/i18n.js';
import { STALE } from '../common/waiting.js';
import { WaitingEntry, WaitingService } from './waiting-service.js';


/** Açık ajan sekmeleri proje bazında bu anahtarda saklanır. */
const TABS = 'patchway.agent.tabs';
const SPLIT = 'patchway.agents.split';

/** Hazır bir istekle başlatılacak ajan; komutsuz olan boş terminaldir. */
export interface Target { command?: string; name: string; logo?: string }
export interface StartOptions {
    /** Proje kökü yerine kullanılacak klasör. */
    cwd?: string;
    /** Yeniden açılışta geri getirilmez. */
    temporary?: boolean;
}

/** Uygulama kapanıp açıldığında yeniden başlatılabilecek sekme. */
interface Remembered { command: string; name: string; logo?: string }

interface Tab {
    /** Ajan sekmesinde çalıştırılan komut. */
    command?: string;
    name: string;
    logo?: string;
    terminal: TerminalWidget;
    button: HTMLElement;
    /** Yalnızca ajan sekmelerinde: çalışıyor mu, durdu mu. */
    activity?: Activity;
    /** Kullanıcı bakmıyorken durdu. */
    waiting?: boolean;
    lastOutput?: number;
    lastInput?: number;
    /** Bakılmazken durduğu an. */
    stoppedAt?: number;
    temporary?: boolean;
}

/** Sağ taraftaki tam boy ajan terminali. */
@injectable()
export class AgentPanel extends BaseWidget {

    static readonly ID = 'patchway-agents';

    @inject(TerminalService) protected readonly terminals: TerminalService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(ManualTask) protected readonly manual: ManualTask;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(StorageService) protected readonly storage: StorageService;
    @inject(SettingsStore) protected readonly settings: SettingsStore;
    @inject(CommandService) protected readonly commandService: CommandService;
    @inject(WaitingService) protected readonly waitingList: WaitingService;

    protected readonly bar = new Widget();
    protected readonly open = document.createElement('div');
    protected readonly empty = new Widget();
    protected readonly mark = document.createElement('button');
    protected readonly tabs: Tab[] = [];
    protected current: Tab | undefined;
    /** Önceki oturumdan kalan, henüz açılmamış sekmeler. */
    protected previous: Remembered[] = [];
    /** Kurulu ajanların çalıştırılacak komutları; taranana kadar tanımsızdır. */
    protected installed: Record<string, string> | undefined;
    protected readonly search = document.createElement('input');
    protected readonly results = document.createElement('div');
    /** Kurulu olmayan ajanların listesi açık. */
    protected expanded = false;
    /** Enter basılıyken hedeflenen satır. */
    protected pressed: HTMLButtonElement | undefined;

    /** Aynı anda görünen sekme sayısı. */
    protected split: 1 | 2 | 4 = 1;
    /** Bölmeliyken tek başına büyütülen sekme. */
    protected zoomed: Tab | undefined;
    /** Görünen sekmelerin ilki. */
    protected first = 0;
    /** İki bölme alt altayken üsttekinin payı (yüzde). */
    protected ratio = 50;
    protected readonly panes = new Map<Tab, Widget>();
    protected readonly gutter = new Widget();

    @postConstruct()
    protected init(): void {
        this.id = AgentPanel.ID;
        this.title.label = tr('Ajan');
        this.title.caption = tr('Ajan terminali');
        this.title.iconClass = 'codicon codicon-hubot';
        this.title.closable = false;
        this.addClass('pw-agents');
        const layout = new PanelLayout();
        this.layout = layout;

        this.bar.addClass('pw-agent-bar');
        this.open.className = 'pw-agent-tabs';
        this.open.setAttribute('role', 'tablist');
        const add = this.button(tr('Yeni ajan veya terminal'), () => {
            this.display(undefined);
            this.scan();
        });
        add.className = 'pw-agent-add';
        add.appendChild(this.icon('add'));
        this.mark.type = 'button';
        this.mark.className = 'pw-agent-mark';
        this.mark.addEventListener('click', this.manual.toggle);
        this.bar.node.append(this.open, this.mark, add);
        this.toDispose.push(this.tasks.onDidChange(() => this.updateMark()));

        this.empty.addClass('pw-agent-empty');
        this.bar.setHidden(true);
        layout.addWidget(this.bar);
        layout.addWidget(this.empty);
        this.buildChooser();
        this.manual.currentAgent = () => this.current?.command ? this.current.name : undefined;
        this.buildGutter();
        layout.addWidget(this.gutter);
        this.storage.getData<number>(SPLIT, 1).then(saved => {
            if (!this.isDisposed && (saved === 2 || saved === 4)) {
                this.setSplit(saved);
            }
        });
        this.scan();
        this.storage.getData<Remembered[]>(TABS, []).then(saved => {
            this.previous = Array.isArray(saved) ? saved.filter(tab => typeof tab?.command === 'string') : [];
            if (!this.isDisposed) {
                this.draw();
            }
        });
        // Ayar ekranındaki gizleme ve özel komut değişiklikleri hemen görünür.
        const redraw = () => this.draw();
        window.addEventListener(CUSTOM_CHANGED, redraw);
        this.toDispose.push({ dispose: () => window.removeEventListener(CUSTOM_CHANGED, redraw) });
        this.toDispose.push(this.settings.onDidChange(redraw));
        // Yeni kurulan ajan, pencereye dönülünce listede görünür.
        const rescan = () => this.scan();
        window.addEventListener('focus', rescan);
        this.toDispose.push({ dispose: () => window.removeEventListener('focus', rescan) });
        const timer = window.setInterval(() => this.watchAgents(Date.now()), 1000);
        this.toDispose.push({ dispose: () => window.clearInterval(timer) });
    }

    /** Ajan listesini açıp arama kutusuna odaklanır. */
    choose(): void {
        this.display(undefined);
        this.scan();
        this.search.focus();
    }

    /** Açık sekmeler arasında döner. */
    cycle(step: 1 | -1): void {
        if (this.tabs.length) {
            const index = this.current ? this.tabs.indexOf(this.current) : step === 1 ? -1 : 0;
            this.display(this.tabs[(index + step + this.tabs.length) % this.tabs.length]);
        }
    }

    get tabCount(): number {
        return this.tabs.length;
    }

    /** Bölme sayısını değiştirir; sekme sayısı azsa yalnızca olanlar görünür. */
    setSplit(split: 1 | 2 | 4): void {
        this.split = split;
        this.zoomed = undefined;
        this.storage.setData(SPLIT, split);
        this.arrange();
        this.resize();
    }

    /** Görünecek sekmeleri seçip ızgaraya yerleştirir. */
    protected arrange(): void {
        const current = this.current ? this.tabs.indexOf(this.current) : -1;
        this.first = windowStart(this.tabs.length, this.split, current, this.first);
        const zoom = this.zoomed && this.tabs.includes(this.zoomed) ? this.zoomed : undefined;
        const shown = !this.current ? [] : zoom ? [zoom] : this.tabs.slice(this.first, this.first + this.split);
        const grid = this.split > 1 && !zoom && shown.length > 1;
        const place = cells(shown.length);
        const rows = (place.at(-1)?.row ?? 0) + 1;
        const stacked = grid && shown.length === 2;
        this.node.toggleAttribute('data-split', grid);
        this.node.style.gridTemplateColumns = grid && shown.length > 2 ? 'minmax(0, 1fr) minmax(0, 1fr)' : grid ? 'minmax(0, 1fr)' : '';
        this.node.style.gridTemplateRows = !grid ? ''
            : stacked ? `auto auto minmax(0, ${this.ratio}fr) 8px auto minmax(0, ${100 - this.ratio}fr)`
                : `auto ${'auto minmax(0, 1fr) '.repeat(rows)}`;
        this.gutter.setHidden(!stacked);
        this.gutter.node.style.gridRow = '4';
        this.gutter.node.setAttribute('aria-valuenow', String(this.ratio));
        for (const tab of this.tabs) {
            const index = shown.indexOf(tab);
            const visible = index >= 0;
            const pane = this.panes.get(tab)!;
            tab.terminal.setHidden(!visible);
            // Büyütülmüş sekmenin başlığı küçültme düğmesi için kalır.
            pane.setHidden(!visible || !(grid || zoom));
            for (const node of [pane.node, tab.terminal.node]) {
                node.toggleAttribute('data-active', grid && tab === this.current);
                node.style.gridColumn = grid && visible ? String(place[index].column) : '';
            }
            if (grid && visible) {
                const row = 2 + place[index].row * (stacked ? 3 : 2);
                pane.node.style.gridRow = String(row);
                tab.terminal.node.style.gridRow = String(row + 1);
            } else {
                pane.node.style.gridRow = tab.terminal.node.style.gridRow = '';
            }
            const zoomButton = pane.node.querySelector<HTMLButtonElement>('.pw-agent-zoom')!;
            const label = zoom ? tr('Küçült') : tr('Büyüt');
            zoomButton.title = label;
            zoomButton.setAttribute('aria-label', label);
            zoomButton.firstElementChild!.className = `codicon codicon-${zoom ? 'screen-normal' : 'screen-full'}`;
        }
    }

    /** Bölmenin başlığı: ajan, durumu ve büyütme düğmesi. */
    protected buildPane(tab: Tab): Widget {
        const pane = new Widget();
        pane.addClass('pw-agent-pane');
        const zoom = this.button(tr('Büyüt'), () => {
            this.zoomed = this.zoomed === tab ? undefined : tab;
            this.display(tab);
        });
        zoom.className = 'pw-agent-zoom';
        zoom.appendChild(this.icon('screen-full'));
        pane.node.append(tab.logo ? this.logo(tab.logo) : this.icon('terminal'), this.element('b', '', tab.name), this.element('small', ''), zoom);
        pane.node.addEventListener('mousedown', event => {
            if (!(event.target as HTMLElement).closest('button')) {
                event.preventDefault();
                this.display(tab);
            }
        });
        // Terminalin içine tıklanınca o sekme seçili olur.
        tab.terminal.node.addEventListener('focusin', () => this.current !== tab && this.display(tab));
        return pane;
    }

    protected buildGutter(): void {
        const node = this.gutter.node;
        this.gutter.addClass('pw-agent-gutter');
        node.tabIndex = 0;
        node.setAttribute('role', 'separator');
        node.setAttribute('aria-orientation', 'horizontal');
        node.setAttribute('aria-label', tr('Yüksekliği ayarla'));
        this.gutter.setHidden(true);
        const set = (value: number) => {
            this.ratio = Math.round(Math.min(80, Math.max(20, value)));
            this.arrange();
            this.resize();
        };
        node.addEventListener('keydown', event => {
            const step = event.key === 'ArrowUp' ? -5 : event.key === 'ArrowDown' ? 5 : 0;
            if (step) {
                event.preventDefault();
                set(this.ratio + step);
            }
        });
        node.addEventListener('pointerdown', event => {
            event.preventDefault();
            node.setPointerCapture(event.pointerId);
            const top = this.bar.node.getBoundingClientRect().bottom;
            const height = this.node.getBoundingClientRect().bottom - top;
            const move = (at: PointerEvent) => set((at.clientY - top) / height * 100);
            const up = () => {
                node.removeEventListener('pointermove', move);
                node.removeEventListener('pointerup', up);
            };
            node.addEventListener('pointermove', move);
            node.addEventListener('pointerup', up);
        });
    }

    get hasTerminal(): boolean {
        return !!this.current || this.tabs.length > 0;
    }

    /** Açık sekmeye, yoksa son açılana metin yazar. */
    send(text: string): void {
        const tab = this.current ?? this.tabs.at(-1);
        if (tab) {
            this.display(tab);
            tab.terminal.sendText(text);
        }
    }

    /** Metni o ajanın açık sekmesine yazar; sekmesi yoksa ajanı başlatır. Enter'a basılmaz. */
    async deliver(target: Target, text: string): Promise<void> {
        const same = (tab: Tab) => tab.command === target.command;
        const tab = this.current && same(this.current) ? this.current : this.tabs.filter(same).at(-1);
        if (tab) {
            this.display(tab);
            tab.terminal.sendText(text);
        } else {
            await this.hand(target, text);
        }
    }

    /** Sekmelerdeki durum noktasını günceller; bakılmayan bir ajan durunca haber verir. */
    protected watchAgents(now: number): void {
        for (const tab of this.tabs) {
            if (!tab.activity) {
                continue;
            }
            const unseen = tab.activity.finished(now) && !(tab === this.current && this.isVisible && document.hasFocus());
            if (unseen) {
                tab.waiting = true;
                tab.stoppedAt = now;
            }
            if (unseen && readSettings().notifyIdle) {
                this.messages.info(tr('{0} durdu; senden yanıt bekliyor olabilir.', tab.name), tr('Göster')).then(async action => {
                    if (action && !tab.terminal.isDisposed) {
                        await this.shell.revealWidget(AgentPanel.ID);
                        this.display(tab);
                    }
                });
            }
            const busy = tab.activity.busy(now);
            tab.waiting &&= !busy;
            const state = this.asking.has(tab) ? 'waiting' : busy ? 'busy' : tab.waiting ? 'waiting' : '';
            const pane = this.panes.get(tab)!.node;
            const status = pane.querySelector('small')!;
            const text = state === 'busy' ? tr('Çalışıyor') : state === 'waiting' ? tr('Seni bekliyor') : '';
            if (status.textContent !== text) {
                status.textContent = text;
            }
            pane.dataset.state = state;
            tab.terminal.node.dataset.state = state;
            if (tab.button.dataset.state !== state) {
                tab.button.dataset.state = state;
                tab.button.firstElementChild!.setAttribute('title',
                    busy ? tr('{0}: çalışıyor', tab.name) : tab.waiting ? tr('{0}: durdu', tab.name) : tab.name);
            }
        }
        this.collectWaiting(now);
    }

    /** Onay veya cevap bekleyen sekmeler. */
    protected readonly asking = new Set<Tab>();

    /**
     * Claude Code'un bildirimleri kesindir ama hangi sekmeden geldiği bilinmez; claude sekmelerinden
     * susmuş olanına bağlanır. Hook'u olmayan ajanlarda yalnızca terminalin sustuğu görülür.
     */
    protected collectWaiting(now: number): void {
        const state = this.tasks.state;
        const exact = state.kind === 'connected' && state.claude && !state.outdated;
        const claude = this.tabs.filter(tab => tab.logo === 'claude').sort((a, b) => (a.lastOutput ?? 0) - (b.lastOutput ?? 0));
        const entries: WaitingEntry[] = [];
        this.asking.clear();
        const taken = new Set<Tab>();
        for (const item of state.kind === 'connected' && exact ? state.waiting : []) {
            const tab = claude.find(candidate => !taken.has(candidate));
            // Bildirimden sonra o sekmeye yazıldıysa cevap verilmiştir.
            if (now - item.since >= STALE || (tab && (tab.lastInput ?? 0) > item.since)) {
                continue;
            }
            if (tab) {
                taken.add(tab);
                this.asking.add(tab);
            }
            entries.push({
                key: item.sessionId, kind: item.kind, name: tab?.name ?? 'Claude Code', logo: 'claude',
                detail: item.detail, since: item.since, go: () => this.visit(tab),
            });
        }
        this.tabs.forEach((tab, index) => {
            if (tab.waiting && tab.activity && !taken.has(tab) && !(exact && tab.logo === 'claude')) {
                entries.push({
                    key: `tab:${tab.terminal.id}:${index}`, kind: 'maybe', name: tab.name, logo: tab.logo,
                    detail: tr('Terminal sustu'), since: tab.stoppedAt ?? now, go: () => this.visit(tab),
                });
            }
        });
        this.waitingList.set(entries);
    }

    protected async visit(tab: Tab | undefined): Promise<void> {
        await this.shell.revealWidget(AgentPanel.ID);
        if (tab && !tab.terminal.isDisposed) {
            this.display(tab);
            tab.terminal.node.querySelector<HTMLElement>('textarea')?.focus();
        }
    }

    /** Arama kutusu bir kez kurulur; yazarken yalnızca sonuçlar yeniden çizilir. */
    protected buildChooser(): void {
        const box = this.element('div', 'pw-agent-chooser');
        this.search.type = 'text';
        this.search.className = 'pw-agent-search';
        this.search.placeholder = tr('Ajan ara veya komut yaz');
        this.search.spellcheck = false;
        this.search.setAttribute('aria-label', tr('Ajan ara veya komut yaz'));
        this.search.addEventListener('input', () => this.draw());
        this.results.className = 'pw-agent-results';
        box.addEventListener('keydown', event => this.navigate(event));
        box.addEventListener('keyup', event => this.release(event));
        box.append(this.search, this.results);
        this.empty.node.appendChild(box);
        this.draw();
    }

    /** Enter'ın hedefi: arama kutusunda ilk sonuç, bir satırdaysa o satır. */
    protected enterTarget(event: KeyboardEvent): HTMLButtonElement | undefined {
        const row = event.target === this.search
            ? this.results.querySelector<HTMLButtonElement>('.pw-agent-row')
            : (event.target as HTMLElement).closest<HTMLButtonElement>('.pw-agent-row');
        return row ?? undefined;
    }

    /**
     * Satır tuş bırakılınca çalışır. Basılınca çalışsaydı açılan onay penceresi aynı tuşun
     * bırakılışını kendi onayı sayardı.
     */
    protected release(event: KeyboardEvent): void {
        if (event.key === 'Enter' && this.pressed && this.pressed === this.enterTarget(event)) {
            this.pressed.click();
        }
        this.pressed = undefined;
    }

    /** Oklar satırlar arasında gezer; Esc aramayı temizler. */
    protected navigate(event: KeyboardEvent): void {
        const rows = [...this.results.querySelectorAll<HTMLButtonElement>('.pw-agent-row')];
        const index = rows.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = index + (event.key === 'ArrowDown' ? 1 : -1);
            (next < 0 ? this.search : rows[Math.min(next, rows.length - 1)])?.focus();
        } else if (event.key === 'Enter' && this.enterTarget(event)) {
            event.preventDefault();
            this.pressed = event.repeat ? undefined : this.enterTarget(event);
        } else if (event.key === 'Escape' && this.search.value) {
            event.stopPropagation();
            this.search.value = '';
            this.draw();
            this.search.focus();
        }
    }

    /** PATH yeniden taranır; yeni kurulan ajan uygulama kapatılmadan görünür. */
    protected async scan(): Promise<void> {
        try {
            this.installed = installedAgents(await this.maintenance.commands(AGENTS.flatMap(agent => agent.commands)));
        } catch (error) {
            console.error('Ajanlar taranamadı', error);
            this.installed = {};
        }
        if (!this.isDisposed) {
            this.draw();
        }
    }

    /** Aramasızken kurulu olanlar ve terminal görünür; diğerleri katlıdır. Arama hepsini tarar. */
    protected draw(): void {
        const query = this.search.value.trim();
        this.results.setAttribute('aria-busy', String(!this.installed));
        const ready = this.element('ul', 'pw-agent-list');
        const others: Agent[] = [];
        if (this.installed) {
            // Gizlenen ajan yalnızca aranınca çıkar.
            const hidden = query ? [] : readSettings().hiddenAgents;
            for (const agent of AGENTS.filter(candidate => matchesAgent(candidate, query) && !hidden.includes(candidate.id))) {
                const command = this.installed[agent.id];
                if (command) {
                    ready.appendChild(this.row(agent.name, tr('{0} başlat', command), this.agentLogo(agent), command,
                        () => this.start(command, agent.name, agent.id)));
                } else {
                    others.push(agent);
                }
            }
            for (const command of this.custom().filter(candidate => candidate.toLowerCase().includes(query.toLowerCase()))) {
                ready.appendChild(this.customRow(command));
            }
        }
        if (!query || `terminal ${SHELL_NAME}`.toLowerCase().includes(query.toLowerCase())) {
            ready.appendChild(this.row(tr('Terminal'), PLATFORM === 'windows' ? tr('Boş PowerShell') : tr('Boş kabuk'), this.icon('terminal'),
                PLATFORM === 'windows' ? 'powershell' : 'shell', () => this.start()));
        }
        this.results.replaceChildren(ready);
        // Ajanlar kendiliğinden başlatılmaz; geri açmak kullanıcının tıklamasıyla olur.
        if (!query && !this.tabs.length && this.previous.length) {
            const names = this.previous.map(tab => tab.name).join(', ');
            const restore = this.element('ul', 'pw-agent-list pw-agent-previous');
            restore.appendChild(this.row(tr('Önceki sekmeleri aç: {0}', names), tr('Önceki sekmeleri aç'), this.icon('history'), 'Enter', () => this.restore()));
            this.results.prepend(restore);
        }

        if (others.length) {
            if (!query) {
                this.results.appendChild(this.disclosure(others));
            }
            if (query || this.expanded) {
                const list = this.element('ul', 'pw-agent-list pw-agent-more');
                list.append(...others.map(agent =>
                    this.row(agent.name, tr('{0} kur', agent.name), this.agentLogo(agent), tr('Kur'), () => this.install(agent))));
                this.results.appendChild(list);
            }
        }
        if (!query) {
            this.results.appendChild(this.teamRow());
        }
        if (query && !this.results.querySelector('.pw-agent-row')) {
            const list = this.element('ul', 'pw-agent-list');
            list.appendChild(this.row(tr('“{0}” komutunu çalıştır', query), tr('{0} komutunu çalıştır', query), this.icon('play'), 'Enter', () => {
                this.search.value = '';
                this.saveCustom([...new Set([...this.custom(), query])]);
                this.start(query, query.split(' ')[0]);
            }));
            this.results.appendChild(list);
        }
    }

    /** Birden çok ajanla çalışma ekranlarına geçiş. */
    protected teamRow(): HTMLElement {
        const row = this.element('div', 'pw-agent-team');
        for (const [command, icon, label] of [['patchway.team.duel', 'git-compare', tr('Düello')], ['patchway.team.relay', 'organization', tr('Ekip')],
            ['patchway.team.score', 'graph', tr('Karne')], ['patchway.queue.open', 'list-ordered', tr('Kuyruk')]]) {
            const button = this.button(label, () => this.commandService.executeCommand(command));
            button.append(this.icon(icon), label);
            row.appendChild(button);
        }
        const rules = this.button(tr('Proje kuralları'), () => this.commandService.executeCommand('patchway.rules.open'));
        rules.className = 'pw-agent-wide';
        rules.append(this.icon('law'), tr('Proje kuralları'));
        row.appendChild(rules);
        return row;
    }

    /** Ajanı başlatır, açılışı durulunca isteği Enter'a basmadan terminaline yazar. */
    async hand(target: Target, text: string, options?: StartOptions): Promise<TerminalWidget | undefined> {
        const terminal = await this.start(target.command, target.name, target.logo, options);
        const tab = this.tabs.find(candidate => candidate.terminal === terminal);
        if (!terminal || !tab) {
            return undefined;
        }
        const begun = Date.now();
        await new Promise<void>(done => {
            const timer = window.setInterval(() => {
                const now = Date.now();
                const waited = now - begun;
                const quiet = tab.lastOutput ? now - tab.lastOutput > 2500 : waited > 6000;
                if (terminal.isDisposed || (waited > 3000 && quiet) || waited > 25000) {
                    window.clearInterval(timer);
                    done();
                }
            }, 250);
        });
        if (!terminal.isDisposed) {
            this.display(tab);
            terminal.sendText(text);
        }
        return terminal;
    }

    /**
     * Kuyruk görevi: aynı ajanın açık sekmesi varsa oraya, yoksa yeni sekmeye yazar.
     * @param submit Enter'a da basılır; yalnızca kullanıcı bunu açtıysa
     */
    async queued(target: Target, text: string, submit: boolean): Promise<boolean> {
        const open = this.tabs.find(tab => tab.command === target.command && !tab.temporary);
        if (open) {
            this.display(open);
            open.terminal.sendText(text);
        }
        const terminal = open?.terminal ?? await this.hand(target, text);
        if (terminal && submit) {
            // Ajan uzun yapıştırmayı işlerken gelen Enter satıra karışmasın.
            await new Promise(done => window.setTimeout(done, 600));
            if (!terminal.isDisposed) {
                terminal.sendText('\r');
            }
        }
        return !!terminal && !terminal.isDisposed;
    }

    protected async restore(): Promise<void> {
        const previous = this.previous;
        this.previous = [];
        for (const tab of previous) {
            await this.start(tab.command, tab.name, tab.logo);
        }
    }

    protected remember(): void {
        this.previous = [];
        this.storage.setData(TABS, this.tabs.flatMap(tab => tab.command && !tab.temporary ? [{ command: tab.command, name: tab.name, logo: tab.logo }] : []));
    }

    /** "Diğer ajanlar" satırı: birkaç logo ve kalan sayı. */
    protected disclosure(others: Agent[]): HTMLElement {
        const button = this.button(tr('Diğer ajanlar'), () => {
            this.expanded = !this.expanded;
            this.draw();
            this.results.querySelector<HTMLElement>('.pw-agent-toggle')?.focus();
        });
        button.className = 'pw-agent-toggle';
        button.setAttribute('aria-expanded', String(this.expanded));
        const stack = this.element('span', 'pw-agent-stack');
        if (!this.expanded) {
            stack.append(...others.slice(0, 5).map(agent => this.agentLogo(agent)));
        }
        button.append(this.icon(this.expanded ? 'chevron-down' : 'chevron-right'),
            this.element('span', '', tr('Diğer ajanlar')), stack, this.element('small', '', String(others.length)));
        return button;
    }

    protected agentLogo(agent: Agent): HTMLElement {
        return agent.monogram ? this.element('i', 'pw-monogram', agent.name.replace('Factory ', '')[0]) : this.logo(agent.id);
    }

    /** Kurulu olmayan ajan: onayla kurulum komutu yeni terminale yazılır, Enter'a kullanıcı basar. */
    protected async install(agent: Agent): Promise<void> {
        const command = installCommand(agent);
        if (!command) {
            this.messages.info(tr('{0}: {1} komutu bulunamadı. Kurduktan sonra listede kendiliğinden görünür.', agent.name, agent.commands[0]));
            return;
        }
        const confirmed = await confirm({
            tone: 'info', icon: 'terminal', title: tr('{0} kurulsun mu?', agent.name), lead: tr('Komut yeni bir terminale yazılacak; çalıştırmak için Enter’a sen basacaksın.'),
            files: [command], ok: tr('Terminale yaz'), okIcon: 'arrow-right',
        });
        if (confirmed) {
            const terminal = await this.start(undefined, tr('{0} kurulumu', agent.name));
            terminal?.sendText(command);
        }
    }

    protected row(name: string, label: string, logo: HTMLElement, hint: string, run: () => void): HTMLElement {
        const button = this.button(label, run);
        button.className = 'pw-agent-row';
        button.append(logo, this.element('span', '', name), this.element('code', '', hint));
        const item = this.element('li', '');
        item.appendChild(button);
        return item;
    }

    protected customRow(command: string): HTMLElement {
        const name = command.split(' ')[0];
        const item = this.row(name, tr('{0} başlat', command), this.icon('terminal'), command, () => this.start(command, name));
        const remove = this.button(tr('{0} komutunu listeden kaldır', command), () => {
            this.saveCustom(this.custom().filter(other => other !== command));
        });
        remove.className = 'pw-agent-remove';
        remove.appendChild(this.icon('close'));
        item.appendChild(remove);
        return item;
    }

    /** Açık sekme kendi görevini bildiriyorsa elle başlatma düğmesi gösterilmez. */
    protected updateMark(): void {
        const running = !!this.tasks.manualTask;
        const claude = this.tasks.state.kind === 'connected' && this.tasks.state.claude;
        this.mark.hidden = !running && claude && this.current?.logo === 'claude';
        this.mark.disabled = this.tasks.marking;
        this.mark.toggleAttribute('data-running', running);
        this.mark.replaceChildren(this.icon(running ? 'debug-stop' : 'record'),
            this.tasks.marking ? tr('Kopya alınıyor…') : running ? tr('Görevi bitir') : tr('Görevi başlat'));
        this.mark.title = running ? tr('Görevi bitirip değişiklikleri incele')
            : tr('Ajana görev vermeden önce bas; sonunda değişiklikleri inceleyebilirsin');
    }

    protected custom(): string[] {
        return customCommands();
    }

    protected saveCustom(commands: string[]): void {
        saveCustomCommands(commands);
    }

    protected element(tag: string, className: string, text?: string): HTMLElement {
        const element = document.createElement(tag);
        element.className = className;
        if (text) {
            element.textContent = text;
        }
        return element;
    }

    protected button(label: string, run: () => void): HTMLButtonElement {
        const element = document.createElement('button');
        element.type = 'button';
        element.title = label;
        element.setAttribute('aria-label', label);
        element.addEventListener('click', run);
        return element;
    }

    protected logo(command: string): HTMLElement {
        const element = document.createElement('i');
        element.className = `pw-logo pw-logo-${command}`;
        element.setAttribute('aria-hidden', 'true');
        return element;
    }

    protected icon(name: string): HTMLElement {
        const element = document.createElement('i');
        element.className = `codicon codicon-${name}`;
        element.setAttribute('aria-hidden', 'true');
        return element;
    }

    /** Yeni bir PowerShell sekmesi açar; ajan adı verilirse komutunu da çalıştırır. */
    async start(command?: string, title?: string, logo?: string, options: StartOptions = {}): Promise<TerminalWidget | undefined> {
        try {
            const [root] = await this.workspace.roots;
            const name = title ?? SHELL_NAME;
            const terminal = await this.terminals.newTerminal({
                ...shellOptions(), title: name, cwd: options.cwd ?? root?.resource.toString(),
            });
            await terminal.start();
            const button = document.createElement('div');
            button.className = 'pw-agent-tab';
            const select = this.button(name, () => this.display(tab));
            select.append(logo ? this.logo(logo) : this.icon('terminal'), name);
            select.setAttribute('role', 'tab');
            const close = this.button(tr('{0} terminalini kapat', name), () => {
                terminal.dispose();
                // Yalnızca kullanıcının kapattığı sekme unutulur; uygulama kapanırken liste kalır.
                this.remember();
            });
            close.appendChild(this.icon('close'));
            button.append(select, close);
            const tab: Tab = { command, name, logo, terminal, button, activity: command ? new Activity() : undefined, temporary: options.temporary };
            terminal.onData(() => {
                tab.activity?.typed(Date.now());
                tab.lastInput = Date.now();
                tab.waiting = false;
            });
            terminal.onOutput(() => {
                tab.lastOutput = Date.now();
                tab.activity?.output(Date.now());
            });
            this.tabs.push(tab);
            this.open.appendChild(button);
            terminal.disposed.connect(() => this.remove(tab));
            const pane = this.buildPane(tab);
            this.panes.set(tab, pane);
            (this.layout as PanelLayout).addWidget(pane);
            (this.layout as PanelLayout).addWidget(terminal);
            this.display(tab);
            if (command) {
                this.remember();
                terminal.sendText(`${command}\r`);
            }
            return terminal;
        } catch (error) {
            this.messages.error(tr('Terminal açılamadı: {0}', error instanceof Error ? error.message : error));
            return undefined;
        }
    }

    protected display(tab: Tab | undefined): void {
        this.current = tab;
        if (tab) {
            tab.waiting = false;
        }
        for (const other of this.tabs) {
            const active = other === tab;
            other.button.toggleAttribute('data-active', active);
            other.button.firstElementChild!.setAttribute('aria-selected', String(active));
        }
        // Büyütme yalnızca o sekme seçiliyken sürer.
        if (this.zoomed && this.zoomed !== tab) {
            this.zoomed = undefined;
        }
        this.arrange();
        this.updateMark();
        if (!tab) {
            this.draw();
        }
        this.empty.setHidden(!!tab);
        this.bar.setHidden(!this.tabs.length);
        if (tab) {
            this.resize();
            tab.terminal.activate();
        }
    }

    protected remove(tab: Tab): void {
        this.tabs.splice(this.tabs.indexOf(tab), 1);
        tab.button.remove();
        this.panes.get(tab)?.dispose();
        this.panes.delete(tab);
        // Seçili olmayan bir bölme kapandıysa kalanlar yeniden dizilir.
        if (this.current !== tab && !this.isDisposed) {
            this.arrange();
            this.resize();
        }
        if (this.current === tab && !this.isDisposed) {
            this.display(this.tabs.at(-1));
        }
    }

    /** Gizliyken boyutu ölçülemeyen terminal görünür olunca yeniden yerleşir. */
    protected resize(): void {
        const visible = this.tabs.filter(tab => !tab.terminal.isHidden).map(tab => tab.terminal);
        if (visible.length) {
            window.requestAnimationFrame(() => visible.forEach(terminal => terminal.isDisposed || terminal.update()));
        }
    }

    protected override onResize(message: Widget.ResizeMessage): void {
        super.onResize(message);
        this.resize();
    }

    protected override onAfterShow(message: Message): void {
        super.onAfterShow(message);
        this.resize();
    }

    protected override onActivateRequest(message: Message): void {
        super.onActivateRequest(message);
        if (this.current) {
            this.current.terminal.activate();
        } else {
            this.empty.node.querySelector('button')?.focus();
        }
    }
}
