/*
 * Uzun süren komutun gözetçisi; `node -e` ile ayrı süreçte çalışır. Uygulama zorla kapatıldığında
 * arka ucun temizlik kodu çalışmaz, ama gözetçinin giriş borusu kapanır; komut ve alt süreçleri
 * bununla sonlandırılır.
 */
export const SUPERVISOR = `
const { spawn } = require('node:child_process');
const windows = process.platform === 'win32';
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(process.argv[1], { shell: true, windowsHide: true, detached: !windows, env, stdio: ['ignore', 'inherit', 'inherit'] });
let stopping = false;
const stop = () => {
    if (stopping) return;
    stopping = true;
    if (windows) {
        spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('close', () => process.exit(0));
    } else {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
        process.exit(0);
    }
};
process.stdin.on('end', stop).on('error', stop).on('close', stop).resume();
child.on('error', error => { console.error(error.message); process.exit(1); });
child.on('close', code => stopping || process.exit(code === null ? 1 : code));
`;
