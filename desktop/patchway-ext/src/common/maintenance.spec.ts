import * as assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { HOOK_SCRIPT } from './hook-script.js';

const sha = (content: string) => createHash('sha256').update(content).digest('hex');

function project(files: Record<string, string> = { 'a.js': 'bir' }) {
    const root = join(mkdtempSync(join(tmpdir(), 'patchway-')), 'örnek proje');
    const store = join(root, '.patchway');
    mkdirSync(store, { recursive: true });
    writeFileSync(join(store, 'hook.mjs'), HOOK_SCRIPT);
    for (const [path, content] of Object.entries(files)) {
        writeFileSync(join(root, path), content);
    }
    /** Uygulamanın yaptığı gibi: gömülü betik stdin'den, proje kökü argümanla verilir. */
    const warm = () => {
        const result = spawnSync('node', ['--input-type=module', '-', '--warm', root], { input: HOOK_SCRIPT, encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
    };
    const list = (folder: string) => existsSync(join(store, folder)) ? readdirSync(join(store, folder)).sort() : [];
    return { root, store, warm, list };
}
const old = (path: string) => utimesSync(path, new Date('2026-01-01'), new Date('2026-01-01'));

describe('ön hazırlık', () => {
    it('olay ve görüntü yazmadan dosya kopyalarını hazırlar', () => {
        const p = project();
        p.warm();
        assert.deepEqual(p.list('blobs'), [sha('bir')]);
        assert.ok(existsSync(join(p.store, 'cache.json')));
        assert.deepEqual(p.list('snapshots'), []);
        assert.ok(!existsSync(join(p.store, 'events.jsonl')));
    });

    it('Patchway klasörü olmayan projede hiçbir şey oluşturmaz', () => {
        const root = mkdtempSync(join(tmpdir(), 'patchway-'));
        spawnSync('node', ['--input-type=module', '-', '--warm', root], { input: HOOK_SCRIPT });
        assert.deepEqual(readdirSync(root), []);
    });

    it('aynı anda alınan görüntüler birbirini bozmaz', async () => {
        const files = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`d${i}.txt`, `içerik ${i}`]));
        const p = project(files);
        const run = (session: string) => new Promise<void>(done => {
            const child = spawn('node', [join(p.store, 'hook.mjs')]);
            child.on('exit', () => done());
            child.stdin.end(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: session, prompt: 'x' }));
        });
        await Promise.all([run('1'), run('2'), run('3')]);
        const snapshots = p.list('snapshots');
        assert.equal(snapshots.length, 3);
        for (const name of snapshots) {
            const manifest = JSON.parse(readFileSync(join(p.store, 'snapshots', name), 'utf8'));
            assert.deepEqual(manifest.skipped, []);
            assert.equal(Object.keys(manifest.files).length, 300);
        }
    });
});

describe('temizlik', () => {
    /** 65 eski görüntü ve her birine ait ayrı bir kopya. */
    function history() {
        const p = project();
        mkdirSync(join(p.store, 'snapshots'));
        mkdirSync(join(p.store, 'blobs'));
        const blob = (content: string, aged = true) => {
            const path = join(p.store, 'blobs', sha(content));
            writeFileSync(path, content, { mode: 0o444 });
            if (aged) {
                old(path);
            }
            return sha(content);
        };
        const ids = Array.from({ length: 65 }, (_, i) => `${1000000000000 + i}-aaaa`);
        ids.forEach((id, i) => writeFileSync(join(p.store, 'snapshots', `${id}.json`),
            JSON.stringify({ files: { 'a.js': blob(`sürüm ${i}`) }, skipped: [] })));
        const backup = blob('kullanıcı yedeği');
        const orphan = blob('sahipsiz eski');
        const fresh = blob('sahipsiz yeni', false);
        writeFileSync(join(p.store, 'decisions.json'), JSON.stringify({ [ids[64]]: { 'a.js': { decision: 'reverted', backup } } }));
        return { ...p, ids, backup, orphan, fresh };
    }

    it('en yeni 60 görüntüyü, kullandıkları kopyaları, yedekleri ve yeni dosyaları tutar', () => {
        const p = history();
        p.warm();
        assert.deepEqual(p.list('snapshots'), p.ids.slice(5).map(id => `${id}.json`));
        const blobs = p.list('blobs');
        assert.ok(!blobs.includes(sha('sürüm 0')) && !blobs.includes(p.orphan));
        for (const kept of [sha('sürüm 5'), sha('sürüm 64'), p.backup, p.fresh]) {
            assert.ok(blobs.includes(kept));
        }
    });

    it('karar dosyası okunamıyorsa hiçbir şey silmez', () => {
        const p = history();
        writeFileSync(join(p.store, 'decisions.json'), '{ bozuk');
        p.warm();
        assert.equal(p.list('snapshots').length, 65);
        assert.ok(p.list('blobs').includes(p.orphan));
    });

    it('bir görüntü okunamıyorsa hiçbir şey silmez', () => {
        const p = history();
        writeFileSync(join(p.store, 'snapshots', `${p.ids[64]}.json`), 'bozuk');
        p.warm();
        assert.ok(p.list('blobs').includes(p.orphan));
    });

    it('başka bir görüntü alınırken silmez', () => {
        const p = history();
        writeFileSync(join(p.store, 'busy-999999'), '');
        p.warm();
        assert.ok(p.list('blobs').includes(p.orphan));
    });
});
