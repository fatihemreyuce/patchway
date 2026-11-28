import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { categoryOf, summarize, SummaryFile } from './summary.js';

const file = (path: string, before: string | undefined, after: string | undefined, kind: SummaryFile['kind'] = 'modified'): SummaryFile =>
    ({ path, kind, before, after });
const lines = (count: number) => Array.from({ length: count }, (_, i) => `satır ${i}\n`).join('');

describe('categoryOf', () => {
    it('test, ayar ve kod dosyalarını ayırır', () => {
        for (const path of ['a.test.js', 'src/x.spec.tsx', 'tests/a.py', 'test_a.py', 'pkg/a_test.go']) {
            assert.equal(categoryOf(path), 'test', path);
        }
        for (const path of ['package.json', 'package-lock.json', 'tsconfig.json', '.eslintrc', 'Dockerfile', 'a.yml', 'vite.config.ts', 'Cargo.toml']) {
            assert.equal(categoryOf(path), 'config', path);
        }
        for (const path of ['src/a.ts', 'latest.js', 'contest.py']) {
            assert.equal(categoryOf(path), 'code', path);
        }
    });
});

describe('summarize', () => {
    it('satırları sayar ve türlere ayırır', () => {
        const result = summarize([file('a.js', 'bir\niki\n', 'bir\nüç\ndört\n'), file('a.test.js', undefined, 'x\n', 'added')], () => false);
        assert.deepEqual([result.added, result.removed, result.groups], [3, 1, { code: 3, test: 1, config: 0 }]);
    });
    it('riskleri nedeniyle ve önem sırasıyla verir', () => {
        const result = summarize([
            file('kucuk.js', 'a\n', 'b\n'),
            file('buyuk.js', '', lines(60)),
            file('package.json', '{"dependencies":{"a":"1"}}', '{"dependencies":{"a":"1","lodash":"4"},"devDependencies":{"vite":"6"}}'),
            file('a.test.js', "test('bir', f);\n  it('iki', f);\n", "test('üç', f);\n"),
            file('gizli.txt', 'a\n', 'b\n'),
            file('.env.local', undefined, undefined),
            file('eski.js', 'x\n', undefined, 'deleted'),
        ], path => path === 'gizli.txt');
        assert.deepEqual(result.items.map(item => [item.path, item.level, item.reason]), [
            ['gizli.txt', 'high', 'Yasak bölgede'],
            ['a.test.js', 'high', '1 test silinmiş'],
            ['.env.local', 'high', 'Gizli bilgi taşıyabilir'],
            ['package.json', 'mid', 'Yeni bağımlılık: lodash, vite'],
            ['eski.js', 'mid', 'Dosya silinmiş'],
            ['buyuk.js', 'low', 'En büyük değişiklik: +60 −0'],
            ['kucuk.js', 'low', '+1 −1'],
        ]);
    });
    it('kod değişip test değişmediyse belirtir', () => {
        assert.equal(summarize([file('a.js', 'a\n', 'b\n')], () => false).untested, true);
        assert.equal(summarize([file('a.js', 'a\n', 'b\n'), file('a.test.js', 'a\n', 'b\n')], () => false).untested, false);
        assert.equal(summarize([file('README.md', 'a\n', 'b\n')], () => false).untested, false);
    });
    it('ikili dosyada satır saymaz', () => {
        const result = summarize([file('a.png', undefined, undefined)], () => false);
        assert.deepEqual([result.added, result.items[0].reason], [0, 'İkili veya çok büyük dosya']);
    });
});
