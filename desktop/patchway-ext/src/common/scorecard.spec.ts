import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MANUAL_SESSION, Task } from './events.js';
import { agentOf, parseNames, scorecard } from './scorecard.js';

const task = (before: string, sessionId: string, start: string, end?: string): Task => ({
    id: before, before, sessionId, title: before, startedAt: start, endedAt: end, status: end ? 'review' : 'running', steps: [], written: {},
});
const run = (status: 'passed' | 'failed', at: string) => ({ status, command: 't', startedAt: at, finishedAt: at, output: '' });

describe('agentOf', () => {
    it('hook görevi Claude Code, elle görev kayıtlı ad, yoksa bilinmiyor', () => {
        assert.equal(agentOf(task('a', 's1', 't'), {}), 'Claude Code');
        assert.equal(agentOf(task('b', MANUAL_SESSION, 't'), { b: 'Codex' }), 'Codex');
        assert.equal(agentOf(task('c', MANUAL_SESSION, 't'), {}), 'Bilinmiyor');
        assert.equal(agentOf(task('d', 's1', 't'), { d: 'Codex' }), 'Codex');
    });
});

describe('scorecard', () => {
    it('görev, dosya kararı, test, ihlal ve süreyi ajana göre toplar', () => {
        const tasks = [
            task('2', MANUAL_SESSION, '2026-01-01T11:00:00Z', '2026-01-01T11:04:00Z'),
            task('1', 's', '2026-01-01T10:00:00Z', '2026-01-01T10:02:00Z'),
            task('3', 's', '2026-01-01T12:00:00Z'),
        ];
        tasks[1].next = tasks[0].startedAt;
        const file = (path: string, decision?: 'kept' | 'reverted') => ({ path, decision });
        const rows = scorecard({
            tasks, names: { '2': 'Codex' }, covers: path => path === '.env',
            reviews: { '1': { files: [file('a', 'kept'), file('b', 'reverted'), file('.env')] }, '2': { files: [file('c', 'kept')] } },
            runs: [run('passed', '2026-01-01T10:03:00Z'), run('failed', '2026-01-01T11:05:00Z')],
            wins: { Codex: 2, Gemini: 1 },
        });
        assert.deepEqual(rows[0], {
            name: 'Claude Code', tasks: 2, files: 3, kept: 1, reverted: 1, passed: 1, failed: 0, violations: 1, minutes: 2, wins: 0,
        });
        assert.deepEqual(rows[1], {
            name: 'Codex', tasks: 1, files: 1, kept: 1, reverted: 0, passed: 0, failed: 1, violations: 0, minutes: 4, wins: 2,
        });
        assert.deepEqual(rows.map(row => row.name), ['Claude Code', 'Codex', 'Gemini']);
    });
});

describe('parseNames', () => {
    it('yalnızca metin değerleri alır', () => {
        assert.deepEqual(parseNames('{"a":"X","b":2}'), { a: 'X' });
        assert.deepEqual(parseNames('{ bozuk'), {});
    });
});
