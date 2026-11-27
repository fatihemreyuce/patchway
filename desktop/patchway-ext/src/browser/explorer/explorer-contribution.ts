import { FrontendApplication, FrontendApplicationContribution, KeybindingContribution, KeybindingRegistry, open, OpenerService, ViewContainer, WidgetManager } from '@theia/core/lib/browser';
import { TabBarToolbarContribution, TabBarToolbarRegistry } from '@theia/core/lib/browser/shell/tab-bar-toolbar';
import { Command, CommandContribution, CommandRegistry, MenuContribution, MenuModelRegistry, MessageService, SelectionService, UriSelection } from '@theia/core/lib/common';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { EditorManager } from '@theia/editor/lib/browser';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { FileNavigatorCommands, NavigatorContextMenu } from '@theia/navigator/lib/browser/navigator-contribution';
import { FILE_NAVIGATOR_ID, FileNavigatorWidget } from '@theia/navigator/lib/browser/navigator-widget';
import { EXPLORER_VIEW_CONTAINER_ID } from '@theia/navigator/lib/browser/navigator-widget-factory';
import { OpenEditorsWidget } from '@theia/navigator/lib/browser/open-editors-widget/navigator-open-editors-widget';
import { WorkspaceCommands } from '@theia/workspace/lib/browser/workspace-commands';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { NewItemDialog } from './new-item-dialog.js';

export const NEW_ITEM: Command = { id: 'patchway.new', category: 'Patchway', label: 'Yeni…', iconClass: 'codicon codicon-add' };
export const LOCATE: Command = { id: 'patchway.locate', category: 'Patchway', label: 'Açık dosyayı ağaçta göster', iconClass: 'codicon codicon-target' };

/** Proje paneli: JetBrains düzeninden esinlenen başlık, "Yeni" penceresi ve kısayollar. */
@injectable()
export class ExplorerContribution implements FrontendApplicationContribution, CommandContribution, MenuContribution,
    KeybindingContribution, TabBarToolbarContribution {

    @inject(SelectionService) protected readonly selection: SelectionService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(FileService) protected readonly files: FileService;
    @inject(OpenerService) protected readonly opener: OpenerService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(WidgetManager) protected readonly widgets: WidgetManager;
    @inject(TabBarToolbarRegistry) protected readonly toolbar: TabBarToolbarRegistry;

    onStart(): void {
        this.widgets.onDidCreateWidget(({ widget, factoryId }) => {
            if (factoryId === EXPLORER_VIEW_CONTAINER_ID) {
                this.rename(widget as ViewContainer);
            }
        });
    }

    async onDidInitializeLayout(app: FrontendApplication): Promise<void> {
        // Theia'nın ayrı "yeni dosya" ve "yeni klasör" düğmelerinin yerini tek "Yeni" alır.
        this.toolbar.unregisterItem(FileNavigatorCommands.NEW_FILE_TOOLBAR.id);
        this.toolbar.unregisterItem(FileNavigatorCommands.NEW_FOLDER_TOOLBAR.id);
        // Ağaç dosya değişikliklerini kendisi izler; başlıkta proje adına yer kalsın.
        this.toolbar.unregisterItem(FileNavigatorCommands.REFRESH_NAVIGATOR.id);
        const container = app.shell.getWidgets('left').find(widget => widget.id === EXPLORER_VIEW_CONTAINER_ID);
        if (container instanceof ViewContainer) {
            this.rename(container);
        }
    }

    protected rename(container: ViewContainer): void {
        // Ağaçta kök satırı olmadığından başlık açık projenin adını gösterir.
        const label = this.workspace.tryGetRoots()[0]?.resource.path.base ?? 'Proje';
        container.setTitleOptions({ label, iconClass: 'codicon codicon-files', closeable: true });
        container.getParts().find(part => part.wrapped instanceof OpenEditorsWidget)?.setHidden(true);
    }

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(NEW_ITEM, {
            execute: (...args: unknown[]) => this.create(args[0] instanceof URI ? args[0] : undefined),
            isEnabled: () => this.workspace.opened,
            // Araç çubuğu düğmesi yalnızca dosya ağacında görünür.
            isVisible: widget => !widget || !(widget as { id?: string }).id || (widget as { id: string }).id === FILE_NAVIGATOR_ID,
        });
        commands.registerCommand(LOCATE, {
            execute: () => this.locate(),
            isEnabled: () => !!this.editors.currentEditor,
            isVisible: widget => !widget || (widget as { id?: string }).id === FILE_NAVIGATOR_ID,
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(NavigatorContextMenu.NAVIGATION, { commandId: NEW_ITEM.id, order: '0' });
    }

    registerKeybindings(keys: KeybindingRegistry): void {
        keys.registerKeybinding({ command: NEW_ITEM.id, keybinding: 'alt+insert' });
        keys.registerKeybinding({ command: WorkspaceCommands.FILE_RENAME.id, keybinding: 'shift+f6', when: 'filesExplorerFocus' });
    }

    registerToolbarItems(toolbar: TabBarToolbarRegistry): void {
        toolbar.registerItem({ id: NEW_ITEM.id, command: NEW_ITEM.id, tooltip: 'Yeni (Alt+Insert)', priority: -2 });
        toolbar.registerItem({ id: LOCATE.id, command: LOCATE.id, tooltip: LOCATE.label, priority: -1 });
    }

    /** Seçili klasöre, seçili dosyaysa onun klasörüne, seçim yoksa proje köküne oluşturur. */
    protected async create(from: URI | undefined): Promise<void> {
        const root = this.workspace.tryGetRoots()[0]?.resource;
        if (!root) {
            return;
        }
        try {
            const selected = from ?? UriSelection.getUri(this.selection.selection);
            let folder = selected && root.isEqualOrParent(selected) ? selected : root;
            if (!(await this.files.resolve(folder)).isDirectory) {
                folder = folder.parent;
            }
            const relative = root.relative(folder)?.toString() ?? '';
            const item = await new NewItemDialog(relative, path => this.files.exists(folder.resolve(path))).open();
            if (!item?.path) {
                return;
            }
            const target = folder.resolve(item.path);
            if (item.kind === 'folder') {
                await this.files.createFolder(target);
            } else {
                // Var olan dosyanın üzerine yazılmaz.
                await this.files.create(target, item.content, { overwrite: false });
                await open(this.opener, target);
            }
            await this.reveal(target);
        } catch (error) {
            this.messages.error(`Oluşturulamadı: ${error instanceof Error ? error.message : error}`);
        }
    }

    protected async locate(): Promise<void> {
        const uri = this.editors.currentEditor?.editor.uri;
        if (uri) {
            await this.reveal(uri);
        }
    }

    protected async reveal(uri: URI): Promise<void> {
        const navigator = await this.widgets.getOrCreateWidget<FileNavigatorWidget>(FILE_NAVIGATOR_ID);
        // Yeni oluşturulan öğe ağaca dosya izleyicisiyle gelir.
        for (let attempt = 0; attempt < 10; attempt++) {
            const node = await navigator.model.revealFile(uri);
            if (node && 'selected' in node) {
                navigator.model.selectNode(node as Parameters<typeof navigator.model.selectNode>[0]);
                return;
            }
            await new Promise(done => setTimeout(done, 150));
        }
    }
}
