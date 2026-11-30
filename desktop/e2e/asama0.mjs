// Aşama 0 kabul denemesi: gerçek Electron uygulaması, gerçek dosya ve gerçek PowerShell.
// Claude Code çalıştırılmaz; hook olayları betiğe elle verilir.
// Kullanım: npm run e2e -- [ekran görüntüsü klasörü]
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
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
        await tidy();
    }
}
/** Düşen adımın açık bıraktığı pencere ve ekranlar sonraki adımları engellemesin. */
async function tidy() {
    for (const selector of ['.dialogBlock .pw-dialog-x', '.pw-sheet button[aria-label="Kapat"]', '#patchway-team button[aria-label="Kapat"]']) {
        await page.locator(selector).first().click({ timeout: 1000 }).catch(() => undefined);
    }
}
const file = name => join(project, name);
const confirm = name => page.locator('.dialogBlock').getByRole('button', { name, exact: true }).click();
const panel = page.locator('#patchway-tasks');
const raw0 = name => readFileSync(file(name), 'utf8');
const text = name => readFileSync(file(name), 'utf8').trim();
const text0 = text;
// PowerShell yazarken dosya kısa süre kilitli kalabilir.
const written = name => () => {
    try {
        return text(name).length > 0;
    } catch {
        return false;
    }
};

/** Açık klasörü olmayan pencereye döner. */
async function empty() {
    await page.evaluate(() => { location.hash = '!empty'; });
    await page.reload();
    await ready(page);
    await page.waitForTimeout(1500);
}

try {
    await step('klasör yokken başlangıç ekranı görünür', async () => {
        await ready(page);
        // Geliştirme başlatması uygulama klasörünü açar; boş pencere ayrıca istenir.
        await empty();
        const welcome = page.locator('.pw-welcome');
        await welcome.getByRole('button', { name: 'Klasör aç' }).waitFor();
        await welcome.getByRole('button', { name: 'Yeni proje' }).waitFor();
        for (const part of ['#theia-left-content-panel', '#theia-right-content-panel', '#theia-statusBar']) {
            if (await page.locator(part).isVisible()) {
                throw new Error(`${part} başlangıç ekranında görünüyor`);
            }
        }
        const logo = await welcome.locator('.pw-mark').evaluate(element => getComputedStyle(element).backgroundImage);
        if (!logo.includes('data:image/png')) {
            throw new Error('başlangıç ekranında logo yok');
        }
        await page.screenshot({ path: join(shots, 'desktop-karsilama.png') });
    });

    await step('klasör açılır', async () => {
        await openProject(page, project);
        await page.locator('.theia-TreeNode', { hasText: 'merhaba.ts' }).first().waitFor();
    });

    await step('ilk proje açılışında tur çıkar, adımlar hedefi gösterir ve liste kendiliğinden işaretlenir', async () => {
        const tour = page.locator('#patchway-tour');
        await tour.getByRole('heading', { name: 'Ajan yazar, sen karar verirsin' }).waitFor({ timeout: 30000 });
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(shots, 'desktop-tur-karsilama.png') });
        if (/[←→✓]/.test(await tour.innerText())) {
            throw new Error('turda yazı karakteriyle çizilmiş ok var');
        }
        await tour.getByRole('button', { name: /tura başla/ }).click();
        const titles = ['Ajanını seç', 'Değişiklikleri incele', 'Testle doğrula', 'Korkmadan dene'];
        for (const [index, title] of titles.entries()) {
            await tour.getByRole('heading', { name: title }).waitFor();
            await page.waitForTimeout(800);
            const aim = await tour.evaluate(node => {
                const coach = node.querySelector('.pw-tour-coach');
                const card = coach.getBoundingClientRect();
                const spot = node.querySelector('.pw-tour-spot').getBoundingClientRect();
                const arrow = parseFloat(coach.style.getPropertyValue('--arrow'));
                const side = coach.dataset.side;
                const hit = side === 'top' ? card.left + arrow >= spot.left && card.left + arrow <= spot.right && card.bottom <= spot.top
                    : side === 'none' ? false : card.top + arrow >= spot.top && card.top + arrow <= spot.bottom;
                const inside = card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight;
                return { hit, inside, side, spot: [spot.width, spot.height].map(Math.round) };
            });
            if (!aim.hit || !aim.inside) {
                throw new Error(`${title}: balon hedefi göstermiyor ${JSON.stringify(aim)}`);
            }
            await page.screenshot({ path: join(shots, `desktop-tur-${index + 1}.png`) });
            await page.keyboard.press('ArrowRight');
        }
        const list = tour.locator('.pw-tour-list');
        await list.getByText('0 / 4').waitFor();
        await page.locator('#patchway-run button[title^="Terminal ("]').click();
        await page.waitForTimeout(300);
        await page.locator('#patchway-run button[title^="Terminal ("]').click();
        await page.locator('.pw-agents .pw-agent-results .pw-agent-row[title="Boş PowerShell"]').click();
        await list.getByText('1 / 4').waitFor();
        await page.screenshot({ path: join(shots, 'desktop-tur-liste.png') });
        await page.locator('.pw-agents').getByRole('button', { name: 'PowerShell terminalini kapat' }).click();
        // Yapılan madde sekme kapanınca geri alınmaz.
        await page.waitForTimeout(1500);
        await list.getByText('1 / 4').waitFor();
        await list.getByRole('button', { name: 'Listeyi kapat' }).click();
        await tour.waitFor({ state: 'detached' });
        await page.reload();
        await ready(page);
        await page.waitForTimeout(3000);
        if (await tour.count()) {
            throw new Error('tur ikinci açılışta yeniden çıktı');
        }
    });

    await step('yeni düzen: proje, değişiklikler, ajan terminali ve koyu tema', async () => {
        await page.locator('#theia-left-side-panel #patchway-tasks').waitFor();
        await page.locator('#theia-right-side-panel .pw-agents').waitFor();
        await page.locator('#patchway-run').waitFor();
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-foreground').trim().toLowerCase() === '#eef2ff', undefined, { timeout: 10000 });
        if (await page.locator('#theia-bottom-content-panel .xterm').first().isVisible()) {
            throw new Error('alt panel açık başladı');
        }
        await page.screenshot({ path: join(shots, 'desktop-baslangic.png') });
        const widths = async () => Promise.all(['#theia-left-content-panel', '#theia-main-content-panel', '#theia-right-content-panel']
            .map(async id => Math.round((await page.locator(id).boundingBox()).width)));
        const [left, main, right] = await widths();
        if (left < 200 || main < 300 || right < 300 || right > 650) {
            throw new Error(`panel genişlikleri bozuk: ${left} / ${main} / ${right}`);
        }
        await page.keyboard.press('Control+j');
        await page.locator('#theia-bottom-content-panel .xterm').first().waitFor();
    });

    await step('değişiklikler başlığı sert kutu çizmez ve bağlantı düğmeleri aynı hizadadır', async () => {
        const header = page.locator('#explorer-view-container .theia-view-container-part-header', { hasText: 'Değişiklikler' });
        await header.click();
        await header.click();
        const outline = await header.evaluate(element => {
            element.focus();
            const style = getComputedStyle(element);
            return style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth);
        });
        if (outline) {
            throw new Error(`başlıkta odak kutusu: ${outline}px`);
        }
        const buttons = page.locator('#patchway-tasks .pw-start-actions .theia-button');
        await buttons.first().waitFor();
        const boxes = await buttons.evaluateAll(list => list.map(button => {
            const box = button.getBoundingClientRect();
            return { top: Math.round(box.top), height: Math.round(box.height) };
        }));
        const aligned = boxes[0].top === boxes[1]?.top ? boxes[0].height === boxes[1].height : boxes[1]?.top >= boxes[0].top + boxes[0].height;
        if (boxes.length !== 2 || !aligned) {
            throw new Error(`düğmeler hizasız: ${JSON.stringify(boxes)}`);
        }
        const shift = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, scrollX, scrollY]);
        if (shift.some(value => value > 0)) {
            throw new Error(`pencere kayıyor: ${shift}`);
        }
        await page.screenshot({ path: join(shots, 'desktop-baslik.png') });
    });

    await step('dock panelleri açıp kapatır; başlıkta proje ve arama vardır', async () => {
        const header = page.locator('#patchway-header');
        await header.getByText('örnek proje çğş').waitFor();
        await header.getByRole('button', { name: 'Menü' }).click();
        const main = page.locator('body > .lm-Menu.pw-main-menu');
        await main.locator('.lm-Menu-itemLabel', { hasText: 'Dosya' }).waitFor();
        await main.locator('.lm-Menu-item', { hasText: 'Dosya' }).hover();
        const files = page.locator('body > .lm-Menu').nth(1);
        await files.locator('.lm-Menu-item[data-command="workspace:openFolder"]', { hasText: 'Klasör aç…' }).waitFor();
        await files.locator('.lm-Menu-item', { hasText: 'Tercihler' }).hover();
        const settings = page.locator('body > .lm-Menu').nth(2);
        await settings.locator('.lm-Menu-item', { hasText: 'Ayarlar' }).first().waitFor();
        await settings.locator('.lm-Menu-item', { hasText: 'Gelişmiş ayarlar' }).waitFor();
        const glyph = await files.locator('[data-command="core.save"] .lm-Menu-itemIcon').evaluate(element => getComputedStyle(element, '::before').content);
        if (!glyph || glyph === 'none' || glyph === 'normal') {
            throw new Error('menü simgesi yok');
        }
        const heights = await files.locator('.lm-Menu-item:visible').evaluateAll(items => items.map(item =>
            [item.getAttribute('data-type'), Math.round(item.getBoundingClientRect().height)]));
        if (heights.some(([type, height]) => type === 'separator' ? height > 2 : height < 28)) {
            throw new Error(`menü satır yükseklikleri bozuk: ${JSON.stringify(heights)}`);
        }
        if ((await settings.locator('[data-command="preferences:open"] .lm-Menu-itemShortcut').textContent())?.trim()) {
            throw new Error('eski ayar ekranında kısayol yazıyor');
        }
        await page.waitForTimeout(300);
        const skew = await files.locator('[data-command="core.save"]').evaluate(item => {
            const middle = element => { const box = element.getBoundingClientRect(); return box.top + box.height / 2; };
            const range = document.createRange();
            range.selectNodeContents(item.querySelector('.lm-Menu-itemLabel'));
            const label = range.getBoundingClientRect();
            return Math.round(middle(item.querySelector('.lm-Menu-itemIcon')) - (label.top + label.height / 2));
        });
        const style = await files.locator('[data-command="core.save"] .lm-Menu-itemIcon').evaluate(icon => {
            const own = getComputedStyle(icon), before = getComputedStyle(icon, '::before');
            return [own.height, own.paddingTop, own.lineHeight, own.display, own.alignItems, own.verticalAlign, before.height, before.lineHeight, before.display, before.verticalAlign, before.position, before.top, before.marginTop, before.fontSize].join(' | ');
        });
        console.log('simge kayması', skew, style);
        await page.screenshot({ path: join(shots, 'desktop-menu.png') });
        await main.locator('.lm-Menu-item', { hasText: 'Çalıştır' }).hover();
        const run = page.locator('body > .lm-Menu').nth(1);
        await run.locator('.lm-Menu-item', { hasText: 'Testi çalıştır' }).waitFor();
        if (await run.locator('.lm-Menu-item', { hasText: /Debugging|Breakpoint/ }).count()) {
            throw new Error('hata ayıklama maddeleri duruyor');
        }
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await main.waitFor({ state: 'detached' });
        await page.waitForTimeout(300);
        await header.getByRole('button', { name: 'Menü' }).click();
        await main.waitFor();
        await page.waitForTimeout(300);
        const menuTop = (await main.boundingBox()).y;
        const buttonBox = await header.locator('.pw-menu').boundingBox();
        const gap = menuTop - buttonBox.y - buttonBox.height;
        if (gap < 0 || gap > 12) {
            throw new Error(`menü düğmeden ${Math.round(gap)}px uzakta`);
        }
        // Panellerin üstünde başlıktan sonra boş şerit kalmamalı.
        const headerBottom = (await page.locator('#theia-top-panel').boundingBox()).height;
        for (const selector of ['.pw-agents', '#explorer-view-container']) {
            const space = (await page.locator(selector).boundingBox()).y - headerBottom;
            if (space > 14) {
                throw new Error(`${selector} üstünde ${Math.round(space)}px boşluk`);
            }
        }
        await page.keyboard.press('Escape');
        for (const part of ['.theia-app-sidebar-container', '#theia-statusBar']) {
            if (await page.locator(part).first().isVisible()) {
                throw new Error(`${part} görünüyor`);
            }
        }
        const dock = page.locator('#patchway-run');
        const button = name => dock.locator(`button[title^="${name} ("]`);
        for (const [name, selector] of [['Ajan', '.pw-agents'], ['Dosyalar', '#files']]) {
            await button(name).click();
            await page.locator(selector).waitFor({ state: 'hidden' });
            await button(name).click();
            await page.locator(selector).waitFor();
        }
        await button('Değişiklikler').click();
        await page.locator('#patchway-tasks').waitFor({ state: 'hidden' });
        await button('Değişiklikler').click();
        await page.locator('#patchway-tasks').waitFor();
        await button('Terminal').click();
        await page.locator('#theia-bottom-content-panel .xterm').first().waitFor({ state: 'hidden' });
        await button('Terminal').click();
        await page.locator('#theia-bottom-content-panel .xterm').first().waitFor();
        await page.waitForTimeout(600);
        // Ayraç sonuna kadar çekilse de yan paneller ezilmez; sonra eski yerine döner.
        for (const [side, edge, minimum] of [['left', 0, 240], ['right', 1280, 300]]) {
            const content = page.locator(`#theia-${side}-content-panel`);
            const before = await content.boundingBox();
            const inner = side === 'left' ? before.x + before.width + 1 : before.x - 1;
            const y = before.y + before.height / 2;
            await page.mouse.move(inner, y);
            await page.mouse.down();
            await page.mouse.move(edge === 0 ? 40 : 1240, y, { steps: 8 });
            await page.mouse.up();
            await page.waitForTimeout(500);
            const narrow = await content.boundingBox();
            if (narrow.width < minimum) {
                throw new Error(`${side} panel ${Math.round(narrow.width)}px'e kadar ezildi`);
            }
            await page.mouse.move(side === 'left' ? narrow.x + narrow.width + 1 : narrow.x - 1, y);
            await page.mouse.down();
            await page.mouse.move(inner, y, { steps: 8 });
            await page.mouse.up();
            await page.waitForTimeout(500);
        }
        // Editör saydam olmalı; siyah veya düz zemin cam paneli örter.
        await page.locator('#files .theia-TreeNode', { hasText: 'merhaba.ts' }).first().dblclick();
        await page.locator('#theia-main-content-panel .monaco-editor-background').first().waitFor();
        const background = await page.locator('#theia-main-content-panel .monaco-editor-background').first()
            .evaluate(element => getComputedStyle(element).backgroundColor);
        if (background !== 'rgba(0, 0, 0, 0)') {
            throw new Error(`editör zemini saydam değil: ${background}`);
        }
        await page.screenshot({ path: join(shots, 'desktop-cam.png') });
    });

    await step('klavye kısayolları panelleri açıp kapatır ve listelenir', async () => {
        for (const [keys, selector] of [['Control+Shift+A', '.pw-agents'], ['Control+Shift+E', '#files'], ['Control+Shift+G', '#patchway-tasks']]) {
            await page.keyboard.press(keys);
            await page.locator(selector).waitFor({ state: 'hidden' });
            await page.keyboard.press(keys);
            await page.locator(selector).waitFor();
        }
        await page.keyboard.press('Alt+Shift+N');
        await page.waitForFunction(() => document.activeElement?.classList.contains('pw-agent-search'));
        const theme = page.locator('#patchway-run .pw-theme');
        await page.keyboard.press('Alt+Shift+K');
        await theme.locator('button[title="Açık tema"][aria-pressed="true"]').waitFor();
        await page.keyboard.press('Alt+Shift+K');
        await theme.locator('button[title="Koyu tema"][aria-pressed="true"]').waitFor();
        await page.keyboard.press('Alt+Shift+Y');
        const dialog = page.locator('.pw-shortcuts .dialogBlock');
        await dialog.getByText('İmleçteki değişikliği tut').waitFor();
        await page.screenshot({ path: join(shots, 'desktop-kisayollar.png') });
        await confirm('Kapat');
        await dialog.waitFor({ state: 'detached' });
    });

    await step('açık ve koyu tema arasında geçilir', async () => {
        const theme = page.locator('#patchway-run .pw-theme');
        const pressed = name => theme.locator(`button[title="${name} tema"][aria-pressed="true"]`).waitFor();
        await pressed('Koyu');
        await theme.getByRole('button', { name: 'Açık' }).click();
        await pressed('Açık');
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-foreground').trim().toLowerCase() === '#131a33', undefined, { timeout: 10000 });
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(shots, 'desktop-acik.png') });
        await theme.getByRole('button', { name: 'Koyu' }).click();
        await pressed('Koyu');
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-foreground').trim().toLowerCase() === '#eef2ff', undefined, { timeout: 10000 });
    });

    await step('yalnızca Patchway temaları vardır; başka seçim geri çevrilir', async () => {
        await page.keyboard.press('F1');
        const input = page.locator('.quick-input-widget input');
        await input.fill('>Color Theme');
        await page.waitForTimeout(800);
        if (await page.locator('.quick-input-widget .monaco-list-row', { hasText: /Color Theme|File Icon Theme/ }).count()) {
            throw new Error('tema seçici duruyor');
        }
        await page.keyboard.press('Escape');
        await page.keyboard.press('Control+k');
        await page.keyboard.press('Control+t');
        await page.waitForTimeout(800);
        if (await page.locator('.quick-input-widget:visible .monaco-list-row').count()) {
            throw new Error('kısayol tema listesi açıyor');
        }
        await page.keyboard.press('Escape');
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
                    read.result.data.colors.foreground = '#ff0000';
                    store.put(read.result).onsuccess = () => done();
                };
            };
        }));
        await page.reload();
        await ready(page);
        await page.waitForTimeout(4000);
        const colour = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-foreground').trim().toLowerCase());
        if (colour !== '#eef2ff') {
            throw new Error(`eski renk geldi: ${colour}`);
        }
        await page.screenshot({ path: join(shots, 'desktop-eski-profil.png') });
        const box = await page.locator('#theia-right-content-panel').boundingBox();
        console.log(`yeniden yüklemeden sonra ajan paneli: ${Math.round(box.width)}px`);
    });

    await step('bağlantısız projede elle görev başlatılıp bitirilir ve geri alınır', async () => {
        writeFileSync(file('elle.txt'), 'once');
        await panel.getByRole('button', { name: 'Görevi başlat' }).click();
        const dialog = page.locator('.pw-dialog');
        await dialog.getByRole('heading', { name: 'Dosya kopyaları tutulacak' }).waitFor();
        await page.waitForTimeout(500);
        const shape = await dialog.locator('.dialogBlock').evaluate(block => ({
            width: Math.round(block.getBoundingClientRect().width), facts: block.querySelectorAll('.pw-dialog-facts li').length,
        }));
        if (shape.width > 500 || shape.facts !== 3) {
            throw new Error(`onay penceresi: ${JSON.stringify(shape)}`);
        }
        await page.screenshot({ path: join(shots, 'desktop-pencere.png') });
        await confirm('Devam et');
        await page.getByRole('button', { name: 'Kırılan testi düzelt' }).waitFor();
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(shots, 'desktop-soru.png') });
        await page.locator('.dialogBlock input').fill('elle görev denemesi');
        await confirm('Başlat');
        const finish = panel.getByRole('button', { name: 'Görevi bitir' });
        await finish.waitFor({ timeout: 60000 });
        writeFileSync(file('elle.txt'), 'sonra');
        await finish.click();
        const item = panel.locator('.pw-task', { hasText: 'elle görev denemesi' });
        await item.getByText('Değişen dosyalar (1)').waitFor({ timeout: 60000 });
        await page.screenshot({ path: join(shots, 'desktop-elle.png') });
        // Açık kalan bildirim sonraki pencerelerde Esc tuşunu yakalar.
        await page.locator('.theia-notification-list-item').getByRole('button', { name: 'İncele' }).click();
        await item.locator('.pw-changes > ul > li > .pw-row').getByRole('button', { name: 'Geri al', exact: true }).click();
        await until(() => text('elle.txt') === 'once', 'elle görev geri alınmadı');
        // Sonraki adımlar bağlantısız projeyle başlar.
        rmSync(join(project, '.patchway'), { recursive: true, force: true });
        rmSync(file('elle.txt'));
        await panel.getByRole('button', { name: 'Claude Code’u bağla' }).waitFor();
        await item.waitFor({ state: 'detached' });
    });

    await step('sağdaki ajan paneli proje klasöründe terminal açar', async () => {
        const agents = page.locator('.pw-agents');
        const chooser = agents.locator('.pw-agent-chooser');
        // Listedeki ajanlar bu bilgisayarda kurulu olanlara bağlıdır; hiçbiri çalıştırılmaz.
        await chooser.locator('.pw-agent-results[aria-busy="false"]').waitFor();
        // Listede olmayan komut arama kutusundan çalıştırılıp kaydedilir.
        const custom = chooser.getByRole('textbox', { name: 'Ajan ara veya komut yaz' });
        await custom.fill('echo ozel > ozel.txt');
        await custom.press('Enter');
        await until(written('ozel.txt'), 'özel komut çalışmadı');
        await agents.getByRole('button', { name: 'echo terminalini kapat' }).click();
        await agents.getByRole('button', { name: 'Yeni ajan veya terminal' }).waitFor({ state: 'hidden' });
        await chooser.getByRole('button', { name: 'echo ozel > ozel.txt başlat' }).hover();
        await chooser.getByRole('button', { name: /komutunu listeden kaldır/ }).click();
        // Kurulu olmayan ajan komut çalıştırmaz; yalnızca sorar.
        const toggle = chooser.getByRole('button', { name: 'Diğer ajanlar' });
        if (await chooser.locator('.pw-agent-more').count()) {
            throw new Error('diğer ajanlar açık başladı');
        }
        await toggle.click();
        await chooser.locator('.pw-agent-more li').first().waitFor();
        await page.screenshot({ path: join(shots, 'desktop-ajanlar-acik.png') });
        await toggle.click();
        const search = chooser.getByRole('textbox', { name: 'Ajan ara veya komut yaz' });
        await search.fill('KIMI');
        const missing = chooser.locator('.pw-agent-more button[title="Kimi Code kur"]');
        if (await missing.count()) {
            await search.press('Enter');
            await page.locator('.dialogBlock', { hasText: 'npm install -g @moonshot-ai/kimi-code' }).waitFor();
            await page.waitForTimeout(800);
            if (!await page.locator('.dialogBlock').isVisible() || await agents.locator('.xterm:visible').count()) {
                throw new Error('onay beklenmeden terminal açıldı');
            }
            await confirm('Vazgeç');
        }
        await search.fill('');
        await page.screenshot({ path: join(shots, 'desktop-ajanlar.png') });
        await chooser.getByRole('button', { name: 'Boş PowerShell' }).click();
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
        await chooser.getByRole('button', { name: 'Boş PowerShell' }).waitFor();
    });

    await step('terminal sade istemle açılır, editörden seçilen satırlar ajana gönderilir', async () => {
        writeFileSync(file('gonder.ts'), 'bir\r\niki\r\nuc\r\ndort\r\n');
        const agents = page.locator('.pw-agents');
        await agents.locator('.pw-agent-results .pw-agent-row[title="Boş PowerShell"]').click();
        await agents.locator('.xterm').waitFor();
        await page.waitForTimeout(3000);
        await agents.locator('.xterm').click();
        await enter(page, 'Set-Content -Path istemi.txt -Encoding utf8 -Value (prompt)');
        await until(written('istemi.txt'), 'istem okunamadı');
        if (!text('istemi.txt').endsWith('örnek proje çğş ›')) {
            throw new Error(`istem: ${text('istemi.txt')}`);
        }
        await page.keyboard.type("Set-Content -Path giden.txt -Encoding utf8 -Value '");
        await page.locator('#files .theia-TreeNode', { hasText: 'gonder.ts' }).first().dblclick();
        const editor = page.locator('.monaco-editor:visible').filter({ hasText: 'dort' }).first();
        await editor.locator('.view-line', { hasText: 'iki' }).click();
        await page.keyboard.press('Home');
        await page.keyboard.press('Shift+ArrowDown');
        await page.keyboard.press('Shift+ArrowDown');
        await page.keyboard.press('Alt+a');
        await page.waitForTimeout(1000);
        await enter(page, "'");
        await until(written('giden.txt'), 'seçim gönderilmedi');
        if (!text('giden.txt').endsWith('@gonder.ts (satır 2-3)')) {
            throw new Error(`giden: ${text('giden.txt')}`);
        }
        await page.screenshot({ path: join(shots, 'desktop-gonder.png') });
        await agents.getByRole('button', { name: 'PowerShell terminalini kapat' }).click();
    });

    await step('ajan sekmesi çalışırken ve durunca belli olur', async () => {
        const agents = page.locator('.pw-agents');
        const command = '1..11 | ForEach-Object { $_; Start-Sleep -Seconds 1 }';
        const search = agents.getByRole('textbox', { name: 'Ajan ara veya komut yaz' });
        await search.fill(command);
        await search.press('Enter');
        await agents.locator('.pw-agent-tab[data-state="busy"]').waitFor({ timeout: 20000 });
        await agents.getByRole('button', { name: 'Yeni ajan veya terminal' }).click();
        await agents.locator('.pw-agent-tab[data-state="waiting"]').waitFor({ timeout: 40000 });
        await page.screenshot({ path: join(shots, 'desktop-durum.png') });
        await page.locator('.theia-notification-list-item', { hasText: 'durdu' }).getByRole('button', { name: 'Göster' }).click();
        await agents.locator('.pw-agent-tab[data-state=""][data-active]').waitFor();
        await agents.locator('.pw-agent-tab button').last().click();
        await agents.getByRole('button', { name: 'Yeni ajan veya terminal' }).waitFor({ state: 'hidden' });
        await agents.locator(`.pw-agent-row[title="${command} başlat"]`).hover();
        await agents.getByRole('button', { name: `${command} komutunu listeden kaldır` }).click();
    });

    await step('açık temada terminal düz zeminlidir ve soluk renkler okunur', async () => {
        const theme = page.locator('#patchway-run .pw-theme');
        await theme.getByRole('button', { name: 'Açık' }).click();
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-terminal-background').trim().toLowerCase() === '#f9fbff');
        const agents = page.locator('.pw-agents');
        await agents.locator('.pw-agent-results .pw-agent-row[title="Boş PowerShell"]').click();
        await agents.locator('.xterm').waitFor();
        await page.waitForTimeout(3000);
        await agents.locator('.xterm').click();
        // Ajanların kullandığı biçimler: ters yazı, soluk yazı, parlak sarı ve açık gri.
        await enter(page, '$e = [char]27; Write-Host "$e[7mters yazi$e[0m  $e[2msoluk yazi$e[0m  $e[38;2;255;215;0mparlak sari$e[0m  $e[38;2;205;205;205macik gri$e[0m"; Set-Content -Path renk.txt -Value $env:COLORFGBG');
        await until(written('renk.txt'), 'renk komutu çalışmadı');
        if (text('renk.txt') !== '0;15') {
            throw new Error(`COLORFGBG: ${text('renk.txt')}`);
        }
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(shots, 'desktop-terminal-acik.png') });
        await agents.getByRole('button', { name: 'PowerShell terminalini kapat' }).click();
        await theme.getByRole('button', { name: 'Koyu' }).click();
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
        await page.locator('#patchway-header').getByRole('button', { name: 'Menü' }).click();
        await page.locator('.lm-Menu-itemLabel', { hasText: /^Terminal$/ }).hover();
        await page.locator('.lm-Menu-itemLabel', { hasText: /^Yeni terminal$/ }).click();
        await page.waitForTimeout(3000);
        const tabs = page.locator('#theia-bottom-content-panel .lm-TabBar-tab');
        if (await tabs.count() !== 3) {
            throw new Error(`yeni sekme açılmadı: ${(await tabs.allInnerTexts()).join(', ')}`);
        }
        await enter(page, 'Set-Content -Path ikinci.txt -Encoding utf8 -Value $PSVersionTable.PSVersion.Major');
        await until(written('ikinci.txt'), 'yeni terminal PowerShell komutunu çalıştırmadı');
    });


    await step('TypeScript renklendirilir, hata bulunur ve tanıma gidilir', async () => {
        writeFileSync(file('tanim.ts'), 'export function topla(a: number, b: number): number {\r\n  return a + b;\r\n}\r\n');
        writeFileSync(file('kullanim.ts'), "import { topla } from './tanim';\r\n\r\nexport const yanlis: string = topla(1, 2);\r\n");
        await page.locator('#files .theia-TreeNode', { hasText: 'kullanim.ts' }).first().dblclick();
        // Durum çubuğu gizlidir; dil adı sayfada yine yazar.
        await page.locator('#theia-statusBar', { hasText: 'TypeScript' }).waitFor({ state: 'attached', timeout: 90000 });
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
        await panel.getByText('Henüz görev yok.').waitFor();
        await panel.getByRole('button', { name: 'Claude Code’u bağla' }).waitFor({ state: 'detached' });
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
        task('satır içi görevi', () => writeFileSync(file('satirici.txt'), numbered({ 2: 'ajan iki', 8: 'ajan sekiz' })));
        await panel.locator('.pw-task', { hasText: 'satır içi görevi' }).getByText('Değişen dosyalar (1)').waitFor();
        await page.locator('#files .theia-TreeNode', { hasText: 'satirici.txt' }).first().dblclick();
        const bars = page.locator('.monaco-editor:visible .pw-inline');
        await bars.nth(1).waitFor();
        await bars.filter({ hasText: 'satır 2' }).locator('pre', { hasText: 'satır 2' }).waitFor();
        await page.screenshot({ path: join(shots, 'desktop-satirici.png') });
        // F7 değişiklikler arasında gezer, Alt+G imleçtekini geri alır.
        await page.locator('.monaco-editor:visible .view-line', { hasText: 'satır 1' }).first().click();
        await page.keyboard.press('F7');
        await page.keyboard.press('Alt+g');
        await until(() => raw('satirici.txt') === numbered({ 8: 'ajan sekiz' }), 'bölüm geri alınmadı');
        await page.waitForFunction(() => [...document.querySelectorAll('.pw-inline')].filter(e => e.offsetParent).length === 1);
        await page.keyboard.press('F7');
        await page.keyboard.press('Alt+t');
        await page.waitForFunction(() => [...document.querySelectorAll('.pw-inline')].filter(e => e.offsetParent).length === 0);
        await panel.locator('.pw-task', { hasText: 'satır içi görevi' }).locator('.pw-meta', { hasText: 'Tutuldu' }).waitFor();
    });

    await step('değişikliğe yazılan not dosya ve satırıyla ajana gider', async () => {
        writeFileSync(file('notlu.py'), numbered({}));
        task('not görevi', () => writeFileSync(file('notlu.py'), numbered({ 3: 'ajan üç' })));
        await panel.locator('.pw-task', { hasText: 'not görevi' }).getByText('Değişen dosyalar (1)').waitFor();
        await page.locator('#files .theia-TreeNode', { hasText: 'notlu.py' }).first().locator('.pw-icon-python').waitFor();
        for (const name of ['ana.c', 'sayfa.html', 'OKU.md', 'betik.ps1', 'lib.rs', 'Ana.java', 'ana.go', 'a.cpp', 'b.css', 'Dockerfile']) {
            writeFileSync(file(name), 'x\n');
        }
        await page.locator('#files .theia-TreeNode', { hasText: 'ana.c' }).first().locator('.pw-icon-c').waitFor();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: join(shots, 'desktop-logolar.png') });
        const agents = page.locator('.pw-agents');
        await agents.locator('.pw-agent-results .pw-agent-row[title="Boş PowerShell"]').click();
        await agents.locator('.xterm').waitFor();
        await page.waitForTimeout(3000);
        await agents.locator('.xterm').click();
        await page.keyboard.type("Set-Content -Path not.txt -Encoding utf8 -Value '");
        await page.locator('#files .theia-TreeNode', { hasText: 'notlu.py' }).first().dblclick();
        const bar = page.locator('.monaco-editor:visible .pw-inline').filter({ hasText: 'satır 3' });
        await bar.locator('button', { hasText: 'Not yaz' }).click();
        await page.locator('.dialogBlock input').fill('bunu geri çevirme');
        await page.screenshot({ path: join(shots, 'desktop-not.png') });
        await confirm('Terminale yaz');
        await page.waitForTimeout(1000);
        await enter(page, "'");
        await until(written('not.txt'), 'not gönderilmedi');
        if (!text('not.txt').endsWith('@notlu.py (satır 3) bunu geri çevirme')) {
            throw new Error(`not: ${text('not.txt')}`);
        }
        await agents.getByRole('button', { name: 'PowerShell terminalini kapat' }).click();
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
        const connect = page.locator('#patchway-run .pw-connect-test');
        if (await connect.count()) {
            throw new Error('test izi olmayan projede düğme görünüyor');
        }
        writeFileSync(file('package.json'), '{ "scripts": { "test": "node --test dene.test.mjs" } }');
        await connect.click({ timeout: 30000 });
        const input = page.locator('.dialogBlock input');
        if (await input.inputValue() !== 'npm test') {
            throw new Error('test komutu önerilmedi');
        }
        await input.fill('node --test dene.test.mjs');
        await confirm('Bağla');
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

    await step('başarısız test tek tuşla ajana gönderilir', async () => {
        writeFileSync(file('deger.txt'), 'dogru');
        task('bozan görev', () => writeFileSync(file('deger.txt'), 'bozuk'));
        const item = panel.locator('.pw-task', { hasText: 'bozan görev' });
        await item.getByRole('button', { name: 'Testi çalıştır' }).click();
        await item.locator('.pw-result[data-status="failed"]', { hasText: 'Sonra' }).waitFor({ timeout: 60000 });
        const agents = page.locator('.pw-agents');
        await agents.locator('.pw-agent-results .pw-agent-row[title="Boş PowerShell"]').click();
        await agents.locator('.xterm').waitFor();
        await page.waitForTimeout(3000);
        await agents.locator('.xterm').click();
        await page.keyboard.type("Set-Content -Path hata.txt -Encoding utf8 -Value '");
        await item.getByRole('button', { name: 'Hatayı ajana gönder' }).click();
        await page.waitForTimeout(1200);
        await enter(page, "'");
        await until(written('hata.txt'), 'istek gönderilmedi');
        if (text('hata.txt') !== '\uFEFF@.patchway/test-hatasi.txt dosyasındaki test hatasını düzelt. Son görevde değişen dosyalar: @deger.txt'.trim()
            && !text('hata.txt').endsWith('@.patchway/test-hatasi.txt dosyasındaki test hatasını düzelt. Son görevde değişen dosyalar: @deger.txt')) {
            throw new Error(`istek: ${text('hata.txt')}`);
        }
        const report = readFileSync(join(project, '.patchway/test-hatasi.txt'), 'utf8');
        if (!report.includes('node --test dene.test.mjs') || !report.includes('- deger.txt') || !report.includes('bozuk')) {
            throw new Error('rapor eksik');
        }
        await page.locator('#patchway-run .pw-send').waitFor();
        await page.screenshot({ path: join(shots, 'desktop-test-gonder.png') });
        await agents.getByRole('button', { name: 'PowerShell terminalini kapat' }).click();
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

    await step('başlıkta dil ve bildirimler görünür', async () => {
        await page.locator('#files .theia-TreeNode', { hasText: 'merhaba.ts' }).first().dblclick();
        const info = page.locator('#patchway-info');
        await info.getByRole('button', { name: 'Dosyanın dilini değiştir' }).getByText('TypeScript').waitFor();
        await info.getByRole('button', { name: 'Bildirimler' }).click();
        await page.locator('.theia-notification-center').waitFor();
        await info.getByRole('button', { name: 'Bildirimler' }).click();
        await page.locator('.theia-notification-center').waitFor({ state: 'hidden' });
    });

    await step('Git panelinden seçilen dosya commit edilip gönderilir', async () => {
        const remote = join(temp, 'uzak.git');
        const git = (...args) => {
            const result = spawnSync('git', ['-C', project, ...args], { encoding: 'utf8' });
            if (result.status !== 0) {
                throw new Error(result.stderr);
            }
            return result.stdout.trim();
        };
        spawnSync('git', ['init', '-q', '--bare', remote]);
        writeFileSync(file('.env'), 'GIZLI=cok-gizli-deger\n');
        await page.locator('#patchway-run button[title^="Git ("]').click();
        const widget = page.locator('#patchway-git');
        await widget.getByRole('button', { name: 'Depo başlat' }).click();
        await until(() => existsSync(join(project, '.git')), 'depo başlatılmadı');
        git('config', 'user.name', 'Deneme');
        git('config', 'user.email', 'deneme@example.com');
        // Giriş ve depo oluşturma gerçek GitHub'a gider; burada yalnızca kart ve elle adres sınanır.
        const card = widget.locator('.pw-connect');
        await card.getByRole('heading', { name: 'GitHub’da yayınla' }).waitFor();
        await card.getByText('Hesap kontrol ediliyor').waitFor({ state: 'detached', timeout: 30000 });
        if (await card.getByRole('textbox', { name: 'Depo adı' }).count()) {
            if (await card.getByRole('textbox', { name: 'Depo adı' }).inputValue() !== 'ornek-proje-cgs'
                || await card.getByRole('radio', { name: /Gizli/ }).getAttribute('aria-checked') !== 'true') {
                throw new Error('depo adı veya görünürlük önerisi yanlış');
            }
        }
        await page.screenshot({ path: join(shots, 'desktop-github.png') });
        await card.getByRole('button', { name: 'Adresi elle gir' }).click();
        await page.locator('.dialogBlock input').fill(pathToFileURL(remote).href);
        await confirm('Bağla');
        await widget.locator('.pw-git-remote').waitFor({ timeout: 30000 });
        await widget.locator('.pw-git-files li', { hasText: 'merhaba.ts' }).waitFor({ timeout: 30000 });
        if (await widget.locator('.pw-git-files li', { hasText: '.env' }).locator('input').isChecked()) {
            throw new Error('gizli dosya işaretli başladı');
        }
        // Önceki ajan görevlerinden kalan dosyalar ayrı grupta ve görev adıyla görünür.
        const agent = widget.locator('.pw-git-group[data-group="sparkle"]');
        await agent.getByText('Ajanın değiştirdikleri').waitFor();
        await widget.locator('.pw-git-warning').waitFor();
        await agent.locator('header input').check();
        await widget.getByRole('button', { name: /Görevden doldur/ }).click();
        if (!(await widget.getByRole('textbox', { name: 'Commit mesajı' }).inputValue()).includes('görevi')) {
            throw new Error('görevden mesaj gelmedi');
        }
        await page.screenshot({ path: join(shots, 'desktop-git-ajan.png') });
        for (const box of await widget.locator('.pw-git-group header input').all()) {
            await box.check();
            await box.uncheck();
        }
        await widget.locator('.pw-git-files li', { hasText: 'merhaba.ts' }).locator('input').check();
        // Ajan yerine geçen komut: isteği kaydeder ve mesaj döndürür.
        const writer = join(temp, 'ajan.mjs');
        const seen = join(temp, 'istek.txt');
        writeFileSync(writer, "import { writeFileSync } from 'node:fs';\nlet text = '';\nprocess.stdin.on('data', c => text += c);\nprocess.stdin.on('end', () => { writeFileSync(process.argv[2], text); console.log('ajanın yazdığı başlık'); });\n");
        await widget.getByRole('button', { name: 'Mesajı yazacak ajanı seç' }).click();
        await page.locator('.quick-input-widget .monaco-list-row', { hasText: 'Özel komut' }).click();
        await page.locator('.dialogBlock input').fill(`node "${writer}" "${seen}"`);
        await confirm('Kullan');
        await confirm('Gönder');
        const box = widget.getByRole('textbox', { name: 'Commit mesajı' });
        await page.waitForFunction(() => document.querySelector('#patchway-git textarea')?.value === 'ajanın yazdığı başlık', undefined, { timeout: 30000 });
        const request = readFileSync(seen, 'utf8');
        if (!request.includes('merhaba.ts') || request.includes('cok-gizli-deger')) {
            throw new Error('ajana giden istek yanlış');
        }
        await box.fill('selam dosyası');
        await page.screenshot({ path: join(shots, 'desktop-git.png') });
        const commit = await widget.getByRole('button', { name: 'Commit', exact: true }).boundingBox();
        const area = await widget.boundingBox();
        if (commit.y + commit.height > area.y + area.height) {
            throw new Error('commit düğmesi panelin dışında');
        }
        await widget.getByRole('button', { name: 'Commit', exact: true }).click();
        await widget.locator('.pw-git-files li', { hasText: 'merhaba.ts' }).waitFor({ state: 'detached', timeout: 30000 });
        if (git('show', '--name-only', '--format=%s', 'HEAD') !== 'selam dosyası\n\nmerhaba.ts') {
            throw new Error(git('show', '--name-only', '--format=%s', 'HEAD'));
        }
        await widget.locator('.pw-git-history li', { hasText: 'selam dosyası' }).waitFor();
        await widget.getByRole('button', { name: 'Gönder (push)' }).click();
        await confirm('Gönder');
        await until(() => spawnSync('git', ['-C', remote, 'log', '-1', '--format=%s', 'main'], { encoding: 'utf8' }).stdout.trim() === 'selam dosyası', 'gönderilmedi');
        writeFileSync(source, 'export const selam = "selam";\r\n');
        await widget.locator('.pw-git-files li', { hasText: 'merhaba.ts' }).locator('.pw-git-file').click();
        await page.locator('.lm-TabBar-tabLabel', { hasText: 'son commit' }).waitFor();
        // Atılan değişiklik son commit'teki haline döner.
        const changed = widget.locator('.pw-git-files li', { hasText: 'merhaba.ts' });
        await changed.hover();
        await changed.getByRole('button', { name: /değişikliğini at/ }).click();
        await confirm('Değişikliği at');
        await changed.waitFor({ state: 'detached', timeout: 30000 });
        if (readFileSync(source, 'utf8').includes('"selam"')) {
            throw new Error('değişiklik atılmadı');
        }
        await widget.locator('.pw-git-branch').click();
        await page.locator('.quick-input-widget .monaco-list-row', { hasText: 'Yeni dal oluştur' }).click();
        await page.locator('.dialogBlock input').fill('deneme-dali');
        await confirm('Oluştur');
        await widget.locator('.pw-git-branch', { hasText: 'deneme-dali' }).waitFor({ timeout: 30000 });
        const head = await widget.locator('.pw-git-history-head').boundingBox();
        const label = await widget.locator('.pw-git-history-head .codicon').boundingBox();
        if (label.x - head.x > 24) {
            throw new Error('geçmiş başlığı sola yaslı değil');
        }
        await page.screenshot({ path: join(shots, 'desktop-git.png') });
        await page.locator('#patchway-run button[title^="Dosyalar ("]').click();
        await page.locator('#files').waitFor();
        rmSync(join(project, '.git'), { recursive: true, force: true });
        rmSync(file('.env'));
    });

    // Birlikte çalışma adımlarında gerçek ajan çalıştırılmaz; arka plan rolleri bu küçük betiklerdir.
    const fake = (name, output) => {
        const path = join(temp, `${name}.mjs`);
        writeFileSync(path, `process.stdin.resume(); process.stdin.on('end', () => console.log(${JSON.stringify(output)}));\n`);
        return `node "${path}"`;
    };
    const agents = page.locator('.pw-agents');
    const team = page.locator('#patchway-team');
    const closeTabs = async () => {
        const buttons = agents.getByRole('button', { name: /terminalini kapat$/ });
        for (let left = await buttons.count(); left > 0; left--) {
            await buttons.first().click();
        }
    };
    const openTeam = async name => {
        if (!await agents.locator('.pw-agent-team').isVisible()) {
            await agents.locator('.pw-agent-add').click();
        }
        await agents.locator('.pw-agent-team').getByRole('button', { name, exact: true }).dispatchEvent('click');
        await team.getByRole('heading', { name }).waitFor();
    };
    const showChanges = async () => {
        if (!await panel.isVisible()) {
            await page.locator('#patchway-run button[title^="Değişiklikler ("]').click();
        }
        await panel.waitFor();
    };
    const card = async title => {
        const item = panel.locator('.pw-task', { hasText: title }).first();
        await item.waitFor();
        if (await item.locator('.pw-summary').getAttribute('aria-expanded') !== 'true') {
            await item.locator('.pw-summary').click();
        }
        return item;
    };

    await step('yasak bölgedeki dosya değişince uyarılır ve geri alınır', async () => {
        writeFileSync(file('kilitli.txt'), 'dokunma\r\n');
        await node('kilitli.txt').click({ button: 'right' });
        await page.locator('.lm-Menu-item[data-command="patchway.forbidden.add"]').click();
        const rules = join(project, '.patchway/forbidden.json');
        await until(() => existsSync(rules) && readFileSync(rules, 'utf8').includes('kilitli.txt'), 'kural yazılmadı');
        await node('kilitli.txt').getByText('⊘').waitFor();
        await showChanges();
        // Git denemesi .env dosyasını sildi; öneri yeni dosyayla belirir.
        writeFileSync(file('.env'), 'GIZLI=1\n');
        await panel.locator('.pw-zone > summary').click();
        await panel.getByRole('button', { name: 'Önerilenleri ekle' }).click();
        await until(() => readFileSync(rules, 'utf8').includes('.env'), 'öneri eklenmedi');
        const secret = readFileSync(file('.env'));
        hook({ session_id: 'yasak', hook_event_name: 'UserPromptSubmit', prompt: 'yasak görevi' });
        await panel.getByText('yasak görevi').waitFor();
        await page.waitForTimeout(500);
        writeFileSync(file('.env'), 'DEGISTI=1\n');
        await page.getByText('görev sürerken .env değişti').first().waitFor();
        writeFileSync(file('.env'), secret);
        writeFileSync(file('kilitli.txt'), 'ajan bozdu\r\n');
        writeFileSync(file('serbest.txt'), 'ajan ekledi');
        hook({ session_id: 'yasak', hook_event_name: 'Stop', last_assistant_message: 'Tamam.' });
        const item = await card('yasak görevi');
        await item.getByText('Yasak bölgede 1 dosya değişti').waitFor();
        await page.screenshot({ path: join(shots, 'desktop-yasak.png') });
        await item.getByRole('button', { name: 'Yasaklıları geri al' }).click();
        await until(() => raw0('kilitli.txt') === 'dokunma\r\n', 'yasak dosya geri alınmadı');
        if (!existsSync(file('serbest.txt'))) {
            throw new Error('serbest dosya da geri alındı');
        }
        await item.getByText('Yasak bölgede 1 dosya değişti').waitFor({ state: 'detached' });
    });

    await step('hakem bulguları satıra iğneler', async () => {
        writeFileSync(file('hakemli.txt'), 'bir\niki\n');
        task('hakem görevi', () => writeFileSync(file('hakemli.txt'), 'bir\nyanlış\n'));
        const item = await card('hakem görevi');
        await item.getByRole('button', { name: 'Hakeme incelet' }).click();
        await page.locator('.quick-input-widget .monaco-list-row', { hasText: 'Özel komut' }).click();
        await page.locator('.dialogBlock input').fill(fake('hakem', JSON.stringify([{ file: 'hakemli.txt', line: 2, level: 'sorun', note: 'ikinci satır hatalı' }])));
        await confirm('Kullan');
        await confirm('Gönder');
        await item.locator('.pw-finding', { hasText: 'ikinci satır hatalı' }).waitFor({ timeout: 60000 });
        await item.locator('.pw-finding').click();
        await page.locator('.monaco-editor .squiggly-warning, .monaco-editor .squiggly-error').first().waitFor();
        await page.screenshot({ path: join(shots, 'desktop-hakem.png') });
        const records = readFileSync(join(project, '.patchway/referee.json'), 'utf8');
        if (!records.includes('ikinci satır hatalı')) {
            throw new Error('bulgu saklanmadı');
        }
    });

    await step('görev başka bir ajana devredilir', async () => {
        const item = await card('hakem görevi');
        await closeTabs();
        await item.getByRole('button', { name: 'Başka ajana devret' }).click();
        await page.locator('.quick-input-widget .monaco-list-row', { hasText: 'Boş terminal' }).click();
        await page.locator('.dialogBlock input').fill('testleri de çalıştır');
        await confirm('Devret');
        await agents.locator('.xterm').waitFor();
        await page.waitForTimeout(1500);
        await agents.locator('.xterm').click();
        await page.keyboard.type("Set-Content -Path devir-istek.txt -Encoding utf8 -Value '");
        await page.waitForTimeout(9000);
        await enter(page, "'");
        await until(written('devir-istek.txt'), 'istek yazılmadı');
        if (!text('devir-istek.txt').includes('@.patchway/devir.md dosyasını oku')) {
            throw new Error(`istek: ${text('devir-istek.txt')}`);
        }
        const report = readFileSync(join(project, '.patchway/devir.md'), 'utf8');
        if (!['hakem görevi', 'hakemli.txt', 'testleri de çalıştır'].every(part => report.includes(part))) {
            throw new Error('devir raporu eksik');
        }
        await closeTabs();
    });

    await step('ekip: plan yazılır, yapıcıya verilir ve incelenir', async () => {
        await openTeam('Ekip');
        await team.getByRole('textbox', { name: 'Görev' }).fill('ekip dosyasını yaz');
        await team.getByRole('combobox', { name: 'Planlayan' }).selectOption({ label: 'Özel komut…' });
        await team.getByRole('textbox', { name: 'Planlayan komutu' }).fill(fake('plan', '1. ekip.txt dosyasını oluştur'));
        await team.getByRole('combobox', { name: 'Yapan' }).selectOption({ label: 'Boş terminal' });
        await team.getByRole('combobox', { name: 'İnceleyen' }).selectOption({ label: 'Özel komut…' });
        await team.getByRole('textbox', { name: 'İnceleyen komutu' }).fill(fake('inceleyen', JSON.stringify([{ file: 'ekip.txt', line: 1, level: 'öneri', note: 'başlık eklenebilir' }])));
        await team.getByRole('button', { name: 'Planı yazdır' }).click();
        await confirm('Gönder');
        await page.waitForFunction(() => document.querySelector('#patchway-team textarea[aria-label="Plan"]')?.value.includes('ekip.txt'), undefined, { timeout: 60000 });
        await page.screenshot({ path: join(shots, 'desktop-ekip.png') });
        await team.getByRole('button', { name: 'Yapıcıya ver' }).click();
        await team.waitFor({ state: 'detached', timeout: 60000 });
        const plan = join(project, '.patchway/plan.md');
        await until(() => existsSync(plan) && readFileSync(plan, 'utf8').includes('ekip.txt dosyasını oluştur'), 'plan yazılmadı');
        await showChanges();
        await panel.getByRole('button', { name: 'Görevi bitir' }).waitFor({ timeout: 60000 });
        if (!readFileSync(join(project, '.patchway/agents.json'), 'utf8').includes('Boş terminal')) {
            throw new Error('görevi yapan ajan kaydedilmedi');
        }
        writeFileSync(file('ekip.txt'), 'ekip yazdı\n');
        await panel.getByRole('button', { name: 'Görevi bitir' }).click();
        await panel.getByRole('button', { name: 'Görevi başlat' }).first().waitFor({ timeout: 60000 });
        await openTeam('Ekip');
        await team.getByRole('button', { name: 'İncelemeye gönder' }).click();
        await confirm('Gönder');
        await team.locator('.pw-relay-findings', { hasText: 'başlık eklenebilir' }).waitFor({ timeout: 60000 });
        await team.getByRole('button', { name: 'Kapat' }).click();
        await closeTabs();
    });

    await step('düello: iki ajan ayrı klasörde çalışır, kazanan uygulanır', async () => {
        // Git denemesi deposunu sildi; düello commit'i olan bir depo ister.
        for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.name', 'Deneme'], ['config', 'user.email', 'deneme@example.com'],
            ['add', '-A', '--', 'merhaba.ts'], ['commit', '-q', '-m', 'düello başlangıcı']]) {
            const result = spawnSync('git', ['-C', project, ...args], { encoding: 'utf8' });
            if (result.status !== 0) {
                throw new Error(`git ${args[0]}: ${result.stderr || result.stdout}`);
            }
        }
        await openTeam('Düello');
        await team.getByRole('textbox', { name: 'Görev' }).fill('düello dosyası yaz');
        for (const name of ['Birinci ajan', 'İkinci ajan']) {
            await team.getByRole('combobox', { name }).selectOption({ label: 'Boş terminal' });
        }
        await team.getByRole('button', { name: 'Düelloyu başlat' }).click();
        const folders = () => page.evaluate(() => {
            const key = Object.keys(localStorage).find(name => name.startsWith('patchway.duel:'));
            return key ? JSON.parse(localStorage.getItem(key)).contenders.map(contender => contender.folder) : [];
        });
        await page.waitForFunction(() => Object.keys(localStorage).some(name => name.startsWith('patchway.duel:')), undefined, { timeout: 60000 });
        const [first, second] = await folders();
        // İki terminal de açılsın.
        await agents.getByRole('tab', { name: 'Boş terminal · B' }).waitFor({ timeout: 90000 });
        await page.waitForTimeout(4000);
        writeFileSync(join(first, 'duello.txt'), 'A yazdı\n');
        writeFileSync(join(second, 'duello.txt'), 'B yazdı\nikinci satır\n');
        await openTeam('Düello');
        await team.getByRole('button', { name: 'Sonuçları yenile' }).click();
        const a = team.getByRole('region', { name: 'Boş terminal A' });
        await a.getByText('1 dosya, +1').waitFor({ timeout: 30000 });
        await team.getByRole('region', { name: 'Boş terminal B' }).getByText('1 dosya, +2').waitFor();
        if (existsSync(file('duello.txt'))) {
            throw new Error('ana projeye erken yazıldı');
        }
        await page.screenshot({ path: join(shots, 'desktop-duello.png') });
        await a.getByRole('button', { name: 'Bunu uygula' }).click();
        await confirm('Uygula');
        await until(() => existsSync(file('duello.txt')) && text('duello.txt') === 'A yazdı', 'kazanan uygulanmadı', 60000);
        await until(() => !existsSync(first) && !existsSync(second), 'düello klasörleri silinmedi', 60000);
    });

    await step('karne ajanlara göre görevleri gösterir', async () => {
        await closeTabs();
        await openTeam('Karne');
        const table = team.locator('.pw-score');
        await table.locator('tr', { hasText: 'Claude Code' }).waitFor();
        const duelist = table.locator('tr', { hasText: 'Boş terminal' });
        await duelist.waitFor();
        if (await duelist.locator('td').last().textContent() !== '1') {
            throw new Error('düello galibiyeti sayılmadı');
        }
        await page.screenshot({ path: join(shots, 'desktop-karne.png') });
        // Açık bildirim varsa ilk Esc onu kapatır.
        await page.keyboard.press('Escape');
        if (await team.isVisible()) {
            await page.keyboard.press('Escape');
        }
        await team.waitFor({ state: 'detached' });
    });

    await step('görev özeti riskli dosyaları öne çıkarır', async () => {
        writeFileSync(file('ozet.js'), 'const a = 1;\n');
        writeFileSync(file('ozet.test.js'), "test('bir', f);\ntest('iki', f);\n");
        writeFileSync(file('silinecek-ozet.txt'), 'eski\n');
        task('özet görevi', () => {
            writeFileSync(file('ozet.js'), 'const a = 2;\nconst b = 3;\n');
            writeFileSync(file('ozet.test.js'), "test('bir', f);\n");
            rmSync(file('silinecek-ozet.txt'));
        });
        await showChanges();
        const item = await card('özet görevi');
        const summary = item.locator('.pw-sum');
        await summary.getByText('1 test silinmiş').waitFor({ timeout: 30000 });
        await summary.getByText('Dosya silinmiş').waitFor();
        await summary.getByText('Önce 2 dosyaya dikkat').waitFor();
        await summary.locator('[role="progressbar"][aria-valuenow="0"]').waitFor();
        await summary.getByRole('button', { name: '1 dosyada öne çıkan bir risk yok' }).click();
        await summary.locator('li button', { hasText: 'ozet.js' }).waitFor();
        await summary.getByRole('button', { name: /İncelemeye başla: ozet.test.js/ }).click();
        await summary.locator('[role="progressbar"][aria-valuenow="1"]').waitFor();
        await summary.getByRole('button', { name: /Sıradaki: silinecek-ozet.txt/ }).waitFor();
        await page.locator('.lm-TabBar-tabLabel', { hasText: 'ozet.test.js (görev öncesi' }).waitFor();
        // Yalnızca görüntü içindir; panel o anda yeniden çiziliyor olabilir.
        await summary.scrollIntoViewIfNeeded().catch(() => undefined);
        await page.screenshot({ path: join(shots, 'desktop-ozet.png') });
    });

    await step('görevden öncesine dönülür, kullanıcının değişikliği korunur ve dönüş geri alınır', async () => {
        task('sonraki görev', () => {
            writeFileSync(file('ozet.js'), 'const a = 9;\n');
            writeFileSync(file('sonradan.txt'), 'ajan ekledi\n');
        });
        // Görevlerden sonra kullanıcı bir dosyayı kendisi değiştirir.
        writeFileSync(file('ozet.test.js'), 'benim değişikliğim\n');
        // Görev bitmeden dönülemez; kartın sonuçlanması beklenir.
        await (await card('sonraki görev')).getByRole('button', { name: 'Tümünü tut' }).waitFor();
        const item = await card('özet görevi');
        await item.getByRole('button', { name: /Bu görevden öncesine dön/ }).click();
        const dialog = page.locator('.pw-rewind');
        await dialog.getByText('2 görevin değişiklikleri geri alınacak').waitFor();
        await dialog.locator('.pw-plan-diff code[data-side="current"]', { hasText: 'benim değişikliğim' }).waitFor();
        await dialog.locator('li[data-action="ask"]', { hasText: 'ozet.test.js' }).waitFor();
        const accept = dialog.getByRole('button', { name: '3 dosyayı geri döndür' });
        await accept.waitFor();
        await page.screenshot({ path: join(shots, 'desktop-donus.png') });
        const theme = async (name, color) => {
            await page.locator('#patchway-run').getByText(name, { exact: true }).dispatchEvent('click');
            await page.waitForFunction(wanted => getComputedStyle(document.documentElement).getPropertyValue('--theia-foreground').trim().toLowerCase() === wanted, color);
            await page.waitForTimeout(600);
        };
        await theme('Açık', '#131a33');
        await page.screenshot({ path: join(shots, 'desktop-donus-acik.png') });
        await theme('Koyu', '#eef2ff');
        await dialog.getByRole('radio', { name: 'Geri al' }).click();
        await dialog.getByRole('button', { name: '4 dosyayı geri döndür' }).waitFor();
        await dialog.getByRole('radio', { name: 'Benimki kalsın' }).click();
        await accept.click();
        await until(() => raw0('ozet.js') === 'const a = 1;\n' && existsSync(file('silinecek-ozet.txt')) && !existsSync(file('sonradan.txt')), 'dönülmedi');
        if (raw0('ozet.test.js') !== 'benim değişikliğim\n') {
            throw new Error('kullanıcının dosyası ezildi');
        }
        await panel.getByRole('button', { name: 'Dönüşü geri al' }).click();
        await until(() => raw0('ozet.js') === 'const a = 9;\n' && !existsSync(file('silinecek-ozet.txt')) && existsSync(file('sonradan.txt')), 'dönüş geri alınmadı');
        await panel.getByRole('button', { name: 'Dönüşü geri al' }).waitFor({ state: 'detached' });
        // Kararlar da eski haline döner.
        await (await card('sonraki görev')).getByRole('button', { name: 'Tümünü tut' }).waitFor();
    });

    await step('zaman şeridi dosyayı görev görev gösterir ve satırların sahibini bilir', async () => {
        writeFileSync(file('serit.js'), 'const bir = 1;\n');
        task('ikinci satırı ekle', () => writeFileSync(file('serit.js'), 'const bir = 1;\nconst iki = 2;\n'));
        await showChanges();
        await panel.getByText('ikinci satırı ekle').waitFor();
        writeFileSync(file('serit.js'), 'const bir = 1;\nconst iki = 2;\n// elle\n');
        task('ilk satırı değiştir', () => writeFileSync(file('serit.js'), 'const bir = 10;\nconst iki = 2;\n// elle\n'));
        await panel.getByText('ilk satırı değiştir').waitFor();
        await node('serit.js').click({ button: 'right' });
        await page.locator('.lm-Menu-item[data-command="patchway.history.open"]').click();
        const history = page.locator('.pw-history-view');
        await history.getByText('4 / 4 · saklanan son görevler').waitFor({ timeout: 30000 });
        const rail = history.locator('.pw-time-rail li button');
        if (await rail.count() !== 4) {
            throw new Error(`adım sayısı: ${await rail.count()}`);
        }
        await history.locator('.pw-time-line[data-state="removed"]', { hasText: 'const bir = 1;' }).waitFor();
        await history.locator('.pw-time-line[data-state="added"]', { hasText: 'const bir = 10;' }).waitFor();
        await history.locator('.pw-time-story').getByText('ilk satırı değiştir').waitFor();
        await page.waitForTimeout(700);
        const room = await history.evaluate(node => Math.round(node.querySelector('.pw-time-code').getBoundingClientRect().height));
        if (room < 90) {
            throw new Error(`koda kalan yükseklik: ${room}px`);
        }
        const toasts = await page.locator('.theia-notification-toasts .theia-notification-list-item').evaluateAll(items =>
            items.map(item => Math.round(item.getBoundingClientRect().height)));
        if (toasts.some(height => height > 90)) {
            throw new Error(`bildirim yüksekliği: ${toasts}`);
        }
        await page.screenshot({ path: join(shots, 'desktop-serit.png') });
        await history.focus();
        await page.keyboard.press('ArrowLeft');
        await history.locator('.pw-time-story').getByText('elle değişiklik veya geri alma').waitFor();
        await rail.nth(1).click();
        await history.locator('.pw-time-line[data-state="added"]', { hasText: 'const iki = 2;' }).waitFor();
        if (await history.getByText('// elle').count()) {
            throw new Error('sonraki adımın satırı görünüyor');
        }
        const colours = await history.locator('.pw-time-text span[class^="mtk"]').count();
        await history.getByRole('button', { name: 'Baştan oynat' }).click();
        await history.getByText('4 / 4 · saklanan son görevler').waitFor({ timeout: 15000 });
        return `renkli parça: ${colours}`;
    });

    await step('canlı önizleme yerel sayfayı gösterir, işaretlenen öğeyi ajana yazar', async () => {
        const server = createServer((request, response) => {
            response.setHeader('content-type', 'text/html; charset=utf-8');
            response.end(`<!doctype html><title>Dükkân</title><h1>Yaz ürünleri</h1><button class="ekle" onclick="window.basildi = true">Sepete ekle</button><p>${request.url}</p>`);
        });
        await new Promise(done => server.listen(0, '127.0.0.1', done));
        const address = `127.0.0.1:${server.address().port}`;
        // Gömülü sayfanın içine ana süreçten ulaşılır.
        const guest = code => app.evaluate(({ webContents }, script) => {
            const view = webContents.getAllWebContents().find(contents => contents.getType() === 'webview');
            return view ? view.executeJavaScript(script, true) : undefined;
        }, code);
        try {
            writeFileSync(file('package.json'), '{ "scripts": { "test": "node --test dene.test.mjs" }, "devDependencies": { "vite": "6" } }');
            await page.locator('#patchway-run').getByRole('button', { name: 'Önizleme' }).click({ timeout: 30000 });
            const preview = page.locator('#patchway-preview');
            const input = preview.getByRole('textbox', { name: 'Adres' });
            await input.fill('https://example.com');
            await input.press('Enter');
            await preview.getByRole('alert').getByText('Yalnızca bu bilgisayardaki adresler').waitFor();
            if (await preview.locator('webview').count()) {
                throw new Error('dış adres yüklendi');
            }
            await input.fill(address);
            await input.press('Enter');
            await preview.locator('webview').waitFor();
            const text = async () => guest('document.body.innerText').catch(() => '');
            for (let i = 0; i < 100 && !String(await text()).includes('Sepete ekle'); i++) {
                await page.waitForTimeout(200);
            }
            // Sayfanın kendi yenilemesi ve yerel bağlantısı çalışır; dışarı gidemez.
            await guest('window.eski = true; location.href = "/sayfa2"');
            await page.waitForTimeout(1500);
            if (!String(await text()).includes('/sayfa2')) {
                throw new Error(`sayfa içi gezinme engellendi: ${await text()}`);
            }
            await guest('location.href = "https://example.com/"');
            await page.waitForTimeout(1500);
            if (!String(await text()).includes('/sayfa2')) {
                throw new Error('dış adrese gidildi');
            }
            if (await guest('typeof require + typeof process') !== 'undefinedundefined') {
                throw new Error('gömülü sayfa Node araçlarına erişiyor');
            }
            await preview.getByRole('button', { name: 'İşaretle' }).click();
            await preview.getByRole('status').waitFor();
            await page.waitForTimeout(500);
            await guest('document.querySelector("button.ekle").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))');
            await preview.getByRole('textbox', { name: 'İstek' }).fill('düğme daha belirgin olsun');
            await preview.getByRole('button', { name: 'Ekle', exact: true }).click();
            await preview.locator('li', { hasText: 'düğme daha belirgin olsun' }).getByText('Düğme', { exact: false }).first().waitFor();
            if (await guest('!!window.basildi') || await guest('document.querySelectorAll("[data-patchway-pin]").length') !== 1) {
                throw new Error('seçerken sayfa tetiklendi veya numara konmadı');
            }
            await preview.getByRole('button', { name: 'Telefon' }).click();
            await page.waitForTimeout(1000);
            const width = await guest('innerWidth');
            if (width < 370 || width > 410) {
                throw new Error(`telefon genişliği: ${width}`);
            }
            const room = await preview.evaluate(node => {
                const box = selector => node.querySelector(selector).getBoundingClientRect();
                return { view: Math.round(box('webview').height), list: Math.round(box('.pw-preview-list').height), note: Math.round(box('.pw-preview li').height) };
            });
            if (room.view < 180 || room.list < room.note) {
                throw new Error(`önizleme yerleşimi: ${JSON.stringify(room)}`);
            }
            await page.screenshot({ path: join(shots, 'desktop-onizleme.png') });
            const agents = page.locator('.pw-agents');
            if (!await agents.locator('.pw-agent-results .pw-agent-row[title="Boş PowerShell"]').isVisible()) {
                await agents.locator('.pw-agent-add').click();
            }
            await agents.locator('.pw-agent-results .pw-agent-row[title="Boş PowerShell"]').click();
            await agents.locator('.xterm').waitFor();
            await page.waitForTimeout(3000);
            await agents.locator('.xterm').click();
            await page.keyboard.type("Set-Content -Path onizleme-istek.txt -Encoding utf8 -Value '");
            await preview.getByRole('button', { name: 'Ajana gönder' }).click();
            await page.waitForTimeout(1200);
            await enter(page, "'");
            await until(written('onizleme-istek.txt'), 'istek yazılmadı');
            const report = readFileSync(join(project, '.patchway/onizleme.md'), 'utf8');
            if (!text0('onizleme-istek.txt').includes('@.patchway/onizleme.md dosyasındaki 1 arayüz isteğini uygula.')
                || !report.includes('button.ekle') || !report.includes('düğme daha belirgin olsun')) {
                throw new Error('istek veya rapor eksik');
            }
            await agents.getByRole('button', { name: 'PowerShell terminalini kapat' }).click();
        } finally {
            server.close();
        }
    });

    await step('ajan sekmeleri yeniden açılışta geri getirilebilir', async () => {
        const agents = page.locator('.pw-agents');
        const search = agents.getByRole('textbox', { name: 'Ajan ara veya komut yaz' });
        await search.fill('echo hatirla');
        await search.press('Enter');
        await agents.locator('.xterm').waitFor();
        await page.waitForTimeout(1500);
        await page.reload();
        await ready(page);
        const restore = page.locator('.pw-agents .pw-agent-row[title="Önceki sekmeleri aç"]');
        await restore.waitFor({ timeout: 30000 });
        if (await page.locator('.pw-agents .xterm').count()) {
            throw new Error('ajan sorulmadan başlatıldı');
        }
        await restore.click();
        await page.locator('.pw-agent-tab', { hasText: 'echo' }).waitFor();
        await page.getByRole('button', { name: 'echo terminalini kapat' }).click();
        const row = page.locator('.pw-agent-row[title="echo hatirla başlat"]');
        await row.hover();
        await page.getByRole('button', { name: 'echo hatirla komutunu listeden kaldır' }).click();
        await restore.waitFor({ state: 'detached' });
    });

    await step('ayar ekranı seçimleri anında uygular', async () => {
        const view = page.locator('#patchway-settings');
        // Virgülün fiziksel tuşu klavye düzenine göre değişir (Türkçe Q'da US ters bölü tuşu).
        const comma = await page.evaluate(async () => [...(await navigator.keyboard.getLayoutMap())].find(([, key]) => key === ',')?.[0] ?? 'Comma');
        await page.keyboard.press(`Control+${comma}`);
        await view.getByRole('heading', { name: 'Görünüm' }).waitFor();
        if (await page.locator('.pw-agents').isVisible()) {
            throw new Error('arkadaki paneller görünüyor');
        }
        await page.screenshot({ path: join(shots, 'desktop-ayar.png') });
        await view.getByRole('radio', { name: 'Kapalı' }).click();
        await page.locator('body[data-pw-sky="off"]').waitFor();
        await view.getByRole('radio', { name: 'Tam' }).click();
        // Malzeme teması gövdeyi, editörü ve dokuyu birlikte değiştirir.
        await view.locator('[data-theme-card="paper"]').click();
        await page.waitForFunction(() => document.body.dataset.pwTheme === 'paper' && document.body.hasAttribute('data-pw-textured')
            && getComputedStyle(document.documentElement).getPropertyValue('--theia-foreground').trim().toLowerCase() === '#2c2418');
        await view.locator('[data-theme-card="light"]').click();
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-foreground').trim().toLowerCase() === '#131a33');
        await view.locator('[data-theme-card="dark"]').click();
        await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--theia-foreground').trim().toLowerCase() === '#eef2ff');

        await view.getByRole('navigation').getByRole('button', { name: 'Editör' }).click();
        const size = view.getByRole('group', { name: 'Editör yazı boyutu' }).locator('output');
        const before = Number(await size.textContent());
        await view.getByRole('button', { name: 'Editör yazı boyutu: artır' }).click();
        await view.getByRole('button', { name: 'Editör yazı boyutu: artır' }).click();
        await page.waitForFunction(expected => document.querySelector('#patchway-settings output')?.textContent === expected, String(before + 2));
        if (await view.locator('.pw-preview').evaluate(element => getComputedStyle(element).fontSize) !== `${before + 2}px`) {
            throw new Error('örnek değişmedi');
        }
        await page.screenshot({ path: join(shots, 'desktop-ayar-editor.png') });

        await view.getByRole('navigation').getByRole('button', { name: 'Ajanlar' }).click();
        const custom = view.getByRole('textbox', { name: 'Özel komut' });
        await custom.fill('echo ayardan');
        await custom.press('Enter');
        await view.locator('.pw-setting', { hasText: 'echo ayardan' }).first().waitFor();
        await page.screenshot({ path: join(shots, 'desktop-ayar-ajan.png') });

        await view.getByRole('searchbox', { name: 'Ayar ara' }).fill('TEST');
        const command = view.getByRole('textbox', { name: 'Test komutu' });
        await command.fill('node --version');
        await command.press('Enter');
        await view.getByRole('searchbox', { name: 'Ayar ara' }).fill('boyle bir ayar yok');
        await view.getByText('Aramaya uyan ayar yok.').waitFor();
        await page.keyboard.press('Escape');
        await view.waitFor({ state: 'detached' });
        // Kapanınca seçimler geçerli kalır ve paneller geri gelir.
        await page.locator('#patchway-run .pw-command', { hasText: 'node --version' }).waitFor();
        await page.locator('.pw-agent-row[title="echo ayardan başlat"]').waitFor();
        await page.locator('#patchway-run button[aria-label="Ayarlar"]').click();
        await view.getByRole('navigation').getByRole('button', { name: 'Ajanlar' }).click();
        await view.locator('.pw-setting', { hasText: 'echo ayardan' }).getByRole('button', { name: 'Kaldır' }).click();
        await view.getByRole('button', { name: 'Ayarları kapat' }).click();
        await page.locator('.pw-agent-row[title="echo ayardan başlat"]').waitFor({ state: 'detached' });
    });

    // ---- Yedi yeni özellik ----
    const run = async label => {
        await page.keyboard.press('F1');
        await page.locator('.quick-input-widget input').fill(`>Patchway: ${label}`);
        await page.locator('.quick-input-list .monaco-list-row', { hasText: label }).first().click();
    };
    const sheet = page.locator('.pw-sheet');
    const closeSheet = async () => {
        await sheet.getByRole('button', { name: 'Kapat', exact: true }).click();
        await sheet.waitFor({ state: 'detached' });
    };
    const overflow = [];
    /** Ekranın kutusundan taşan görünür öğe not edilir. */
    const fits = async (selector = '.pw-sheet-card') => {
        const outside = await page.evaluate(card => {
            const box = document.querySelector(card);
            const edge = box.getBoundingClientRect();
            return [...box.querySelectorAll('*')].filter(node => {
                const rect = node.getBoundingClientRect();
                return rect.width && (rect.right > edge.right + 1 || rect.left < edge.left - 1);
            }).map(node => `${node.tagName}.${node.className}`).slice(0, 4);
        }, selector);
        if (outside.length) {
            overflow.push(`${selector}: ${outside.join(', ')}`);
        }
    };
    const shot = name => page.screenshot({ path: join(shots, `desktop-${name}.png`) });

    await step('proje kuralları onayla ajan dosyalarına yazılır ve geri alınır', async () => {
        writeFileSync(file('CLAUDE.md'), '# Kendi notum\n');
        await run('Proje kuralları');
        const area = sheet.getByRole('textbox', { name: 'Kural metni' });
        await area.waitFor();
        await area.fill('- Yeni kod için test yaz.\n- migrations klasörüne dokunma.');
        await sheet.getByText('Değişecek').first().waitFor();
        await fits();
        const overlap = await page.evaluate(() => document.querySelector('.pw-rules textarea').getBoundingClientRect().right
            - document.querySelector('.pw-rules aside').getBoundingClientRect().left);
        if (overlap > 1) {
            overflow.push(`metin kutusu listenin altına ${overlap}px taşıyor`);
        }
        await shot('kurallar');
        await sheet.getByRole('button', { name: 'Değişiklikleri göster' }).click();
        await page.locator('.pw-dialog-head h2', { hasText: '3 dosyaya yazılsın mı?' }).waitFor();
        if (existsSync(file('AGENTS.md'))) {
            throw new Error('onaydan önce yazıldı');
        }
        await shot('kurallar-onay');
        await confirm('Dosyalara yaz');
        await until(() => existsSync(file('GEMINI.md')), 'kurallar yazılmadı');
        const written = raw0('CLAUDE.md');
        if (!written.startsWith('# Kendi notum\n') || !written.includes('- Yeni kod için test yaz.') || existsSync(file('.github/copilot-instructions.md'))) {
            throw new Error(`beklenmeyen içerik: ${written}`);
        }
        await sheet.getByText('Güncel').first().waitFor();
        await closeSheet();
        await page.locator('.theia-notification-list-item', { hasText: 'Kurallar 3 dosyaya yazıldı' }).getByRole('button', { name: 'Geri al' }).click();
        await until(() => raw0('CLAUDE.md') === '# Kendi notum\n' && !existsSync(file('AGENTS.md')), 'geri alınmadı');
    });

    await step('bekleyen ajan üst çubukta görünür ve yanıtlanınca kalkar', async () => {
        hook({ session_id: 'bekleyen', hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Bash kullanmak için iznin gerekiyor' });
        const button = page.locator('#patchway-info .pw-waiting-button');
        await button.getByText('1 bekliyor').waitFor();
        await button.click();
        const list = page.locator('#patchway-waiting');
        await list.getByText('Onay bekliyor').waitFor();
        await list.getByText('Bash kullanmak için iznin gerekiyor').waitFor();
        await fits('#patchway-waiting');
        await shot('bekleyenler');
        await page.keyboard.press('Escape');
        await list.waitFor({ state: 'detached' });
        hook({ session_id: 'bekleyen', hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'npm test' } });
        await button.getByText('1 bekliyor').waitFor({ state: 'detached' });
    });

    await step('komut bekçisi riskli komutu sorar, engeller veya izin verir', async () => {
        await until(() => existsSync(file('.patchway/guard/alive')) && existsSync(file('.patchway/guard.json')), 'bekçi hazır değil');
        const ask = command => new Promise(done => {
            const child = spawn('node', [join(project, '.patchway/hook.mjs')]);
            let output = '';
            child.stdout.on('data', chunk => output += chunk);
            child.on('close', () => done(output ? JSON.parse(output).hookSpecificOutput : undefined));
            child.stdin.end(JSON.stringify({ session_id: 'bekci', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }));
        });
        const dialog = page.locator('.dialogBlock');
        const first = ask('git push --force origin main');
        await dialog.locator('mark', { hasText: 'push --force' }).waitFor();
        await shot('bekci-soru');
        await dialog.getByRole('textbox').fill('zorla gönderme');
        await confirm('Engelle');
        const denied = await first;
        if (denied?.permissionDecision !== 'deny' || denied.permissionDecisionReason !== 'zorla gönderme') {
            throw new Error(`engel iletilmedi: ${JSON.stringify(denied)}`);
        }
        const second = ask('rm -rf dist');
        await dialog.getByText('Klasörü geri dönüşsüz siler').waitFor();
        await confirm('Bu sefer izin ver');
        if ((await second)?.permissionDecision !== 'allow') {
            throw new Error('izin iletilmedi');
        }
        await run('Komut bekçisi');
        await sheet.getByRole('radiogroup', { name: 'npm publish' }).getByRole('radio', { name: 'Engelle' }).click();
        await sheet.getByRole('textbox', { name: 'Kendi kuralın' }).fill('terraform destroy');
        await sheet.getByRole('button', { name: 'Ekle' }).click();
        await until(() => raw0('.patchway/guard.json').includes('terraform destroy'), 'kural kaydedilmedi');
        await fits();
        await shot('bekci-kurallar');
        const third = await ask('npm publish');
        if (third?.permissionDecision !== 'deny') {
            throw new Error('engelle kuralı sormadan engellemedi');
        }
        await sheet.getByRole('button', { name: 'Geçmiş' }).click();
        await sheet.getByText('Kural engelledi').waitFor();
        await sheet.getByText('İzin verdin').waitFor();
        await shot('bekci-gecmis');
        await closeSheet();
    });

    let colour = '#2864dc';
    const web = createServer((request, response) => {
        if (request.url.startsWith('/api/')) {
            response.statusCode = 500;
            response.end('hata');
            return;
        }
        response.setHeader('content-type', 'text/html; charset=utf-8');
        response.end(`<!doctype html><title>Manav</title><body style="margin:0;font:20px sans-serif"><header style="height:120px;background:${colour}"></header><h1>Manav</h1>
<script>console.error('Sepet toplamı hesaplanamadı'); fetch('/api/kupon?anahtar=gizli');</script>`);
    });
    await new Promise(done => web.listen(0, '127.0.0.1', done));
    const site = `http://127.0.0.1:${web.address().port}/`;
    try {
        await step('önizlemedeki hata ve başarısız istek ajana rapor olarak hazırlanır', async () => {
            await run('Canlı önizleme');
            const preview = page.locator('#patchway-preview');
            const input = preview.getByRole('textbox', { name: 'Adres' });
            await input.fill(site);
            await input.press('Enter');
            const drawer = preview.locator('.pw-problems');
            await drawer.getByText('Sepet toplamı hesaplanamadı').waitFor({ timeout: 30000 });
            await drawer.getByText('/api/kupon → 500').waitFor();
            await shot('onizleme-hatalar');
            await drawer.getByRole('button', { name: /Hataları ajana gönder \(2\)/ }).click();
            await until(() => existsSync(file('.patchway/onizleme-hatalari.md')), 'rapor yazılmadı');
            const report = raw0('.patchway/onizleme-hatalari.md');
            if (!report.includes('Sepet toplamı hesaplanamadı') || !report.includes('/api/kupon → 500') || report.includes('gizli')) {
                throw new Error(`rapor yanlış: ${report}`);
            }
        });

        await step('görevin önce ve sonra görüntüsü alınır ve fark işaretlenir', async () => {
            writeFileSync(file('.patchway/shots.json'), JSON.stringify({ pages: [{ url: site, on: true }], phone: false }));
            hook({ session_id: 'goruntu', hook_event_name: 'UserPromptSubmit', prompt: 'başlık rengini değiştir' });
            const folder = () => JSON.parse(readFileSync(file('.patchway/events.jsonl'), 'utf8').trim().split('\n').at(-1)).snapshot;
            const key = folder();
            const record = () => {
                try {
                    return JSON.parse(readFileSync(file(`.patchway/shots/${key}/record.json`), 'utf8'));
                } catch {
                    return undefined;
                }
            };
            await until(() => record()?.shots[0].before, 'önceki görüntü alınmadı', 30000);
            colour = '#0a877c';
            writeFileSync(file('renk-gorev.txt'), 'yeşil');
            hook({ session_id: 'goruntu', hook_event_name: 'Stop', last_assistant_message: 'Tamam.' });
            await until(() => record()?.shots[0].after, 'sonraki görüntü alınmadı', 30000);
            const item = panel.locator('.pw-task', { hasText: 'başlık rengini değiştir' });
            if (await item.locator('.pw-summary').getAttribute('aria-expanded') !== 'true') {
                await item.locator('.pw-summary').click();
            }
            await item.getByRole('button', { name: 'Görsel fark' }).click();
            await sheet.getByText(/bölge değişti/).waitFor();
            await fits();
            await shot('gorsel-fark');
            await sheet.getByRole('button', { name: 'Farkı işaretle' }).click();
            await sheet.locator('.pw-shots-stage mark').first().waitFor();
            await shot('gorsel-fark-isaret');
            await sheet.getByRole('button', { name: 'Yan yana' }).click();
            await fits();
            await sheet.getByRole('button', { name: 'Hangi sayfalar' }).click();
            await sheet.getByRole('switch', { name: site }).waitFor();
            await fits();
            await closeSheet();
            writeFileSync(file('.patchway/shots.json'), '{ "pages": [] }');
        });
    } finally {
        web.close();
    }

    await step('görevin token kullanımı kartta ve karnede görünür', async () => {
        const transcript = join(temp, 'oturum.jsonl');
        hook({ session_id: 'kullanim', hook_event_name: 'UserPromptSubmit', prompt: 'kullanım görevi' });
        writeFileSync(transcript, JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(),
            message: { id: 'm1', usage: { input_tokens: 38000, output_tokens: 21000, cache_read_input_tokens: 123000 } } }) + '\n');
        hook({ session_id: 'kullanim', hook_event_name: 'Stop', transcript_path: transcript });
        await panel.locator('.pw-task', { hasText: 'kullanım görevi' }).getByText(/token/).first().waitFor();
        await run('Karne');
        const team = page.locator('#patchway-team');
        await team.getByRole('button', { name: 'Kullanım' }).click();
        await team.locator('.pw-usage li button', { hasText: 'kullanım görevi' }).click();
        await team.locator('.pw-usage li p', { hasText: 'Girdi' }).waitFor();
        await fits('.pw-team-sheet');
        await shot('kullanim');
        await team.getByRole('button', { name: 'Kapat', exact: true }).click();
    });

    await step('görev kuyruğu sırayla yazar, test geçince sıradakine geçer', async () => {
        // Gerçek ajan çalıştırılmaz; komut olarak yankı kullanılır.
        const agent = { command: 'echo kuyruk', name: 'Yankı' };
        writeFileSync(file('.patchway/queue.json'), JSON.stringify({ auto: false, items: [
            { id: 'q1', text: 'birinci kuyruk görevi', agent, status: 'waiting' },
            { id: 'q2', text: 'ikinci kuyruk görevi', agent, status: 'waiting' },
        ] }));
        await page.reload();
        await ready(page);
        await page.waitForTimeout(3000);
        await run('Görev kuyruğu');
        await sheet.getByText('ikinci kuyruk görevi').waitFor();
        await page.waitForTimeout(1000);
        if (!raw0('.patchway/queue.json').includes('"waiting"')) {
            throw new Error('açılışta kendiliğinden başladı');
        }
        await fits();
        await shot('kuyruk');
        await sheet.getByRole('button', { name: 'Kuyruğu başlat' }).click();
        await sheet.getByText('Yankı çalışıyor').waitFor({ timeout: 60000 });
        await shot('kuyruk-calisiyor');
        await page.waitForTimeout(8000);
        await sheet.getByRole('button', { name: 'Görevi bitir' }).click();
        await sheet.locator('li[data-status="done"]', { hasText: 'birinci' }).waitFor({ timeout: 60000 });
        await sheet.locator('li[data-status="running"]', { hasText: 'ikinci' }).waitFor({ timeout: 60000 });
        await page.waitForTimeout(8000);
        await sheet.getByRole('button', { name: 'Görevi bitir' }).click();
        await sheet.locator('li[data-status="done"]', { hasText: 'ikinci' }).waitFor({ timeout: 60000 });
        await fits();
        await shot('kuyruk-bitti');
        await closeSheet();
        await page.locator('.pw-agent-tab').getByRole('button', { name: /terminalini kapat/ }).first().click().catch(() => undefined);
    });

    await step('yeni ekranlarda taşan öğe yok', async () => {
        if (overflow.length) {
            throw new Error(overflow.join(' | '));
        }
    });

    await step('arayüz dili değişir, bütün parçalar o dilde açılır ve geri dönülür', async () => {
        const settings = page.locator('#patchway-settings');
        // Dilden bağımsız seçiciler: dock'un son düğmesi ayarlar, altıncı bölüm dildir.
        const openLanguages = async () => {
            await page.locator('#patchway-run button').last().click();
            await settings.locator('nav button').nth(5).click();
        };
        const choose = async id => {
            await settings.locator(`button[data-language="${id}"]`).click();
            await page.waitForTimeout(500);
            if (id !== 'tr') {
                await page.screenshot({ path: join(shots, `desktop-dil-secimi-${id}.png`) });
            }
            await settings.locator('.pw-lang-go').click();
            await page.locator('.dialogBlock .theia-button.main').click();
            await page.waitForFunction(wanted => document.documentElement.lang === wanted, id, { timeout: 60000 });
            await ready(page);
            await page.waitForTimeout(3000);
        };
        await openLanguages();
        // Kaydedilmemiş dosya varken yeniden yüklenmez, neden olduğu söylenir.
        await settings.locator('button[data-language="en"]').click();
        await settings.locator('.pw-lang-go').click();
        const warning = settings.locator('.pw-lang-warning');
        if (await warning.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
            await settings.locator('header button').click();
            await page.keyboard.press('Control+Alt+s');
            await page.waitForFunction(() => !document.querySelector('.lm-TabBar-tab.theia-mod-dirty'));
            await openLanguages();
        } else {
            await page.locator('.dialogBlock .theia-button.secondary').click();
        }
        const ids = await settings.locator('button[data-language]').evaluateAll(list => list.map(button => button.dataset.language));
        const others = ids.filter(id => id !== 'tr');
        for (const [index, id] of others.entries()) {
            if (index) {
                await openLanguages();
            }
            await choose(id);
            await page.screenshot({ path: join(shots, `desktop-dil-${id}.png`) });
            await page.locator('#patchway-header .pw-menu').click();
            const menu = page.locator('body > .lm-Menu.pw-main-menu');
            await menu.waitFor();
            const seen = await page.evaluate(() => ['patchway-run', 'patchway-header', 'patchway-tasks']
                .map(part => document.getElementById(part)?.innerText ?? '').join(' ') + document.querySelector('body > .lm-Menu.pw-main-menu').innerText);
            const left = seen.match(/Dosyalar|Değişiklikler|Görevi başlat|Düzen|Çalıştır|Yardım|Test bağla/g);
            if (left) {
                throw new Error(`${id}: Türkçe metin kaldı: ${left.join(', ')}`);
            }
            await page.keyboard.press('Escape');
        }
        await openLanguages();
        await choose('tr');
        await page.locator('#patchway-run').getByRole('button', { name: /Dosyalar/ }).waitFor();
        return `denenen diller: ${others.join(', ')}`;
    });

    await step('son projeler listeden açılır ve kaldırılır', async () => {
        await empty();
        const welcome = page.locator('.pw-welcome');
        const row = welcome.locator('.pw-recent li', { hasText: 'örnek proje çğş' });
        await row.waitFor();
        await page.screenshot({ path: join(shots, 'desktop-karsilama-liste.png') });
        await row.locator('.pw-recent-open').click();
        // Ağaç yalnızca görünen satırları çizer; hangi dosyanın göründüğü kaydırmaya bağlıdır.
        await page.locator('#files .theia-TreeNode').first().waitFor({ timeout: 60000 });
        await page.locator('.pw-agents').waitFor();
        if (await page.locator('.pw-welcome').isVisible()) {
            throw new Error('başlangıç ekranı projede açık kaldı');
        }
        await empty();
        await row.hover();
        await row.getByRole('button', { name: /listeden kaldır/ }).click();
        await row.waitFor({ state: 'detached' });
    });
} finally {
    await app.close();
}
console.log(`sayfa hataları: ${errors.length ? errors.join(' | ') : 'yok'}`);
console.log(`görüntüler: ${shots}`);
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
