import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { inject, injectable } from '@theia/core/shared/inversify';
import { TeamTab, TeamView } from './team-view.js';
import { tr } from '../common/i18n.js';

const COMMANDS: [TeamTab, Command][] = [
    ['duel', { id: 'patchway.team.duel', category: 'Patchway', label: tr('Düello') }],
    ['relay', { id: 'patchway.team.relay', category: 'Patchway', label: tr('Ekip') }],
    ['score', { id: 'patchway.team.score', category: 'Patchway', label: tr('Karne') }],
];

@injectable()
export class TeamCommands implements CommandContribution, MenuContribution {

    @inject(TeamView) protected readonly view: TeamView;

    registerCommands(commands: CommandRegistry): void {
        for (const [tab, command] of COMMANDS) {
            commands.registerCommand(command, { execute: () => this.view.reveal(tab) });
        }
    }

    registerMenus(menus: MenuModelRegistry): void {
        COMMANDS.forEach(([, command], i) => menus.registerMenuAction(['menubar', '6_debug', '1_patchway'], { commandId: command.id, order: String(i) }));
    }
}
