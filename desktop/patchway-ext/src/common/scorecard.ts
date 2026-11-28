/* Ajan karnesi: bu projedeki görevlerin ajana göre özeti. */
import { MANUAL_SESSION, Task } from './events.js';
import { resultsFor, TestRun } from './test-runs.js';
import { tr } from './i18n.js';

/** Görevi yapan ajanın adı: görüntü kimliği -> ad. */
export const NAMES_FILE = '.patchway/agents.json';

export interface Score {
    name: string;
    tasks: number;
    files: number;
    kept: number;
    reverted: number;
    /** Görevden sonraki testi geçen ve kalan görev sayısı. */
    passed: number;
    failed: number;
    violations: number;
    /** Biten görevlerin ortalama süresi. */
    minutes: number;
    wins: number;
}

export function parseNames(text: string | undefined): Record<string, string> {
    try {
        return Object.fromEntries(Object.entries<unknown>(JSON.parse(text ?? '{}'))
            .filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    } catch {
        return {};
    }
}

/** Kayıtlı ad yoksa hook ile gelen görev Claude Code'undur. */
export const agentOf = (task: Task, names: Record<string, string>): string =>
    names[task.before ?? ''] ?? (task.sessionId === MANUAL_SESSION ? tr('Bilinmiyor') : 'Claude Code');

export function scorecard({ tasks, reviews, runs, names, covers, wins }: {
    tasks: Task[];
    reviews: Record<string, { files: { path: string; decision?: 'kept' | 'reverted' }[] }>;
    runs: TestRun[];
    names: Record<string, string>;
    covers: (path: string) => boolean;
    wins: Record<string, number>;
}): Score[] {
    const rows = new Map<string, Score & { durations: number[] }>();
    const row = (name: string) => {
        let found = rows.get(name);
        if (!found) {
            found = { name, tasks: 0, files: 0, kept: 0, reverted: 0, passed: 0, failed: 0, violations: 0, minutes: 0, wins: 0, durations: [] };
            rows.set(name, found);
        }
        return found;
    };
    for (const task of tasks) {
        const score = row(agentOf(task, names));
        score.tasks++;
        const files = reviews[task.id]?.files ?? [];
        score.files += files.length;
        score.kept += files.filter(file => file.decision === 'kept').length;
        score.reverted += files.filter(file => file.decision === 'reverted').length;
        score.violations += files.filter(file => covers(file.path)).length;
        const after = resultsFor(task, runs).after?.status;
        score.passed += after === 'passed' ? 1 : 0;
        score.failed += after === 'failed' ? 1 : 0;
        const duration = Date.parse(task.endedAt ?? '') - Date.parse(task.startedAt);
        if (duration >= 0) {
            score.durations.push(duration);
        }
    }
    for (const [name, count] of Object.entries(wins)) {
        row(name).wins = count;
    }
    return [...rows.values()].map(({ durations, ...score }) => ({
        ...score, minutes: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length / 60000) : 0,
    })).sort((a, b) => b.tasks - a.tasks || a.name.localeCompare(b.name, 'tr'));
}
