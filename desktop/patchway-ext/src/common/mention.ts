import { tr } from './i18n.js';
export interface Lines { from: number; to: number }

/**
 * Ajanın terminaline yazılacak dosya başvurusu. Sonunda Enter yoktur; göndermek kullanıcıya kalır.
 * @param path proje köküne göre yol
 * @param note ajana yazılacak not; satır sonları boşluk olur
 */
export function mention(path: string, lines?: Lines, note = ''): string {
    const clean = path.replace(/[\u0000-\u001f\u007f]/g, '');
    const words = note.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
    const file = /\s/.test(clean) ? `@"${clean}"` : `@${clean}`;
    const range = lines ? (' ' + tr('(satır {0}{1})', lines.from, lines.to > lines.from ? `-${lines.to}` : '')) : '';
    return `${file}${range} ${words ? `${words} ` : ''}`;
}
