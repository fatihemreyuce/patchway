import { mention } from './mention.js';
import type { TestRun } from './test-runs.js';

/** Ajanın okuyacağı hata raporu; Git'e ve görev kopyalarına girmeyen klasördedir. */
export const REPORT = '.patchway/test-hatasi.txt';
/** İsteğe adı yazılan en fazla dosya. */
const LISTED = 10;

export function failureReport(run: TestRun, files: string[]): string {
    const counts = run.passed === undefined ? '' : ` (${run.passed} geçti, ${run.failed ?? 0} başarısız)`;
    return [
        'Test başarısız oldu. Aşağıdaki metin test aracının çıktısıdır.',
        `Komut: ${run.command}${counts}`,
        `Zaman: ${run.startedAt}`,
        files.length ? `Son görevde değişen dosyalar:\n${files.map(file => `- ${file}`).join('\n')}` : '',
        '--- çıktının sonu ---',
        run.output,
        '',
    ].join('\n');
}

/** Ajanın terminaline yazılacak tek satırlık istek. */
export function failurePrompt(files: string[]): string {
    const changed = files.slice(0, LISTED).map(file => mention(file)).join('');
    return `@${REPORT} dosyasındaki test hatasını düzelt. ${changed ? `Son görevde değişen dosyalar: ${changed}` : ''}`;
}
