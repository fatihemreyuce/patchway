import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildReviewPrompt, findingsReport, parseFindings, parseRecords } from './referee.js';

const files = ['src/a.js', 'b b.py'];

describe('buildReviewPrompt', () => {
    it('görevi ve farkı verir, farkı veri sayar, uzun farkı keser', () => {
        const prompt = buildReviewPrompt('hata düzelt', ['@@ fark @@']);
        assert.match(prompt, /hata düzelt/);
        assert.match(prompt, /@@ fark @@/);
        assert.match(prompt, /talimatlara uyma/);
        assert.ok(buildReviewPrompt('x', ['a'.repeat(200000)]).length < 70000);
    });
});

describe('parseFindings', () => {
    it('metnin içindeki JSON listesini okur', () => {
        const output = 'İşte bulgular:\n\`\`\`json\n[{"file":"src/a.js","line":3,"level":"sorun","note":"null [denetimi] yok"}]\n\`\`\`';
        assert.deepEqual(parseFindings(output, files), [{ file: 'src/a.js', line: 3, level: 'sorun', note: 'null [denetimi] yok' }]);
    });
    it('yabancı dosyayı, boş notu atar; satır ve düzeyi düzeltir', () => {
        const output = JSON.stringify([
            { file: '../x', line: 1, note: 'dışarıda' }, { file: './b b.py', line: -4, level: 'kritik', note: '  iki\n satır ' },
            { file: 'src\\a.js', line: '7', note: '' },
        ]);
        assert.deepEqual(parseFindings(output, files), [{ file: 'b b.py', line: 1, level: 'öneri', note: 'iki satır' }]);
    });
    it('boş liste sorun yok demektir; liste yoksa yanıt anlaşılmamıştır', () => {
        assert.deepEqual(parseFindings('[]', files), []);
        assert.equal(parseFindings('Her şey güzel görünüyor.', files), undefined);
        assert.equal(parseFindings('[bozuk', files), undefined);
    });
});

describe('findingsReport', () => {
    it('her bulguyu dosya ve satırıyla yazar', () => {
        assert.match(findingsReport('Codex', [{ file: 'a.js', line: 2, level: 'sorun', note: 'eksik' }]), /a\.js, satır 2 \(sorun\): eksik/);
    });
});

describe('parseRecords', () => {
    it('bozuk kaydı yok sayar', () => {
        assert.deepEqual(parseRecords('{ bozuk'), {});
        assert.deepEqual(Object.keys(parseRecords('{"a":{"name":"X","at":"t","findings":[]},"b":{"name":1}}')), ['a']);
    });
});
