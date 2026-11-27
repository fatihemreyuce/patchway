import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Activity } from './activity.js';

/** `from`–`to` saniyeleri arasında her saniye çıktı gelir. */
function work(activity: Activity, from: number, to: number) {
    for (let second = from; second <= to; second++) {
        activity.output(second * 1000);
    }
}

describe('Activity', () => {
    it('süren çıktıyı çalışıyor sayar, kısa çıktıyı saymaz', () => {
        const activity = new Activity();
        activity.output(0);
        assert.equal(activity.busy(500), false);
        work(activity, 1, 3);
        assert.equal(activity.busy(3500), true);
    });
    it('uzun bir çalışmadan sonra sessizliği bir kez bildirir', () => {
        const activity = new Activity();
        work(activity, 0, 10);
        assert.equal(activity.finished(12000), false);
        assert.equal(activity.finished(14000), true);
        assert.equal(activity.finished(15000), false);
        assert.equal(activity.busy(15000), false);
    });
    it('kısa işlerde bildirmez', () => {
        const activity = new Activity();
        work(activity, 0, 3);
        assert.equal(activity.finished(20000), false);
    });
    it('yazarken ekrana yansıyan harfleri çalışma saymaz', () => {
        const activity = new Activity();
        for (let at = 0; at < 20000; at += 1000) {
            activity.typed(at);
            activity.output(at + 100);
        }
        assert.equal(activity.busy(19500), false);
        assert.equal(activity.finished(30000), false);
    });
    it('yeni bir çalışmayı yeniden bildirir', () => {
        const activity = new Activity();
        work(activity, 0, 10);
        activity.finished(15000);
        work(activity, 30, 42);
        assert.equal(activity.finished(47000), true);
    });
});
