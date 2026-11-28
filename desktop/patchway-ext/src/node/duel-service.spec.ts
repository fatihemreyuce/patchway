import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { DuelService } from './duel-service.js';

describe('DuelService', () => {
    const service = new DuelService();
    let root: string;
    const git = (...args: string[]) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    const read = (name: string) => readFileSync(join(root, name), 'utf8').replace(/\r\n/g, '\n');

    before(() => {
        root = realpathSync.native(mkdtempSync(join(tmpdir(), 'patchway-deneme-')));
        git('init', '-q', '-b', 'main');
        git('config', 'user.email', 'deneme@example.com');
        git('config', 'user.name', 'Deneme');
        git('config', 'core.autocrlf', 'true');
        writeFileSync(join(root, 'a b.txt'), 'bir\r\niki\r\n');
        writeFileSync(join(root, 'sil.txt'), 'sil\r\n');
        git('add', '-A');
        git('commit', '-q', '-m', 'ilk');
    });
    after(() => rmSync(root, { recursive: true, force: true }));

    it('depo olmayan veya alt klasörde başlamaz', async () => {
        const plain = mkdtempSync(join(tmpdir(), 'patchway-deneme-'));
        await assert.rejects(service.create(plain, 2), /Git deposu/);
        rmSync(plain, { recursive: true, force: true });
    });

    it('ayrı klasörler açar, değişiklikleri sayar, seçileni uygular ve temizler', async () => {
        const duel = await service.create(root, 2);
        assert.equal(duel.dirty, false);
        const [first, second] = duel.folders;
        writeFileSync(join(first, 'a b.txt'), 'bir\r\nyeni\r\n');
        rmSync(join(first, 'sil.txt'));
        writeFileSync(join(first, 'ek.txt'), 'ek\r\n');
        // Ajan kendi klasöründe commit etse de fark başlangıca göre hesaplanır.
        execFileSync('git', ['-C', second, 'commit', '-q', '--allow-empty', '-m', 'ajan']);
        writeFileSync(join(second, 'a b.txt'), 'başka\r\n');

        assert.deepEqual((await service.changes(first, duel.base)).map(file => file.path), ['a b.txt', 'ek.txt', 'sil.txt']);
        assert.deepEqual(await service.changes(second, duel.base), [{ path: 'a b.txt', added: 1, removed: 2 }]);
        assert.equal(read('a b.txt'), 'bir\niki\n');

        await service.apply(root, first, duel.base);
        assert.equal(read('a b.txt'), 'bir\nyeni\n');
        assert.equal(read('ek.txt'), 'ek\n');
        assert.equal(existsSync(join(root, 'sil.txt')), false);
        // İkinci fark artık çakışır; hiçbir şey değişmez.
        await assert.rejects(service.apply(root, second, duel.base), /uygulanamadı/);
        assert.equal(read('a b.txt'), 'bir\nyeni\n');

        await service.remove(root, duel.folders);
        assert.equal(existsSync(first), false);
        assert.equal(git('worktree', 'list').trim().split('\n').length, 1);
    });

    it('düello klasörü olmayan yolu silmez', async () => {
        await assert.rejects(service.remove(root, [root]), /Düello klasörü değil/);
        await assert.rejects(service.changes(root, 'HEAD'), /Düello klasörü değil/);
        assert.ok(existsSync(join(root, 'a b.txt')));
    });
});
