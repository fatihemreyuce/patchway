import { ApplicationShell, KeybindingContribution, KeybindingRegistry } from '@theia/core/lib/browser';
import { ask } from './dialogs.js';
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
import { Lines, mention } from '../common/mention.js';
import { failurePrompt, failureReport, REPORT } from '../common/test-report.js';
import type { TestRun } from '../common/test-runs.js';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { AgentPanel } from './agent-panel.js';
import { tr } from '../common/i18n.js';

const SEND_EDITOR: Command = { id: 'patchway.agent.sendSelection', category: 'Patchway', label: tr('Ajana gönder') };
const SEND_FILES: Command = { id: 'patchway.agent.sendFiles', category: 'Patchway', label: tr('Ajana gönder') };

/** Editördeki satırları veya ağaçtaki dosyaları açık ajan terminaline başvuru olarak yazar. */
@injectable()
export class SendToAgent implements CommandContribution, MenuContribution, KeybindingContribution {

    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(SelectionService) protected readonly selection: SelectionService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(FileService) protected readonly files: FileService;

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

    /** Bir değişiklik için not sorar ve dosya başvurusuyla birlikte ajanın terminaline yazar. */
    async note(path: string, lines?: Lines): Promise<void> {
        if (!this.panel()) {
            return;
        }
        const note = await ask({
            tone: 'info', icon: 'comment', title: tr('Ajana not: {0}{1}', path.split('/').pop(), lines ? tr(', satır {0}', lines.from) : ''),
            placeholder: tr('ör. burada hata yakalamayı kaldırma'), ok: tr('Terminale yaz'), okIcon: 'arrow-right',
            validate: input => !!input.trim(),
        });
        if (note) {
            await this.send(mention(path, lines, note));
        }
    }

    /** Dosya ve satır başvurusu. */
    reference(path: string, lines: Lines, note: string): string {
        return mention(path, lines, note);
    }

    /** Hazır bir isteği ajanın terminaline Enter'a basmadan yazar. */
    text(text: string): Promise<void> {
        return this.send(text);
    }

    /** Başarısız testin çıktısını dosyaya yazar ve ajanın terminaline düzeltme isteğini bırakır. */
    async failure(run: TestRun, changed: string[]): Promise<void> {
        const root = this.workspace.tryGetRoots()[0]?.resource;
        if (!root || !this.panel()) {
            return;
        }
        try {
            const ignore = root.resolve('.patchway/.gitignore');
            if (!await this.files.exists(ignore)) {
                await this.files.write(ignore, '*\n');
            }
            await this.files.write(root.resolve(REPORT), failureReport(run, changed));
            await this.send(failurePrompt(changed));
        } catch (error) {
            this.messages.error(tr('Test hatası gönderilemedi: {0}', error instanceof Error ? error.message : error));
        }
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

    /** Açık terminali olan ajan paneli; yoksa kullanıcıya ne yapacağı söylenir. */
    protected panel(): AgentPanel | undefined {
        const panel = this.shell.getWidgets('right').find((widget): widget is AgentPanel => widget instanceof AgentPanel);
        if (!panel?.hasTerminal) {
            this.messages.info(tr('Önce sağdaki panelden bir ajan veya terminal başlat.'));
            return undefined;
        }
        return panel;
    }

    protected async send(text: string): Promise<void> {
        const panel = this.panel();
        if (panel) {
            await this.shell.revealWidget(AgentPanel.ID);
            panel.send(text);
        }
    }
}
