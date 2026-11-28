/*
 * Geri dön: projeyi bir görevin başındaki hâle döndürür. Yalnızca o görev ve sonrakilerin
 * değiştirdiği dosyalara dokunulur.
 */
import { diffLines } from 'diff';
import { Change, isHash, isSafePath } from './review.js';

export const REWIND_FILE = '.patchway/rewind.json';

export interface RewindItem {
    path: string;
    /** `restore`: silinmiş dosya geri gelir; `delete`: sonradan eklenen silinir. */
    action: 'revert' | 'restore' | 'delete';
    current?: string;
    target?: string;
    /** Dosya son görevden sonra da değişmiş; kullanıcı karar verir. */
    ask: boolean;
}
/** Yapılan dönüşün kaydı: geri alınabilmesi için. */
export interface Rewind {
    at: string;
    title: string;
    items: { path: string; previous?: string; next?: string }[];
    /** Dönüşten önceki kararlar: görüntü kimliği -> yol -> kayıt (yoksa null). */
    decisions: Record<string, Record<string, unknown>>;
}

/**
 * @param start hedef görevin başındaki dosyalar: yol -> özet
 * @param tasks hedef görevden en yeniye, her görevin değişiklikleri
 * @param current dosyaların şu anki özetleri
 */
export function rewindPlan(start: Record<string, string>, tasks: Change[][], current: Record<string, string | undefined>): RewindItem[] {
    // Her dosyanın en son görevin bıraktığı hâli; farklıysa araya başka bir değişiklik girmiştir.
    const left = new Map<string, string | undefined>();
    for (const changes of tasks) {
        for (const change of changes) {
            left.set(change.path, change.after);
        }
    }
    return [...left.keys()].sort().flatMap(path => {
        const target = start[path];
        const now = current[path];
        return now === target ? [] : [{
            path, action: target === undefined ? 'delete' as const : now === undefined ? 'restore' as const : 'revert' as const,
            current: now, target, ask: now !== left.get(path),
        }];
    });
}

export interface Preview {
    added: number;
    removed: number;
    /** Dönülecek hâlde olup şimdi olmayan ilk satırlar. */
    target: string[];
    /** Şimdi olup dönünce kaybolacak ilk satırlar. */
    current: string[];
}
const SHOWN = 3;

export function preview(current: string | undefined, target: string | undefined): Preview {
    const result: Preview = { added: 0, removed: 0, target: [], current: [] };
    for (const part of diffLines(current ?? '', target ?? '')) {
        if (part.added || part.removed) {
            result[part.added ? 'added' : 'removed'] += part.count ?? 0;
            const side = part.added ? result.target : result.current;
            side.push(...part.value.replace(/\r?\n$/, '').split(/\r?\n/).slice(0, SHOWN - side.length));
        }
    }
    return result;
}

/** Dönüşü geri alırken bir dosyaya ne yapılacağı. */
export function undoAction(item: Rewind['items'][number], current: string | undefined): 'write' | 'delete' | 'skip' | 'changed' {
    if (current === item.previous) {
        return 'skip';
    }
    return current !== item.next ? 'changed' : item.previous === undefined ? 'delete' : 'write';
}

export function parseRewind(text: string | undefined): Rewind | undefined {
    try {
        const value = JSON.parse(text ?? 'null');
        const hash = (item: unknown) => item === undefined || isHash(item);
        const valid = typeof value?.at === 'string' && typeof value.title === 'string' && Array.isArray(value.items)
            && typeof value.decisions === 'object' && value.decisions !== null
            && value.items.every((item: any) => typeof item?.path === 'string' && isSafePath(item.path) && hash(item.previous) && hash(item.next));
        return valid ? value as Rewind : undefined;
    } catch {
        return undefined;
    }
}
