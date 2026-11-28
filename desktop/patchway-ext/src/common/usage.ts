/*
 * Kullanım göstergesi: Claude Code görevlerinde harcanan token sayıları. Sayıları görev sonunda
 * hook betiği oturum kaydından toplar; başka ajanlar için veri yoktur.
 */
import { Task } from './events.js';

export interface Usage {
    /** Yeni girdi (önbelleğe ilk yazılan dahil). */
    input: number;
    output: number;
    /** Önbellekten okunan. */
    cache: number;
}

export const totalUsage = (usage: Usage): number => usage.input + usage.output + usage.cache;

export function parseUsage(value: any): Usage | undefined {
    const count = (number: unknown) => typeof number === 'number' && Number.isFinite(number) && number >= 0;
    return value && count(value.input) && count(value.output) && count(value.cache)
        ? { input: value.input, output: value.output, cache: value.cache } : undefined;
}

export interface UsageSummary {
    /** Sayısı bilinen görevler; en yeni başta. */
    rows: { task: Task; usage: Usage; total: number }[];
    today: { total: number; tasks: number };
    week: { total: number; tasks: number };
    median: number;
    /** En büyük görev; çubukların ölçeği. */
    largest: number;
}

export function usageSummary(tasks: Task[], now: Date): UsageSummary {
    const rows = tasks.flatMap(task => task.usage && totalUsage(task.usage) > 0
        ? [{ task, usage: task.usage, total: totalUsage(task.usage) }] : []);
    const since = (from: number) => {
        const found = rows.filter(row => Date.parse(row.task.startedAt) >= from);
        return { total: found.reduce((sum, row) => sum + row.total, 0), tasks: found.length };
    };
    const sorted = rows.map(row => row.total).sort((a, b) => a - b);
    const middle = sorted.length >> 1;
    return {
        rows,
        today: since(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()),
        week: since(now.getTime() - 7 * 24 * 60 * 60 * 1000),
        median: !sorted.length ? 0 : sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2),
        largest: sorted.at(-1) ?? 0,
    };
}

export const formatTokens = (count: number, locale: string): string =>
    new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(count);
