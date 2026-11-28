/*
 * Dosyanın zaman şeridi: saklanan görev görüntülerinden her adımda dosyanın hâli ve her satırı
 * hangi adımın eklediği.
 */
import { diffLines } from 'diff';

export interface Version { id: string; before: string | undefined; after: string | undefined }
export interface Row {
    text: string;
    /** Satırı ekleyen adımın sırası; silinen satırda silen adım. */
    owner: number;
    state: 'kept' | 'added' | 'removed';
}
export interface HistoryStep {
    /** `base`: ilk saklanan görevden önce; `manual`: görevler dışında yapılan değişiklik. */
    kind: 'base' | 'task' | 'manual';
    /** Görev adımında görevin kimliği. */
    id?: string;
    rows: Row[];
    added: number;
    removed: number;
}

const normal = (text: string | undefined) => (text ?? '').replace(/\r\n/g, '\n');
const lines = (text: string) => text === '' ? [] : text.replace(/\n$/, '').split('\n');

/** @param tasks eskiden yeniye, dosyayı değiştiren görevler. @param current dosyanın şu anki hâli */
export function buildHistory(tasks: Version[], current: string | undefined): HistoryStep[] {
    const steps: HistoryStep[] = [];
    /** Şu anki satırlar ve sahipleri. */
    let held: { text: string; owner: number }[] = [];
    let content = '';
    const push = (kind: HistoryStep['kind'], next: string, id?: string) => {
        const index = steps.length;
        const rows: Row[] = [];
        let at = 0;
        let added = 0;
        let removed = 0;
        for (const part of diffLines(content, next)) {
            for (const text of lines(part.value)) {
                if (part.added) {
                    rows.push({ text, owner: index, state: 'added' });
                    added++;
                } else if (part.removed) {
                    rows.push({ text, owner: index, state: 'removed' });
                    removed++;
                    at++;
                } else {
                    rows.push({ text, owner: held[at++].owner, state: 'kept' });
                }
            }
        }
        steps.push({ kind, id, rows, added, removed });
        held = rows.filter(row => row.state !== 'removed').map(({ text, owner }) => ({ text, owner }));
        content = next;
    };
    const first = normal(tasks[0]?.before);
    if (first) {
        held = lines(first).map(text => ({ text, owner: 0 }));
        content = first;
        steps.push({ kind: 'base', rows: held.map(row => ({ ...row, state: 'kept' as const })), added: 0, removed: 0 });
    }
    for (const task of tasks) {
        const before = normal(task.before);
        if (before !== content) {
            push('manual', before);
        }
        push('task', normal(task.after), task.id);
    }
    if (tasks.length && normal(current) !== content) {
        push('manual', normal(current));
    }
    return steps;
}
