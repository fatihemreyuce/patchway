import { ApplicationShell, KeybindingContribution, KeybindingRegistry } from '@theia/core/lib/browser';
import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { MessageService } from '@theia/core/lib/common/message-service';
import { SelectionService } from '@theia/core/lib/common/selection-service';
import URI from '@theia/core/lib/common/uri';
import { UriSelection } from '@theia/core/lib/common/selection';
import { inject, injectable } from '@theia/core/shared/inversify';
import { EditorManager } from '@theia/editor/lib/browser';
import { EDITOR_CONTEXT_MENU } from '@theia/editor/lib/browser/editor-menu';
import { NAVIGATOR_CONTEXT_MENU } from '@theia/navigator/lib/browser/navigator-contribution';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { mention } from '../common/mention.js';
import { AgentPanel } from './agent-panel.js';

const SEND_EDITOR: Command = { id: 'patchway.agent.sendSelection', category: 'Patchway', label: 'Ajana gönder' };
const SEND_FILES: Command = { id: 'patchway.agent.sendFiles', category: 'Patchway', label: 'Ajana gönder' };

/** Editördeki satırları veya ağaçtaki dosyaları açık ajan terminaline başvuru olarak yazar. */
@injectable()
export class SendToAgent implements CommandContribution, MenuContribution, KeybindingContribution {

    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(SelectionService) protected readonly selection: SelectionService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(MessageService) protected readonly messages: MessageService;

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(SEND_EDITOR, {
            execute: () => this.sendSelection(),
            isEnabled: () => !!this.editors.currentEditor,
        });
        commands.registerCommand(SEND_FILES, {
            execute: () => this.send(UriSelection.getUris(this.selection.selection).map(uri => mention(this.path(uri))).join('')),
            isEnabled: () => UriSelection.getUris(this.selection.selection).length > 0,
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction([...EDITOR_CONTEXT_MENU, '0_patchway'], { commandId: SEND_EDITOR.id });
        menus.registerMenuAction([...NAVIGATOR_CONTEXT_MENU, '0_patchway'], { commandId: SEND_FILES.id });
    }

    registerKeybindings(keybindings: KeybindingRegistry): void {
        // Ctrl+Alt birleşimi Türkçe klavyede AltGr ile çakıştığı için kullanılmaz.
        keybindings.registerKeybinding({ command: SEND_EDITOR.id, keybinding: 'alt+a', when: 'editorTextFocus' });
    }

    protected async sendSelection(): Promise<void> {
        const editor = this.editors.currentEditor?.editor;
        if (!editor) {
            return;
        }
        const { start, end } = editor.selection;
        const empty = start.line === end.line && start.character === end.character;
        // Sonraki satırın başında biten seçim o satırı kapsamaz.
        const last = end.character === 0 && end.line > start.line ? end.line - 1 : end.line;
        await this.send(mention(this.path(editor.uri), empty ? undefined : { from: start.line + 1, to: last + 1 }));
    }

    /** Proje içindeki dosya göreli, dışındaki tam yoluyla verilir. */
    protected path(uri: URI): string {
        const root = this.workspace.tryGetRoots()[0]?.resource;
        return root?.relative(uri)?.toString() || uri.path.fsPath();
    }

    protected async send(text: string): Promise<void> {
        const panel = this.shell.getWidgets('right').find((widget): widget is AgentPanel => widget instanceof AgentPanel);
        if (!panel?.hasTerminal) {
            this.messages.info('Önce sağdaki panelden bir ajan veya terminal başlat.');
        } else {
            await this.shell.revealWidget(AgentPanel.ID);
            panel.send(text);
        }
    }
}
