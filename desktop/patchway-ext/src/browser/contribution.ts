import { FrontendApplication, FrontendApplicationContribution, StorageService, ViewContainer, WidgetManager } from '@theia/core/lib/browser';
import { StatusBar, StatusBarAlignment } from '@theia/core/lib/browser/status-bar/status-bar';
import { ThemeService } from '@theia/core/lib/browser/theming';
import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { PreferenceScope, PreferenceService } from '@theia/core/lib/common/preferences';
import { inject, injectable } from '@theia/core/shared/inversify';
import { MonacoThemingService } from '@theia/monaco/lib/browser/monaco-theming-service';
import { FILE_NAVIGATOR_ID } from '@theia/navigator/lib/browser/navigator-widget';
import { EXPLORER_VIEW_CONTAINER_ID } from '@theia/navigator/lib/browser/navigator-widget-factory';
import { TerminalService } from '@theia/terminal/lib/browser/base/terminal-service';
import { ShellTerminalProfile } from '@theia/terminal/lib/browser/shell-terminal-profile';
import { ContributedTerminalProfileStore, TerminalProfileService, TerminalProfileStore } from '@theia/terminal/lib/browser/terminal-profile-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { AgentPanel } from './agent-panel.js';
import { ExplorerContribution } from './explorer/explorer-contribution.js';
import { RunBar, TOGGLE_THEME } from './run-bar.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';
import { DARK_THEME, LIGHT_THEME } from './theme.js';

/** Varsayılan yerleşim değiştiğinde artırılır; kayıtlı eski yerleşim bir kez yenilenir. */
const LAYOUT = 2;
const SHOW_CHANGES: Command = { id: 'patchway.changes.show', category: 'Patchway', label: 'Değişiklikleri göster' };

@injectable()
export class PatchwayContribution implements FrontendApplicationContribution, CommandContribution {

    @inject(MonacoThemingService) protected readonly theming: MonacoThemingService;
    @inject(TerminalService) protected readonly terminals: TerminalService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(TerminalProfileService) protected readonly profiles: TerminalProfileService;
    @inject(ContributedTerminalProfileStore) protected readonly profileStore: TerminalProfileStore;
    @inject(PreferenceService) protected readonly preferences: PreferenceService;
    @inject(ThemeService) protected readonly themes: ThemeService;
    @inject(WidgetManager) protected readonly widgets: WidgetManager;
    @inject(StorageService) protected readonly storage: StorageService;
    @inject(StatusBar) protected readonly statusBar: StatusBar;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(ExplorerContribution) protected readonly explorer: ExplorerContribution;

    protected app: FrontendApplication;
    /** Bitişi bildirilmiş görevler; açılışta var olanlar bildirilmez. */
    protected known: Set<string> | undefined;

    initialize(): void {
        this.theming.registerParsedTheme(DARK_THEME);
        this.theming.registerParsedTheme(LIGHT_THEME);
    }

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(TOGGLE_THEME, { execute: () => this.toggleTheme() });
        commands.registerCommand(SHOW_CHANGES, { execute: () => this.app.shell.revealWidget(TasksWidget.ID) });
    }

    /** Bütün katkılar yerleşimini kurduktan sonra çalışır. */
    async onDidInitializeLayout(app: FrontendApplication): Promise<void> {
        this.app = app;
        await this.applyTheme();
        await this.preferPowerShell();
        await this.showIndentGuides();

        const runBar = await this.widgets.getOrCreateWidget(RunBar.ID);
        await app.shell.addWidget(runBar, { area: 'top', rank: 900 });

        const fresh = await this.storage.getData<number>('patchway.layout') !== LAYOUT;
        await this.arrange(app, fresh);
        if (fresh) {
            await this.storage.setData('patchway.layout', LAYOUT);
        }
        this.tasks.onDidChange(() => this.report());
        this.report();
    }

    /** Solda proje ve altında değişiklikler, sağda ajan terminali. */
    protected async arrange(app: FrontendApplication, fresh: boolean): Promise<void> {
        const container = await this.widgets.getOrCreateWidget<ViewContainer>(EXPLORER_VIEW_CONTAINER_ID);
        // Eski yerleşimde sağ panelde duran görünüm ağacın altına taşınır.
        app.shell.getWidgets('right').filter(widget => widget.id === TasksWidget.ID).forEach(widget => widget.dispose());
        if (!container.getParts().some(part => part.wrapped.id === TasksWidget.ID)) {
            container.addWidget(await this.widgets.getOrCreateWidget(TasksWidget.ID), { order: 2, weight: 60, canHide: false });
        }
        this.explorer.rename(container);
        const agents = await this.widgets.getOrCreateWidget(AgentPanel.ID);
        if (!agents.isAttached) {
            await app.shell.addWidget(agents, { area: 'right', rank: 10 });
        }
        if (!fresh) {
            return;
        }
        await app.shell.revealWidget(FILE_NAVIGATOR_ID);
        await app.shell.revealWidget(AgentPanel.ID);
        app.shell.resize(280, 'left');
        app.shell.resize(Math.max(420, Math.round(window.innerWidth * 0.34)), 'right');
        await this.openPowerShell();
        await app.shell.collapsePanel('bottom');
    }

    /** Durum çubuğunda bekleyen değişiklikler; ajan bitince bildirim. */
    protected report(): void {
        const state = this.tasks.state;
        if (state.kind !== 'connected') {
            return;
        }
        const waiting = Object.values(state.reviews).flatMap(review => review.files.filter(file => !file.decision)).length;
        this.statusBar.setElement('patchway.pending', {
            text: waiting ? `$(diff) ${waiting} dosya karar bekliyor` : '$(check) Karar bekleyen dosya yok',
            alignment: StatusBarAlignment.LEFT, priority: 1000, command: SHOW_CHANGES.id,
        });
        const finished = state.tasks.filter(task => state.reviews[task.id]);
        if (this.known) {
            for (const task of finished.filter(candidate => !this.known!.has(candidate.id))) {
                const count = state.reviews[task.id].files.length;
                if (count) {
                    this.messages.info(`Ajan bitirdi: ${count} dosya değişti.`, 'İncele')
                        .then(action => action && this.app.shell.revealWidget(TasksWidget.ID));
                }
            }
        }
        this.known = new Set(finished.map(task => task.id));
    }

    protected async toggleTheme(): Promise<void> {
        const next = this.themes.getCurrentTheme().type === 'light' ? DARK_THEME.id : LIGHT_THEME.id;
        this.themes.setCurrentTheme(next, false);
        await this.preferences.set('workbench.colorTheme', next, PreferenceScope.User);
    }

    /** Eklentiler yüklenirken varsayılan tema değişebildiği için seçim ayara yazılır. Kullanıcının seçimi korunur. */
    protected async applyTheme(): Promise<void> {
        await this.preferences.ready;
        const chosen = this.preferences.inspect('workbench.colorTheme');
        if (!chosen?.globalValue && !chosen?.workspaceValue) {
            this.themes.setCurrentTheme(DARK_THEME.id, false);
            await this.preferences.set('workbench.colorTheme', DARK_THEME.id, PreferenceScope.User);
        }
    }

    /** Kullanıcı kendi varsayılanını seçmediyse yeni terminaller PowerShell olur. */
    protected async preferPowerShell(): Promise<void> {
        await this.preferences.ready;
        const chosen = this.preferences.inspect('terminal.integrated.defaultProfile.windows');
        if (chosen?.globalValue || chosen?.workspaceValue) {
            return;
        }
        const id = 'Patchway PowerShell';
        this.profileStore.registerTerminalProfile(id, new ShellTerminalProfile(this.terminals, {
            shellPath: 'powershell.exe', title: 'PowerShell', useServerTitle: false,
        }));
        this.profiles.setDefaultProfile(id);
    }

    protected async showIndentGuides(): Promise<void> {
        const key = 'workbench.tree.renderIndentGuides';
        const chosen = this.preferences.inspect(key);
        if (!chosen?.globalValue && !chosen?.workspaceValue) {
            await this.preferences.set(key, 'always', PreferenceScope.User);
        }
    }

    /** Alt panelde Terminal modülünün açtığı ilk kabuk yerine PowerShell koyar. */
    protected async openPowerShell(): Promise<void> {
        const initial = this.terminals.all.filter(widget => this.app.shell.getAreaFor(widget) === 'bottom');
        const [root] = await this.workspace.roots;
        const terminal = await this.terminals.newTerminal({
            title: 'PowerShell', useServerTitle: false, shellPath: 'powershell.exe', cwd: root?.resource.toString(),
        });
        await terminal.start();
        await this.terminals.open(terminal, { widgetOptions: { area: 'bottom' }, mode: 'reveal' });
        initial.forEach(widget => widget.dispose());
    }
}
