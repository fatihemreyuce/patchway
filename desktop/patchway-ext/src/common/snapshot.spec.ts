import * as assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { HOOK_SCRIPT } from './hook-script.js';

function project(files: Record<string, string | Buffer>) {
    const root = join(mkdtempSync(join(tmpdir(), 'patchway-')), 'örnek proje');
    const put = (path: string, content: string | Buffer) => {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), content);
    };
    put('.patchway/hook.mjs', HOOK_SCRIPT);
    for (const [path, content] of Object.entries(files)) {
        put(path, content);
    }
    const hook = (event: object) => {
        const result = spawnSync('node', [join(root, '.patchway/hook.mjs')],
            { input: JSON.stringify({ session_id: 's', ...event }), encoding: 'utf8' });
        assert.equal(result.status, 0);
        assert.equal(result.stdout, '');
        const lines = readFileSync(join(root, '.patchway/events.jsonl'), 'utf8').trim().split('\n');
        return JSON.parse(lines[lines.length - 1]);
    };
    const snapshot = (name = 'UserPromptSubmit') => {
        const event = hook({ hook_event_name: name, prompt: 'x' });
        return JSON.parse(readFileSync(join(root, `.patchway/snapshots/${event.snapshot}.json`), 'utf8'));
    };
    const blob = (hash: string) => readFileSync(join(root, '.patchway/blobs', hash));
    return { root, put, hook, snapshot, blob };
}
const sha = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');

describe('anlık görüntü', () => {
    it('görev başında dosyaları bayt bayt saklar', () => {
        const bytes = Buffer.from('satır\r\nikinci\r\n\0\xff', 'latin1');
        const p = project({ 'src/a.txt': bytes, 'boş.txt': '' });
        const manifest = p.snapshot();
        assert.deepEqual(Object.keys(manifest.files).sort(), ['boş.txt', 'src/a.txt']);
        assert.equal(manifest.files['src/a.txt'], sha(bytes));
        assert.deepEqual(p.blob(manifest.files['src/a.txt']), bytes);
    });

    it('bağımlılıkları, gizli ortam dosyalarını ve kendi klasörünü almaz', () => {
        const p = project({ 'a.js': '1', 'node_modules/x/i.js': '2', '.env': 'GIZLI=1', '.env.local': 'G=2', '.git/config': 'g' });
        assert.deepEqual(Object.keys(p.snapshot().files), ['a.js']);
    });

    it('Git deposunda .gitignore kurallarına uyar', () => {
        const p = project({ '.gitignore': 'cikti/\n', 'a.js': '1', 'cikti/b.js': '2' });
        execFileSync('git', ['init', '-q'], { cwd: p.root });
        assert.deepEqual(Object.keys(p.snapshot().files).sort(), ['.gitignore', 'a.js']);
    });

    it('büyük dosyayı kopyalamaz ve atlandığını yazar', () => {
        const p = project({ 'buyuk.bin': Buffer.alloc(6 * 1024 * 1024), 'a.js': '1' });
        const manifest = p.snapshot();
        assert.deepEqual(manifest.skipped, ['buyuk.bin']);
        assert.deepEqual(Object.keys(manifest.files), ['a.js']);
    });

    it('bitişte değişen, eklenen ve silinen dosyaları yansıtır; eski içerik korunur', () => {
        const p = project({ 'a.js': 'eski', 'sil.js': 's' });
        const before = p.snapshot();
        p.put('a.js', 'yeni içerik');
        p.put('ek.js', 'e');
        rmSync(join(p.root, 'sil.js'));
        const after = p.snapshot('Stop');
        assert.equal(after.files['a.js'], sha('yeni içerik'));
        assert.ok(after.files['ek.js']);
        assert.equal(after.files['sil.js'], undefined);
        assert.equal(p.blob(before.files['a.js']).toString(), 'eski');
        assert.equal(p.blob(before.files['sil.js']).toString(), 's');
    });

    it('ajanın yazdığı dosyanın o anki özetini olaya ekler', () => {
        const p = project({ 'a.js': 'ajan yazdı' });
        const event = p.hook({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: join(p.root, 'a.js') } });
        assert.equal(event.file_hash, sha('ajan yazdı'));
        assert.equal(event.snapshot, undefined);
        assert.ok(!existsSync(join(p.root, '.patchway/snapshots')));
    });
});
