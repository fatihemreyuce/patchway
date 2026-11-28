import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { failurePrompt, failureReport, REPORT } from './test-report.js';

const run = {
    status: 'failed' as const, command: 'npm test', startedAt: '2026-01-01T10:00:00Z', finishedAt: '2026-01-01T10:00:01Z',
    output: 'beklenen 2\ngelen 3', passed: 4, failed: 1,
};

describe('failureReport', () => {
    it('komutu, sonucu, değişen dosyaları ve çıktıyı yazar', () => {
        const report = failureReport(run, ['src/a.js']);
        for (const part of ['npm test', '4 geçti, 1 başarısız', '- src/a.js', 'beklenen 2\ngelen 3']) {
            assert.ok(report.includes(part), part);
        }
    });
});

describe('failurePrompt', () => {
    it('raporu ve değişen dosyaları tek satırda, Enter olmadan verir', () => {
        const prompt = failurePrompt(['src/a b.js', 'c.js']);
        assert.equal(prompt, `@${REPORT} dosyasındaki test hatasını düzelt. Son görevde değişen dosyalar: @"src/a b.js" @c.js `);
        assert.ok(!/[\r\n]/.test(prompt));
    });
    it('dosya yoksa yalnızca raporu verir; uzun listeyi kısaltır', () => {
        assert.equal(failurePrompt([]), `@${REPORT} dosyasındaki test hatasını düzelt. `);
        assert.equal(failurePrompt(Array.from({ length: 30 }, (_, i) => `d${i}.js`)).match(/@d/g)!.length, 10);
    });
});
