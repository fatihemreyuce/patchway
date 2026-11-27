import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { injectable } from '@theia/core/shared/inversify';
import { HOOK_SCRIPT } from '../common/hook-script.js';
import { Maintenance } from '../common/protocol.js';

@injectable()
export class MaintenanceService implements Maintenance {

    protected readonly running = new Map<string, Promise<void>>();

    prepare(root: string): Promise<void> {
        let run = this.running.get(root);
        if (!run) {
            run = this.run(root).finally(() => this.running.delete(root));
            this.running.set(root, run);
        }
        return run;
    }

    /** Projedeki dosya değil, uygulamayla gelen betik çalıştırılır. */
    protected run(root: string): Promise<void> {
        if (!existsSync(join(root, '.patchway'))) {
            return Promise.resolve();
        }
        return new Promise(done => {
            const child = spawn('node', ['--input-type=module', '-', '--warm', root],
                { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, timeout: 11 * 60 * 1000 });
            child.on('error', error => {
                console.error('Patchway ön hazırlığı başlatılamadı', error);
                done();
            });
            child.on('exit', () => done());
            child.stdin.on('error', () => undefined);
            child.stdin.end(HOOK_SCRIPT);
        });
    }
}
