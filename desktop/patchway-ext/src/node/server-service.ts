import { ChildProcess, spawn } from 'node:child_process';
import { injectable } from '@theia/core/shared/inversify';
import { Servers } from '../common/protocol.js';
import { localAddress, LogLine, looksWrong, plain, ServerState } from '../common/servers.js';
import { SUPERVISOR } from './supervisor.js';

/** Sunucu başına saklanan satır sayısı. */
const KEEP = 600;
const LONGEST = 2000;

interface Running {
    state: ServerState;
    lines: LogLine[];
    child?: ChildProcess;
}

/** Pencere başına bir tane; pencere kapanınca veya yeniden yüklenince komutları durdurur. */
@injectable()
export class ServerService implements Servers {

    protected readonly servers = new Map<string, Running>();
    protected readonly quit = () => this.dispose();

    constructor() {
        process.once('exit', this.quit);
    }

    async start(root: string, id: string, command: string): Promise<void> {
        if (this.servers.get(id)?.child) {
            return;
        }
        const entry: Running = { state: { id, status: 'on', startedAt: Date.now() }, lines: [] };
        this.servers.set(id, entry);
        // Komut gözetçiyle başlar; gözetçinin girişi kapanınca (durdurma veya uygulamanın ölmesi) süreç ağacı biter.
        const child = spawn(process.execPath, ['-e', SUPERVISOR, command], {
            // Ayrık başlar: Windows, ayrık olmayan alt süreci arka uçla birlikte anında öldürür ve komut sahipsiz kalır.
            cwd: root, windowsHide: true, detached: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', FORCE_COLOR: '0', BROWSER: 'none' },
        });
        entry.child = child;
        child.stdin.on('error', () => { });
        for (const stream of [child.stdout, child.stderr]) {
            let rest = '';
            stream.setEncoding('utf8');
            stream.on('data', (data: string) => {
                const parts = (rest + data).split(/\r?\n|\r/);
                rest = parts.pop()!.slice(-LONGEST);
                parts.forEach(part => this.add(entry, part));
            });
            stream.on('end', () => rest && this.add(entry, rest));
        }
        const finish = (exitCode: number | null) => {
            // Durdurulan komut kayıttan çoktan ayrılmıştır.
            if (entry.child !== child) {
                return;
            }
            entry.child = undefined;
            entry.state = { ...entry.state, status: exitCode === 0 ? 'off' : 'err', url: undefined, exitCode };
        };
        child.on('error', error => {
            this.add(entry, error.message);
            finish(null);
        });
        child.on('close', finish);
    }

    protected add(entry: Running, raw: string): void {
        const text = plain(raw).slice(0, LONGEST);
        if (!text.trim()) {
            return;
        }
        const error = looksWrong(text);
        entry.lines.push({ at: Date.now(), text, ...(error ? { error } : {}) });
        entry.lines.splice(0, entry.lines.length - KEEP);
        const url = entry.state.url ?? (entry.child ? localAddress(text) : undefined);
        entry.state = { ...entry.state, ...(url ? { url } : {}), ...(error ? { problem: text.trim() } : {}) };
    }

    async stop(id: string): Promise<void> {
        const entry = this.servers.get(id);
        const child = entry?.child;
        if (!entry || !child) {
            return;
        }
        entry.child = undefined;
        entry.state = { id, status: 'off' };
        child.stdin?.end();
    }

    async states(): Promise<ServerState[]> {
        return [...this.servers.values()].map(entry => entry.state);
    }

    async log(id: string): Promise<LogLine[]> {
        return this.servers.get(id)?.lines ?? [];
    }

    dispose(): void {
        process.removeListener('exit', this.quit);
        for (const id of [...this.servers.keys()]) {
            this.stop(id);
        }
    }
}
