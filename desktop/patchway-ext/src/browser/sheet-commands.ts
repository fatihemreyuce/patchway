import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { inject, injectable } from '@theia/core/shared/inversify';
import { tr } from '../common/i18n.js';
import { GuardView } from './guard-view.js';
import { PromptsView } from './prompts-view.js';
import { ServersView } from './servers-view.js';
import { LayoutMenu } from './layout-menu.js';
import { UpdateView } from './update-view.js';
import { QueueView } from './queue-view.js';
import { RulesView } from './rules-view.js';
import { ShotsView } from './shots-view.js';

const RULES: Command = { id: 'patchway.rules.open', category: 'Patchway', label: tr('Proje kuralları') };
const GUARD: Command = { id: 'patchway.guard.open', category: 'Patchway', label: tr('Komut bekçisi') };
const QUEUE: Command = { id: 'patchway.queue.open', category: 'Patchway', label: tr('Görev kuyruğu') };
const PROMPTS: Command = { id: 'patchway.prompts.open', category: 'Patchway', label: tr('İstem kütüphanesi') };
const SERVERS: Command = { id: 'patchway.servers.open', category: 'Patchway', label: tr('Sunucular') };
const LAYOUT: Command = { id: 'patchway.layouts.open', category: 'Patchway', label: tr('Düzen: yan yana görünüm') };
const UPDATE: Command = { id: 'patchway.update.open', category: 'Patchway', label: tr('Güncellemeleri denetle') };
const SHOTS: Command = { id: 'patchway.shots.setup', category: 'Patchway', label: tr('Görsel fark sayfaları') };

/** Kendi ekranı olan özelliklerin komutları. */
@injectable()
export class SheetCommands implements CommandContribution, MenuContribution {

    @inject(RulesView) protected readonly rules: RulesView;
    @inject(GuardView) protected readonly guard: GuardView;
    @inject(ShotsView) protected readonly shots: ShotsView;
    @inject(QueueView) protected readonly queue: QueueView;
    @inject(PromptsView) protected readonly prompts: PromptsView;
    @inject(ServersView) protected readonly servers: ServersView;
    @inject(LayoutMenu) protected readonly layouts: LayoutMenu;
    @inject(UpdateView) protected readonly updates: UpdateView;

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(PROMPTS, { execute: () => this.prompts.reveal() });
        commands.registerCommand(SERVERS, { execute: () => this.servers.reveal() });
        commands.registerCommand(LAYOUT, { execute: () => this.layouts.reveal() });
        commands.registerCommand(UPDATE, { execute: () => this.updates.reveal() });
        commands.registerCommand(RULES, { execute: () => this.rules.reveal() });
        commands.registerCommand(GUARD, { execute: () => this.guard.reveal() });
        commands.registerCommand(SHOTS, { execute: () => this.shots.reveal() });
        commands.registerCommand(QUEUE, { execute: () => this.queue.reveal() });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: LAYOUT.id });
        menus.registerMenuAction(['menubar', '6_debug', '3_patchway'], { commandId: UPDATE.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: SERVERS.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: PROMPTS.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: RULES.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: GUARD.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: SHOTS.id });
        menus.registerMenuAction(['menubar', '6_debug', '2_patchway'], { commandId: QUEUE.id });
    }
}
