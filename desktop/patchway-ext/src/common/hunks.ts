import { diffArrays } from 'diff';

/** Görevin bir dosyada yaptığı bitişik bir değişiklik. Satırlar satır sonlarıyla birlikte tutulur. */
export interface Hunk {
    /** Görev bitişindeki içerikte bölümün başladığı satır (1'den). */
    line: number;
    removed: string[];
    added: string[];
}

/** Büyük dosyalarda yalnızca dosya bazında karar verilir. */
const MAX_BYTES = 1024 * 1024;
const CONTEXT = 3;

const linesOf = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

/** Aynen geri kodlanabilen UTF-8 metni döndürür; ikili veya çok büyük dosyada `undefined`. */
export function decodeText(bytes: Uint8Array): string | undefined {
    if (bytes.length > MAX_BYTES || bytes.includes(0)) {
        return undefined;
    }
    try {
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
        return undefined;
    }
}

export function hunksBetween(before: string, after: string): Hunk[] {
    const hunks: Hunk[] = [];
    let line = 1;
    let open: Hunk | undefined;
    for (const part of diffArrays(linesOf(before), linesOf(after))) {
        if (!part.added && !part.removed) {
            open = undefined;
            line += part.value.length;
            continue;
        }
        if (!open) {
            hunks.push(open = { line, removed: [], added: [] });
        }
        if (part.added) {
            open.added.push(...part.value);
            line += part.value.length;
        } else {
            open.removed.push(...part.value);
        }
    }
    return hunks;
}

/** Bitiş içeriğinden, `reverted` içindeki bölümler eski hallerine döndürülmüş içeriği kurar. */
export function compose(after: string, hunks: Hunk[], reverted: Set<number>): string {
    const lines = linesOf(after);
    // Sondan başa uygulanır; öndeki bölümlerin satır numaraları kaymaz.
    for (let i = hunks.length - 1; i >= 0; i--) {
        if (reverted.has(i)) {
            lines.splice(hunks[i].line - 1, hunks[i].added.length, ...hunks[i].removed);
        }
    }
    return lines.join('');
}

/** Bölümü ve çevresini dosyada tam bir yerde bulursa aramanın başladığı satırı ve çevre uzunluğunu verir. */
function match(current: string, after: string, hunk: Hunk): { lines: string[]; at: number } | undefined {
    const original = linesOf(after);
    const start = hunk.line - 1;
    const end = start + hunk.added.length;
    const head = original.slice(Math.max(0, start - CONTEXT), start);
    const needle = [...head, ...hunk.added, ...original.slice(end, end + CONTEXT)];
    if (!needle.length) {
        return undefined;
    }
    const lines = linesOf(current);
    const found: number[] = [];
    for (let at = 0; at + needle.length <= lines.length; at++) {
        if (needle.every((line, i) => lines[at + i] === line)) {
            found.push(at);
        }
    }
    return found.length === 1 ? { lines, at: found[0] + head.length } : undefined;
}

/** Bölümün şu anki dosyada başladığı satır (1'den); tek bir yer bulunamazsa `undefined`. */
export function findHunk(current: string, after: string, hunk: Hunk): number | undefined {
    const found = match(current, after, hunk);
    return found && found.at + 1;
}

/**
 * Dosya görevden sonra değiştiyse bölümü, çevresindeki satırlarla birlikte tam olarak bir yerde
 * bulabildiğinde geri alır. Bulamazsa veya birden fazla yer eşleşirse `undefined`.
 */
export function revertInChanged(current: string, after: string, hunk: Hunk): string | undefined {
    const found = match(current, after, hunk);
    if (!found) {
        return undefined;
    }
    found.lines.splice(found.at, hunk.added.length, ...hunk.removed);
    return found.lines.join('');
}
