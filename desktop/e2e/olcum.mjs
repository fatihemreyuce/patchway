// TDD 9. bölümdeki ölçümler: açılış süresi, büyük projede arama, yoğun terminal çıktısında tepki.
// Ölçüm sırasında bilgisayarda başka ağır iş çalıştırma ve pencerenin üzerini kapatma.
// Kullanım: npm run olcum
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { cpus, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { enter, makeTemp, openProject, ready, startApp, until } from './ortak.mjs';

const FOLDERS = 200;
const FILES_PER_FOLDER = 100;
const LINES = 20000;
const seconds = ms => `${(ms / 1000).toFixed(2)} sn`;
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
async function timed(run) {
    const start = performance.now();
    await run();
    return performance.now() - start;
}

console.log(`Sistem: ${cpus()[0].model.trim()}, ${cpus().length} iş parçacığı, ${Math.round(totalmem() / 2 ** 30)} GB bellek, Windows ${release()}`);

// 1. Açılış: aynı kullanıcı klasörüyle ilk ve sonraki açılışlar.
const temp = makeTemp();
const starts = [];
for (let i = 0; i < 4; i++) {
    let app, page;
    starts.push(await timed(async () => {
        ({ app, page } = await startApp(temp));
        await ready(page);
    }));
    await page.waitForTimeout(2000);
    await app.close();
}
console.log(`Açılış, ilk: ${seconds(starts[0])}; sonraki üçün ortancası: ${seconds(median(starts.slice(1)))}`);

// 2. Büyük proje.
const project = join(temp, 'buyuk-proje');
for (let f = 0; f < FOLDERS; f++) {
    const folder = join(project, `modul-${f}`);
    mkdirSync(folder, { recursive: true });
    for (let i = 0; i < FILES_PER_FOLDER; i++) {
        writeFileSync(join(folder, `dosya-${f}-${i}.ts`), `export const deger${f}_${i} = ${i};\n`);
    }
}
writeFileSync(join(project, `modul-${FOLDERS - 1}`, 'aranan-hedef.ts'), 'export const benzersizIsaret = true;\n');

const { app, page, errors } = await startApp(temp);
try {
    await ready(page);
    const opened = await timed(async () => {
        await openProject(page, project);
        await page.locator('.theia-TreeNode', { hasText: 'modul-0' }).first().waitFor({ timeout: 60000 });
    });
    console.log(`${FOLDERS * FILES_PER_FOLDER + 1} dosyalı projeyi açma: ${seconds(opened)} (3 sn sabit bekleme dahil)`);
    await page.waitForTimeout(5000);

    const quick = [];
    for (let i = 0; i < 3; i++) {
        await page.keyboard.press('Control+p');
        await page.locator('.quick-input-widget input').waitFor();
        quick.push(await timed(async () => {
            await page.keyboard.type('aranan-hedef');
            await page.locator('.quick-input-list .monaco-list-row', { hasText: 'aranan-hedef.ts' }).first().waitFor({ timeout: 60000 });
        }));
        await page.keyboard.press('Escape');
        await page.waitForTimeout(1000);
    }
    console.log(`Dosya adına göre arama (yazma dahil), ortanca: ${seconds(median(quick))}`);

    await page.keyboard.press('Control+Shift+f');
    const box = page.locator('#search-in-workspace textarea, #search-in-workspace input').first();
    await box.waitFor();
    await box.click();
    const search = await timed(async () => {
        await page.keyboard.type('benzersizIsaret');
        await page.keyboard.press('Enter');
        await page.locator('#search-in-workspace').getByText('aranan-hedef.ts').first().waitFor({ timeout: 60000 });
    });
    console.log(`Proje içinde metin arama (yazma dahil): ${seconds(search)}`);

    // 3. Yoğun terminal çıktısı altında arayüzün kare aralıkları.
    await page.locator('.xterm').first().click();
    await page.evaluate(() => {
        const gaps = window.patchwayGaps = [];
        let last = performance.now();
        const frame = now => {
            gaps.push(now - last);
            last = now;
            if (window.patchwayGaps === gaps) {
                requestAnimationFrame(frame);
            }
        };
        requestAnimationFrame(frame);
    });
    const done = join(project, 'cikti-bitti.txt');
    const output = await timed(async () => {
        await enter(page, `1..${LINES} | ForEach-Object { "satir $_ " + ('x' * 60) }; Set-Content -Path cikti-bitti.txt -Value 1`);
        await until(() => existsSync(done), 'çıktı tamamlanmadı', 300000);
    });
    const gaps = await page.evaluate(() => {
        const result = window.patchwayGaps;
        window.patchwayGaps = undefined;
        return result;
    });
    const sorted = [...gaps].sort((a, b) => a - b);
    const percentile = p => sorted[Math.floor((sorted.length - 1) * p)];
    console.log(`${LINES} satır çıktı: ${seconds(output)}; ${gaps.length} kare; kare aralığı ortanca ${percentile(0.5).toFixed(0)} ms, ` +
        `%95 ${percentile(0.95).toFixed(0)} ms, en uzun ${percentile(1).toFixed(0)} ms`);
} finally {
    await app.close();
}
console.log(`sayfa hataları: ${errors.length ? errors.join(' | ') : 'yok'}`);
