// Uçtan uca denemelerin ortak parçaları.
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const root = resolve(import.meta.dirname, '..');

/** Windows'un kısa (8.3) yolu dosya izleme olaylarıyla eşleşmez; uzun yol döner. */
export const makeTemp = () => realpathSync.native(mkdtempSync(join(tmpdir(), 'patchway-')));

/** Denemeyi bir Claude Code oturumu başlatırsa onun değişkenleri uygulamaya geçmesin. */
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('CLAUDE')));

export async function startApp(temp) {
    // PATCHWAY_EXE verilirse geliştirme klasörü yerine kurulu (paketlenmiş) uygulama denenir.
    const packaged = process.env.PATCHWAY_EXE;
    const app = await electron.launch({
        // `electron` paketi çalıştığı sistemin program yolunu verir.
        executablePath: packaged ?? createRequire(import.meta.url)('electron'),
        // Ekran ölçeği ve pencerenin arkada kalması denemeyi etkilemesin.
        args: [...process.platform === 'linux' && process.env.CI ? ['--no-sandbox'] : [], `--user-data-dir=${join(temp, 'userdata')}`, '--force-device-scale-factor=1', '--lang=tr', '--disable-features=CalculateNativeWinOcclusion',
            '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', ...packaged ? [] : [join(root, 'electron-app')]],
        env: { ...cleanEnv(), THEIA_CONFIG_DIR: join(temp, 'config') },
    });
    const page = await app.firstWindow();
    // Deneme penceresi ekranın dışında durur: kullanıcıyı rahatsız etmez, dokunulup bozulmaz.
    if (!process.env.PATCHWAY_SHOW) {
        await page.waitForLoadState('domcontentloaded');
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(window => {
            window.unmaximize();
            window.setPosition(-4000, 0);
        }));
    }
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    return { app, page, errors };
}

export async function ready(page) {
    await page.locator('#theia-app-shell').waitFor({ timeout: 60000 });
    await page.locator('.theia-preload').waitFor({ state: 'hidden', timeout: 60000 });
}

export async function openProject(page, project) {
    await page.evaluate(path => { location.hash = encodeURI(path); }, project);
    await page.reload();
    await ready(page);
    await page.waitForTimeout(3000);
    const trust = page.getByRole('button', { name: /^(Yes|Trust)/ }).first();
    if (await trust.isVisible().catch(() => false)) {
        await trust.click();
    }
}

export async function until(check, message, timeout = 20000) {
    const end = Date.now() + timeout;
    while (!check()) {
        if (Date.now() > end) {
            throw new Error(message);
        }
        await new Promise(done => setTimeout(done, 100));
    }
}

/** Odaktaki terminale bir satır yazıp Enter'a basar. */
export async function enter(page, text) {
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
}
