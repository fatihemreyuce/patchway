import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { changedRegions, MAX_PAGES, parseRecord, parseShotConfig, Pixels, shotKey } from './shots.js';

const image = (width: number, height: number, dots: [number, number][] = []): Pixels => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (const [x, y] of dots) {
        data[(y * width + x) * 4] = 255;
    }
    return { width, height, data };
};

describe('önce sonra görüntüsü', () => {
    it('kayıt yoksa önizleme adresini önerir; yalnızca yerel adresleri sınırlı sayıda alır', () => {
        assert.deepEqual(parseShotConfig(undefined, 'http://localhost:5173/'), { pages: [{ url: 'http://localhost:5173/', on: true }], phone: false });
        assert.deepEqual(parseShotConfig('{', undefined).pages, []);
        const many = Array.from({ length: 9 }, (_, i) => ({ url: `localhost:3000/${i}` }));
        const config = parseShotConfig(JSON.stringify({ pages: [{ url: 'https://ornek.com' }, ...many, many[0]], phone: true }));
        assert.equal(config.pages.length, MAX_PAGES);
        assert.equal(config.pages[0].url, 'http://localhost:3000/0');
        assert.equal(config.phone, true);
        assert.deepEqual(parseShotConfig('{"pages":[]}', 'http://localhost:1/').pages, []);
    });
    it('dosya adlarında klasör dışına çıkmaya izin vermez', () => {
        assert.equal(shotKey('17-ab'), '17-ab');
        assert.equal(shotKey('../x'), undefined);
        const record = parseRecord('{"title":"t","shots":[{"url":"u","before":"before-0.png","after":"../a.png"}]}')!;
        assert.deepEqual(record.shots, [{ url: 'u', size: 'desktop', before: 'before-0.png', after: undefined }]);
        assert.equal(parseRecord('x'), undefined);
    });
    it('değişen yerleri bölgelere ayırır', () => {
        assert.deepEqual(changedRegions(image(64, 64), image(64, 64)), []);
        assert.deepEqual(changedRegions(image(100, 100), image(100, 100, [[1, 1], [20, 20], [99, 99]])),
            [{ x: 0, y: 0, width: 32, height: 32 }, { x: 96, y: 96, width: 4, height: 4 }]);
        assert.deepEqual(changedRegions(image(10, 10), image(10, 20)), [{ x: 0, y: 0, width: 10, height: 20 }]);
    });
    it('küçük renk oynamasını yok sayar', () => {
        const soft = image(16, 16);
        soft.data[0] = 20;
        assert.deepEqual(changedRegions(image(16, 16), soft), []);
    });
});
