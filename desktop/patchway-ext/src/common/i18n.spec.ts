import * as assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { LANGUAGES, language, setLanguage, startLanguage, tr } from './i18n.js';
import { TRANSLATIONS } from './i18n/index.js';
import { COMMANDS, SUBMENUS } from './menu-tr.js';

/** Derlenmiş testin yanından kaynak klasörü. */
const SOURCE = join(import.meta.dirname, '../../src');

function usedKeys(): string[] {
    const keys = new Set<string>([...Object.values(COMMANDS).map(([label]) => label), ...Object.values(SUBMENUS), ...LANGUAGES.map(item => item.label)]);
    (function walk(folder: string) {
        for (const name of readdirSync(folder)) {
            const path = join(folder, name);
            if (statSync(path).isDirectory()) {
                walk(path);
            } else if (/\.tsx?$/.test(name) && !/\.spec\./.test(name)) {
                for (const found of readFileSync(path, 'utf8').matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) {
                    keys.add(found[1].replace(/\\(.)/g, (_, letter) => letter === 'n' ? '\n' : letter));
                }
            }
        }
    })(SOURCE);
    return [...keys];
}

const holes = (text: string) => (text.match(/\{\d\}/g) ?? []).sort().join();

describe('çeviriler', () => {
    afterEach(() => setLanguage('tr'));

    it('her dil kullanılan bütün metinleri aynı yer tutucularla karşılar', () => {
        const keys = usedKeys();
        assert.ok(keys.length > 700, `bulunan anahtar: ${keys.length}`);
        for (const [id, table] of Object.entries(TRANSLATIONS)) {
            assert.deepEqual(keys.filter(key => !table[key]), [], `${id}: eksik`);
            assert.deepEqual(keys.filter(key => table[key] && holes(table[key]) !== holes(key)), [], `${id}: yer tutucu`);
        }
    });
    it('Türkçede anahtar aynen, yer tutucular doldurularak döner', () => {
        assert.equal(tr('{0}: {1} dosya değişti.', 'Görev bitti', 3), 'Görev bitti: 3 dosya değişti.');
    });
    it('açılışta seçimi, yoksa sistem dilini, o da yoksa İngilizceyi alır', () => {
        assert.equal(startLanguage('ko', 'de-DE'), 'ko');
        assert.equal(startLanguage(null, 'tr-TR'), 'tr');
        assert.equal(startLanguage(null, 'pt-BR'), 'pt');
        assert.equal(startLanguage('xx', 'ZH-CN'), 'zh');
        assert.equal(startLanguage(null, 'nl-NL'), 'en');
        assert.equal(startLanguage(undefined, undefined), 'en');
    });
    it('seçili dilde karşılığı, bilinmeyen dilde Türkçeyi verir', () => {
        setLanguage('en');
        assert.equal(tr('Vazgeç'), 'Cancel');
        assert.equal(tr('hiç çevrilmemiş {0}', 1), 'hiç çevrilmemiş 1');
        setLanguage('xx');
        assert.equal(language(), 'tr');
    });
});
