import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULTS, matches, parseSettings } from './settings.js';

describe('parseSettings', () => {
    it('kayıt yoksa veya bozuksa varsayılanları verir', () => {
        assert.deepEqual(parseSettings(null), DEFAULTS);
        assert.deepEqual(parseSettings('{bozuk'), DEFAULTS);
        assert.deepEqual(parseSettings('"metin"'), DEFAULTS);
    });
    it('geçerli değerleri alır, türü yanlış olanları yok sayar', () => {
        const parsed = parseSettings(JSON.stringify({ sky: 'off', followSystem: true, notifyIdle: 'evet', hiddenAgents: ['copilot', 3], yabanci: 1 }));
        assert.deepEqual(parsed, { ...DEFAULTS, sky: 'off', followSystem: true, hiddenAgents: ['copilot'] });
        assert.equal(parseSettings('{"sky":"gökkuşağı"}').sky, DEFAULTS.sky);
    });
});

describe('matches', () => {
    it('Türkçe harflerde büyük küçük farkına bakmaz', () => {
        assert.ok(matches('İMLEÇ', 'İmleç', 'Blok veya çizgi'));
        assert.ok(matches('yazı', 'Yazı boyutu'));
        assert.ok(matches('git', 'GitHub hesabı'));
        assert.ok(matches('  ', 'her şey'));
        assert.ok(!matches('terminal', 'Tema'));
    });
});
