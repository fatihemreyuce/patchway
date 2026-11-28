import { mention } from './mention.js';
import type { TestRun } from './test-runs.js';
import { tr } from './i18n.js';

/** Ajanın okuyacağı hata raporu; Git'e ve görev kopyalarına girmeyen klasördedir. */
export const REPORT = '.patchway/test-hatasi.txt';
/** İsteğe adı yazılan en fazla dosya. */
const LISTED = 10;

export function failureReport(run: TestRun, files: string[]): string {
    const counts = run.passed === undefined ? '' : (' ' + tr('({0} geçti, {1} başarısız)', run.passed, run.failed ?? 0));
    return [
        tr('Test başarısız oldu. Aşağıdaki metin test aracının çıktısıdır.'),
        tr('Komut: {0}{1}', run.command, counts),
        tr('Zaman: {0}', run.startedAt),
        files.length ? tr('Son görevde değişen dosyalar:\n{0}', files.map(file => `- ${file}`).join('\n')) : '',
        tr('--- çıktının sonu ---'),
        run.output,
        '',
    ].join('\n');
}

/** Ajanın terminaline yazılacak tek satırlık istek. */
export function failurePrompt(files: string[]): string {
    const changed = files.slice(0, LISTED).map(file => mention(file)).join('');
    return tr('@{0} dosyasındaki test hatasını düzelt. {1}', REPORT, changed ? tr('Son görevde değişen dosyalar: {0}', changed) : '');
}
