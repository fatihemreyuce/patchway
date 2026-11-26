// Aşama 0 kabul denemesi: gerçek Electron uygulaması, gerçek dosya ve gerçek PowerShell.
// Claude Code çalıştırılmaz; hook olayları betiğe elle verilir.
// Kullanım: npm run e2e -- [ekran görüntüsü klasörü]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { enter, makeTemp, openProject, ready, startApp, until } from './ortak.mjs';

const temp = makeTemp();
const project = join(temp, 'örnek proje çğş');
const shots = resolve(process.argv[2] ?? join(temp, 'goruntu'));
mkdirSync(project, { recursive: true });
mkdirSync(shots, { recursive: true });
const source = join(project, 'merhaba.ts');
const settings = join(project, '.claude/settings.local.json');
writeFileSync(source, 'export const selam = "merhaba";\r\n');

const { app, page, errors } = await startApp(temp);
const results = [];

async function step(name, run) {
    try {
        const detail = await run();
        results.push(`PASS ${name}${detail ? ` (${detail})` : ''}`);
    } catch (error) {
        results.push(`FAIL ${name}: ${error.message.split('\n')[0]}`);
        await page.screenshot({ path: join(shots, `hata-${results.length}.png`) });
    }
}
const file = name => join(project, name);
const text = name => readFileSync(file(name), 'utf8').trim();
const written = name => () => existsSync(file(name)) && text(name).length > 0;

try {
    await step('klasör açılır', async () => {
        await ready(page);
        await openProject(page, project);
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
        await enter(page, 'Set-Content -Path kanit.txt -Encoding utf8 -Value "$($PSVersionTable.PSEdition)|$((Get-Location).Path)"');
        await until(written('kanit.txt'), 'kanit.txt oluşmadı');
        if (!text('kanit.txt').endsWith('örnek proje çğş')) {
            throw new Error(`çalışma klasörü yanlış: ${text('kanit.txt')}`);
        }
        return `PowerShell ${text('kanit.txt').split('|')[0]}`;
    });

    await step('Ctrl+C uzun süren komutu durdurur', async () => {
        await enter(page, 'Start-Sleep -Seconds 120; Set-Content -Path kesilmedi.txt -Value 1');
        await page.waitForTimeout(2000);
        await page.keyboard.press('Control+c');
        await page.waitForTimeout(1000);
        await enter(page, 'Set-Content -Path kesildi.txt -Value 1');
        await until(written('kesildi.txt'), 'Ctrl+C sonrası yeni komut çalışmadı');
        if (existsSync(file('kesilmedi.txt'))) {
            throw new Error('kesilen komutun devamı çalıştı');
        }
    });

    await step('etkileşimli istem yanıt alır', async () => {
        await enter(page, '$ad = Read-Host "adin"; Set-Content -Path istem.txt -Encoding utf8 -Value $ad');
        await page.waitForTimeout(2000);
        await enter(page, 'Ayşe Çığ');
        await until(written('istem.txt'), 'istem yanıtlanmadı');
        if (!text('istem.txt').endsWith('Ayşe Çığ')) {
            throw new Error(`yanıt bozuldu: ${text('istem.txt')}`);
        }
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
        await enter(page, 'Set-Content -Path ikinci.txt -Encoding utf8 -Value $PSVersionTable.PSVersion.Major');
        await until(written('ikinci.txt'), 'yeni terminal PowerShell komutunu çalıştırmadı');
    });

    const panel = page.locator('#patchway-tasks');
    const confirm = name => page.locator('.dialogBlock').getByRole('button', { name, exact: true }).click();

    await step('Claude Code bağlantısı onayla kurulur', async () => {
        await panel.getByRole('button', { name: 'Claude Code’u bağla' }).click();
        if (existsSync(join(project, '.claude'))) {
            throw new Error('onaydan önce dosya yazıldı');
        }
        await confirm('Bağla');
        await until(() => existsSync(settings), 'ayar yazılmadı');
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
    const reply = [
        '`merhaba.ts` dosyasını güncelledim ve testleri çalıştırdım.', '',
        '| İşlev | Ne yapar |', '|---|---|', '| `selam` | Selam metnini verir |', '',
        '![iz](https://patchway.invalid/iz.png)', '',
        'Bu paragraf, yanıtın kısaltılmasını sağlayacak kadar uzun tutuldu; devamı düğmeyle açılır.',
    ].join('\n');

    await step('hook olayları panele canlı yansır', async () => {
        hook({ hook_event_name: 'UserPromptSubmit', prompt: 'selam metnini düzelt @merhaba.ts' });
        await panel.getByText('selam metnini düzelt').waitFor();
        await panel.getByText('Çalışıyor').waitFor();
        hook({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: source } });
        hook({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'npm test', description: 'Testleri çalıştırır' } });
        for (const [label, target] of [['Eklendi', 'merhaba.ts'], ['Düzenledi', 'merhaba.ts'], ['Çalıştırdı', 'Testleri çalıştırır']]) {
            await panel.locator('.pw-steps li', { hasText: label }).filter({ hasText: target }).waitFor();
        }
        hook({ hook_event_name: 'Stop', last_assistant_message: reply });
        await panel.getByText('İnceleme bekliyor').waitFor();
    });

    await step('yanıt biçimlendirilir, görsel yüklenmez', async () => {
        await panel.locator('.pw-markdown table td', { hasText: 'Selam metnini verir' }).waitFor();
        if (await panel.locator('.pw-markdown img').count()) {
            throw new Error('görsel eklendi');
        }
        if ((await panel.innerText()).includes('|---|')) {
            throw new Error('ham Markdown görünüyor');
        }
        await panel.getByRole('button', { name: 'Tamamını göster' }).click();
        await panel.getByRole('button', { name: 'Kısalt' }).waitFor();
    });
    await page.screenshot({ path: join(shots, 'desktop-gorev.png') });

    await step('eski bağlantı onayla güncellenir', async () => {
        const current = readFileSync(settings, 'utf8');
        writeFileSync(settings, current.replace('Read|Edit|Write|Bash|PowerShell', 'Read|Edit|Write'));
        await panel.getByRole('button', { name: 'Bağlantıyı güncelle' }).click();
        await confirm('Güncelle');
        await until(() => readFileSync(settings, 'utf8') === current, 'ayar güncellenmedi');
        await panel.getByRole('button', { name: 'Bağlantıyı güncelle' }).waitFor({ state: 'detached' });
    });
} finally {
    await app.close();
}
console.log(results.join('\n'));
console.log(`sayfa hataları: ${errors.length ? errors.join(' | ') : 'yok'}`);
console.log(`görüntüler: ${shots}`);
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
