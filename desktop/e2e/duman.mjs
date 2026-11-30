// Üç sistemde de çalışan kısa deneme: uygulama açılır, gerçek kabuk komut çalıştırır, Claude Code
// bağlantısı kurulur ve taklit olaylarla inceleme, komut bekçisi ve dil değişimi denenir.
// Gerçek ajan çalıştırılmaz. Kullanım: npm run duman -- [ekran görüntüsü klasörü]
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { enter, makeTemp, openProject, ready, startApp, until } from './ortak.mjs';

const temp = makeTemp();
const project = join(temp, 'örnek proje çğş');
const shots = resolve(process.argv[2] ?? join(temp, 'goruntu'));
mkdirSync(project, { recursive: true });
mkdirSync(shots, { recursive: true });
const file = name => join(project, name);
writeFileSync(file('merhaba.ts'), 'export const selam = "merhaba";\n');
// Tırnak kuralları kabuklara göre değiştiği için komut dosyadan çalıştırılır.
writeFileSync(file('kabuk.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('kabuk.txt', 'calisti');\n");

const { app, page, errors } = await startApp(temp);
// Küçük ekranlı derleme makinelerinde pencere paneller sığmayacak kadar dar açılır.
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(window => window.setContentSize(1280, 720)));
const results = [];
async function step(name, run) {
    try {
        await run();
        results.push(`PASS ${name}`);
    } catch (error) {
        results.push(`FAIL ${name}: ${error.message.split('\n')[0]}`);
        await page.screenshot({ path: join(shots, `hata-${results.length}.png`) }).catch(() => undefined);
    }
    console.log(results.at(-1));
}
const panel = page.locator('#patchway-tasks');
const confirm = name => page.locator('.dialogBlock').getByRole('button', { name, exact: true }).click();
const hook = event => {
    const result = spawnSync('node', [file('.patchway/hook.mjs')], { input: JSON.stringify({ session_id: 'duman', ...event }), encoding: 'utf8' });
    if (result.status !== 0 || result.stdout) {
        throw new Error(`hook betiği: ${result.status} ${result.stderr}`);
    }
};

try {
    await step('uygulama açılır, proje görünür ve üst çubuk yerindedir', async () => {
        await ready(page);
        await openProject(page, project);
        await page.locator('#patchway-header').getByText('örnek proje çğş').waitFor({ timeout: 60000 });
        await page.locator('#patchway-run').waitFor();
        await page.waitForTimeout(2500);
        await page.keyboard.press('Escape');
        await page.addStyleTag({ content: '#patchway-tour { display: none !important }' });
        await page.screenshot({ path: join(shots, `${process.platform}-acilis.png`) });
    });

    await step('sistemin kabuğu komut çalıştırır', async () => {
        const agents = page.locator('.pw-agents');
        await agents.locator('.pw-agent-row', { hasText: 'Terminal' }).first().click();
        await agents.locator('.xterm').waitFor({ timeout: 30000 });
        await page.waitForTimeout(4000);
        await agents.locator('.xterm').click();
        await enter(page, 'node kabuk.mjs');
        await until(() => existsSync(file('kabuk.txt')), 'kabuk komutu çalışmadı', 30000);
        await page.screenshot({ path: join(shots, `${process.platform}-terminal.png`) });
        await page.getByRole('button', { name: /terminalini kapat/ }).first().click();
    });

    await step('Claude Code bağlanır, görev incelenir ve geri alınır', async () => {
        await panel.getByRole('button', { name: 'Claude Code’u bağla' }).click();
        await confirm('Bağla');
        await panel.getByText('Henüz görev yok.').waitFor({ timeout: 30000 });
        hook({ hook_event_name: 'UserPromptSubmit', prompt: 'selamı değiştir' });
        writeFileSync(file('merhaba.ts'), 'export const selam = "ajan";\n');
        hook({ hook_event_name: 'Stop', last_assistant_message: 'Tamam.' });
        await panel.getByText('selamı değiştir').waitFor({ timeout: 30000 });
        const card = panel.locator('.pw-task', { hasText: 'selamı değiştir' });
        if (await card.locator('.pw-summary').getAttribute('aria-expanded') !== 'true') {
            await card.locator('.pw-summary').click();
        }
        await card.getByRole('button', { name: 'Tümünü geri al' }).click();
        await until(() => readFileSync(file('merhaba.ts'), 'utf8').includes('"merhaba"'), 'geri alınmadı', 30000);
        await page.screenshot({ path: join(shots, `${process.platform}-inceleme.png`) });
    });

    await step('komut bekçisi sorar ve engeller', async () => {
        await until(() => existsSync(file('.patchway/guard/alive')) && existsSync(file('.patchway/guard.json')), 'bekçi hazır değil', 30000);
        const answer = new Promise(done => {
            const child = spawn('node', [file('.patchway/hook.mjs')]);
            let output = '';
            child.stdout.on('data', chunk => output += chunk);
            child.on('close', () => done(output ? JSON.parse(output).hookSpecificOutput : undefined));
            child.stdin.end(JSON.stringify({ session_id: 'duman', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'rm -rf dist' } }));
        });
        await page.locator('.pw-guard-command').waitFor({ timeout: 30000 });
        await page.screenshot({ path: join(shots, `${process.platform}-bekci.png`) });
        await confirm('Engelle');
        if ((await answer)?.permissionDecision !== 'deny') {
            throw new Error('engel iletilmedi');
        }
    });

    await step('arayüz dili İngilizceye geçer', async () => {
        const settings = page.locator('#patchway-settings');
        // Bildirimler penceredeki düğmeyi örtebilir.
        await page.addStyleTag({ content: '.theia-notifications-container { display: none !important }' });
        await page.locator('#patchway-run button').last().click();
        await settings.locator('nav button', { hasText: 'Dil' }).click();
        await settings.locator('button[data-language="en"]').click();
        await settings.locator('.pw-lang-go').click();
        await page.locator('.dialogBlock .theia-button.main').click();
        await page.waitForFunction(() => document.documentElement.lang === 'en', undefined, { timeout: 60000 });
        await ready(page);
        await page.locator('#patchway-run').getByRole('button', { name: /Files/ }).waitFor({ timeout: 30000 });
        await page.screenshot({ path: join(shots, `${process.platform}-ingilizce.png`) });
    });
} finally {
    console.log('sayfa hataları:', errors.join(' | ').slice(0, 800) || 'yok');
    await app.close().catch(() => undefined);
}
process.exit(results.some(result => result.startsWith('FAIL')) ? 1 : 0);
