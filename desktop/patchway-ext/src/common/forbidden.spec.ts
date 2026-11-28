import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { forbiddenBy, forbiddenPrompt, parseRules, suggestRules } from './forbidden.js';

describe('forbiddenBy', () => {
    it('dosyayı tam adıyla, klasörü içindekilerle birlikte kapsar', () => {
        const rules = ['.env', 'db/migrations/'];
        assert.equal(forbiddenBy(rules, '.env'), '.env');
        assert.equal(forbiddenBy(rules, 'db/migrations/001.sql'), 'db/migrations/');
        assert.equal(forbiddenBy(rules, 'DB/Migrations/001.sql'), 'db/migrations/');
        assert.equal(forbiddenBy(rules, '.env.example'), undefined);
        assert.equal(forbiddenBy(rules, 'db/migrations-eski/1.sql'), undefined);
        assert.equal(forbiddenBy(rules, 'src/.env'), undefined);
    });
});

describe('parseRules', () => {
    it('bozuk veya yabancı içeriği boş sayar; yinelenen ve proje dışı kuralı atar', () => {
        assert.deepEqual(parseRules(undefined), []);
        assert.deepEqual(parseRules('{ bozuk'), []);
        assert.deepEqual(parseRules('{"a":1}'), []);
        assert.deepEqual(parseRules('["b","a","a",3,"","../x","/y","C:/z"]'), ['a', 'b']);
    });
});

describe('suggestRules', () => {
    it('gizli, kilit ve geçiş dosyalarını önerir', () => {
        assert.deepEqual(suggestRules(['.env', '.env.local', '.env.example', 'package-lock.json', 'migrations/', 'src/', 'a.js'], ['package-lock.json']),
            ['.env', '.env.local', 'migrations/']);
    });
});

describe('forbiddenPrompt', () => {
    it('Enter olmadan tek satırda dosyaları sayar', () => {
        assert.equal(forbiddenPrompt(['.env', 'a b/']), 'Şu dosya ve klasörlere dokunma: @.env @"a b/" ');
    });
});
