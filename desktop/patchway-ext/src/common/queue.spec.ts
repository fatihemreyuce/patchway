import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Task } from './events.js';
import { currentItem, matchTask, moveItem, nextItem, parseQueue, QueueItem, queueLine, QueueStatus } from './queue.js';

const item = (id: string, status: QueueStatus = 'waiting'): QueueItem => ({ id, text: id, agent: { command: 'claude', name: 'Claude Code' }, status });

describe('görev kuyruğu', () => {
    it('bozuk kaydı atlar, yarıda kalan testi karara bırakır', () => {
        const saved = JSON.stringify({ auto: 'evet', items: [item('a', 'testing'), { id: 'b' }, { ...item('c'), status: 'x' }] });
        const queue = parseQueue(saved);
        assert.deepEqual([queue.auto, queue.items.map(entry => [entry.id, entry.status])], [false, [['a', 'check']]]);
        assert.deepEqual(parseQueue('{'), { items: [], auto: false });
    });
    it('sıradakini ve süren görevi bulur', () => {
        const items = [item('a', 'done'), item('b', 'failed'), item('c')];
        assert.equal(currentItem(items)!.id, 'b');
        assert.equal(nextItem(items)!.id, 'c');
        assert.equal(currentItem([item('a', 'done'), item('c')]), undefined);
    });
    it('yalnızca bekleyenleri kendi aralarında taşır', () => {
        const items = [item('a', 'running'), item('b'), item('c')];
        assert.deepEqual(moveItem(items, 'c', -1).map(entry => entry.id), ['a', 'c', 'b']);
        assert.equal(moveItem(items, 'b', -1), items);
        assert.equal(moveItem(items, 'c', 1), items);
    });
    it('yazılan satırla başlayan yeni Claude görevini eşleştirir', () => {
        const handed = { ...item('a', 'ready'), sent: queueLine(' kupon\nekle '), handedAt: '2026-11-28T12:00:00Z' };
        const task = (title: string, startedAt: string, sessionId = 's') => ({ title, startedAt, sessionId }) as Task;
        assert.equal(handed.sent!.includes('\n'), false);
        assert.ok(matchTask(handed, [task(handed.sent!, '2026-11-28T12:00:05Z')]));
        for (const other of [task(handed.sent!, '2026-11-28T11:00:00Z'), task('başka', '2026-11-28T12:00:05Z'),
            task(handed.sent!, '2026-11-28T12:00:05Z', 'patchway-manual')]) {
            assert.equal(matchTask(handed, [other]), undefined);
        }
    });
});
