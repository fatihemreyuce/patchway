import '../../src/browser/style/index.css';
import '../../src/browser/style/explorer.css';
import { KeybindingContribution, LabelProviderContribution } from '@theia/core/lib/browser';
import { TabBarToolbarContribution } from '@theia/core/lib/browser/shell/tab-bar-toolbar';
import { CommandContribution, MenuContribution } from '@theia/core/lib/common';
import { ExplorerContribution } from './explorer/explorer-contribution.js';
import { FileIconProvider } from './explorer/file-icon-provider.js';
import { PendingDecorations } from './explorer/pending-decorations.js';
import { bindViewContribution, FrontendApplicationContribution, WidgetFactory } from '@theia/core/lib/browser';
import { ServiceConnectionProvider } from '@theia/core/lib/browser/messaging/service-connection-provider';
import { ContainerModule } from '@theia/core/shared/inversify';
import { Maintenance, MAINTENANCE_PATH, TestRunner, TEST_RUNNER_PATH } from '../common/protocol.js';
import { TestService } from './test-service.js';
import { PatchwayContribution } from './contribution.js';
import { ReviewService } from './review-service.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';

export default new ContainerModule(bind => {
    bind(Maintenance).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<Maintenance>(context.container, MAINTENANCE_PATH)).inSingletonScope();
    bind(TestRunner).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<TestRunner>(context.container, TEST_RUNNER_PATH)).inSingletonScope();
    bind(TestService).toSelf().inSingletonScope();
    bind(ReviewService).toSelf().inSingletonScope();
    bind(TasksService).toSelf().inSingletonScope();
    bind(TasksWidget).toSelf();
    bind(WidgetFactory).toDynamicValue(context => ({
        id: TasksWidget.ID,
        createWidget: () => context.container.get(TasksWidget),
    })).inSingletonScope();
    bind(ExplorerContribution).toSelf().inSingletonScope();
    for (const service of [FrontendApplicationContribution, CommandContribution, MenuContribution, KeybindingContribution, TabBarToolbarContribution]) {
        bind(service).toService(ExplorerContribution);
    }
    bind(FileIconProvider).toSelf().inSingletonScope();
    bind(LabelProviderContribution).toService(FileIconProvider);
    bind(FrontendApplicationContribution).toService(FileIconProvider);
    bind(PendingDecorations).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(PendingDecorations);
    bindViewContribution(bind, PatchwayContribution);
    bind(FrontendApplicationContribution).toService(PatchwayContribution);
});
