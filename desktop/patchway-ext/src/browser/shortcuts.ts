import { ApplicationShell, KeybindingContribution, KeybindingRegistry, WidgetManager } from '@theia/core/lib/browser';
import { AbstractDialog } from '@theia/core/lib/browser/dialogs';
import { CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable } from '@theia/core/shared/inversify';
import { keyLabel, ShortcutId, SHORTCUTS } from '../common/shortcuts.js';
import { AgentPanel } from './agent-panel.js';
import { InlineReview } from './inline-review.js';
import { ManualTask } from './manual-task.js';
import { Panel, RunBar } from './run-bar.js';
import { SendToAgent } from './send-to-agent.js';
import { SettingsView } from './settings-view.js';
import { TeamView } from './team-view.js';
import { TestService } from './test-service.js';
import { tr } from '../common/i18n.js';
import { WaitingService } from './waiting-service.js';

/** Başka katkıların kaydettiği komutlar; burada yalnızca tuş bağlanır. */
const ELSEWHERE: ShortcutId[] = ['patchway.theme.toggle', 'patchway.agent.sendSelection'];

class ShortcutsDialog extends AbstractDialog<undefined> {
    readonly value = undefined;

    constructor() {
        super({ title: tr('Klavye kısayolları') });
        this.addClass('pw-shortcuts');
        for (const group of [...new Set(SHORTCUTS.map(shortcut => shortcut.group))]) {
            const heading = document.createElement('h4');
            heading.textContent = group;
            const list = document.createElement('dl');
            for (const shortcut of SHORTCUTS.filter(candidate => candidate.group === group)) {
                const term = document.createElement('dt');
                term.textContent = shortcut.label;
                const key = document.createElement('dd');
                const cap = document.createElement('kbd');
                cap.textContent = keyLabel(shortcut.key);
                key.appendChild(cap);
                list.append(term, key);
            }
            this.contentNode.append(heading, list);
        }
        this.appendAcceptButton(tr('Kapat'));
    }
}

@injectable()
export class Shortcuts implements CommandContribution, KeybindingContribution, MenuContribution {

    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(WidgetManager) protected readonly widgets: WidgetManager;
    @inject(InlineReview) protected readonly review: InlineReview;
    @inject(SendToAgent) protected readonly sender: SendToAgent;
    @inject(ManualTask) protected readonly task: ManualTask;
    @inject(TestService) protected readonly tests: TestService;
    @inject(SettingsView) protected readonly settings: SettingsView;
    @inject(TeamView) protected readonly team: TeamView;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(WaitingService) protected readonly waiting: WaitingService;

    registerCommands(commands: CommandRegistry): void {
        const actions: Partial<Record<ShortcutId, () => unknown>> = {
            'patchway.review.next': () => this.review.step(1),
            'patchway.review.previous': () => this.review.step(-1),
            'patchway.review.keep': () => this.review.decide('keep'),
            'patchway.review.revert': () => this.review.decide('revert'),
            'patchway.review.note': () => this.review.note(),
            'patchway.agent.new': () => this.agents(panel => panel.choose()),
            'patchway.agent.next': () => this.agents(panel => panel.cycle(1)),
            'patchway.agent.previous': () => this.agents(panel => panel.cycle(-1)),
            'patchway.task.toggle': () => this.task.toggle(),
            'patchway.agent.waiting': () => this.waiting.next(),
            'patchway.panel.files': () => this.panel('files'),
            'patchway.panel.changes': () => this.panel('changes'),
            'patchway.panel.git': () => this.panel('git'),
            'patchway.panel.agent': () => this.panel('agent'),
            'patchway.panel.terminal': () => this.panel('terminal'),
            'patchway.test.run': () => this.test(),
            'patchway.settings.open': () => {
                this.team.close();
                this.settings.toggle();
            },
            'patchway.shortcuts.show': () => new ShortcutsDialog().open(),
        };
        for (const shortcut of SHORTCUTS.filter(candidate => !ELSEWHERE.includes(candidate.id))) {
            commands.registerCommand({ id: shortcut.id, category: 'Patchway', label: shortcut.label }, { execute: actions[shortcut.id]! });
        }
    }

    registerKeybindings(keybindings: KeybindingRegistry): void {
        for (const shortcut of SHORTCUTS) {
            // Alt+A kendi katkısında bağlanır.
            if (shortcut.id !== 'patchway.agent.sendSelection') {
                // Aynı tuşa bağlı hazır bir komut varsa Patchway'inki geçerli olur.
                keybindings.unregisterKeybinding(shortcut.key);
                keybindings.registerKeybinding({ command: shortcut.id, keybinding: shortcut.key, when: 'when' in shortcut ? shortcut.when : undefined });
            }
        }
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(['menubar', '9_help', '0_patchway'], { commandId: 'patchway.shortcuts.show' });
    }

    protected async panel(panel: Panel): Promise<void> {
        await (await this.widgets.getOrCreateWidget<RunBar>(RunBar.ID)).toggle(panel);
    }

    protected async agents(run: (panel: AgentPanel) => void): Promise<void> {
        const panel = this.shell.getWidgets('right').find((widget): widget is AgentPanel => widget instanceof AgentPanel);
        if (panel) {
            await this.shell.revealWidget(AgentPanel.ID);
            run(panel);
        }
    }

    protected async test(): Promise<void> {
        try {
            await (this.tests.command ? this.tests.run() : this.tests.configure());
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    }
}
