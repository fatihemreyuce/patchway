import * as assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Task, tasksFromLog } from './events.js';
import { HOOK_SCRIPT } from './hook-script.js';
import { parseUsage, usageSummary } from './usage.js';

/** Görevi başlatıp bitirir; `lines` bitişten önce oturum kaydına yazılır. */
function run(lines: ((started: number) => object[]) | undefined) {
    const store = join(mkdtempSync(join(tmpdir(), 'patchway-')), 'proje', '.patchway');
    mkdirSync(store, { recursive: true });
    writeFileSync(join(store, 'hook.mjs'), HOOK_SCRIPT);
    const transcript = join(store, '..', 'oturum.jsonl');
    const send = (event: object) => spawnSync('node', [join(store, 'hook.mjs')],
        { input: JSON.stringify({ session_id: 's', transcript_path: transcript, ...event }), encoding: 'utf8' });
    send({ hook_event_name: 'UserPromptSubmit', prompt: 'görev' });
    if (lines) {
        writeFileSync(transcript, lines(Date.now()).map(line => JSON.stringify(line)).join('\n') + '\nbozuk\n');
    }
    send({ hook_event_name: 'Stop' });
    return tasksFromLog(readFileSync(join(store, 'events.jsonl'), 'utf8'))[0];
}

const reply = (at: number, id: string, input: number, output: number) => ({
    type: 'assistant', timestamp: new Date(at).toISOString(),
    message: { id, content: 'gizli', usage: { input_tokens: input, cache_creation_input_tokens: 1, cache_read_input_tokens: 100, output_tokens: output } },
});

describe('kullanım', () => {
    it('yalnızca görev içindeki yanıtları, her iletiyi bir kez sayar', () => {
        const task = run(start => [reply(start - 3600000, 'eski', 999, 999), reply(start, 'a', 10, 2), reply(start, 'a', 10, 7),
            reply(start + 1, 'b', 5, 3), { type: 'user', timestamp: new Date(start).toISOString() }]);
        assert.deepEqual(task.usage, { input: 17, output: 10, cache: 200 });
    });
    it('oturum kaydı okunamazsa sayı yazmaz', () => {
        assert.equal(run(undefined).usage, undefined);
        assert.equal(parseUsage({ input: -1, output: 0, cache: 0 }), undefined);
    });
    it('bugünü, son yedi günü ve ortancayı hesaplar', () => {
        const now = new Date(2026, 10, 28, 12);
        const task = (days: number, total: number) => ({
            startedAt: new Date(now.getTime() - days * 86400000).toISOString(), usage: { input: total, output: 0, cache: 0 },
        }) as Task;
        const summary = usageSummary([task(0, 10), task(2, 30), task(9, 20), { startedAt: now.toISOString() } as Task], now);
        assert.deepEqual([summary.today, summary.week, summary.median, summary.largest, summary.rows.length],
            [{ total: 10, tasks: 1 }, { total: 40, tasks: 2 }, 20, 30, 3]);
    });
});
