import { ChildProcess, spawn } from 'node:child_process';
import { injectable } from '@theia/core/shared/inversify';
import { TestRunner } from '../common/protocol.js';
import { ProcessResult } from '../common/test-runs.js';

/** Saklanan çıktının sonu; özet satırları burada olur. */
const KEEP = 20000;
const TIMEOUT = 10 * 60 * 1000;

@injectable()
export class TestRunnerService implements TestRunner {

    protected readonly running = new Map<string, { child: ChildProcess; cancelled: boolean }>();

    run(root: string, command: string, id: string): Promise<ProcessResult> {
        return new Promise(done => {
            // CI=1 sürekli izleme kipindeki test araçlarının bir kez çalışıp çıkmasını sağlar.
            const child = spawn(command, { cwd: root, shell: true, windowsHide: true, env: { ...process.env, CI: '1', FORCE_COLOR: '0' } });
            const entry = { child, cancelled: false };
            this.running.set(id, entry);
            let output = '';
            const collect = (data: Buffer) => output = (output + data.toString('utf8')).slice(-KEEP);
            child.stdout.on('data', collect);
            child.stderr.on('data', collect);
            child.stdin.end();
            const timer = setTimeout(() => this.cancel(id), TIMEOUT);
            const finish = (result: Omit<ProcessResult, 'output' | 'cancelled'>) => {
                clearTimeout(timer);
                this.running.delete(id);
                done({ ...result, output, cancelled: entry.cancelled });
            };
            child.on('error', error => finish({ exitCode: null, error: error.message }));
            child.on('close', exitCode => finish({ exitCode }));
        });
    }

    async cancel(id: string): Promise<void> {
        const entry = this.running.get(id);
        if (!entry?.child.pid) {
            return;
        }
        entry.cancelled = true;
        // Windows'ta kabuğu kapatmak alt süreçleri bırakır; ağacın tamamı sonlandırılır.
        if (process.platform === 'win32') {
            spawn('taskkill', ['/pid', String(entry.child.pid), '/T', '/F'], { windowsHide: true });
        } else {
            entry.child.kill();
        }
    }
}
