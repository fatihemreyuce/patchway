import { CommonMenus, FrontendApplicationContribution, KeybindingRegistry } from '@theia/core/lib/browser';
import { CommandRegistry } from '@theia/core/lib/common/command';
import { MAIN_MENU_BAR, MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { inject, injectable } from '@theia/core/shared/inversify';
import { tr } from '../common/i18n.js';
import { COMMANDS, HIDDEN, SUBMENUS } from '../common/menu-tr.js';

/** Menüleri Türkçeleştirir, simgelerini ekler ve karşılığı olmayan maddeleri kaldırır. */
@injectable()
export class PatchwayMenus implements MenuContribution, FrontendApplicationContribution {

    @inject(CommandRegistry) protected readonly commands: CommandRegistry;
    @inject(MenuModelRegistry) protected readonly menus: MenuModelRegistry;
    @inject(KeybindingRegistry) protected readonly keybindings: KeybindingRegistry;

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(CommonMenus.FILE_SETTINGS_SUBMENU_OPEN, { commandId: 'patchway.settings.open', order: '0' });
        menus.registerMenuAction(CommonMenus.FILE_SETTINGS_SUBMENU_OPEN, { commandId: 'patchway.shortcuts.show', order: '1' });
        menus.registerMenuAction(['menubar', '6_debug', '0_patchway'], { commandId: 'patchway.test.run', order: '0' });
        menus.registerMenuAction(['menubar', '6_debug', '0_patchway'], { commandId: 'task:run', order: '1' });
    }

    onDidInitializeLayout(): void {
        this.apply();
        this.addIcons();
    }

    /** Eklentiler komutlarını sonradan kaydettiği için menü her açılışta yeniden uygulanır. */
    apply(): void {
        HIDDEN.forEach(id => this.menus.unregisterMenuAction(id));
        // Ctrl+, Patchway'in ayar ekranını açar; eski ekranın yanında bu kısayol yazmasın.
        for (const binding of this.keybindings.getKeybindingsForCommand('preferences:open')) {
            this.keybindings.unregisterKeybinding(binding);
        }
        for (const [id, [label]] of Object.entries(COMMANDS)) {
            const command = this.commands.getCommand(id);
            if (command) {
                command.label = tr(label);
            }
        }
        this.translate(this.menus.getMenu(MAIN_MENU_BAR));
    }

    /** Kendi adıyla kaydedilmiş maddeler ve alt menü başlıkları. */
    protected translate(node: any): void {
        for (const child of node?.children ?? []) {
            const own = child.action && COMMANDS[child.action.commandId];
            if (own && child.action.label) {
                child.action.label = tr(own[0]);
            }
            // Birleştirilmiş alt menünün adı asıl düğümdedir.
            const target = child.delegate ?? child;
            const title = typeof target.label === 'string' && SUBMENUS[target.label];
            if (title && !child.action) {
                const label = tr(title);
                try {
                    target.label = label;
                } catch {
                    Object.defineProperty(target, 'label', { value: label, configurable: true });
                }
            }
            this.translate(child);
        }
    }

    /** Simgeler stil olarak eklenir; işaretli maddelerde onay işareti kalır. */
    protected addIcons(): void {
        const probe = document.body.appendChild(document.createElement('i'));
        const rules = Object.entries(COMMANDS).flatMap(([id, [, icon]]) => {
            probe.className = `codicon codicon-${icon}`;
            const glyph = getComputedStyle(probe, '::before').content;
            return glyph && glyph !== 'none'
                ? `.lm-Menu-item[data-command="${id}"]:not(.lm-mod-toggled) > .lm-Menu-itemIcon::before { content: ${glyph}; }` : [];
        });
        for (const icon of ['file', 'edit', 'selection', 'eye', 'compass', 'play', 'terminal', 'question']) {
            probe.className = `codicon codicon-${icon}`;
            document.body.style.setProperty(`--pw-menu-${icon}`, getComputedStyle(probe, '::before').content);
        }
        probe.remove();
        const style = document.createElement('style');
        style.textContent = rules.join('\n');
        document.head.appendChild(style);
    }
}
