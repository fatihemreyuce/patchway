import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRewind, preview, rewindPlan, undoAction } from './rewind.js';

const change = (path: string, before?: string, after?: string) => ({ path, kind: 'modified' as const, before, after });

describe('rewindPlan', () => {
    const target = { 'a.js': 'a0', 'silinen.js': 's0', 'elle.js': 'e0', 'ayni.js': 'y0', 'sonra.js': 'n0' };
    // Eskiden yeniye: hedef görev, sonraki görev.
    const tasks = [
        [change('a.js', 'a0', 'a1'), change('silinen.js', 's0', undefined), change('elle.js', 'e0', 'e1'), change('ayni.js', 'y0', 'y1')],
        [change('a.js', 'a1', 'a2'), change('yeni.js', undefined, 'z1'), change('sonra.js', 'n1', 'n2')],
    ];
    const current: Record<string, string | undefined> = { 'a.js': 'a2', 'elle.js': 'benim', 'ayni.js': 'y0', 'yeni.js': 'z1', 'sonra.js': 'n2' };

    it('her dosyayı hedef görevin başındaki haline döndürür', () => {
        assert.deepEqual(rewindPlan(target, tasks, current), [
            { path: 'a.js', action: 'revert', current: 'a2', target: 'a0', ask: false },
            { path: 'elle.js', action: 'revert', current: 'benim', target: 'e0', ask: true },
            { path: 'silinen.js', action: 'restore', current: undefined, target: 's0', ask: false },
            { path: 'sonra.js', action: 'revert', current: 'n2', target: 'n0', ask: false },
            { path: 'yeni.js', action: 'delete', current: 'z1', target: undefined, ask: false },
        ]);
    });
});

describe('preview', () => {
    it('dönüşün ekleyip sileceği satırları sayar ve ilk farkları verir', () => {
        const result = preview('ortak\nşimdiki\nfazla\n', 'ortak\neski\n');
        assert.deepEqual([result.added, result.removed], [1, 2]);
        assert.deepEqual(result.target, ['eski']);
        assert.deepEqual(result.current, ['şimdiki', 'fazla']);
    });
    it('uzun farkta her taraftan en fazla üç satır verir; olmayan dosya boştur', () => {
        const result = preview(undefined, 'a\nb\nc\nd\ne\n');
        assert.deepEqual([result.added, result.removed, result.target.length, result.current.length], [5, 0, 3, 0]);
    });
});

describe('undoAction', () => {
    const item = { path: 'a', previous: 'p', next: 'n' };
    it('yalnızca dönüşün bıraktığı hâldeyse eskiye alır', () => {
        assert.equal(undoAction(item, 'n'), 'write');
        assert.equal(undoAction(item, 'p'), 'skip');
        assert.equal(undoAction(item, 'başka'), 'changed');
        assert.equal(undoAction({ path: 'a', next: 'n' }, 'n'), 'delete');
    });
});

describe('parseRewind', () => {
    it('bozuk veya proje dışına yazan kaydı yok sayar', () => {
        const hash = 'a'.repeat(64);
        assert.equal(parseRewind('{ bozuk'), undefined);
        assert.equal(parseRewind(JSON.stringify({ at: 't', title: 'x', items: [{ path: '../x', next: hash }], decisions: {} })), undefined);
        assert.equal(parseRewind(JSON.stringify({ at: 't', title: 'x', items: [{ path: 'a', previous: '../../x' }], decisions: {} })), undefined);
        assert.ok(parseRewind(JSON.stringify({ at: 't', title: 'x', items: [{ path: 'a', previous: hash }], decisions: {} })));
    });
});
