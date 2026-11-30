import { ApplicationShell, ViewContainer, WidgetManager } from '@theia/core/lib/browser';
import { ThemeService } from '@theia/core/lib/browser/theming';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { CommandService } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { EXPLORER_VIEW_CONTAINER_ID } from '@theia/navigator/lib/browser/navigator-widget-factory';
import { AgentPanel } from './agent-panel.js';
import { GitModel } from './git-model.js';
import { GitWidget } from './git-widget.js';
import { labelFor } from '../common/shortcuts.js';
import { SendToAgent } from './send-to-agent.js';
import { SettingsView } from './settings-view.js';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { suggestUrl } from '../common/preview.js';
import { OPEN_PREVIEW } from './preview-widget.js';
import { TeamView } from './team-view.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';
import { TestService } from './test-service.js';
import { TestResult } from './test-view.js';
import { tr } from '../common/i18n.js';
import { ServerModel } from './server-model.js';

export const TOGGLE_THEME = { id: 'patchway.theme.toggle', category: 'Patchway', label: tr('Açık ve koyu temayı değiştir') };

export type Panel = 'files' | 'changes' | 'git' | 'agent' | 'terminal';

/** Alttaki dock: paneller, test komutu ve son sonuç, tema ve ayarlar. */
@injectable()
export class RunBar extends ReactWidget {

    static readonly ID = 'patchway-run';

    @inject(TestService) protected readonly tests: TestService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(CommandService) protected readonly commands: CommandService;
    @inject(ThemeService) protected readonly themes: ThemeService;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(WidgetManager) protected readonly widgets: WidgetManager;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(GitModel) protected readonly git: GitModel;
    @inject(SettingsView) protected readonly settingsView: SettingsView;
    @inject(TeamView) protected readonly teamView: TeamView;
    @inject(FileService) protected readonly fileService: FileService;
    @inject(ServerModel) protected readonly servers: ServerModel;
    /** Açık proje bir web projesi. */
    protected web = false;
    @inject(SendToAgent) protected readonly agent: SendToAgent;

    @postConstruct()
    protected init(): void {
        this.id = RunBar.ID;
        this.addClass('pw-runbar');
        this.toDispose.push(this.tests.onDidChange(() => this.update()));
        this.toDispose.push(this.themes.onDidColorThemeChange(() => this.update()));
        this.toDispose.push(this.tasks.onDidChange(() => this.update()));
        this.toDispose.push(this.tasks.onDidChange(() => this.detectWeb().catch(error => console.error('Proje türü okunamadı', error))));
        this.toDispose.push(this.fileService.onDidFilesChange(event => {
            const root = this.tasks.root;
            if (root && event.contains(root.resolve('package.json'))) {
                this.detectWeb().catch(error => console.error('Proje türü okunamadı', error));
            }
        }));
        this.toDispose.push(this.git.onDidChange(() => this.update()));
        this.toDispose.push(this.servers.onDidChange(() => this.update()));
        this.toDispose.push(this.shell.onDidChangeActiveWidget(() => this.update()));
        // Paneller kısayolla da açılıp kapanır; basılı görünüm bunu izler.
        const timer = window.setInterval(() => this.refreshPanels(), 600);
        this.toDispose.push({ dispose: () => window.clearInterval(timer) });
        this.update();
    }

    protected shown = '';

    protected panels(): Record<Panel, boolean> {
        const left = this.shell.isExpanded('left');
        const explorer = left && this.shell.leftPanelHandler.tabBar.currentTitle?.owner.id === EXPLORER_VIEW_CONTAINER_ID;
        return {
            files: explorer, changes: explorer && !this.changesPart()?.collapsed,
            git: left && this.shell.leftPanelHandler.tabBar.currentTitle?.owner.id === GitWidget.ID,
            agent: this.shell.isExpanded('right'), terminal: this.shell.isExpanded('bottom'),
        };
    }

    protected changesPart() {
        return this.widgets.tryGetWidget<ViewContainer>(EXPLORER_VIEW_CONTAINER_ID)
            ?.getParts().find(part => part.wrapped.id === TasksWidget.ID);
    }

    protected refreshPanels(): void {
        const now = JSON.stringify([this.panels(), this.settingsView.isAttached]);
        if (now !== this.shown) {
            this.shown = now;
            this.update();
        }
    }

    /** Dosyalar ve ajan paneli açılıp kapanır; değişiklikler ağacın altında katlanıp açılır. */
    async toggle(panel: Panel): Promise<void> {
        // Bir panel istendiğinde ayar ve ekip ekranları yoldan çekilir.
        this.settingsView.close();
        this.teamView.close();
        const open = this.panels()[panel];
        if (panel === 'agent' || panel === 'terminal') {
            const area = panel === 'agent' ? 'right' : 'bottom';
            if (open) {
                await this.shell.collapsePanel(area);
            } else if (panel === 'agent') {
                await this.shell.revealWidget(AgentPanel.ID);
            } else {
                this.shell.expandPanel(area);
            }
        } else if ((panel === 'files' || panel === 'git') && open) {
            await this.shell.collapsePanel('left');
        } else if (panel === 'git') {
            await this.shell.activateWidget(GitWidget.ID);
        } else {
            await this.shell.revealWidget(EXPLORER_VIEW_CONTAINER_ID);
            const part = this.changesPart();
            if (panel === 'changes' && part) {
                part.collapsed = open;
            }
        }
        this.refreshPanels();
    }

    protected renderPanel(panel: Panel, icon: string, label: string, badge = 0, meaning = tr('dosya karar bekliyor')): React.ReactNode {
        return <button title={`${label} (${labelFor(`patchway.panel.${panel}`)})`} aria-pressed={this.panels()[panel]} onClick={() => this.act(() => this.toggle(panel))}>
            <span className={`codicon codicon-${icon}`} aria-hidden="true" />
            <span className="pw-label">{label}</span>
            {badge > 0 && <span className="pw-badge" aria-label={`${badge} ${meaning}`}>{badge}</span>}
        </button>;
    }

    protected act = async (run: () => Promise<unknown>): Promise<void> => {
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    };

    /** En yeni görevde değişen dosyalar. */
    protected async detectWeb(): Promise<void> {
        const manifest = this.tasks.root?.resolve('package.json');
        const web = !!manifest && await this.fileService.exists(manifest) && !!suggestUrl((await this.fileService.read(manifest)).value);
        if (web !== this.web) {
            this.web = web;
            this.update();
        }
    }

    protected changedFiles(): string[] {
        const state = this.tasks.state;
        const task = state.kind === 'connected' ? state.tasks.find(candidate => state.reviews[candidate.id]) : undefined;
        return task && state.kind === 'connected' ? state.reviews[task.id].files.map(file => file.path) : [];
    }

    protected renderTheme(): React.ReactNode {
        const light = this.themes.getCurrentTheme().type === 'light';
        const option = (label: string, active: boolean, icon: React.ReactNode) =>
            <button aria-pressed={active} title={tr('{0} tema', label)}
                onClick={() => active || this.commands.executeCommand(TOGGLE_THEME.id)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>{label}
            </button>;
        return <div className="pw-theme" role="group" aria-label={tr('Tema')}>
            {option(tr('Açık'), light, <React.Fragment>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </React.Fragment>)}
            {option(tr('Koyu'), !light, <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" />)}
        </div>;
    }

    protected render(): React.ReactNode {
        const { command, running, runs, ready, suggestion } = this.tests;
        const last = runs.at(-1);
        const state = this.tasks.state;
        const waiting = state.kind === 'connected'
            ? Object.values(state.reviews).flatMap(review => review.files.filter(file => !file.decision)).length : 0;
        return <React.Fragment>
            {this.renderPanel('files', 'files', tr('Dosyalar'))}
            {this.renderPanel('changes', 'diff', tr('Değişiklikler'), waiting)}
            {this.renderPanel('git', 'git-commit', 'Git', this.git.repository?.files.length, tr('commit edilmemiş dosya'))}
            {this.renderPanel('agent', 'sparkle', tr('Ajan'))}
            {this.renderPanel('terminal', 'terminal', tr('Terminal'))}
            {this.web && <button title={tr('Canlı önizleme')} onClick={() => this.act(async () => {
                this.settingsView.close();
                this.teamView.close();
                await this.commands.executeCommand(OPEN_PREVIEW.id);
            })}><span className="codicon codicon-open-preview" aria-hidden="true" /><span className="pw-label">{tr('Önizleme')}</span></button>}
            {this.tasks.root && <button className="pw-extra" title={tr('Sunucular')} aria-label={this.servers.running ? `${tr('Sunucular')}, ${this.servers.running} ${tr('sunucu çalışıyor')}` : tr('Sunucular')} onClick={() => this.act(async () => {
                this.settingsView.close();
                this.teamView.close();
                await this.commands.executeCommand('patchway.servers.open');
            })}>
                <span className="codicon codicon-server-process" aria-hidden="true" /><span className="pw-label">{tr('Sunucular')}</span>
                {this.servers.running > 0 && <span className="pw-badge" aria-hidden="true">{this.servers.running}</span>}
            </button>}
            <button className="pw-extra" title={tr('İstem kütüphanesi')} onClick={() => this.act(async () => {
                this.settingsView.close();
                this.teamView.close();
                await this.commands.executeCommand('patchway.prompts.open');
            })}><span className="codicon codicon-book" aria-hidden="true" /><span className="pw-label">{tr('İstemler')}</span></button>
            {this.tasks.root && <button className="pw-extra" title={tr('Düzen: yan yana görünüm')} aria-label={tr('Düzen')}
                onClick={() => this.act(() => this.commands.executeCommand('patchway.layouts.open'))}>
                <span className="codicon codicon-layout" aria-hidden="true" /><span className="pw-label">{tr('Düzen')}</span>
            </button>}
            {ready && (command || suggestion) && <span className="pw-sep" />}
            {ready && (command
                ? <React.Fragment>
                    <button className="pw-command" title={tr('Test komutunu değiştir')} onClick={() => this.act(() => this.tests.configure())}>
                        <code>{command}</code>
                    </button>
                    {running
                        ? <span className="pw-running" role="status">{tr('Test çalışıyor…')}</span>
                        : <TestResult run={last} label={tr('Son')} />}
                    {!running && last?.status === 'failed' && <button className="pw-send" title={tr('Test hatasını ajana gönder')}
                        aria-label={tr('Test hatasını ajana gönder')} onClick={() => this.agent.failure(last, this.changedFiles())}>
                        <span className="codicon codicon-sparkle" aria-hidden="true" /><span className="pw-label">{tr('Ajana gönder')}</span>
                    </button>}
                    {running
                        ? <button className="pw-icon-button" title={tr('İptal et')} aria-label={tr('İptal et')} onClick={() => this.tests.cancel()}>
                            <span className="codicon codicon-debug-stop" aria-hidden="true" />
                        </button>
                        : <button className="pw-icon-button pw-go" title={tr('Testi çalıştır ({0})', labelFor('patchway.test.run'))} aria-label={tr('Testi çalıştır')}
                            onClick={() => this.act(() => this.tests.run())}>
                            <span className="codicon codicon-play" aria-hidden="true" />
                        </button>}
                </React.Fragment>
                // Test izi olmayan projede düğme gösterilmez; ayarlardan veya kısayolla bağlanabilir.
                : suggestion && <button className="pw-connect-test" onClick={() => this.act(() => this.tests.configure())}
                    title={tr('Ajan bir şeyi bozdu mu? Testi ({0}) görevden önce ve sonra çalıştırıp karşılaştır.', suggestion)}>
                    <span className="codicon codicon-beaker" aria-hidden="true" />{tr('Test bağla')}
                </button>)}
            <span className="pw-sep" />
            {this.renderTheme()}
            <button title={tr('Klavye kısayolları ({0})', labelFor('patchway.shortcuts.show'))} aria-label={tr('Klavye kısayolları')}
                onClick={() => this.commands.executeCommand('patchway.shortcuts.show')}>
                <span className="codicon codicon-keyboard" aria-hidden="true" />
            </button>
            <button title={tr('Ayarlar ({0})', labelFor('patchway.settings.open'))} aria-label={tr('Ayarlar')} aria-pressed={this.settingsView.isAttached}
                onClick={() => this.commands.executeCommand('patchway.settings.open').then(() => this.refreshPanels())}>
                <span className="codicon codicon-settings" aria-hidden="true" />
            </button>
        </React.Fragment>;
    }
}
