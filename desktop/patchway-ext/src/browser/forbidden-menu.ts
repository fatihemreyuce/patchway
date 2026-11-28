import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { SelectionService } from '@theia/core/lib/common/selection-service';
import { UriSelection } from '@theia/core/lib/common/selection';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { NAVIGATOR_CONTEXT_MENU } from '@theia/navigator/lib/browser/navigator-contribution';
import { ForbiddenService } from './forbidden-service.js';
import { tr } from '../common/i18n.js';

const ADD: Command = { id: 'patchway.forbidden.add', category: 'Patchway', label: tr('Yasak bölgeye ekle') };
const REMOVE: Command = { id: 'patchway.forbidden.remove', category: 'Patchway', label: tr('Yasak bölgeden çıkar') };

/** Dosya ağacının sağ tık menüsünde yasak bölgeye ekleme ve çıkarma. */
@injectable()
export class ForbiddenMenu implements CommandContribution, MenuContribution {

    @inject(ForbiddenService) protected readonly forbidden: ForbiddenService;
    @inject(SelectionService) protected readonly selection: SelectionService;
    @inject(FileService) protected readonly files: FileService;

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(ADD, {
            execute: async () => this.forbidden.add(await this.rules(this.selected())),
            isEnabled: () => this.selected().some(uri => !this.listed(uri)),
            isVisible: () => this.selected().some(uri => !this.listed(uri)),
        });
        commands.registerCommand(REMOVE, {
            execute: async () => {
                for (const uri of this.selected()) {
                    const rule = this.listed(uri);
                    if (rule) {
                        await this.forbidden.remove(rule);
                    }
                }
            },
            isEnabled: () => this.selected().some(uri => !!this.listed(uri)),
            isVisible: () => this.selected().some(uri => !!this.listed(uri)),
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction([...NAVIGATOR_CONTEXT_MENU, '0_patchway'], { commandId: ADD.id });
        menus.registerMenuAction([...NAVIGATOR_CONTEXT_MENU, '0_patchway'], { commandId: REMOVE.id });
    }

    protected selected(): URI[] {
        return UriSelection.getUris(this.selection.selection).filter(uri => !!this.forbidden.ruleFor(uri, false));
    }

    /** Dosyanın kendi kuralı; üst klasörden gelen kapsam sayılmaz. */
    protected listed(uri: URI): string | undefined {
        const names = [this.forbidden.ruleFor(uri, false), this.forbidden.ruleFor(uri, true)];
        return this.forbidden.rules.find(rule => names.includes(rule));
    }

    protected async rules(uris: URI[]): Promise<string[]> {
        const rules: string[] = [];
        for (const uri of uris) {
            rules.push(this.forbidden.ruleFor(uri, (await this.files.resolve(uri)).isDirectory)!);
        }
        return rules;
    }
}
