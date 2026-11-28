import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checklist, parseTour, place, Rect, STEPS } from './tour.js';

const view = { width: 1280, height: 720 };
const card = { width: 340, height: 240 };
const rect = (left: number, top: number, width: number, height: number): Rect => ({ left, top, width, height });

/** Ok, kartın hedefe bakan kenarında ve hedefin hizasında olmalıdır. */
function assertPoints(target: Rect, view_ = view): ReturnType<typeof place> {
    const at = place(target, card, view_);
    assert.ok(at.left >= 0 && at.top >= 0 && at.left + card.width <= view_.width && at.top + card.height <= view_.height, JSON.stringify(at));
    if (at.side === 'left' || at.side === 'right') {
        const y = at.top + at.arrow;
        assert.ok(y >= target.top && y <= target.top + target.height, `ok hedefin dışında: ${y}`);
        assert.ok(at.side === 'right' ? at.left >= target.left + target.width : at.left + card.width <= target.left);
    }
    if (at.side === 'top') {
        const x = at.left + at.arrow;
        assert.ok(x >= target.left && x <= target.left + target.width);
        assert.ok(at.top + card.height <= target.top);
    }
    return at;
}

describe('place', () => {
    it('sağdaki panelin soluna, soldaki bölümün sağına, alttaki çubuğun üstüne koyar', () => {
        assert.equal(assertPoints(rect(890, 55, 376, 593)).side, 'left');
        assert.equal(assertPoints(rect(14, 390, 249, 258)).side, 'right');
        assert.equal(assertPoints(rect(275, 653, 730, 56)).side, 'top');
        assert.equal(assertPoints(rect(595, 998, 730, 56), { width: 1920, height: 1080 }).side, 'top');
    });
    it('ekranın dibindeki küçük bölümde de ok hedefi gösterir', () => {
        assertPoints(rect(14, 600, 249, 100));
        assertPoints(rect(14, 20, 249, 40));
    });
    it('yer yoksa veya hedef yoksa ortalar', () => {
        assert.deepEqual(place(undefined, card, view), { left: 470, top: 240, side: 'none', arrow: 0 });
        assert.equal(place(rect(0, 0, 1280, 720), card, view).side, 'none');
    });
});

describe('checklist', () => {
    const since = '2026-01-01T10:00:00Z';
    const later = '2026-01-01T11:00:00Z';
    const earlier = '2026-01-01T09:00:00Z';
    it('yalnızca turdan sonra yapılanları sayar', () => {
        assert.deepEqual(checklist(since, { agent: false, tasks: [{ startedAt: earlier, decided: true }], tests: [earlier] }), []);
        assert.deepEqual(checklist(since, { agent: true, tasks: [{ startedAt: later, decided: false }], tests: [] }), ['agent', 'task']);
        assert.deepEqual(checklist(since, { agent: false, tasks: [{ startedAt: later, decided: true }], tests: [later] }), ['task', 'decide', 'test']);
    });
});

describe('parseTour', () => {
    it('kayıt yoksa veya bozuksa tur hiç görülmemiştir', () => {
        assert.equal(parseTour(null), undefined);
        assert.equal(parseTour('{ bozuk'), undefined);
        assert.deepEqual(parseTour('{"since":"t","done":["agent","x"],"hidden":true}'), { since: 't', done: ['agent'], hidden: true });
    });
});

describe('STEPS', () => {
    it('dört adımın her biri bir hedef gösterir', () => {
        assert.deepEqual(STEPS.map(step => step.target), ['agent', 'changes', 'dock', 'files']);
    });
});
