import { AbstractViewContribution, FrontendApplication, FrontendApplicationContribution } from '@theia/core/lib/browser';
import { ThemeService } from '@theia/core/lib/browser/theming';
import { PreferenceScope, PreferenceService } from '@theia/core/lib/common/preferences';
import { inject, injectable } from '@theia/core/shared/inversify';
import { TerminalService } from '@theia/terminal/lib/browser/base/terminal-service';
import { ShellTerminalProfile } from '@theia/terminal/lib/browser/shell-terminal-profile';
import { ContributedTerminalProfileStore, TerminalProfileService, TerminalProfileStore } from '@theia/terminal/lib/browser/terminal-profile-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { MonacoThemingService } from '@theia/monaco/lib/browser/monaco-theming-service';
import { FILE_NAVIGATOR_ID } from '@theia/navigator/lib/browser/navigator-widget';
import { TasksWidget } from './tasks-widget.js';
import { PATCHWAY_THEME } from './theme.js';

@injectable()
export class PatchwayContribution extends AbstractViewContribution<TasksWidget> implements FrontendApplicationContribution {

    @inject(MonacoThemingService) protected readonly theming: MonacoThemingService;

    @inject(TerminalService) protected readonly terminals: TerminalService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;

    @inject(TerminalProfileService) protected readonly profiles: TerminalProfileService;
    @inject(ContributedTerminalProfileStore) protected readonly profileStore: TerminalProfileStore;
    @inject(PreferenceService) protected readonly preferences: PreferenceService;

    @inject(ThemeService) protected readonly themes: ThemeService;

    protected firstLayout = false;

    constructor() {
        super({
            widgetId: TasksWidget.ID,
            widgetName: 'Görevler',
            defaultWidgetOptions: { area: 'right', rank: 10 },
            toggleCommandId: 'patchway.tasks.toggle',
        });
    }

    initialize(): void {
        this.theming.registerParsedTheme(PATCHWAY_THEME);
    }

    /** Yalnızca kayıtlı bir yerleşim yokken çalışır. */
    async initializeLayout(): Promise<void> {
        this.firstLayout = true;
        await this.openView({ activate: false, reveal: false });
    }

    /** Bütün katkılar yerleşimini kurduktan sonra dört bölgeyi görünür yapar. */
    async onDidInitializeLayout(app: FrontendApplication): Promise<void> {
        await this.applyTheme();
        await this.preferPowerShell();
        await this.showIndentGuides();
        if (!this.firstLayout) {
            return;
        }
        await app.shell.revealWidget(FILE_NAVIGATOR_ID);
        await app.shell.revealWidget(TasksWidget.ID);
        app.shell.resize(340, 'right');
        app.shell.resize(270, 'left');
        await this.openPowerShell();
    }

    /** Eklentiler yüklenirken varsayılan tema değişebildiği için seçim ayara yazılır. Kullanıcının seçimi korunur. */
    protected async applyTheme(): Promise<void> {
        await this.preferences.ready;
        const chosen = this.preferences.inspect('workbench.colorTheme');
        if (!chosen?.globalValue && !chosen?.workspaceValue) {
            this.themes.setCurrentTheme(PATCHWAY_THEME.id, false);
            await this.preferences.set('workbench.colorTheme', PATCHWAY_THEME.id, PreferenceScope.User);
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

    /** Terminal modülünün açtığı ilk kabuk yerine PowerShell koyar. */
    protected async openPowerShell(): Promise<void> {
        const initial = [...this.terminals.all];
        const [root] = await this.workspace.roots;
        const terminal = await this.terminals.newTerminal({
            title: 'PowerShell', useServerTitle: false, shellPath: 'powershell.exe', cwd: root?.resource.toString(),
        });
        await terminal.start();
        await this.terminals.open(terminal, { widgetOptions: { area: 'bottom' }, mode: 'activate' });
        initial.forEach(widget => widget.dispose());
    }
}
