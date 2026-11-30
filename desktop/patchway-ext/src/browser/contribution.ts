import { BoxLayout, FrontendApplication, FrontendApplicationContribution, StorageService, ViewContainer, Widget, WidgetManager } from '@theia/core/lib/browser';
import { StatusBar, StatusBarAlignment } from '@theia/core/lib/browser/status-bar/status-bar';
import { ThemeService } from '@theia/core/lib/browser/theming';
import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuModelRegistry } from '@theia/core/lib/common/menu';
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
import { MANUAL_SESSION } from '../common/events.js';
import { AgentPanel } from './agent-panel.js';
import { SHELL_NAME, shellOptions } from './shell.js';
import { PLATFORM } from '../common/platform.js';
import { SettingsStore } from './settings-store.js';
import { ExplorerContribution } from './explorer/explorer-contribution.js';
import { EditorInfo } from './editor-info.js';
import { GitWidget } from './git-widget.js';
import { Header } from './header.js';
import { RunBar, TOGGLE_THEME } from './run-bar.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';
import { ALL_THEMES } from './theme.js';
import { themeById, themeCss } from '../common/themes.js';
import { ThemeSelection } from './theme-selection.js';
import { ThemesPanel } from './themes-panel.js';
import { WelcomeWidget } from './welcome-widget.js';
import { chosenTheme, rememberTheme } from './theme-choice.js';
import { language, tr } from '../common/i18n.js';
import { Maintenance } from '../common/protocol.js';

/** Varsayılan yerleşim değiştiğinde artırılır; kayıtlı eski yerleşim bir kez yenilenir. */
const LAYOUT = 3;
const OPEN_THEMES: Command = { id: 'patchway.themes.open', category: 'Patchway', label: tr('Temalar') };
const SHOW_CHANGES: Command = { id: 'patchway.changes.show', category: 'Patchway', label: tr('Değişiklikleri göster') };

@injectable()
export class PatchwayContribution implements FrontendApplicationContribution, CommandContribution {

    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(MonacoThemingService) protected readonly theming: MonacoThemingService;
    @inject(TerminalService) protected readonly terminals: TerminalService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(TerminalProfileService) protected readonly profiles: TerminalProfileService;
    @inject(ContributedTerminalProfileStore) protected readonly profileStore: TerminalProfileStore;
    @inject(PreferenceService) protected readonly preferences: PreferenceService;
    @inject(ThemeService) protected readonly themes: ThemeService;
    @inject(SettingsStore) protected readonly settings: SettingsStore;
    @inject(MenuModelRegistry) protected readonly menus: MenuModelRegistry;
    @inject(CommandRegistry) protected readonly commands: CommandRegistry;
    @inject(WidgetManager) protected readonly widgets: WidgetManager;
    @inject(StorageService) protected readonly storage: StorageService;
    @inject(StatusBar) protected readonly statusBar: StatusBar;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(ExplorerContribution) protected readonly explorer: ExplorerContribution;
    @inject(ThemeSelection) protected readonly selection: ThemeSelection;
    @inject(ThemesPanel) protected readonly themesPanel: ThemesPanel;

    protected app: FrontendApplication;
    /** Bitişi bildirilmiş görevler; açılışta var olanlar bildirilmez. */
    protected known: Set<string> | undefined;

    initialize(): void {
        for (const theme of ALL_THEMES) {
            this.theming.registerParsedTheme(theme);
        }
        const style = document.createElement('style');
        style.id = 'patchway-theme-colors';
        style.textContent = themeCss();
        document.head.appendChild(style);
    }

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(TOGGLE_THEME, { execute: () => this.toggleTheme() });
        commands.registerCommand(OPEN_THEMES, { execute: () => this.themesPanel.reveal() });
        commands.registerCommand(SHOW_CHANGES, { execute: () => this.app.shell.revealWidget(TasksWidget.ID) });
    }

    /** Bütün katkılar yerleşimini kurduktan sonra çalışır. */
    async onDidInitializeLayout(app: FrontendApplication): Promise<void> {
        this.app = app;
        document.documentElement.lang = language();
        // Pencere düğmelerinin yeri sisteme göre değişir.
        document.body.classList.add(`pw-${PLATFORM}`);
        this.maintenance.language(language()).catch(error => console.error('Arka uç dili ayarlanamadı', error));
        await this.applyTheme();
        this.applyLook();
        await this.preferPowerShell();
        await this.showIndentGuides();
        await this.styleTerminal();

        const header = await this.widgets.getOrCreateWidget(Header.ID);
        await app.shell.addWidget(header, { area: 'top', rank: 900 });
        // macOS sistem başlığını kullanır ve Theia üst paneli açmaz; Patchway'in çubuğu orada durur.
        if (PLATFORM === 'mac') {
            app.shell.topPanel.show();
        }
        // Yan simge çubuklarının yerini dock alır.
        for (const side of [app.shell.leftPanelHandler, app.shell.rightPanelHandler]) {
            const [sidebar, content] = side.container.widgets as Widget[];
            sidebar.hide();
            // Panel başlığı da gizlenir; yalnızca stille gizlenirse yeri boş kalır.
            (content.layout as BoxLayout).widgets[0].hide();
        }
        const info = await this.widgets.getOrCreateWidget(EditorInfo.ID);
        if (!info.isAttached) {
            Widget.attach(info, document.body);
        }
        const dock = await this.widgets.getOrCreateWidget(RunBar.ID);
        if (!dock.isAttached) {
            Widget.attach(dock, document.body);
        }

        await this.workspace.ready;
        if (!this.workspace.opened) {
            await this.welcome(app);
            return;
        }
        const fresh = await this.storage.getData<number>('patchway.layout') !== LAYOUT;
        await this.arrange(app, fresh);
        if (fresh) {
            await this.storage.setData('patchway.layout', LAYOUT);
        }
        this.tasks.onDidChange(() => this.report());
        this.report();
    }

    /** Klasör yokken yan paneller kapanır ve ortada başlangıç ekranı durur. */
    protected async welcome(app: FrontendApplication): Promise<void> {
        const widget = await this.widgets.getOrCreateWidget(WelcomeWidget.ID);
        if (!widget.isAttached) {
            await app.shell.addWidget(widget, { area: 'main' });
        }
        for (const area of ['left', 'right', 'bottom'] as const) {
            await app.shell.collapsePanel(area);
        }
        await app.shell.activateWidget(WelcomeWidget.ID);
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
        const git = await this.widgets.getOrCreateWidget(GitWidget.ID);
        if (!git.isAttached) {
            await app.shell.addWidget(git, { area: 'left', rank: 200 });
        }
        const agents = await this.widgets.getOrCreateWidget(AgentPanel.ID);
        if (!agents.isAttached) {
            await app.shell.addWidget(agents, { area: 'right', rank: 10 });
        }
        if (!fresh) {
            return;
        }
        await app.shell.revealWidget(FILE_NAVIGATOR_ID);
        await app.shell.revealWidget(AgentPanel.ID);
        // Dar pencerede editöre yer kalsın diye yan paneller de daralır.
        const share = (ratio: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, window.innerWidth * ratio)));
        app.shell.resize(share(0.21, 240, 300), 'left');
        app.shell.resize(share(0.31, 360, 600), 'right');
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
            text: waiting ? tr('$(diff) {0} dosya karar bekliyor', waiting) : tr('$(check) Karar bekleyen dosya yok'),
            alignment: StatusBarAlignment.LEFT, priority: 1000, command: SHOW_CHANGES.id,
        });
        const finished = state.tasks.filter(task => state.reviews[task.id]);
        if (this.known) {
            for (const task of finished.filter(candidate => !this.known!.has(candidate.id))) {
                const count = state.reviews[task.id].files.length;
                if (count) {
                    this.messages.info(tr('{0}: {1} dosya değişti.', task.sessionId === MANUAL_SESSION ? tr('Görev bitti') : tr('Ajan bitirdi'), count), tr('İncele'))
                        .then(action => action ? this.app.shell.revealWidget(TasksWidget.ID) : undefined);
                }
            }
        }
        this.known = new Set(finished.map(task => task.id));
    }

    protected async toggleTheme(): Promise<void> {
        await this.selection.choose(this.selection.preferred(this.themes.getCurrentTheme().type === 'light'));
    }

    /**
     * Yalnızca Patchway temaları kullanılır: Theia'nın tema ve simge teması seçicileri kaldırılır,
     * başka bir tema seçilirse son Patchway temasına dönülür. Eklentiler yüklenirken
     * varsayılan tema değişebildiği için seçim ayara yazılır.
     */
    protected async applyTheme(): Promise<void> {
        for (const command of ['workbench.action.selectTheme', 'workbench.action.selectIconTheme']) {
            this.menus.unregisterMenuAction(command);
            this.commands.unregisterCommand(command);
        }
        await this.preferences.ready;
        const chosen = this.preferences.inspect<string>('workbench.colorTheme');
        const own = chosen?.workspaceValue ?? chosen?.globalValue;
        if (!own || !themeById(own)) {
            await this.useTheme(chosenTheme());
        } else {
            rememberTheme(own);
        }
        this.themes.onDidColorThemeChange(({ newTheme }) => {
            this.selection.mark();
            if (!themeById(newTheme.id)) {
                // Açılışta Theia kendi açık temasına düşebilir; bu kullanıcının seçimi sayılmaz.
                this.useTheme(chosenTheme());
            }
        });
    }

    /** Arka plan yoğunluğu ve Windows temasını izleme. */
    protected applyLook(): void {
        const dark = window.matchMedia('(prefers-color-scheme: dark)');
        // Theia her tema değişiminde pencereyi o moda sabitler; izlerken sistem moduna geri alınır.
        const core = (window as unknown as { electronTheiaCore?: { setTheme(mode: string): void } }).electronTheiaCore;
        const apply = () => {
            const { followSystem } = this.settings.value;
            this.selection.mark();
            if (followSystem) {
                core?.setTheme('system');
                // Sistem modu geçerli olduktan sonra okunur.
                window.setTimeout(() => {
                    const id = this.selection.preferred(dark.matches);
                    if (this.settings.value.followSystem && this.themes.getCurrentTheme().id !== id) {
                        this.useTheme(id).then(() => window.setTimeout(() => core?.setTheme('system'), 100));
                    }
                }, 150);
            } else {
                core?.setTheme(this.themes.getCurrentTheme().type === 'light' ? 'light' : 'dark');
            }
        };
        this.settings.onDidChange(apply);
        dark.addEventListener('change', () => this.settings.value.followSystem && apply());
        apply();
    }

    protected async useTheme(id: string): Promise<void> {
        await this.selection.use(id);
    }

    /** Kullanıcı kendi varsayılanını seçmediyse yeni terminaller PowerShell olur. */
    protected async preferPowerShell(): Promise<void> {
        if (PLATFORM !== 'windows') {
            return;
        }
        await this.preferences.ready;
        const chosen = this.preferences.inspect('terminal.integrated.defaultProfile.windows');
        if (chosen?.globalValue || chosen?.workspaceValue) {
            return;
        }
        const id = 'Patchway PowerShell';
        this.profileStore.registerTerminalProfile(id, new ShellTerminalProfile(this.terminals, {
            ...shellOptions(), title: SHELL_NAME,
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

    /** Sade görünüm ve okunur terminal yazısıyla başlar; kullanıcının ayarı korunur. */
    protected async styleTerminal(): Promise<void> {
        const defaults: [string, string | number | boolean][] = [
            ['workbench.statusBar.visible', false],
            ['editor.minimap.enabled', false],
            ['terminal.integrated.fontFamily', "'Cascadia Mono', 'JetBrains Mono', Consolas, monospace"],
            ['terminal.integrated.fontSize', 13],
            ['terminal.integrated.lineHeight', 1.2],
        ];
        for (const [key, value] of defaults) {
            const chosen = this.preferences.inspect(key);
            if (!chosen?.globalValue && !chosen?.workspaceValue) {
                await this.preferences.set(key, value, PreferenceScope.User);
            }
        }
    }

    /** Alt panelde Terminal modülünün açtığı ilk kabuk yerine PowerShell koyar. */
    protected async openPowerShell(): Promise<void> {
        const initial = this.terminals.all.filter(widget => this.app.shell.getAreaFor(widget) === 'bottom');
        const [root] = await this.workspace.roots;
        const terminal = await this.terminals.newTerminal({
            ...shellOptions(), title: SHELL_NAME, cwd: root?.resource.toString(),
        });
        await terminal.start();
        await this.terminals.open(terminal, { widgetOptions: { area: 'bottom' }, mode: 'reveal' });
        initial.forEach(widget => widget.dispose());
    }
}
