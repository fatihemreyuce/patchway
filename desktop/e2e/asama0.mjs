// Aşama 0 kabul denemesi: gerçek Electron uygulaması, gerçek dosya ve gerçek PowerShell.
// Claude Code çalıştırılmaz; hook olayları betiğe elle verilir.
// Kullanım: npm run e2e -- [ekran görüntüsü klasörü]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
// Adımlar bittikçe yazdırılır; takılırsa nerede kaldığı görülür.
const results = [];

async function step(name, run) {
    try {
        const detail = await run();
        results.push(`PASS ${name}${detail ? ` (${detail})` : ''}`);
        console.log(results.at(-1));
    } catch (error) {
        results.push(`FAIL ${name}: ${error.message.split('\n')[0]}`);
        console.log(results.at(-1));
        await page.screenshot({ path: join(shots, `hata-${results.length}.png`) });
    }
}
const file = name => join(project, name);
const raw0 = name => readFileSync(file(name), 'utf8');
const text = name => readFileSync(file(name), 'utf8').trim();
const written = name => () => existsSync(file(name)) && text(name).length > 0;

try {
    await step('klasör açılır', async () => {
        await ready(page);
        await openProject(page, project);
        await page.locator('.theia-TreeNode', { hasText: 'merhaba.ts' }).first().waitFor();
    });

    await step('yeni düzen: proje, değişiklikler, ajan terminali ve koyu tema', async () => {
        await page.locator('#theia-left-side-panel #patchway-tasks').waitFor();
        await page.locator('#theia-right-side-panel .pw-agents').waitFor();
        await page.locator('#patchway-run').waitFor();
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-sideBar-background').trim().toLowerCase() === '#2b2d30', undefined, { timeout: 10000 });
        if (await page.locator('#theia-bottom-content-panel .xterm').first().isVisible()) {
            throw new Error('alt panel açık başladı');
        }
        await page.screenshot({ path: join(shots, 'desktop-baslangic.png') });
        await page.keyboard.press('Control+j');
        await page.locator('#theia-bottom-content-panel .xterm').first().waitFor();
    });

    await step('açık ve koyu tema arasında geçilir', async () => {
        const toggle = page.locator('#patchway-run').getByRole('button', { name: 'Koyu / açık temayı değiştir' });
        await toggle.click();
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-sideBar-background').trim().toLowerCase() === '#f7f8fa', undefined, { timeout: 10000 });
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(shots, 'desktop-acik.png') });
        await toggle.click();
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-sideBar-background').trim().toLowerCase() === '#2b2d30', undefined, { timeout: 10000 });
    });

    await step('profilde kalan eski tema kaydı yeni renkleri ezmez', async () => {
        // Önceki sürümün aynı kimlikle sakladığı mor temayı taklit eder.
        await page.evaluate(() => new Promise((done, fail) => {
            const open = indexedDB.open('theia-monaco');
            open.onerror = () => fail(open.error);
            open.onsuccess = () => {
                const store = open.result.transaction('themes', 'readwrite').objectStore('themes');
                const read = store.get('patchway');
                read.onsuccess = () => {
                    read.result.data.colors['sideBar.background'] = '#1c1a24';
                    store.put(read.result).onsuccess = () => done();
                };
            };
        }));
        await page.reload();
        await ready(page);
        await page.waitForTimeout(4000);
        const colour = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-sideBar-background').trim().toLowerCase());
        if (colour !== '#2b2d30') {
            throw new Error(`eski renk geldi: ${colour}`);
        }
        await page.screenshot({ path: join(shots, 'desktop-eski-profil.png') });
    });

    await step('sağdaki ajan paneli proje klasöründe terminal açar', async () => {
        const agents = page.locator('.pw-agents');
        await agents.locator('.pw-agent-shell').click();
        await agents.locator('.xterm').waitFor();
        await page.waitForTimeout(2500);
        await agents.locator('.xterm').click();
        await enter(page, 'Set-Content -Path ajan.txt -Encoding utf8 -Value (Get-Location).Path');
        await until(written('ajan.txt'), 'ajan terminali komut çalıştırmadı');
        if (!text('ajan.txt').endsWith('örnek proje çğş')) {
            throw new Error(`yanlış klasör: ${text('ajan.txt')}`);
        }
        await page.screenshot({ path: join(shots, 'desktop-ajan.png') });
        await agents.getByRole('button', { name: 'PowerShell terminalini kapat' }).click();
        await agents.getByRole('button', { name: 'claude başlat' }).last().waitFor();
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
        await page.locator('#theia-bottom-content-panel .xterm').first().click();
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

    await step('TypeScript renklendirilir, hata bulunur ve tanıma gidilir', async () => {
        writeFileSync(file('tanim.ts'), 'export function topla(a: number, b: number): number {\r\n  return a + b;\r\n}\r\n');
        writeFileSync(file('kullanim.ts'), "import { topla } from './tanim';\r\n\r\nexport const yanlis: string = topla(1, 2);\r\n");
        await page.locator('#files .theia-TreeNode', { hasText: 'kullanim.ts' }).first().dblclick();
        await page.locator('#theia-statusBar', { hasText: 'TypeScript' }).waitFor({ timeout: 90000 });
        const editor = page.locator('.monaco-editor:visible').filter({ hasText: 'yanlis' }).first();
        // Tür hatası dil sunucusundan gelir.
        await editor.locator('.squiggly-error').first().waitFor({ timeout: 90000 });
        const colors = await editor.locator('.view-line span span').evaluateAll(
            spans => new Set(spans.map(span => getComputedStyle(span).color)).size);
        if (colors < 3) {
            throw new Error(`yalnızca ${colors} renk`);
        }
        await page.screenshot({ path: join(shots, 'desktop-dil.png') });
        await editor.locator('.view-line span span', { hasText: 'topla' }).last().click();
        await page.keyboard.press('F12');
        await page.locator('.lm-TabBar-tab.lm-mod-current .lm-TabBar-tabLabel', { hasText: 'tanim.ts' }).waitFor({ timeout: 30000 });
    });

    const tree = page.locator('#files');
    const node = label => tree.locator('.theia-TreeNode', { hasText: label }).first();
    const newDialog = page.locator('.pw-new');

    await step('proje paneli başlığı, simgeleri ve araç düğmeleri', async () => {
        await page.locator('#explorer-view-container, #theia-left-side-panel').first().waitFor();
        await page.locator('#theia-left-side-panel', { hasText: 'örnek proje çğş' }).waitFor();
        await node('merhaba.ts').locator('.pw-icon-ts').waitFor();
        if (await page.locator('#theia-left-side-panel .theia-view-container-part-header:visible', { hasText: 'Open Editors' }).count()) {
            throw new Error('açık düzenleyiciler bölümü görünüyor');
        }
    });

    await step('Alt+Insert ile iç içe React bileşeni oluşturulur', async () => {
        await node('merhaba.ts').click();
        await page.keyboard.press('Alt+Insert');
        await newDialog.locator('.pw-new-input').fill('arayuz/sepet-karti');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await newDialog.locator('.pw-new-preview', { hasText: 'arayuz/sepet-karti.tsx' }).waitFor();
        await page.screenshot({ path: join(shots, 'desktop-yeni.png') });
        await page.keyboard.press('Enter');
        await until(() => existsSync(file('arayuz/sepet-karti.tsx')), 'dosya oluşmadı');
        if (!raw0('arayuz/sepet-karti.tsx').includes('export function SepetKarti()')) {
            throw new Error('iskelet yok');
        }
        await node('sepet-karti.tsx').waitFor();
        await page.locator('.lm-TabBar-tabLabel', { hasText: 'sepet-karti.tsx' }).waitFor();
    });

    await step('var olan adın üzerine yazılmaz', async () => {
        await node('merhaba.ts').click();
        await page.keyboard.press('Alt+Insert');
        await newDialog.locator('.pw-new-input').fill('merhaba.ts');
        await newDialog.getByText('aynı adda').waitFor();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(500);
        if (!await newDialog.isVisible() || !raw0('merhaba.ts').includes('selam')) {
            throw new Error('kabul edildi');
        }
        await page.keyboard.press('Escape');
        await newDialog.waitFor({ state: 'detached' });
    });

    await step('sağ tık Yeni ile seçili klasöre klasör eklenir', async () => {
        await node('arayuz').click({ button: 'right' });
        await page.locator('.lm-Menu-itemLabel', { hasText: /^Yeni…$/ }).click();
        await newDialog.locator('.pw-new-input').fill('parcalar/');
        await page.keyboard.press('Enter');
        await until(() => existsSync(file('arayuz/parcalar')), 'klasör oluşmadı');
    });

    await step('Shift+F6 yeniden adlandırma penceresini açar', async () => {
        await node('sepet-karti.tsx').click();
        await page.keyboard.press('Shift+F6');
        await page.locator('.dialogBlock', { hasText: /Rename/ }).waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.dialogBlock').waitFor({ state: 'detached' });
    });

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

    await step('bağlanınca ilk kopya arka planda hazırlanır', async () => {
        const copy = createHash('sha256').update(readFileSync(source)).digest('hex');
        await until(() => existsSync(join(project, '.patchway/blobs', copy)), 'kopya oluşmadı');
        if (existsSync(join(project, '.patchway/events.jsonl'))) {
            throw new Error('olay yazılmış');
        }
    });

    const hook = event => {
        const result = spawnSync('node', [join(project, '.patchway/hook.mjs')], {
            input: JSON.stringify({ session_id: 'deneme', ...event }), encoding: 'utf8',
        });
        if (result.status !== 0 || result.stdout) {
            throw new Error(`hook betiği: ${result.status} ${result.stderr}`);
        }
    };

    await step('hook olayları değişiklikler bölümüne canlı yansır', async () => {
        hook({ hook_event_name: 'UserPromptSubmit', prompt: 'selam metnini düzelt' });
        await panel.getByText('selam metnini düzelt').waitFor();
        await panel.getByText('Çalışıyor').waitFor();
        hook({ hook_event_name: 'Stop', last_assistant_message: 'Tamam.' });
        await panel.getByText('İnceleme bekliyor').waitFor();
        await panel.getByText('Dosya değişmedi').waitFor();
    });

    // İnceleme döngüsü: görev başı görüntüsü, "ajanın" değişiklikleri, görev sonu görüntüsü.
    const review = panel.locator('.pw-task', { hasText: 'inceleme görevi' });
    const row = name => review.locator('.pw-changes li', { hasText: name });
    const press = (name, button) => row(name).locator('.pw-row').getByRole('button', { name: button, exact: true }).click();
    const raw = name => readFileSync(file(name), 'utf8');
    const task = (title, change) => {
        hook({ session_id: title, hook_event_name: 'UserPromptSubmit', prompt: title });
        change();
        hook({ session_id: title, hook_event_name: 'Stop', last_assistant_message: 'Tamam.' });
    };

    await step('görevin değiştirdiği dosyalar listelenir', async () => {
        writeFileSync(file('degisen.txt'), 'eski satır\r\n');
        writeFileSync(file('silinen.txt'), 'silinecek');
        task('inceleme görevi', () => {
            writeFileSync(file('degisen.txt'), 'ajan satırı\r\n');
            writeFileSync(file('eklenen.txt'), 'ajan ekledi');
            rmSync(file('silinen.txt'));
        });
        await review.getByText('Değişen dosyalar (3)').waitFor();
        await node('degisen.txt').getByText('●').waitFor();
    });

    await step('dosyaya tıklayınca fark açılır', async () => {
        await review.locator('.pw-file', { hasText: 'degisen.txt' }).click();
        await page.locator('.theia-diff-editor, .monaco-diff-editor').first().waitFor();
        await page.locator('.lm-TabBar-tabLabel', { hasText: 'görev öncesi' }).waitFor();
        await page.screenshot({ path: join(shots, 'desktop-fark.png') });
    });

    await step('geri al dosyayı bayt bayt eski haline döndürür', async () => {
        await press('degisen.txt', 'Geri al');
        await until(() => raw('degisen.txt') === 'eski satır\r\n', 'dosya dönmedi');
        await row('degisen.txt').getByText('Geri alındı').waitFor();
        await node('degisen.txt').getByText('●').waitFor({ state: 'detached' });
    });

    await step('sonradan değiştirilen dosyada sorulur, sessizce silinmez', async () => {
        writeFileSync(file('eklenen.txt'), 'benim sonradan yazdığım');
        for (const choice of ['Vazgeç', 'Farkı göster']) {
            await press('eklenen.txt', 'Geri al');
            await page.locator('.dialogBlock', { hasText: 'yeniden değişmiş' }).waitFor();
            await confirm(choice);
            await page.locator('.dialogBlock').waitFor({ state: 'detached' });
            await page.waitForTimeout(500);
            if (raw('eklenen.txt') !== 'benim sonradan yazdığım') {
                throw new Error(`${choice} dosyayı değiştirdi`);
            }
        }
        await press('eklenen.txt', 'Geri al');
        await page.locator('.dialogBlock').waitFor();
        await page.keyboard.press('Enter');
        await page.locator('.dialogBlock').waitFor({ state: 'detached' });
        if (!existsSync(file('eklenen.txt'))) {
            throw new Error('Enter tuşu dosyayı sildi');
        }
        await press('eklenen.txt', 'Geri al');
        await confirm('Yine de geri al');
        await until(() => !existsSync(file('eklenen.txt')), 'eklenen dosya kaldırılmadı');
        const backup = createHash('sha256').update('benim sonradan yazdığım').digest('hex');
        if (!existsSync(join(project, '.patchway/blobs', backup))) {
            throw new Error('yedek yok');
        }
    });

    await step('tut dosyaya dokunmaz ve görevi sonuçlandırır', async () => {
        await press('silinen.txt', 'Tut');
        await review.locator('.pw-meta', { hasText: 'Tutuldu' }).waitFor();
        if (existsSync(file('silinen.txt'))) {
            throw new Error('tutulan silme geri geldi');
        }
    });
    await page.screenshot({ path: join(shots, 'desktop-inceleme.png') });

    // Bölüm bazında inceleme.
    const numbered = changes => Array.from({ length: 20 }, (_, i) => changes[i + 1] ?? `satır ${i + 1}`).join('\r\n') + '\r\n';
    const hunkTask = async (title, name) => {
        writeFileSync(file(name), numbered({}));
        task(title, () => writeFileSync(file(name), numbered({ 2: 'ajan iki', 15: 'ajan on beş' })));
        const item = panel.locator('.pw-task', { hasText: title });
        await item.getByRole('button', { name: `${name} bölümleri` }).click();
        await item.locator('.pw-hunks > li').nth(1).waitFor();
        return {
            item,
            press: (line, button) => item.locator('.pw-hunks > li', { hasText: `Satır ${line}` })
                .getByRole('button', { name: button, exact: true }).click(),
        };
    };

    await step('tek bölüm geri alınır, diğeri kalır', async () => {
        const { item, press } = await hunkTask('bölüm görevi', 'bolum.txt');
        await press(2, 'Geri al');
        await until(() => raw('bolum.txt') === numbered({ 15: 'ajan on beş' }), 'bölüm geri alınmadı');
        await item.locator('.pw-hunks > li[data-decision="reverted"]').waitFor();
        await page.screenshot({ path: join(shots, 'desktop-bolum.png') });
        await press(15, 'Tut');
        await item.locator('.pw-meta', { hasText: 'Tutuldu' }).waitFor();
    });

    await step('elle değiştirilmiş dosyada bölüm geri alınırken diğer satırlar korunur', async () => {
        const { press } = await hunkTask('karışık görev', 'karisik.txt');
        writeFileSync(file('karisik.txt'), numbered({ 2: 'ajan iki', 8: 'benim satırım', 15: 'ajan on beş' }));
        await press(15, 'Geri al');
        await page.locator('.dialogBlock', { hasText: 'diğer satırlar korunur' }).waitFor();
        await confirm('Yine de geri al');
        await until(() => raw('karisik.txt') === numbered({ 2: 'ajan iki', 8: 'benim satırım' }), 'beklenen içerik oluşmadı');
    });

    await step('tutulan bölüm varken dosyayı geri almak sorar', async () => {
        const { item, press } = await hunkTask('tutulan bölüm görevi', 'tutulan.txt');
        await press(2, 'Tut');
        await item.locator('.pw-hunks > li[data-decision="kept"]').waitFor();
        await item.locator('.pw-changes > ul > li > .pw-row').getByRole('button', { name: 'Geri al', exact: true }).click();
        await page.locator('.dialogBlock', { hasText: 'tutmayı seçtiğin' }).waitFor();
        await confirm('Vazgeç');
        if (raw('tutulan.txt') !== numbered({ 2: 'ajan iki', 15: 'ajan on beş' })) {
            throw new Error('dosya değişti');
        }
    });

    await step('editörde kodun üstünden bölüm geri alınır ve tutulur', async () => {
        writeFileSync(file('satirici.txt'), numbered({}));
        task('satır içi görevi', () => writeFileSync(file('satirici.txt'), numbered({ 2: 'ajan iki', 15: 'ajan on beş' })));
        await panel.locator('.pw-task', { hasText: 'satır içi görevi' }).getByText('Değişen dosyalar (1)').waitFor();
        await page.locator('#files .theia-TreeNode', { hasText: 'satirici.txt' }).first().dblclick();
        const bars = page.locator('.monaco-editor:visible .pw-inline');
        await bars.nth(1).waitFor();
        await bars.filter({ hasText: 'satır 2' }).locator('pre', { hasText: 'satır 2' }).waitFor();
        await page.screenshot({ path: join(shots, 'desktop-satirici.png') });
        await bars.filter({ hasText: 'satır 2' }).locator('button', { hasText: 'Geri al' }).click();
        await until(() => raw('satirici.txt') === numbered({ 15: 'ajan on beş' }), 'bölüm geri alınmadı');
        await page.waitForFunction(() => [...document.querySelectorAll('.pw-inline')].filter(e => e.offsetParent).length === 1);
        await bars.locator('button', { hasText: 'Tut' }).click();
        await page.waitForFunction(() => [...document.querySelectorAll('.pw-inline')].filter(e => e.offsetParent).length === 0);
        await panel.locator('.pw-task', { hasText: 'satır içi görevi' }).locator('.pw-meta', { hasText: 'Tutuldu' }).waitFor();
    });

    await step('kaydedilmemiş editör içeriği ezilmez', async () => {
        writeFileSync(file('kirli.txt'), 'bir');
        task('kirli görev', () => writeFileSync(file('kirli.txt'), 'iki'));
        const dirty = panel.locator('.pw-task', { hasText: 'kirli görev' });
        await dirty.getByText('Değişen dosyalar (1)').waitFor();
        await page.locator('.theia-TreeNode', { hasText: 'kirli.txt' }).first().dblclick();
        await page.locator('.monaco-editor:visible .view-lines', { hasText: 'iki' }).first().click();
        await page.keyboard.press('End');
        await page.keyboard.type(' kaydedilmedi');
        await dirty.getByRole('button', { name: 'Geri al', exact: true }).click();
        await page.getByText('editörde kaydedilmemiş').first().waitFor();
        if (raw('kirli.txt') !== 'iki') {
            throw new Error('dosya değişti');
        }
        // Kaydedilmemiş sekme kalırsa uygulama kapanırken (doğru olarak) sorar.
        await page.locator('.monaco-editor:visible .view-lines', { hasText: 'kaydedilmedi' }).first().click();
        await page.keyboard.press('Control+s');
        await until(() => raw('kirli.txt') === 'iki kaydedilmedi', 'kaydedilemedi');
    });

    await step('test önce başarısız, düzeltmeden sonra geçer görünür', async () => {
        writeFileSync(file('deger.txt'), 'yanlis');
        writeFileSync(file('dene.test.mjs'), "import assert from 'node:assert/strict';\nimport { readFileSync } from 'node:fs';\nimport { test } from 'node:test';\ntest('deger', () => assert.equal(readFileSync('deger.txt', 'utf8'), 'dogru'));\n");
        await page.locator('#patchway-run').getByRole('button', { name: 'Test komutunu ayarla' }).click();
        await page.locator('.dialogBlock input').fill('node --test dene.test.mjs');
        await confirm('Kaydet');
        const bar = page.locator('#patchway-run');
        await bar.getByRole('button', { name: 'Testi çalıştır' }).click();
        await bar.locator('.pw-result[data-status="failed"]', { hasText: '0 geçti, 1 başarısız' }).waitFor({ timeout: 60000 });
        await page.waitForTimeout(1100);
        task('test görevi', () => writeFileSync(file('deger.txt'), 'dogru'));
        const item = panel.locator('.pw-task', { hasText: 'test görevi' });
        await item.locator('.pw-result', { hasText: 'Sonra' }).filter({ hasText: 'Çalıştırılmadı' }).waitFor();
        await item.getByRole('button', { name: 'Testi çalıştır' }).click();
        await item.locator('.pw-result[data-status="passed"]', { hasText: 'Sonra' }).waitFor({ timeout: 60000 });
        await item.locator('.pw-result[data-status="failed"]', { hasText: 'Önce' }).waitFor();
        await item.locator('.pw-result[data-status="passed"] summary').click();
        await item.locator('.pw-result[data-status="passed"] pre', { hasText: 'deger' }).waitFor();
        await page.screenshot({ path: join(shots, 'desktop-test.png') });
        await item.locator('.pw-changes > ul > li > .pw-row').getByRole('button', { name: 'Geri al', exact: true }).click();
        await item.getByText('yeniden çalıştır').waitFor();
    });

    await step('süren test iptal edilir ve başarı sayılmaz', async () => {
        const bar = page.locator('#patchway-run');
        await bar.locator('.pw-command').click();
        await page.locator('.dialogBlock input').fill('node -e "setTimeout(() => {}, 120000)"');
        await confirm('Kaydet');
        await bar.getByRole('button', { name: 'Testi çalıştır' }).click();
        await bar.getByText('Test çalışıyor').waitFor();
        await page.waitForTimeout(1500);
        await bar.getByRole('button', { name: 'İptal et' }).click();
        await bar.locator('.pw-result[data-status="cancelled"]').waitFor({ timeout: 20000 });
    });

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
console.log(`sayfa hataları: ${errors.length ? errors.join(' | ') : 'yok'}`);
console.log(`görüntüler: ${shots}`);
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
