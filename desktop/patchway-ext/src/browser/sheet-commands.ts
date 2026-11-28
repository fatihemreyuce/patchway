import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { inject, injectable } from '@theia/core/shared/inversify';
import { tr } from '../common/i18n.js';
import { GuardView } from './guard-view.js';
import { QueueView } from './queue-view.js';
import { RulesView } from './rules-view.js';
import { ShotsView } from './shots-view.js';

const RULES: Command = { id: 'patchway.rules.open', category: 'Patchway', label: tr('Proje kuralları') };
const GUARD: Command = { id: 'patchway.guard.open', category: 'Patchway', label: tr('Komut bekçisi') };
const QUEUE: Command = { id: 'patchway.queue.open', category: 'Patchway', label: tr('Görev kuyruğu') };
const SHOTS: Command = { id: 'patchway.shots.setup', category: 'Patchway', label: tr('Görsel fark sayfaları') };

/** Kendi ekranı olan özelliklerin komutları. */
@injectable()
export class SheetCommands implements CommandContribution, MenuContribution {

    @inject(RulesView) protected readonly rules: RulesView;
    @inject(GuardView) protected readonly guard: GuardView;
    @inject(ShotsView) protected readonly shots: ShotsView;
    @inject(QueueView) protected readonly queue: QueueView;

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(RULES, { execute: () => this.rules.reveal() });
        commands.registerCommand(GUARD, { execute: () => this.guard.reveal() });
        commands.registerCommand(SHOTS, { execute: () => this.shots.reveal() });
        commands.registerCommand(QUEUE, { execute: () => this.queue.reveal() });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: RULES.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: GUARD.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: SHOTS.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: QUEUE.id });
    }
}
