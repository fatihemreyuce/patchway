import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classify, parseRuns, resultsFor, suggestCommand, TestRun } from './test-runs.js';

const outcome = (output: string, exitCode: number | null = 0) => classify({ exitCode, output, cancelled: false });

describe('classify', () => {
    it('çıkış koduna göre geçti veya başarısız der', () => {
        assert.equal(outcome('bitti').status, 'passed');
        assert.equal(outcome('patladı', 1).status, 'failed');
    });
    it('iptal edilen ve başlatılamayan çalıştırmayı ayırır', () => {
        assert.equal(classify({ exitCode: null, output: '', cancelled: true }).status, 'cancelled');
        assert.equal(classify({ exitCode: null, output: '', cancelled: false, error: 'yok' }).status, 'not-run');
        assert.equal(outcome('', null).status, 'unknown');
    });
    const samples: [string, string, number, number][] = [
        ['node:test', 'ℹ tests 8\nℹ pass 7\nℹ fail 1\n', 7, 1],
        ['node:test TAP', '# tests 8\n# pass 8\n# fail 0\n', 8, 0],
        ['vitest', ' Test Files  1 failed (1)\n      Tests  1 failed | 7 passed (8)\n', 7, 1],
        ['vitest hepsi', '      Tests  29 passed (29)\n', 29, 0],
        ['jest', 'Test Suites: 1 passed, 1 total\nTests:       2 failed, 5 passed, 7 total\n', 5, 2],
        ['pytest', '===== 1 failed, 4 passed in 0.12s =====\n', 4, 1],
        ['renk kodlu', '\u001b[2m      Tests \u001b[22m \u001b[32m3 passed\u001b[39m (3)\n', 3, 0],
    ];
    for (const [name, output, passed, failed] of samples) {
        it(`${name} özetini okur`, () => {
            const result = outcome(output, failed ? 1 : 0);
            assert.deepEqual([result.passed, result.failed], [passed, failed]);
        });
    }
    it('belirsiz çıktıyı başarı saymaz', () => {
        assert.equal(outcome('ℹ tests 0\nℹ pass 0\nℹ fail 0\n').status, 'unknown');
        assert.equal(outcome('ℹ tests 1\nℹ pass 0\nℹ fail 1\n', 0).status, 'unknown');
    });
});

const run = (startedAt: string, finishedAt: string, command = 'npm test'): TestRun =>
    ({ startedAt, finishedAt, command, status: 'passed', output: '' });

describe('parseRuns', () => {
    it('bozuk ve eksik satırları atlar', () => {
        const good = run('2026-01-01T10:00:00Z', '2026-01-01T10:00:05Z');
        const text = ['{yarım', JSON.stringify(good), JSON.stringify({ ...good, status: 'harika' }), '{}', ''].join('\n');
        assert.deepEqual(parseRuns(text), [good]);
    });
});

describe('resultsFor', () => {
    const task = { startedAt: '2026-01-01T12:00:00Z', endedAt: '2026-01-01T12:10:00Z', next: '2026-01-01T13:00:00Z' };
    const old = run('2026-01-01T10:00:00Z', '2026-01-01T10:00:05Z');
    const before = run('2026-01-01T11:00:00Z', '2026-01-01T11:00:05Z');
    const during = run('2026-01-01T12:05:00Z', '2026-01-01T12:05:05Z');
    const first = run('2026-01-01T12:20:00Z', '2026-01-01T12:20:05Z');
    const after = run('2026-01-01T12:30:00Z', '2026-01-01T12:30:05Z');
    const later = run('2026-01-01T13:30:00Z', '2026-01-01T13:30:05Z');

    it('görevden önceki son sonucu ve bir sonraki göreve kadarki son sonucu seçer', () => {
        assert.deepEqual(resultsFor(task, [old, before, during, first, after, later]), { before, after });
    });
    it('görev sürerken yapılan çalıştırmayı saymaz', () => {
        assert.deepEqual(resultsFor(task, [during]), { before: undefined, after: undefined });
    });
    it('görev bitmediyse sonraki sonuç yoktur', () => {
        assert.equal(resultsFor({ startedAt: task.startedAt }, [after]).after, undefined);
    });
    it('görev başlamadan bitmemiş çalıştırma "önce" sayılmaz', () => {
        const overlap = run('2026-01-01T11:59:00Z', '2026-01-01T12:01:00Z');
        assert.equal(resultsFor(task, [overlap]).before, undefined);
    });
});

describe('suggestCommand', () => {
    const of = (files: Record<string, string>) => suggestCommand(files);
    it('package.json içindeki test betiğini önerir', () => {
        assert.equal(of({ 'package.json': '{"scripts":{"test":"node --test"}}' }), 'npm test');
        assert.equal(of({ 'package.json': '{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}' }), '');
        assert.equal(of({ 'package.json': '{ bozuk' }), '');
    });
    it('diğer dillerin proje dosyalarından önerir', () => {
        assert.equal(of({ 'Cargo.toml': '' }), 'cargo test');
        assert.equal(of({ 'go.mod': '' }), 'go test ./...');
        assert.equal(of({ 'pom.xml': '' }), 'mvn test');
        assert.equal(of({ 'uygulama.sln': '' }), 'dotnet test');
        assert.equal(of({ 'pytest.ini': '' }), 'pytest');
        assert.equal(of({ 'pyproject.toml': '[tool.pytest.ini_options]' }), 'pytest');
        assert.equal(of({ 'requirements.txt': 'flask\npytest==8.0\n' }), 'pytest');
    });
    it('test izi olmayan projede öneri yoktur', () => {
        assert.equal(of({}), '');
        assert.equal(of({ 'requirements.txt': 'flask\n', 'pyproject.toml': '[project]', 'README.md': 'pytest' }), '');
    });
});
