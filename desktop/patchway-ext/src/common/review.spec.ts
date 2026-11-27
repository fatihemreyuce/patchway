import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Change, changesBetween, checkRevert, isSafePath, parseManifest, statusOf } from './review.js';

const h = (c: string) => c.repeat(64);
const manifest = (files: Record<string, string>, skipped: string[] = []) => ({ files, skipped });

describe('changesBetween', () => {
    it('değişen, eklenen ve silinen dosyaları yola göre sıralar', () => {
        const changes = changesBetween(
            manifest({ a: h('1'), c: h('3'), same: h('4') }),
            manifest({ a: h('2'), b: h('5'), same: h('4') }),
        );
        assert.deepEqual(changes, [
            { path: 'a', kind: 'modified', before: h('1'), after: h('2') },
            { path: 'b', kind: 'added', before: undefined, after: h('5') },
            { path: 'c', kind: 'deleted', before: h('3'), after: undefined },
        ]);
    });

    it('bir görüntüde atlanan dosyayı eklenmiş veya silinmiş saymaz', () => {
        assert.deepEqual(changesBetween(manifest({}, ['buyuk']), manifest({ buyuk: h('1') })), []);
        assert.deepEqual(changesBetween(manifest({ buyuk: h('1') }), manifest({}, ['buyuk'])), []);
    });
});

describe('checkRevert', () => {
    const change: Change = { path: 'a', kind: 'modified', before: h('1'), after: h('2') };

    it('dosya görevin bıraktığı gibiyse doğrudan geri alınabilir', () => {
        assert.equal(checkRevert(change, h('2'), {}), 'safe');
    });
    it('dosya zaten eski halindeyse yapacak iş yoktur', () => {
        assert.equal(checkRevert(change, h('1'), {}), 'already');
        assert.equal(checkRevert({ path: 'a', kind: 'added', after: h('2') }, undefined, {}), 'already');
    });
    it('görevden sonra değiştiyse veya silindiyse kullanıcıya sorulur', () => {
        assert.equal(checkRevert(change, h('9'), {}), 'changed-later');
        assert.equal(checkRevert(change, undefined, {}), 'changed-later');
    });
    it('bazı bölümleri geri alınmış dosyayı beklenen içeriğe göre değerlendirir', () => {
        assert.equal(checkRevert(change, h('5'), { expected: h('5') }), 'safe');
        assert.equal(checkRevert(change, h('2'), { expected: h('5') }), 'changed-later');
    });
    it('görev sürerken ajandan sonra biri yazdıysa sorulur', () => {
        assert.equal(checkRevert(change, h('2'), { agentHash: h('7') }), 'changed-during');
        assert.equal(checkRevert(change, h('2'), { agentHash: h('2') }), 'safe');
    });
    it('bitiş görüntüsü kesin değilse sorulur', () => {
        assert.equal(checkRevert(change, h('2'), { uncertain: true }), 'uncertain');
    });
});

describe('statusOf', () => {
    it('bütün dosyalar karara bağlanmadan sonuç vermez', () => {
        assert.equal(statusOf([undefined, 'kept']), undefined);
        assert.equal(statusOf([]), undefined);
    });
    it('en az biri tutulduysa tutuldu, hepsi geri alındıysa geri alındı', () => {
        assert.equal(statusOf(['reverted', 'kept']), 'kept');
        assert.equal(statusOf(['reverted', 'reverted']), 'undone');
    });
});

describe('dışarıdan gelen veriyi doğrulama', () => {
    it('proje dışına çıkabilecek veya korunan yolları reddeder', () => {
        for (const path of ['../a', 'a/../../b', '/etc/x', 'C:/x', 'a\\..\\b', '', '.patchway/hook.mjs', '.git/config', '.GIT/config']) {
            assert.equal(isSafePath(path), false, path);
        }
        assert.equal(isSafePath('src/örnek dosya.ts'), true);
        assert.equal(isSafePath('.gitignore'), true);
    });
    it('bozuk görüntüyü okumaz, güvensiz kaydı atlanmış sayar', () => {
        assert.equal(parseManifest('{bozuk'), undefined);
        assert.equal(parseManifest('{"files":[]}'), undefined);
        const text = JSON.stringify({ files: { a: h('1'), '../kacak': h('2'), b: 'kisa' }, skipped: [] });
        assert.deepEqual(parseManifest(text), { files: { a: h('1') }, skipped: ['../kacak', 'b'] });
    });
});
