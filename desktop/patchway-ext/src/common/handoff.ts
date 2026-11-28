/* Devir teslim ve ekip: bir ajanın işini diğerine anlatan metinler. */
import { sensitive } from './git.js';
import { tr } from './i18n.js';

export const HANDOFF_FILE = '.patchway/devir.md';
export const PLAN_FILE = '.patchway/plan.md';
const FILES = 400;

export function handoffReport({ from, title, files, test, reply, note }: {
    from: string; title: string; files: { path: string; decision?: 'kept' | 'reverted' }[];
    test?: string; reply?: string; note?: string;
}): string {
    const decision = { kept: 'tutuldu', reverted: tr('geri alındı') };
    return [
        '# Devir teslim',
        tr('Önceki ajan: {0}', from),
        ('\n' + tr('## Görev\n{0}', title)),
        files.length ? ('\n' + tr('## Değişen dosyalar\n{0}', files.map(file => `- ${file.path} — ${file.decision ? decision[file.decision] : tr('karar bekliyor')}`).join('\n'))) : ('\n' + tr('Henüz dosya değişmedi.')),
        test ? `\n## Son test\n${test}` : '',
        reply ? ('\n' + tr('## Önceki ajanın son yanıtı\n{0}', reply.slice(0, 4000))) : '',
        note ? ('\n' + tr('## Kullanıcının notu\n{0}', note)) : '',
        '',
    ].filter(Boolean).join('\n') + '\n';
}

/** Terminale yazılacak metin: satır sonu ve kontrol karakteri içermez. */
export const oneLine = (text: string): string => text.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').replace(/^ /, '');

export function buildPlanPrompt(task: string, files: string[]): string {
    const names = files.filter(file => !sensitive(file)).slice(0, FILES);
    return [
        tr('Aşağıdaki görev için başka bir yapay zekâ ajanının uygulayacağı kısa bir plan yaz.'),
        tr('Numaralı adımlar ver; dokunulacak dosyaları ve nasıl doğrulanacağını belirt. Kod yazma.'),
        tr('Yalnızca planı yaz. Dosya okuma veya komut çalıştırma gerekmez; elinde yalnızca dosya adları var.'),
        ('\n' + tr('--- görev ---\n{0}', task)),
        `\n--- projedeki dosyalar ---\n${names.join('\n')}`,
    ].join('\n');
}

export function parseSaved<T>(text: string | null): T | undefined {
    try {
        const value = JSON.parse(text ?? 'null');
        return value && typeof value === 'object' ? value : undefined;
    } catch {
        return undefined;
    }
}
