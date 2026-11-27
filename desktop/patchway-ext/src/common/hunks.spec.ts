import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compose, decodeText, hunksBetween, revertInChanged } from './hunks.js';

const text = (...lines: string[]) => lines.map(line => line + '\r\n').join('');
const before = text('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k');
const after = text('a', 'B', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'J', 'k', 'yeni');

describe('hunksBetween', () => {
    it('ayrı değişiklikleri ayrı bölümler olarak verir', () => {
        const hunks = hunksBetween(before, after);
        assert.deepEqual(hunks.map(h => [h.line, h.removed, h.added]), [
            [2, ['b\r\n'], ['B\r\n']],
            [10, ['j\r\n'], ['J\r\n']],
            [12, [], ['yeni\r\n']],
        ]);
    });
    it('aynı içerikte bölüm yoktur', () => {
        assert.deepEqual(hunksBetween(before, before), []);
    });
});

describe('compose', () => {
    const hunks = hunksBetween(before, after);
    it('hiçbir bölüm geri alınmazsa bitiş içeriğini, hepsi alınırsa başlangıcı verir', () => {
        assert.equal(compose(after, hunks, new Set()), after);
        assert.equal(compose(after, hunks, new Set([0, 1, 2])), before);
    });
    it('yalnızca seçilen bölümü geri alır, CRLF korunur', () => {
        assert.equal(compose(after, hunks, new Set([1])), text('a', 'B', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'yeni'));
    });
    it('son satır sonu olmayan ve satırı silinen dosyaları aynen geri kurar', () => {
        for (const [old, now] of [['x\ny', 'x\ny\nz'], ['x\ny\n', 'x\n'], ['', 'a\n'], ['a\n', ''], ['﻿a\n', '﻿b\n']]) {
            const all = hunksBetween(old, now);
            assert.equal(compose(now, all, new Set(all.map((_, i) => i))), old, JSON.stringify([old, now]));
        }
    });
});

describe('revertInChanged', () => {
    const hunks = hunksBetween(before, after);
    it('kullanıcının başka yerdeki satırlarını koruyarak bölümü geri alır', () => {
        const current = text('benim satırım') + after;
        assert.equal(revertInChanged(current, after, hunks[1]),
            text('benim satırım', 'a', 'B', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'yeni'));
    });
    it('bölümün kendisi veya yakın çevresi değiştiyse dokunmaz', () => {
        assert.equal(revertInChanged(after.replace('J', 'benim'), after, hunks[1]), undefined);
        assert.equal(revertInChanged(after.replace('h\r\n', 'benim\r\n'), after, hunks[1]), undefined);
    });
    it('aynı yer birden fazla eşleşiyorsa tahmin yürütmez', () => {
        assert.equal(revertInChanged(after + after, after, hunks[0]), undefined);
    });
});

describe('decodeText', () => {
    it('metni bayt bayt geri kodlanabilir biçimde çözer, ikili dosyayı reddeder', () => {
        const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0xc3, 0xa7, 0x0d, 0x0a]);
        assert.deepEqual(new TextEncoder().encode(decodeText(bytes)), bytes);
        assert.equal(decodeText(new Uint8Array([0x61, 0x00])), undefined);
        assert.equal(decodeText(new Uint8Array([0xff, 0xfe, 0x61])), undefined);
    });
});
