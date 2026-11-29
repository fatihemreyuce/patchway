import * as assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { killTree, OWN_GROUP } from './kill-tree.js';

const alive = (pid: number) => {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
};
const wait = async (done: () => boolean) => {
    for (let i = 0; i < 200 && !done(); i++) {
        await new Promise(next => setTimeout(next, 50));
    }
    return done();
};

describe('süreç ağacını durdurma', () => {
    it('kabuğun başlattığı alt süreci de durdurur', async () => {
        const folder = mkdtempSync(join(tmpdir(), 'patchway-dur-'));
        const script = join(folder, 'bekle.mjs');
        const mark = join(folder, 'pid');
        writeFileSync(script, "import { writeFileSync } from 'node:fs';\nwriteFileSync(process.argv[2], String(process.pid));\nsetInterval(() => {}, 1000);\n");
        const child = spawn(`node "${script}" "${mark}"`, { shell: true, detached: OWN_GROUP });
        assert.ok(await wait(() => existsSync(mark) && readFileSync(mark, 'utf8').length > 0), 'alt süreç başlamadı');
        const pid = Number(readFileSync(mark, 'utf8'));
        killTree(child);
        assert.ok(await wait(() => !alive(pid)), 'alt süreç yaşıyor');
    });
});
