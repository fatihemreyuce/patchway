import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mention } from './mention.js';

describe('mention', () => {
    it('dosyayı @ ile, satırlarını yanında verir', () => {
        assert.equal(mention('src/a.ts'), '@src/a.ts ');
        assert.equal(mention('src/a.ts', { from: 3, to: 3 }), '@src/a.ts (satır 3) ');
        assert.equal(mention('src/a.ts', { from: 3, to: 10 }), '@src/a.ts (satır 3-10) ');
    });
    it('boşluklu yolu tırnaklar', () => {
        assert.equal(mention('yeni klasör/a b.ts'), '@"yeni klasör/a b.ts" ');
    });
    it('notu başvurunun ardına tek satır olarak ekler', () => {
        assert.equal(mention('a.ts', { from: 2, to: 4 }, '  burada\r\nasync\tkullanma  '), '@a.ts (satır 2-4) burada async kullanma ');
        assert.equal(mention('a.ts', undefined, '   '), '@a.ts ');
    });
    it('terminale Enter veya kontrol karakteri göndermez', () => {
        assert.equal(mention('a\r\nrm\t\u001b.ts'), '@arm.ts ');
    });
});
