import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NewItem, planNewItem } from './new-item.js';

const ok = (input: string, kind?: NewItem['kind']) => {
    const result = planNewItem(input, kind);
    if ('error' in result) {
        assert.fail(result.error);
    }
    return result;
};
const rejects = (input: string, kind?: NewItem['kind']) => assert.ok('error' in planNewItem(input, kind), `"${input}" kabul edildi`);

describe('addan türü anlama', () => {
    it('uzantıya ve sondaki eğik çizgiye bakar', () => {
        assert.equal(ok('sepet.ts').kind, 'ts');
        assert.equal(ok('Sepet.tsx').kind, 'react');
        assert.equal(ok('notlar.md').kind, 'file');
        assert.equal(ok('Makefile').kind, 'file');
        assert.deepEqual([ok('araclar/').kind, ok('araclar\\').path], ['folder', 'araclar']);
    });
    it('seçilen türün uzantısını bir kez ekler', () => {
        assert.equal(ok('sepet', 'ts').path, 'sepet.ts');
        assert.equal(ok('sepet.ts', 'ts').path, 'sepet.ts');
        assert.equal(ok('Sepet.TSX', 'react').path, 'Sepet.TSX');
        assert.equal(ok('v1.2', 'folder').path, 'v1.2');
    });
    it('iç içe yolu kabul eder', () => {
        assert.equal(ok('lib/sepet/toplam.ts').path, 'lib/sepet/toplam.ts');
        assert.equal(ok('lib\\toplam', 'ts').path, 'lib/toplam.ts');
    });
});

describe('içerik', () => {
    it('React bileşenine dosya adından bileşen iskeleti yazar', () => {
        assert.equal(ok('urun-karti', 'react').content,
            'export function UrunKarti() {\n  return <div>UrunKarti</div>;\n}\n');
        assert.match(ok('ui/şık_düğme.tsx').content, /export function ŞıkDüğme\(\)/);
        assert.match(ok('2-adim', 'react').content, /export function Bilesen2Adim\(\)/);
    });
    it('diğer türler boş başlar', () => {
        assert.equal(ok('a.ts').content, '');
    });
});

describe('geçersiz adlar', () => {
    it('boş, proje dışına çıkan ve Windows’ta geçersiz adları reddeder', () => {
        for (const name of ['', '   ', '/', '../a', 'a/../b', 'a//b', '/kok', 'C:/a', 'a:b', 'a*b', 'a?', 'con', 'lib/NUL.txt', 'isim.', 'a /b', '.', '..']) {
            rejects(name);
        }
    });
    it('uzantısız kalan ve nokta ile başlayan adları doğru ele alır', () => {
        assert.equal(ok('.gitignore').path, '.gitignore');
        rejects('.ts', 'react');
    });
});
