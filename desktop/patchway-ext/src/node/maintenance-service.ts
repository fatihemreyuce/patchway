import { ChildProcessByStdio, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { injectable } from '@theia/core/shared/inversify';
import { findCommands } from '../common/agents.js';
import { HOOK_SCRIPT } from '../common/hook-script.js';
import { Maintenance } from '../common/protocol.js';
import { setLanguage, tr } from '../common/i18n.js';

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

    manual(root: string, action: 'start' | 'stop', title: string): Promise<void> {
        return new Promise((done, fail) => {
            const child = this.script(['--manual', root, action, title]);
            child.on('error', () => fail(new Error(tr('Görev kaydı başlatılamadı.'))));
            child.on('exit', code => code === 0 ? done() : fail(new Error(tr('Proje dosyalarının kopyası alınamadı.'))));
            child.stdin.on('error', () => undefined);
            child.stdin.end(HOOK_SCRIPT);
        });
    }

    async language(id: string): Promise<void> {
        setLanguage(id);
    }

    async commands(names: string[]): Promise<Record<string, string>> {
        return findCommands(names, process.env.PATH ?? '', existsSync);
    }

    /** Betiği uygulamanın kendi Node'uyla çalıştırır; kullanıcının Node.js kurması gerekmez. Metni stdin'den okur. */
    protected script(args: string[]): ChildProcessByStdio<Writable, null, null> {
        return spawn(process.execPath, ['--input-type=module', '-', ...args], {
            stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, timeout: 11 * 60 * 1000,
            env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        });
    }

    /** Projedeki dosya değil, uygulamayla gelen betik çalıştırılır. */
    protected run(root: string): Promise<void> {
        if (!existsSync(join(root, '.patchway'))) {
            return Promise.resolve();
        }
        return new Promise(done => {
            const child = this.script(['--warm', root]);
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
