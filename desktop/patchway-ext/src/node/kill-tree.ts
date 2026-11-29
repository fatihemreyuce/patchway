import { ChildProcess, spawn } from 'node:child_process';

/** Windows dışında süreç kendi grubunda başlatılır ki alt süreçleriyle birlikte durdurulabilsin. */
export const OWN_GROUP = process.platform !== 'win32';

/** Kabuğu kapatmak alt süreçleri bırakır; ağacın tamamı sonlandırılır. */
export function killTree(child: ChildProcess): void {
    if (!child.pid) {
        return;
    }
    if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
        return;
    }
    try {
        process.kill(-child.pid, 'SIGKILL');
    } catch {
        // Grup yoksa veya süreç bitmişse yalnızca kendisi denenir.
        child.kill('SIGKILL');
    }
}
