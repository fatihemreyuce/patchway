import { BaseWidget, Message, PanelLayout, Widget } from '@theia/core/lib/browser';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { TerminalService } from '@theia/terminal/lib/browser/base/terminal-service';
import { TerminalWidget } from '@theia/terminal/lib/browser/base/terminal-widget';
import { WorkspaceService } from '@theia/workspace/lib/browser';

/** Ajanlar kendi komutlarıyla ve kendi girişleriyle çalışır; Patchway yalnızca terminal açar. */
const AGENTS = [
    { command: 'claude', name: 'Claude Code', note: 'Değişiklikler incelenip geri alınabilir' },
    { command: 'codex', name: 'Codex', note: 'Yalnızca terminal; inceleme henüz yok' },
    { command: 'agy', name: 'Antigravity', note: 'Yalnızca terminal; inceleme henüz yok' },
];

interface Tab { name: string; terminal: TerminalWidget; button: HTMLElement }

/** Sağ taraftaki tam boy ajan terminali. */
@injectable()
export class AgentPanel extends BaseWidget {

    static readonly ID = 'patchway-agents';

    @inject(TerminalService) protected readonly terminals: TerminalService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(MessageService) protected readonly messages: MessageService;

    protected readonly bar = new Widget();
    protected readonly open = document.createElement('div');
    protected readonly empty = new Widget();
    protected readonly tabs: Tab[] = [];
    protected current: Tab | undefined;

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
        const start = document.createElement('div');
        start.className = 'pw-agent-start';
        for (const agent of AGENTS) {
            const button = this.button(`${agent.command} başlat`, () => this.start(agent.command));
            button.appendChild(this.logo(agent.command));
            start.appendChild(button);
        }
        const shell = this.button('Boş PowerShell', () => this.start());
        shell.appendChild(this.icon('terminal'));
        start.appendChild(shell);
        this.bar.node.append(this.open, start);

        this.empty.addClass('pw-agent-empty');
        this.empty.node.appendChild(this.chooser());
        this.bar.setHidden(true);
        layout.addWidget(this.bar);
        layout.addWidget(this.empty);
    }

    /** Henüz terminal yokken gösterilen ajan listesi. */
    protected chooser(): HTMLElement {
        const box = document.createElement('div');
        box.className = 'pw-agent-chooser';
        const heading = document.createElement('h3');
        heading.textContent = 'Ajan başlat';
        const list = document.createElement('ul');
        for (const agent of AGENTS) {
            const row = this.button(`${agent.command} başlat`, () => this.start(agent.command));
            const text = document.createElement('span');
            const name = document.createElement('b');
            name.textContent = agent.name;
            const note = document.createElement('small');
            note.textContent = agent.note;
            text.append(name, note);
            const command = document.createElement('code');
            command.textContent = agent.command;
            row.append(this.logo(agent.command), text, command);
            const item = document.createElement('li');
            item.appendChild(row);
            list.appendChild(item);
        }
        const shell = this.button('Boş PowerShell', () => this.start());
        shell.className = 'pw-agent-shell';
        shell.append(this.icon('terminal'), 'Boş PowerShell aç');
        const hint = document.createElement('p');
        hint.textContent = 'Giriş, ajanın kendi terminalinde yapılır.';
        box.append(heading, list, shell, hint);
        return box;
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
    async start(agent?: string): Promise<void> {
        try {
            const [root] = await this.workspace.roots;
            const name = agent ?? 'PowerShell';
            const terminal = await this.terminals.newTerminal({
                title: name, useServerTitle: false, shellPath: 'powershell.exe', cwd: root?.resource.toString(),
            });
            await terminal.start();
            const button = document.createElement('div');
            button.className = 'pw-agent-tab';
            const select = this.button(name, () => this.display(tab));
            select.append(agent ? this.logo(agent) : this.icon('terminal'), name);
            select.setAttribute('role', 'tab');
            const close = this.button(`${name} terminalini kapat`, () => terminal.dispose());
            close.appendChild(this.icon('close'));
            button.append(select, close);
            const tab: Tab = { name, terminal, button };
            this.tabs.push(tab);
            this.open.appendChild(button);
            terminal.disposed.connect(() => this.remove(tab));
            (this.layout as PanelLayout).addWidget(terminal);
            this.display(tab);
            if (agent) {
                terminal.sendText(`${agent}\r`);
            }
        } catch (error) {
            this.messages.error(`Terminal açılamadı: ${error instanceof Error ? error.message : error}`);
        }
    }

    protected display(tab: Tab | undefined): void {
        this.current = tab;
        for (const other of this.tabs) {
            const active = other === tab;
            other.button.toggleAttribute('data-active', active);
            other.button.firstElementChild!.setAttribute('aria-selected', String(active));
            other.terminal.setHidden(!active);
        }
        this.empty.setHidden(!!tab);
        this.bar.setHidden(!tab);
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
