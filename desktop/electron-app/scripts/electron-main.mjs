// Yerleşik dil eklentilerinin yerini bildirip Theia'nın ana sürecini başlatır.
import { app } from 'electron';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { applyLoginPath } from './login-path.mjs';

if (process.platform !== 'win32') {
    applyLoginPath();
}

// Kurulu uygulama kendi ayar klasörünü kullanır: başka Theia araçlarının ve geliştirme
// sürümünün ayarları ile son açılan projesi ona geçmez.
if (app.isPackaged) {
    // Uygulama içi güncelleme yalnızca kurulu pakette yapılır.
    process.env.PATCHWAY_PACKAGED = '1';
    process.env.THEIA_CONFIG_DIR ??= join(homedir(), '.patchway-ide');
}

// Kurulu uygulamada eklentiler kaynak klasörünün yanında durur.
const plugins = app.isPackaged ? join(process.resourcesPath, 'plugins') : join(import.meta.dirname, '../../plugins');
process.env.THEIA_DEFAULT_PLUGINS ??= `local-dir:${plugins}`;
// Geliştirme sürümünde pencere ve görev çubuğu da Patchway simgesini gösterir.
app.on('browser-window-created', (_, window) => {
    // macOS'ta pencere simgesi yoktur; Linux ico dosyası okumaz.
    if (process.platform !== 'darwin') {
        window.setIcon(join(import.meta.dirname, `../resources/icon.${process.platform === 'win32' ? 'ico' : 'png'}`));
    }
});

// Canlı önizleme: gömülen sayfa yalnızca bu bilgisayardan gelir ve uygulamaya erişemez.
const local = address => {
    try {
        const url = new URL(address);
        return /^https?:$/.test(url.protocol) && /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)$/.test(url.hostname);
    } catch {
        return false;
    }
};
app.on('web-contents-created', (_, contents) => {
    contents.on('will-attach-webview', (event, preferences, params) => {
        delete preferences.preload;
        Object.assign(preferences, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true });
        if (!local(params.src) || params.partition !== 'persist:patchway-onizleme') {
            event.preventDefault();
        }
    });
    if (contents.getType() !== 'webview') {
        return;
    }
    contents.session.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
    // Theia her sayfa içi gezinmeyi engeller; önizlemede yerel adreslere izin verilir. Onun
    // dinleyicisi bizimkinden sonra eklendiği için bir sonraki turda değiştirilir.
    setImmediate(() => {
        const guard = (event, address) => {
            if (!local(address ?? event.url)) {
                event.preventDefault();
            }
        };
        contents.removeAllListeners('will-navigate');
        contents.on('will-navigate', guard);
        contents.on('will-redirect', guard);
        contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    });
});
await import('../lib/backend/electron-main.js');
