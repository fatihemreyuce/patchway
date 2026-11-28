import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hookWaiting, sortWaiting, STALE } from './waiting.js';

const now = Date.parse('2026-11-28T12:00:00Z');
const line = (hook_event_name: string, session_id: string, extra: object = {}, ago = 1000) =>
    JSON.stringify({ at: new Date(now - ago).toISOString(), hook_event_name, session_id, ...extra });

describe('bekleyenler', () => {
    it('onay ve cevap bildirimlerini ayırır', () => {
        const found = hookWaiting([
            line('Notification', 'a', { notification_type: 'permission_prompt', message: 'Bash' }),
            line('Notification', 'b', { notification_type: 'idle_prompt', message: 'bekliyor' }),
            line('Notification', 'c', { message: 'Claude needs your permission to use Bash' }),
            line('Notification', 'd', { notification_type: 'auth_success', message: 'ok' }),
            'bozuk',
        ].join('\n'), now);
        assert.deepEqual(found.map(item => [item.sessionId, item.kind]), [['a', 'permission'], ['b', 'input'], ['c', 'permission']]);
    });
    it('sonraki olay bildirimi kapatır; eski bildirim sayılmaz', () => {
        const ask = (session: string, ago?: number) => line('Notification', session, { notification_type: 'permission_prompt' }, ago);
        assert.deepEqual(hookWaiting([ask('a'), line('PostToolUse', 'a')].join('\n'), now), []);
        assert.deepEqual(hookWaiting([ask('a'), line('Stop', 'a')].join('\n'), now), []);
        assert.deepEqual(hookWaiting(ask('a', STALE + 1), now), []);
        assert.equal(hookWaiting([ask('a'), line('Stop', 'b')].join('\n'), now).length, 1);
    });
    it('önce onayı, aynı türde en uzun bekleyeni sıralar', () => {
        const items = [{ kind: 'maybe' as const, since: 1 }, { kind: 'permission' as const, since: 9 },
            { kind: 'input' as const, since: 5 }, { kind: 'permission' as const, since: 3 }];
        assert.deepEqual(sortWaiting(items).map(item => item.since), [3, 9, 5, 1]);
    });
});
