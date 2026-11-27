export interface Lines { from: number; to: number }

/**
 * Ajanın terminaline yazılacak dosya başvurusu. Sonunda Enter yoktur; göndermek kullanıcıya kalır.
 * @param path proje köküne göre yol
 */
export function mention(path: string, lines?: Lines): string {
    const clean = path.replace(/[\u0000-\u001f\u007f]/g, '');
    const file = /\s/.test(clean) ? `@"${clean}"` : `@${clean}`;
    const range = lines ? ` (satır ${lines.from}${lines.to > lines.from ? `-${lines.to}` : ''})` : '';
    return `${file}${range} `;
}
