// Aşama 0 kabul denemesi: gerçek Electron uygulaması, gerçek dosya ve gerçek PowerShell.
// Claude Code çalıştırılmaz; hook olayları betiğe elle verilir.
// Kullanım: npm run e2e -- [ekran görüntüsü klasörü]
import { _electron as electron } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
// Windows'un kısa (8.3) yolu dosya izleme olaylarıyla eşleşmez; uzun yol kullanılır.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'patchway-')));
const project = join(temp, 'örnek proje çğş');
const shots = resolve(process.argv[2] ?? join(temp, 'goruntu'));
mkdirSync(project, { recursive: true });
mkdirSync(shots, { recursive: true });
const source = join(project, 'merhaba.ts');
writeFileSync(source, 'export const selam = "merhaba";\r\n');

const app = await electron.launch({
    executablePath: join(root, 'node_modules/electron/dist/electron.exe'),
    args: [`--user-data-dir=${join(temp, 'userdata')}`, join(root, 'electron-app')],
    env: { ...process.env, THEIA_CONFIG_DIR: join(temp, 'config') },
});
const results = [];
const errors = [];
let page;

async function step(name, run) {
    try {
        const detail = await run();
        results.push(`PASS ${name}${detail ? ` (${detail})` : ''}`);
    } catch (error) {
        results.push(`FAIL ${name}: ${error.message.split('\n')[0]}`);
        await page?.screenshot({ path: join(shots, `hata-${results.length}.png`) });
    }
}
async function until(check, message, timeout = 20000) {
    const end = Date.now() + timeout;
    while (!check()) {
        if (Date.now() > end) {
            throw new Error(message);
        }
        await new Promise(done => setTimeout(done, 200));
    }
}
const ready = async () => {
    await page.locator('#theia-app-shell').waitFor({ timeout: 60000 });
    await page.locator('.theia-preload').waitFor({ state: 'hidden', timeout: 60000 });
};
async function trust() {
    const yes = page.getByRole('button', { name: /^(Yes|Trust)/ });
    if (await yes.first().isVisible().catch(() => false)) {
        await yes.first().click();
    }
}

try {
    page = await app.firstWindow();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);

    await step('klasör açılır', async () => {
        await ready();
        await page.evaluate(path => { location.hash = encodeURI(path); }, project);
        await page.reload();
        await ready();
        await page.waitForTimeout(3000);
        await trust();
        await page.locator('.theia-TreeNode', { hasText: 'merhaba.ts' }).first().waitFor();
    });

    await step('dört bölge görünür ve Patchway teması etkin', async () => {
        await page.locator('#patchway-tasks').waitFor();
        await page.locator('.xterm').first().waitFor();
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-sideBar-background').trim().toLowerCase() === '#1b1924', undefined, { timeout: 10000 });
    });

    await step('dosya düzenlenip diske kaydedilir', async () => {
        await page.locator('.theia-TreeNode', { hasText: 'merhaba.ts' }).first().dblclick();
        await page.locator('.monaco-editor .view-lines').first().click();
        await page.keyboard.press('Control+End');
        await page.keyboard.type('// kaydedildi: ığüşöç');
        await page.keyboard.press('Control+s');
        await until(() => readFileSync(source, 'utf8').includes('// kaydedildi: ığüşöç'), 'dosya diskte değişmedi');
        if (!readFileSync(source, 'utf8').includes('";\r\n')) {
            throw new Error('CRLF korunmadı');
        }
    });

    await step('tek terminal sekmesi açılır', async () => {
        const tabs = await page.locator('#theia-bottom-content-panel .lm-TabBar-tabLabel').allInnerTexts();
        const shells = tabs.filter(label => label !== 'Problems');
        if (shells.join() !== 'PowerShell') {
            throw new Error(`sekmeler: ${tabs.join(', ')}`);
        }
    });

    await step('gerçek PowerShell komut çalıştırır', async () => {
        await page.locator('.xterm').first().click();
        await page.keyboard.type('Set-Content -Path kanit.txt -Encoding utf8 -Value "$($PSVersionTable.PSEdition)|$((Get-Location).Path)"');
        await page.keyboard.press('Enter');
        const proof = join(project, 'kanit.txt');
        await until(() => existsSync(proof) && readFileSync(proof, 'utf8').trim().length > 0, 'kanit.txt oluşmadı');
        const text = readFileSync(proof, 'utf8').trim();
        if (!text.endsWith('örnek proje çğş')) {
            throw new Error(`çalışma klasörü yanlış: ${text}`);
        }
        return `PowerShell ${text.split('|')[0]}`;
    });
    await page.screenshot({ path: join(shots, 'desktop-baglanmadan.png') });

    await step('yeni terminal de PowerShell açar', async () => {
        await page.locator('.lm-MenuBar-itemLabel', { hasText: /^Terminal$/ }).click();
        await page.locator('.lm-Menu-itemLabel', { hasText: /^New Terminal$/ }).click();
        await page.waitForTimeout(3000);
        const tabs = page.locator('#theia-bottom-content-panel .lm-TabBar-tab');
        if (await tabs.count() !== 3) {
            throw new Error(`yeni sekme açılmadı: ${(await tabs.allInnerTexts()).join(', ')}`);
        }
        await page.keyboard.type('Set-Content -Path ikinci.txt -Encoding utf8 -Value $PSVersionTable.PSVersion.Major');
        await page.keyboard.press('Enter');
        await until(() => existsSync(join(project, 'ikinci.txt')), 'yeni terminal PowerShell komutunu çalıştırmadı');
    });

    await step('Claude Code bağlantısı onayla kurulur', async () => {
        const panel = page.locator('#patchway-tasks');
        await panel.getByRole('button', { name: 'Claude Code’u bağla' }).click();
        if (existsSync(join(project, '.claude'))) {
            throw new Error('onaydan önce dosya yazıldı');
        }
        await page.locator('.dialogBlock').getByRole('button', { name: 'Bağla', exact: true }).click();
        await until(() => existsSync(join(project, '.claude/settings.local.json')), 'ayar yazılmadı');
        await panel.getByText('Bağlı.').waitFor();
        await page.waitForTimeout(1500);
    });

    const hook = event => {
        const result = spawnSync('node', [join(project, '.patchway/hook.mjs')], {
            input: JSON.stringify({ session_id: 'deneme', ...event }), encoding: 'utf8',
        });
        if (result.status !== 0 || result.stdout) {
            throw new Error(`hook betiği: ${result.status} ${result.stderr}`);
        }
    };

    await step('hook olayları panele canlı yansır', async () => {
        const panel = page.locator('#patchway-tasks');
        hook({ hook_event_name: 'UserPromptSubmit', prompt: 'selam metnini düzelt' });
        await panel.getByText('selam metnini düzelt').waitFor();
        await panel.getByText('Çalışıyor').waitFor();
        hook({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: source } });
        await panel.getByText('merhaba.ts').waitFor();
        hook({ hook_event_name: 'Stop', last_assistant_message: 'Metni güncelledim.' });
        await panel.getByText('İnceleme bekliyor').waitFor();
        await panel.getByText('Metni güncelledim.').waitFor();
    });
    await page.screenshot({ path: join(shots, 'desktop-gorev.png') });
} finally {
    await app.close();
}
console.log(results.join('\n'));
console.log(`sayfa hataları: ${errors.length ? errors.join(' | ') : 'yok'}`);
console.log(`görüntüler: ${shots}`);
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
