/*
 * Görev kuyruğu: görevler sırayla ajan terminaline yazılır. Biri bitip testten geçmeden sıradaki
 * hazırlanmaz.
 */
import { MANUAL_SESSION, Task } from './events.js';
import { oneLine } from './handoff.js';

export const QUEUE_FILE = '.patchway/queue.json';

/**
 * `ready`: terminale yazıldı, Enter bekliyor. `check`: bitti, test yok; kararı kullanıcı verir.
 */
export type QueueStatus = 'waiting' | 'ready' | 'running' | 'testing' | 'check' | 'failed' | 'done';
/** Kuyruğun neden durduğu. */
export type QueueProblem = 'tests' | 'forbidden' | 'interrupted' | 'error';

export interface QueueAgent { command: string; name: string; logo?: string }

export interface QueueItem {
    id: string;
    text: string;
    agent: QueueAgent;
    status: QueueStatus;
    /** Ajana yazılan satır; Claude görevi bu başlıkla tanınır. */
    sent?: string;
    handedAt?: string;
    taskId?: string;
    problem?: QueueProblem;
}

export interface Queue {
    items: QueueItem[];
    /** Enter'a Patchway basar. */
    auto: boolean;
}

const STATUSES: QueueStatus[] = ['waiting', 'ready', 'running', 'testing', 'check', 'failed', 'done'];

export function parseQueue(text: string | undefined): Queue {
    let saved: any;
    try {
        saved = JSON.parse(text ?? 'null');
    } catch {
        saved = undefined;
    }
    const items: QueueItem[] = (Array.isArray(saved?.items) ? saved.items : []).flatMap((item: any) => {
        const agent = item?.agent;
        if (typeof item?.id !== 'string' || typeof item.text !== 'string' || typeof agent?.command !== 'string'
            || typeof agent.name !== 'string' || !STATUSES.includes(item.status)) {
            return [];
        }
        // Yarıda kalan test sonucu bilinmez.
        return [{ ...item, status: item.status === 'testing' ? 'check' : item.status } as QueueItem];
    });
    return { items, auto: saved?.auto === true };
}

export const nextItem = (items: QueueItem[]): QueueItem | undefined => items.find(item => item.status === 'waiting');

/** Sürmekte veya karar bekleyen görev; varken sıradaki başlatılmaz. */
export const currentItem = (items: QueueItem[]): QueueItem | undefined =>
    items.find(item => item.status !== 'waiting' && item.status !== 'done');

/** Bekleyen görevi bekleyenler arasında bir yukarı veya aşağı taşır. */
export function moveItem(items: QueueItem[], id: string, step: 1 | -1): QueueItem[] {
    const from = items.findIndex(item => item.id === id);
    const to = from + step;
    if (items[from]?.status !== 'waiting' || items[to]?.status !== 'waiting') {
        return items;
    }
    const next = [...items];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
}

/** Ajana tek satır yazılır; satır sonu Enter sayılırdı. */
export const queueLine = (text: string): string => oneLine(text).trim();

/** Claude'a yazılan isteğin açtığı görev; elle görevler eşleşmez. */
export function matchTask(item: QueueItem, tasks: Task[]): Task | undefined {
    const handed = Date.parse(item.handedAt ?? '');
    return tasks.find(task => task.sessionId !== MANUAL_SESSION && Date.parse(task.startedAt) >= handed - 2000
        && queueLine(task.title) === item.sent);
}
