import { ConnectionHandler, RpcConnectionHandler } from '@theia/core/lib/common/messaging';
import { ContainerModule } from '@theia/core/shared/inversify';
import { GIT_PATH, Maintenance, MAINTENANCE_PATH, TEST_RUNNER_PATH } from '../common/protocol.js';
import { GitService } from './git-service.js';
import { TestRunnerService } from './test-runner-service.js';
import { MaintenanceService } from './maintenance-service.js';

export default new ContainerModule(bind => {
    bind(GitService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(GIT_PATH, () => context.container.get(GitService))).inSingletonScope();
    bind(TestRunnerService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(TEST_RUNNER_PATH, () => context.container.get(TestRunnerService))).inSingletonScope();
    bind(MaintenanceService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(MAINTENANCE_PATH, () => context.container.get(MaintenanceService))).inSingletonScope();
});
