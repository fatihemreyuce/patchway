import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildHistory } from './history.js';

const view = (step: { rows: { text: string; owner: number; state: string }[] }) => step.rows.map(row => `${row.state[0]}${row.owner} ${row.text}`);

describe('buildHistory', () => {
    const tasks = [
        { id: 'ilk', before: 'a\nb\n', after: 'a\nB\nc\n' },
        { id: 'iki', before: 'a\nB\nc\nelle\n', after: 'a\nB\nc\nelle\nd\n' },
    ];
    const steps = buildHistory(tasks, 'a\nB\nc\nelle\nd\nson\n');

    it('başlangıcı, görevleri ve aradaki elle değişiklikleri sırayla verir', () => {
        assert.deepEqual(steps.map(step => [step.kind, step.id, step.added, step.removed]),
            [['base', undefined, 0, 0], ['task', 'ilk', 2, 1], ['manual', undefined, 1, 0], ['task', 'iki', 1, 0], ['manual', undefined, 1, 0]]);
    });
    it('her satır onu ekleyen adıma aittir; silinen satır yalnız silindiği adımda görünür', () => {
        assert.deepEqual(view(steps[1]), ['k0 a', 'r1 b', 'a1 B', 'a1 c']);
        assert.deepEqual(view(steps[2]), ['k0 a', 'k1 B', 'k1 c', 'a2 elle']);
        assert.deepEqual(view(steps[4]), ['k0 a', 'k1 B', 'k1 c', 'k2 elle', 'k3 d', 'a4 son']);
    });
    it('dosyayı ekleyen görevde başlangıç adımı yoktur; silinen dosya boş kalır', () => {
        const added = buildHistory([{ id: 'x', before: undefined, after: 'yeni\n' }, { id: 'y', before: 'yeni\n', after: undefined }], undefined);
        assert.deepEqual(added.map(step => [step.kind, step.added, step.removed]), [['task', 1, 0], ['task', 0, 1]]);
        assert.deepEqual(view(added[1]), ['r1 yeni']);
    });
    it('satır sonu farkı değişiklik sayılmaz', () => {
        assert.equal(buildHistory([{ id: 'x', before: 'a\r\n', after: 'a\r\nb\r\n' }], 'a\nb\n').length, 2);
    });
});
