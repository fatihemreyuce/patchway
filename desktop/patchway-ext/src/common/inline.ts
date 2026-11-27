import { compose, findHunk, Hunk } from './hunks.js';

/** Bölümün dosyanın şu anki halinde başladığı satır (1'den). */
export interface Located { index: number; line: number }

export function nearest(located: Located[], line: number): Located | undefined {
    return [...located].sort((a, b) => Math.abs(a.line - line) - Math.abs(b.line - line))[0];
}

/** İmleçten sonraki (veya önceki) değişiklik; sona gelince başa döner. */
export function neighbour(located: Located[], line: number, step: 1 | -1): Located | undefined {
    const ordered = [...located].sort((a, b) => (a.line - b.line) * step);
    return ordered.find(found => (found.line - line) * step > 0) ?? ordered[0];
}

/**
 * Koda gömülü inceleme için bölümlerin yerini bulur. Dosya görevin bıraktığı gibiyse (geri
 * alınanlar düşülerek) satırlar hesaplanır; değiştiyse bölüm çevresinden aranır, bulunamazsa atlanır.
 */
export function locateHunks(current: string, after: string, hunks: Hunk[], reverted: Set<number>,
    wanted: number[]): Located[] {
    const untouched = current === compose(after, hunks, reverted);
    return wanted.flatMap(index => {
        const hunk = hunks[index];
        if (!hunk) {
            return [];
        }
        if (untouched) {
            const shift = [...reverted].filter(i => i < index)
                .reduce((sum, i) => sum + hunks[i].removed.length - hunks[i].added.length, 0);
            return [{ index, line: hunk.line + shift }];
        }
        const line = findHunk(current, after, hunk);
        return line === undefined ? [] : [{ index, line }];
    });
}
