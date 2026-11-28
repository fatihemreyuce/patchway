import { ApplicationShell, BaseWidget, Message, PanelLayout, StorageService, Widget } from '@theia/core/lib/browser';
import { confirm } from './dialogs.js';
import { CommandService } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { TerminalService } from '@theia/terminal/lib/browser/base/terminal-service';
import { TerminalWidget } from '@theia/terminal/lib/browser/base/terminal-widget';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { Activity } from '../common/activity.js';
import { Agent, AGENTS, installedAgents, matchesAgent } from '../common/agents.js';
import { Maintenance } from '../common/protocol.js';
import { ManualTask } from './manual-task.js';
import { CUSTOM_CHANGED, customCommands, saveCustomCommands } from './custom-commands.js';
import { powershell } from './powershell.js';
import { readSettings, SettingsStore } from './settings-store.js';
import { TasksService } from './tasks-service.js';


/** Açık ajan sekmeleri proje bazında bu anahtarda saklanır. */
const TABS = 'patchway.agent.tabs';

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

    @postConstruct()
    protected init(): void {
        this.id = AgentPanel.ID;
        this.title.label = 'Ajan';
        this.title.caption = 'Ajan terminali';
        this.title.iconClass = 'codicon codicon-hubot';
        this.title.closable = false;
        this.addClass('pw-agents');
        const layout = new PanelLayout();
        this.layout = layout;

        this.bar.addClass('pw-agent-bar');
        this.open.className = 'pw-agent-tabs';
        this.open.setAttribute('role', 'tablist');
        const add = this.button('Yeni ajan veya terminal', () => {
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

    /** Sekmelerdeki durum noktasını günceller; bakılmayan bir ajan durunca haber verir. */
    protected watchAgents(now: number): void {
        for (const tab of this.tabs) {
            if (!tab.activity) {
                continue;
            }
            if (tab.activity.finished(now) && readSettings().notifyIdle && !(tab === this.current && this.isVisible && document.hasFocus())) {
                tab.waiting = true;
                this.messages.info(`${tab.name} durdu; senden yanıt bekliyor olabilir.`, 'Göster').then(async action => {
                    if (action && !tab.terminal.isDisposed) {
                        await this.shell.revealWidget(AgentPanel.ID);
                        this.display(tab);
                    }
                });
            }
            const busy = tab.activity.busy(now);
            tab.waiting &&= !busy;
            const state = busy ? 'busy' : tab.waiting ? 'waiting' : '';
            if (tab.button.dataset.state !== state) {
                tab.button.dataset.state = state;
                tab.button.firstElementChild!.setAttribute('title',
                    busy ? `${tab.name}: çalışıyor` : tab.waiting ? `${tab.name}: durdu` : tab.name);
            }
        }
    }

    /** Arama kutusu bir kez kurulur; yazarken yalnızca sonuçlar yeniden çizilir. */
    protected buildChooser(): void {
        const box = this.element('div', 'pw-agent-chooser');
        this.search.type = 'text';
        this.search.className = 'pw-agent-search';
        this.search.placeholder = 'Ajan ara veya komut yaz';
        this.search.spellcheck = false;
        this.search.setAttribute('aria-label', 'Ajan ara veya komut yaz');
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
                    ready.appendChild(this.row(agent.name, `${command} başlat`, this.agentLogo(agent), command,
                        () => this.start(command, agent.name, agent.id)));
                } else {
                    others.push(agent);
                }
            }
            for (const command of this.custom().filter(candidate => candidate.toLowerCase().includes(query.toLowerCase()))) {
                ready.appendChild(this.customRow(command));
            }
        }
        if (!query || 'terminal powershell'.includes(query.toLowerCase())) {
            ready.appendChild(this.row('Terminal', 'Boş PowerShell', this.icon('terminal'), 'powershell', () => this.start()));
        }
        this.results.replaceChildren(ready);
        // Ajanlar kendiliğinden başlatılmaz; geri açmak kullanıcının tıklamasıyla olur.
        if (!query && !this.tabs.length && this.previous.length) {
            const names = this.previous.map(tab => tab.name).join(', ');
            const restore = this.element('ul', 'pw-agent-list pw-agent-previous');
            restore.appendChild(this.row(`Önceki sekmeleri aç: ${names}`, 'Önceki sekmeleri aç', this.icon('history'), 'Enter', () => this.restore()));
            this.results.prepend(restore);
        }

        if (others.length) {
            if (!query) {
                this.results.appendChild(this.disclosure(others));
            }
            if (query || this.expanded) {
                const list = this.element('ul', 'pw-agent-list pw-agent-more');
                list.append(...others.map(agent =>
                    this.row(agent.name, `${agent.name} kur`, this.agentLogo(agent), 'Kur', () => this.install(agent))));
                this.results.appendChild(list);
            }
        }
        if (!query) {
            this.results.appendChild(this.teamRow());
        }
        if (query && !this.results.querySelector('.pw-agent-row')) {
            const list = this.element('ul', 'pw-agent-list');
            list.appendChild(this.row(`“${query}” komutunu çalıştır`, `${query} komutunu çalıştır`, this.icon('play'), 'Enter', () => {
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
        for (const [command, icon, label] of [['patchway.team.duel', 'git-compare', 'Düello'], ['patchway.team.relay', 'organization', 'Ekip'],
            ['patchway.team.score', 'graph', 'Karne']]) {
            const button = this.button(label, () => this.commandService.executeCommand(command));
            button.append(this.icon(icon), label);
            row.appendChild(button);
        }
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
        const button = this.button('Diğer ajanlar', () => {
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
            this.element('span', '', 'Diğer ajanlar'), stack, this.element('small', '', String(others.length)));
        return button;
    }

    protected agentLogo(agent: Agent): HTMLElement {
        return agent.monogram ? this.element('i', 'pw-monogram', agent.name.replace('Factory ', '')[0]) : this.logo(agent.id);
    }

    /** Kurulu olmayan ajan: onayla kurulum komutu yeni terminale yazılır, Enter'a kullanıcı basar. */
    protected async install(agent: Agent): Promise<void> {
        if (!agent.install) {
            this.messages.info(`${agent.name}: ${agent.commands[0]} komutu bulunamadı. Kurduktan sonra listede kendiliğinden görünür.`);
            return;
        }
        const confirmed = await confirm({
            tone: 'info', icon: 'terminal', title: `${agent.name} kurulsun mu?`, lead: 'Komut yeni bir terminale yazılacak; çalıştırmak için Enter’a sen basacaksın.',
            files: [agent.install], ok: 'Terminale yaz', okIcon: 'arrow-right',
        });
        if (confirmed) {
            const terminal = await this.start(undefined, `${agent.name} kurulumu`);
            terminal?.sendText(agent.install);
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
        const item = this.row(name, `${command} başlat`, this.icon('terminal'), command, () => this.start(command, name));
        const remove = this.button(`${command} komutunu listeden kaldır`, () => {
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
            this.tasks.marking ? 'Kopya alınıyor…' : running ? 'Görevi bitir' : 'Görevi başlat');
        this.mark.title = running ? 'Görevi bitirip değişiklikleri incele'
            : 'Ajana görev vermeden önce bas; sonunda değişiklikleri inceleyebilirsin';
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
            const name = title ?? 'PowerShell';
            const terminal = await this.terminals.newTerminal({
                ...powershell(), title: name, cwd: options.cwd ?? root?.resource.toString(),
            });
            await terminal.start();
            const button = document.createElement('div');
            button.className = 'pw-agent-tab';
            const select = this.button(name, () => this.display(tab));
            select.append(logo ? this.logo(logo) : this.icon('terminal'), name);
            select.setAttribute('role', 'tab');
            const close = this.button(`${name} terminalini kapat`, () => {
                terminal.dispose();
                // Yalnızca kullanıcının kapattığı sekme unutulur; uygulama kapanırken liste kalır.
                this.remember();
            });
            close.appendChild(this.icon('close'));
            button.append(select, close);
            const tab: Tab = { command, name, logo, terminal, button, activity: command ? new Activity() : undefined, temporary: options.temporary };
            terminal.onData(() => {
                tab.activity?.typed(Date.now());
                tab.waiting = false;
            });
            terminal.onOutput(() => {
                tab.lastOutput = Date.now();
                tab.activity?.output(Date.now());
            });
            this.tabs.push(tab);
            this.open.appendChild(button);
            terminal.disposed.connect(() => this.remove(tab));
            (this.layout as PanelLayout).addWidget(terminal);
            this.display(tab);
            if (command) {
                this.remember();
                terminal.sendText(`${command}\r`);
            }
            return terminal;
        } catch (error) {
            this.messages.error(`Terminal açılamadı: ${error instanceof Error ? error.message : error}`);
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
            other.terminal.setHidden(!active);
        }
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
        if (this.current === tab && !this.isDisposed) {
            this.display(this.tabs.at(-1));
        }
    }

    /** Gizliyken boyutu ölçülemeyen terminal görünür olunca yeniden yerleşir. */
    protected resize(): void {
        const terminal = this.current?.terminal;
        if (terminal) {
            window.requestAnimationFrame(() => terminal.isDisposed || terminal.update());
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
