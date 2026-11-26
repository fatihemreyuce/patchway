import * as assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { tasksFromLog } from './events.js';
import { HOOK_SCRIPT } from './hook-script.js';

/** Betiği Claude Code gibi çalıştırır: Türkçe ve boşluklu bir proje yolunda, JSON stdin ile. */
function run(input: string) {
    const folder = join(mkdtempSync(join(tmpdir(), 'patchway-')), 'örnek proje', '.patchway');
    mkdirSync(folder, { recursive: true });
    const script = join(folder, 'hook.mjs');
    writeFileSync(script, HOOK_SCRIPT);
    const result = spawnSync('node', [script], { input, encoding: 'utf8' });
    const log = join(folder, 'events.jsonl');
    return { result, log: existsSync(log) ? readFileSync(log, 'utf8') : '' };
}

describe('hook betiği', () => {
    it('olayı Patchway’in okuyabileceği biçimde yazar ve hiçbir şey yazdırmaz', () => {
        const { result, log } = run(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: 'şu testi düzelt' }));
        assert.equal(result.status, 0);
        assert.equal(result.stdout, '');
        assert.equal(tasksFromLog(log)[0].title, 'şu testi düzelt');
    });

    it('dosya içeriğini kaydetmez, yalnızca yolu tutar', () => {
        const { log } = run(JSON.stringify({
            hook_event_name: 'PostToolUse', session_id: 's', tool_name: 'Write',
            tool_input: { file_path: 'a.ts', content: 'gizli' }, tool_response: { content: 'gizli' },
        }));
        assert.ok(log.includes('a.ts'));
        assert.ok(!log.includes('gizli'));
    });

    it('komutu ve açıklamasını kısaltarak kaydeder, çıktısını kaydetmez', () => {
        const { log } = run(JSON.stringify({
            hook_event_name: 'PostToolUse', session_id: 's', tool_name: 'Bash',
            tool_input: { command: 'echo ' + 'a'.repeat(900), description: 'Yazdırır' },
            tool_response: { stdout: 'gizli çıktı' },
        }));
        const event = JSON.parse(log);
        assert.equal(event.tool_input.description, 'Yazdırır');
        assert.equal(event.tool_input.command.length, 300);
        assert.ok(!log.includes('gizli çıktı'));
    });

    it('bozuk girdide ajanı engellemez', () => {
        const { result, log } = run('bu json değil');
        assert.equal(result.status, 0);
        assert.equal(result.stdout, '');
        assert.equal(log, '');
    });
});
