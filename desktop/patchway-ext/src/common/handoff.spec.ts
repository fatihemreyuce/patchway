import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPlanPrompt, handoffReport, oneLine, parseSaved } from './handoff.js';

describe('handoffReport', () => {
    it('görevi, dosyaları, kararları, testi, yanıtı ve notu yazar', () => {
        const report = handoffReport({
            from: 'Claude Code', title: 'girişi düzelt', reply: 'Yarısını yaptım.', note: 'testi unutma', test: 'Başarısız (npm test)',
            files: [{ path: 'a.js', decision: 'kept' }, { path: 'b.js', decision: 'reverted' }, { path: 'c.js' }],
        });
        for (const part of ['Claude Code', 'girişi düzelt', 'a.js — tutuldu', 'b.js — geri alındı', 'c.js — karar bekliyor', 'Başarısız (npm test)', 'Yarısını yaptım.', 'testi unutma']) {
            assert.ok(report.includes(part), part);
        }
    });
});

describe('oneLine', () => {
    it('terminale Enter göndermez', () => {
        assert.equal(oneLine(' bir\r\niki\t üç \u0003'), 'bir iki üç ');
    });
});

describe('buildPlanPrompt', () => {
    it('görevi ve dosya adlarını verir; gizli dosya adı ve içerik vermez', () => {
        const prompt = buildPlanPrompt('arama ekle', ['src/a.js', '.env', 'k/id_rsa']);
        assert.match(prompt, /arama ekle/);
        assert.match(prompt, /src\/a\.js/);
        assert.doesNotMatch(prompt, /\.env|id_rsa/);
    });
});

describe('parseSaved', () => {
    it('bozuk kaydı yok sayar', () => {
        assert.equal(parseSaved('{ bozuk'), undefined);
        assert.equal(parseSaved(null), undefined);
        assert.deepEqual(parseSaved('{"task":"x"}'), { task: 'x' });
    });
});
