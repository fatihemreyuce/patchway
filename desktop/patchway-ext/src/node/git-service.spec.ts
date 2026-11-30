import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { GitService } from './git-service.js';

const temp = () => realpathSync.native(mkdtempSync(join(tmpdir(), 'patchway-git-')));
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function repository() {
    const root = join(temp(), 'örnek depo');
    mkdirSync(root);
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.name', 'Deneme');
    git(root, 'config', 'user.email', 'deneme@example.com');
    git(root, 'config', 'core.autocrlf', 'false');
    const write = (path: string, text: string) => writeFileSync(join(root, path), text);
    write('a.txt', 'bir\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'ilk');
    return { root, write, service: new GitService() };
}

describe('GitService', () => {
    it('depo olmayan klasörde durum vermez', async () => {
        assert.equal(await new GitService().status(temp()), undefined);
    });

    it('sır taraması seçilen dosyaların yalnızca yeni satırlarına bakar', async () => {
        const { root, write, service } = repository();
        const key = ['sk', 'live', 'Ab3'.repeat(8)].join('_');
        write('a.txt', `eski ${key}
`);
        git(root, 'commit', '-qam', 'eski anahtar');
        write('a.txt', `eski ${key}
sıradan satır
`);
        write('yeni dosya.ts', `
const k = "${key}";
`);
        write('kalan.ts', `const k = "${key}";
`);
        const status = (await service.status(root))!;
        const found = await service.secrets(status.root, status.files.filter(file => file.path !== 'kalan.ts'));
        assert.deepEqual(found.map(finding => [finding.path, finding.line]), [['yeni dosya.ts', 2]]);
    });

    it('yalnızca seçilen dosyaları commit eder', async () => {
        const { root, write, service } = repository();
        write('a.txt', 'iki\n');
        write('yeni dosya [1].txt', 'x\n');
        write('kalan.txt', 'y\n');
        const before = (await service.status(root))!;
        await service.commit(before.root, before.files.filter(file => file.path !== 'kalan.txt'), 'seçilenler');
        assert.equal(git(root, 'log', '-1', '--format=%s'), 'seçilenler');
        assert.deepEqual((await service.status(root))!.files.map(file => file.path), ['kalan.txt']);
    });

    it('silinen ve yeniden adlandırılan dosyayı commit eder', async () => {
        const { root, write, service } = repository();
        write('b.txt', 'iki satır\nbir daha\n');
        git(root, 'add', '-A');
        git(root, 'commit', '-qm', 'b');
        rmSync(join(root, 'a.txt'));
        git(root, 'mv', 'b.txt', 'c.txt');
        const status = (await service.status(root))!;
        await service.commit(status.root, status.files, 'sil ve taşı');
        assert.deepEqual((await service.status(root))!.files, []);
    });

    it('son commit’teki içeriği verir; yeni dosyada boştur', async () => {
        const { root, write, service } = repository();
        write('a.txt', 'iki\n');
        assert.equal(await service.original(root, 'a.txt'), 'bir\n');
        assert.equal(await service.original(root, 'yok.txt'), '');
    });

    it('alt klasör açıldığında yalnızca o klasörün değişikliklerini listeler', async () => {
        const { root, write, service } = repository();
        mkdirSync(join(root, 'alt'));
        write('alt/ic.txt', 'x\n');
        write('dis.txt', 'y\n');
        assert.deepEqual((await service.status(join(root, 'alt')))!.files.map(file => file.path), ['alt/ic.txt']);
    });

    it('uzak karşılığı olmayan dalı gönderir', async () => {
        const { root, service } = repository();
        const remote = temp();
        git(remote, 'init', '-q', '--bare');
        git(root, 'remote', 'add', 'origin', remote);
        await service.push(root);
        assert.equal(git(remote, 'log', '-1', '--format=%s', 'main'), 'ilk');
        assert.equal((await service.status(root))!.upstream, true);
    });

    it('satır sayılarını, yeni dosyalar dahil, verir', async () => {
        const { root, write, service } = repository();
        write('a.txt', 'iki\nüç\n');
        write('yeni.txt', 'bir\niki\n');
        const files = (await service.status(root))!.files;
        assert.deepEqual(files.map(file => [file.path, file.added, file.removed]), [['a.txt', 2, 1], ['yeni.txt', 2, 0]]);
    });

    it('geçmişi en yeniden eskiye listeler; commit yokken boştur', async () => {
        const { root, write, service } = repository();
        write('a.txt', 'iki\n');
        await service.commit(root, (await service.status(root))!.files, 'ikinci');
        assert.deepEqual((await service.log(root)).map(commit => commit.subject), ['ikinci', 'ilk']);
        const empty = temp();
        git(empty, 'init', '-q');
        assert.deepEqual(await service.log(empty), []);
    });

    it('dalları listeler, yeni dal açar ve geçer', async () => {
        const { root, service } = repository();
        await service.switch(root, 'deneme', true);
        assert.equal((await service.status(root))!.branch, 'deneme');
        await service.switch(root, 'main', false);
        assert.deepEqual(await service.branches(root), ['deneme', 'main']);
        await assert.rejects(service.switch(root, '--force', false), /Geçersiz dal adı/);
    });

    it('seçilen dosyaları son commit’teki haline döndürür', async () => {
        const { root, write, service } = repository();
        write('a.txt', 'iki\n');
        git(root, 'mv', 'a.txt', 'tasindi.txt');
        write('ek.txt', 'x\n');
        git(root, 'add', 'ek.txt');
        await service.restore(root, (await service.status(root))!.files);
        // Yeni dosyalar hazırlıktan çıkar; silmek uygulamanın işidir.
        assert.equal(readFileSync(join(root, 'a.txt'), 'utf8'), 'bir\n');
        assert.deepEqual((await service.status(root))!.files.map(file => file.state), ['untracked', 'untracked']);
    });

    it('yeni depo başlatır ve uzak adresi bağlayıp değiştirir', async () => {
        const folder = temp();
        const service = new GitService();
        await service.init(folder);
        assert.equal((await service.status(folder))!.branch, 'main');
        await service.setRemote(folder, 'https://github.com/a/bir.git');
        await service.setRemote(folder, 'https://github.com/a/iki.git');
        assert.equal((await service.status(folder))!.remote, 'https://github.com/a/iki.git');
        await assert.rejects(service.setRemote(folder, '--mirror=fetch'), /biçiminde/);
    });

    it('git hatasını mesajıyla bildirir', async () => {
        const { root, service } = repository();
        await assert.rejects(service.commit(root, [], 'boş'), /Commit edilecek dosya seçilmedi/);
        await assert.rejects(service.push(root), /origin|remote|destination/i);
    });
});
