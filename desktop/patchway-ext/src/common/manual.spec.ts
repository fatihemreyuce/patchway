import * as assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { MANUAL_SESSION, tasksFromLog } from './events.js';
import { HOOK_SCRIPT } from './hook-script.js';

function project() {
    const root = join(mkdtempSync(join(tmpdir(), 'patchway-')), 'örnek proje');
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, 'a.js'), 'bir');
    /** Uygulamanın yaptığı gibi: gömülü betik stdin'den, geri kalanı argümanla verilir. */
    const manual = (action: string, title = '') => spawnSync('node',
        ['--input-type=module', '-', '--manual', root, action, title], { input: HOOK_SCRIPT, encoding: 'utf8' });
    const tasks = () => tasksFromLog(readFileSync(join(root, '.patchway/events.jsonl'), 'utf8'));
    const files = (id: string) => JSON.parse(readFileSync(join(root, '.patchway/snapshots', `${id}.json`), 'utf8')).files;
    return { root, manual, tasks, files };
}

describe('elle görev', () => {
    it('bağlantısız projede başta ve sonda kopya alır', () => {
        const p = project();
        assert.equal(p.manual('start', 'selamı düzelt').status, 0);
        assert.equal(readFileSync(join(p.root, '.patchway/.gitignore'), 'utf8'), '*\n');
        assert.deepEqual(p.tasks().map(task => [task.title, task.status, task.sessionId]),
            [['selamı düzelt', 'running', MANUAL_SESSION]]);

        writeFileSync(join(p.root, 'a.js'), 'iki');
        assert.equal(p.manual('stop').status, 0);
        const [task] = p.tasks();
        assert.equal(task.status, 'review');
        assert.notEqual(p.files(task.before!)['a.js'], p.files(task.after!)['a.js']);
    });

    it('proje klasörü yoksa başarısız olur ve bir şey oluşturmaz', () => {
        const root = join(mkdtempSync(join(tmpdir(), 'patchway-')), 'yok');
        const result = spawnSync('node', ['--input-type=module', '-', '--manual', root, 'start', 'x'], { input: HOOK_SCRIPT });
        assert.notEqual(result.status, 0);
        assert.ok(!existsSync(root));
    });

    it('bilinmeyen işlemde başarısız olur', () => {
        assert.notEqual(project().manual('sil').status, 0);
    });
});
