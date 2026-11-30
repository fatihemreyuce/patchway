import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cells, layoutById, LAYOUTS, windowStart } from './layouts.js';

describe('yan yana görünüm', () => {
    it('bilinmeyen düzen tek düzene döner', () => {
        assert.equal(layoutById('yok').id, 'one');
        assert.equal(layoutById('four').agents, 4);
        assert.equal(new Set(LAYOUTS.map(layout => layout.id)).size, LAYOUTS.length);
    });

    it('seçili sekme görünüyorsa pencere kaymaz, görünmüyorsa onu kapsar', () => {
        assert.equal(windowStart(5, 2, 2, 1), 1);
        assert.equal(windowStart(5, 2, 4, 1), 3);
        assert.equal(windowStart(5, 2, 0, 3), 0);
        // Sekme kapanınca boş yer kalmaz.
        assert.equal(windowStart(3, 2, 1, 4), 1);
        assert.equal(windowStart(1, 4, 0, 2), 0);
    });

    it('ikiye kadar alt alta, fazlası iki sütun dizilir', () => {
        assert.deepEqual(cells(2), [{ column: 1, row: 0 }, { column: 1, row: 1 }]);
        assert.deepEqual(cells(3).map(cell => [cell.column, cell.row]), [[1, 0], [2, 0], [1, 1]]);
    });
});
