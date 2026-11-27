import { ConnectionHandler, RpcConnectionHandler } from '@theia/core/lib/common/messaging';
import { ContainerModule } from '@theia/core/shared/inversify';
import { Maintenance, MAINTENANCE_PATH } from '../common/protocol.js';
import { MaintenanceService } from './maintenance-service.js';

export default new ContainerModule(bind => {
    bind(MaintenanceService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(MAINTENANCE_PATH, () => context.container.get(MaintenanceService))).inSingletonScope();
});
