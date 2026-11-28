/*
 * Bekleyenler: hangi ajan kullanıcıdan onay veya cevap bekliyor. Claude Code'da hook olaylarından
 * kesin bilinir; diğer ajanlarda yalnızca terminalin sustuğu görülür.
 */
export type WaitingKind = 'permission' | 'input' | 'maybe';

export interface HookWaiting {
    sessionId: string;
    kind: 'permission' | 'input';
    /** Claude Code'un bildirim metni. */
    detail: string;
    /** Bildirimin geldiği an (ms). */
    since: number;
}

/** Bundan eski bildirim, kapatılmış bir oturumdan kalmış sayılır. */
export const STALE = 30 * 60 * 1000;

/** `events.jsonl` içeriğinden, ardından başka olay gelmemiş bildirimler. */
export function hookWaiting(log: string, now: number): HookWaiting[] {
    const open = new Map<string, HookWaiting>();
    for (const line of log.split('\n')) {
        let event: any;
        try {
            event = JSON.parse(line);
        } catch {
            continue;
        }
        if (typeof event?.session_id !== 'string') {
            continue;
        }
        if (event.hook_event_name !== 'Notification') {
            // İstek, araç sonucu veya durma: ajan artık o bildirimi beklemiyor.
            open.delete(event.session_id);
            continue;
        }
        const type = String(event.notification_type ?? '');
        const detail = typeof event.message === 'string' ? event.message : '';
        const since = Date.parse(event.at);
        const kind = type === 'permission_prompt' || (!type && /permission/i.test(detail)) ? 'permission'
            : type === 'idle_prompt' || type === 'elicitation_dialog' || !type ? 'input' : undefined;
        if (kind && Number.isFinite(since)) {
            open.set(event.session_id, { sessionId: event.session_id, kind, detail, since });
        }
    }
    return [...open.values()].filter(item => now - item.since < STALE);
}

const ORDER: WaitingKind[] = ['permission', 'input', 'maybe'];

/** Önce onay isteyenler, sonra cevap bekleyenler; aynı türde en uzun bekleyen önde. */
export const sortWaiting = <T extends { kind: WaitingKind; since: number }>(items: T[]): T[] =>
    [...items].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.since - b.since);
