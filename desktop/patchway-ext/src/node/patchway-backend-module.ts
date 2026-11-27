import { ConnectionHandler, RpcConnectionHandler } from '@theia/core/lib/common/messaging';
import { ContainerModule } from '@theia/core/shared/inversify';
import { Maintenance, MAINTENANCE_PATH, TEST_RUNNER_PATH } from '../common/protocol.js';
import { TestRunnerService } from './test-runner-service.js';
import { MaintenanceService } from './maintenance-service.js';

export default new ContainerModule(bind => {
    bind(TestRunnerService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(TEST_RUNNER_PATH, () => context.container.get(TestRunnerService))).inSingletonScope();
    bind(MaintenanceService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(MAINTENANCE_PATH, () => context.container.get(MaintenanceService))).inSingletonScope();
});
