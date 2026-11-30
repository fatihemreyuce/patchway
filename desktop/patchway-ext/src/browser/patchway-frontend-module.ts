import '../../src/browser/style/tokens.css';
import '../../src/browser/style/index.css';
import '../../src/browser/style/glass.css';
import '../../src/browser/style/agent-logos.css';
import '../../src/browser/style/explorer.css';
import '../../src/browser/style/logo.css';
import '../../src/browser/style/team.css';
import '../../src/browser/style/summary.css';
import '../../src/browser/style/tour.css';
import '../../src/browser/style/dialogs.css';
import '../../src/browser/style/preview.css';
import '../../src/browser/style/history.css';
import '../../src/browser/style/preferences.css';
import '../../src/browser/style/language.css';
import '../../src/browser/style/sheet.css';
import '../../src/browser/style/waiting.css';
import '../../src/browser/style/themes.css';
import '../../src/browser/style/prompts.css';
import '../../src/browser/style/servers.css';
import '../../src/browser/style/layouts.css';
import '../../src/browser/style/news.css';
import { KeybindingContribution, LabelProviderContribution } from '@theia/core/lib/browser';
import { TabBarToolbarContribution } from '@theia/core/lib/browser/shell/tab-bar-toolbar';
import { CommandContribution, MenuContribution } from '@theia/core/lib/common';
import { ExplorerContribution } from './explorer/explorer-contribution.js';
import { FileIconProvider } from './explorer/file-icon-provider.js';
import { PendingDecorations } from './explorer/pending-decorations.js';
import { FrontendApplicationContribution, WidgetFactory } from '@theia/core/lib/browser';
import { MonacoThemingService } from '@theia/monaco/lib/browser/monaco-theming-service';
import { ThemeServiceWithDB } from '@theia/monaco/lib/browser/monaco-indexed-db';
import { PatchwayThemeService, PatchwayThemingService } from './theming-service.js';
import { AgentPanel } from './agent-panel.js';
import { ManualTask } from './manual-task.js';
import { TerminalWidget } from '@theia/terminal/lib/browser/base/terminal-widget';
import { ReadableTerminal } from './readable-terminal.js';
import { Header } from './header.js';
import { SendToAgent } from './send-to-agent.js';
import { CommitWriter, COMMIT_WRITER_PATH, Git, GIT_PATH } from '../common/protocol.js';
import { MessageWriter } from './message-writer.js';
import { PatchwayMenus } from './menus.js';
import { SettingsStore } from './settings-store.js';
import { SettingsView } from './settings-view.js';
import { GitHub, GITHUB_PATH } from '../common/protocol.js';
import { EditorInfo } from './editor-info.js';
import { GitModel } from './git-model.js';
import { GitWidget } from './git-widget.js';
import { Shortcuts } from './shortcuts.js';
import { WelcomeWidget } from './welcome-widget.js';
import { InlineReview } from './inline-review.js';
import { ReviewActions } from './review-actions.js';
import { RunBar } from './run-bar.js';
import { ServiceConnectionProvider } from '@theia/core/lib/browser/messaging/service-connection-provider';
import { ContainerModule } from '@theia/core/shared/inversify';
import { Maintenance, MAINTENANCE_PATH, TestRunner, TEST_RUNNER_PATH } from '../common/protocol.js';
import { TestService } from './test-service.js';
import { PatchwayContribution } from './contribution.js';
import { ReviewService } from './review-service.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';
import { ForbiddenService } from './forbidden-service.js';
import { ForbiddenMenu } from './forbidden-menu.js';
import { Headless } from './headless.js';
import { RefereeService } from './referee-service.js';
import { Handoff } from './handoff.js';
import { DuelModel } from './duel-model.js';
import { RelayModel } from './relay-model.js';
import { TeamView } from './team-view.js';
import { TeamCommands } from './team-commands.js';
import { Tour } from './tour.js';
import { PreviewCommands, PreviewWidget } from './preview-widget.js';
import { HistoryCommands, HistoryOptions, HistoryWidget } from './history-widget.js';
import { Duel, DUEL_PATH } from '../common/protocol.js';
import { RulesView } from './rules-view.js';
import { SheetCommands } from './sheet-commands.js';
import { WaitingService } from './waiting-service.js';
import { WaitingView } from './waiting-view.js';
import { GuardService } from './guard-service.js';
import { GuardView } from './guard-view.js';
import { ShotService } from './shot-service.js';
import { ShotsView } from './shots-view.js';
import { QueueService } from './queue-service.js';
import { QueueView } from './queue-view.js';
import { ThemeSelection } from './theme-selection.js';
import { ThemesPanel } from './themes-panel.js';
import { PromptStore } from './prompt-store.js';
import { PromptsView } from './prompts-view.js';
import { SecretsView } from './secrets-view.js';
import { Servers, SERVERS_PATH } from '../common/protocol.js';
import { ServerModel } from './server-model.js';
import { ServersView } from './servers-view.js';
import { LayoutMenu } from './layout-menu.js';
import { Updater, UPDATER_PATH } from '../common/protocol.js';
import { UpdateModel } from './update-model.js';
import { UpdateView } from './update-view.js';
import { News, NewsView } from './news-view.js';

export default new ContainerModule((bind, _unbind, _isBound, rebind) => {
    bind(Maintenance).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<Maintenance>(context.container, MAINTENANCE_PATH)).inSingletonScope();
    bind(TestRunner).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<TestRunner>(context.container, TEST_RUNNER_PATH)).inSingletonScope();
    bind(TestService).toSelf().inSingletonScope();
    bind(ReviewService).toSelf().inSingletonScope();
    bind(TasksService).toSelf().inSingletonScope();
    bind(ForbiddenService).toSelf().inSingletonScope();
    bind(Headless).toSelf().inSingletonScope();
    bind(RefereeService).toSelf().inSingletonScope();
    bind(Duel).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<Duel>(context.container, DUEL_PATH)).inSingletonScope();
    for (const service of [Handoff, DuelModel, RelayModel, TeamView, TeamCommands]) {
        bind(service).toSelf().inSingletonScope();
    }
    bind(CommandContribution).toService(TeamCommands);
    bind(ThemeSelection).toSelf().inSingletonScope();
    bind(ThemesPanel).toSelf().inSingletonScope();
    bind(PromptStore).toSelf().inSingletonScope();
    bind(PromptsView).toSelf().inSingletonScope();
    bind(SecretsView).toSelf().inSingletonScope();
    bind(Servers).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<Servers>(context.container, SERVERS_PATH)).inSingletonScope();
    bind(ServerModel).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(ServerModel);
    bind(ServersView).toSelf().inSingletonScope();
    bind(LayoutMenu).toSelf().inSingletonScope();
    bind(Updater).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<Updater>(context.container, UPDATER_PATH)).inSingletonScope();
    bind(UpdateModel).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(UpdateModel);
    bind(UpdateView).toSelf().inSingletonScope();
    bind(NewsView).toSelf().inSingletonScope();
    bind(News).toSelf().inSingletonScope();
    for (const service of [FrontendApplicationContribution, CommandContribution, MenuContribution]) {
        bind(service).toService(News);
    }
    bind(RulesView).toSelf().inSingletonScope();
    bind(WaitingService).toSelf().inSingletonScope();
    bind(GuardService).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(GuardService);
    bind(GuardView).toSelf().inSingletonScope();
    bind(ShotService).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(ShotService);
    bind(ShotsView).toSelf().inSingletonScope();
    bind(QueueService).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(QueueService);
    bind(QueueView).toSelf().inSingletonScope();
    bind(WaitingView).toSelf().inSingletonScope();
    bind(SheetCommands).toSelf().inSingletonScope();
    bind(CommandContribution).toService(SheetCommands);
    bind(MenuContribution).toService(SheetCommands);
    bind(HistoryWidget).toSelf();
    bind(WidgetFactory).toDynamicValue(context => ({
        id: HistoryWidget.ID,
        createWidget: (options: HistoryOptions) => {
            const widget = context.container.get(HistoryWidget);
            widget.configure(options);
            return widget;
        },
    })).inSingletonScope();
    bind(HistoryCommands).toSelf().inSingletonScope();
    bind(CommandContribution).toService(HistoryCommands);
    bind(MenuContribution).toService(HistoryCommands);
    bind(PreviewWidget).toSelf();
    bind(WidgetFactory).toDynamicValue(context => ({
        id: PreviewWidget.ID, createWidget: () => context.container.get(PreviewWidget),
    })).inSingletonScope();
    bind(PreviewCommands).toSelf().inSingletonScope();
    bind(CommandContribution).toService(PreviewCommands);
    bind(MenuContribution).toService(PreviewCommands);
    bind(Tour).toSelf().inSingletonScope();
    for (const service of [FrontendApplicationContribution, CommandContribution, MenuContribution]) {
        bind(service).toService(Tour);
    }
    bind(MenuContribution).toService(TeamCommands);
    bind(ForbiddenMenu).toSelf().inSingletonScope();
    bind(CommandContribution).toService(ForbiddenMenu);
    bind(MenuContribution).toService(ForbiddenMenu);
    rebind(MonacoThemingService).to(PatchwayThemingService).inSingletonScope();
    rebind(ThemeServiceWithDB).to(PatchwayThemeService).inSingletonScope();
    rebind(TerminalWidget).to(ReadableTerminal).inTransientScope();
    bind(Git).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<Git>(context.container, GIT_PATH)).inSingletonScope();
    bind(CommitWriter).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<CommitWriter>(context.container, COMMIT_WRITER_PATH)).inSingletonScope();
    bind(MessageWriter).toSelf().inSingletonScope();
    bind(PatchwayMenus).toSelf().inSingletonScope();
    bind(MenuContribution).toService(PatchwayMenus);
    bind(FrontendApplicationContribution).toService(PatchwayMenus);
    bind(SettingsStore).toSelf().inSingletonScope();
    bind(SettingsView).toSelf().inSingletonScope();
    bind(GitHub).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<GitHub>(context.container, GITHUB_PATH)).inSingletonScope();
    bind(GitModel).toSelf().inSingletonScope();
    bind(ManualTask).toSelf().inSingletonScope();
    bind(SendToAgent).toSelf().inSingletonScope();
    bind(Shortcuts).toSelf().inSingletonScope();
    for (const service of [CommandContribution, KeybindingContribution, MenuContribution]) {
        bind(service).toService(Shortcuts);
    }
    for (const service of [CommandContribution, MenuContribution, KeybindingContribution]) {
        bind(service).toService(SendToAgent);
    }
    bind(ReviewActions).toSelf().inSingletonScope();
    for (const widget of [TasksWidget, AgentPanel, RunBar, WelcomeWidget, Header, GitWidget, EditorInfo]) {
        bind(widget).toSelf();
        bind(WidgetFactory).toDynamicValue(context => ({
            id: widget.ID,
            createWidget: () => context.container.get<TasksWidget | AgentPanel | RunBar | WelcomeWidget | Header | GitWidget | EditorInfo>(widget),
        })).inSingletonScope();
    }
    bind(InlineReview).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(InlineReview);
    bind(ExplorerContribution).toSelf().inSingletonScope();
    for (const service of [FrontendApplicationContribution, CommandContribution, MenuContribution, KeybindingContribution, TabBarToolbarContribution]) {
        bind(service).toService(ExplorerContribution);
    }
    bind(FileIconProvider).toSelf().inSingletonScope();
    bind(LabelProviderContribution).toService(FileIconProvider);
    bind(FrontendApplicationContribution).toService(FileIconProvider);
    bind(PendingDecorations).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(PendingDecorations);
    bind(PatchwayContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(PatchwayContribution);
    bind(CommandContribution).toService(PatchwayContribution);
});
