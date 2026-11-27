import '../../src/browser/style/index.css';
import { bindViewContribution, FrontendApplicationContribution, WidgetFactory } from '@theia/core/lib/browser';
import { ContainerModule } from '@theia/core/shared/inversify';
import { PatchwayContribution } from './contribution.js';
import { ReviewService } from './review-service.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';

export default new ContainerModule(bind => {
    bind(ReviewService).toSelf().inSingletonScope();
    bind(TasksService).toSelf().inSingletonScope();
    bind(TasksWidget).toSelf();
    bind(WidgetFactory).toDynamicValue(context => ({
        id: TasksWidget.ID,
        createWidget: () => context.container.get(TasksWidget),
    })).inSingletonScope();
    bindViewContribution(bind, PatchwayContribution);
    bind(FrontendApplicationContribution).toService(PatchwayContribution);
});
