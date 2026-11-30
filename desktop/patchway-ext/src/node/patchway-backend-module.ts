import { ConnectionHandler, RpcConnectionHandler } from '@theia/core/lib/common/messaging';
import { ContainerModule } from '@theia/core/shared/inversify';
import { GIT_PATH, Maintenance, MAINTENANCE_PATH, TEST_RUNNER_PATH } from '../common/protocol.js';
import { GitService } from './git-service.js';
import { COMMIT_WRITER_PATH } from '../common/protocol.js';
import { CommitWriterService } from './commit-writer-service.js';
import { GITHUB_PATH } from '../common/protocol.js';
import { GitHubService } from './github-service.js';
import { TestRunnerService } from './test-runner-service.js';
import { DuelService } from './duel-service.js';
import { DUEL_PATH } from '../common/protocol.js';
import { MaintenanceService } from './maintenance-service.js';
import { Servers, SERVERS_PATH } from '../common/protocol.js';
import { ServerService } from './server-service.js';
import { UPDATER_PATH } from '../common/protocol.js';
import { UpdateService } from './update-service.js';

export default new ContainerModule(bind => {
    bind(GitService).toSelf().inSingletonScope();
    bind(DuelService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(DUEL_PATH, () => context.container.get(DuelService))).inSingletonScope();
    bind(CommitWriterService).toSelf().inSingletonScope();
    bind(GitHubService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(GITHUB_PATH, () => context.container.get(GitHubService))).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(COMMIT_WRITER_PATH, () => context.container.get(CommitWriterService))).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(GIT_PATH, () => context.container.get(GitService))).inSingletonScope();
    bind(TestRunnerService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(TEST_RUNNER_PATH, () => context.container.get(TestRunnerService))).inSingletonScope();
    // Her pencerenin kendi komutları vardır; bağlantı kapanınca durdurulurlar.
    bind(ConnectionHandler).toDynamicValue(() => new RpcConnectionHandler<Servers>(SERVERS_PATH, client => {
        const service = new ServerService();
        client.onDidCloseConnection(() => service.dispose());
        return service;
    })).inSingletonScope();
    bind(UpdateService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(UPDATER_PATH, () => context.container.get(UpdateService))).inSingletonScope();
    bind(MaintenanceService).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context =>
        new RpcConnectionHandler(MAINTENANCE_PATH, () => context.container.get(MaintenanceService))).inSingletonScope();
});
