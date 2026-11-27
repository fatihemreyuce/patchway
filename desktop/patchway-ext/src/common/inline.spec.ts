import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compose, hunksBetween } from './hunks.js';
import { locateHunks } from './inline.js';

const text = (...lines: string[]) => lines.map(line => line + '\n').join('');
const numbered = (changes: Record<number, string[]> = {}) =>
    text(...Array.from({ length: 20 }, (_, i) => changes[i + 1] ?? [`satır ${i + 1}`]).flat());
const before = numbered();
const after = numbered({ 2: ['iki', 'iki buçuk'], 10: [], 18: ['on sekiz'] });
const hunks = hunksBetween(before, after);
const lines = (current: string, reverted: number[] = [], wanted = [0, 1, 2]) =>
    locateHunks(current, after, hunks, new Set(reverted), wanted).map(found => [found.index, found.line]);

describe('locateHunks', () => {
    it('görevin bıraktığı dosyada bölümlerin satırlarını verir', () => {
        assert.deepEqual(lines(after), [[0, 2], [1, 11], [2, 18]]);
    });
    it('geri alınan bölümlerin kaydırdığı satırları hesaba katar', () => {
        const current = compose(after, hunks, new Set([0, 1]));
        assert.deepEqual(lines(current, [0, 1], [2]), [[2, 18]]);
    });
    it('kullanıcı başka yeri değiştirdiyse bölümü çevresinden bulur', () => {
        assert.deepEqual(lines(text('benim satırım') + after, [], [2]), [[2, 19]]);
    });
    it('bulunamayan bölümü göstermez', () => {
        assert.deepEqual(lines(after.replace('on sekiz', 'benim'), [], [2]), []);
    });
    it('yalnızca istenen bölümleri döndürür', () => {
        assert.deepEqual(lines(after, [], [1]), [[1, 11]]);
    });
});
