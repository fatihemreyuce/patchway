import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addProblem, errorsReport, fromConsole, fromRequests, MAX_PROBLEMS } from './preview-errors.js';

describe('önizleme hataları', () => {
    it('hata ve uyarıyı alır, diğerlerini bırakır', () => {
        const error = fromConsole({ level: 3, message: 'TypeError: x\nat y', sourceId: 'http://localhost:5173/src/a.ts?t=1', line: 4 })!;
        assert.deepEqual(error, { kind: 'error', text: 'TypeError: x at y', where: 'src/a.ts:4', count: 1 });
        assert.equal(fromConsole({ level: 'warning', message: 'w' })!.kind, 'warning');
        for (const event of [{ level: 1, message: 'bilgi' }, { level: 3, message: 'Failed to load resource: 404' }, { level: 3, message: '' }, undefined]) {
            assert.equal(fromConsole(event), undefined);
        }
    });
    it('adreslerin sorgu bölümünü göndermez ve uzun metni keser', () => {
        const found = fromConsole({ level: 3, message: `GET http://localhost:1/a?token=gizli#x ${'z'.repeat(900)}` })!;
        assert.ok(!found.text.includes('gizli'));
        assert.equal(found.text.length, 500);
        assert.ok(!errorsReport('http://localhost:1/?k=gizli', [found]).includes('gizli'));
    });
    it('başarısız istekleri sayar, temizlenenleri ve simgeyi atlar', () => {
        const request = (url: string, at: number, status = 500) => ({ url, at, status });
        const found = fromRequests([request('http://localhost:1/api?a=1', 5), request('http://localhost:1/api?a=2', 9),
            request('http://localhost:1/eski', 1), request('http://localhost:1/favicon.ico', 9, 404), 'bozuk'], 2);
        assert.deepEqual(found.map(item => [item.text, item.count]), [['/api → 500', 2]]);
        assert.deepEqual(fromRequests('x'), []);
    });
    it('aynı hatayı tek satırda sayar ve listeyi sınırlar', () => {
        let list = addProblem([], fromConsole({ level: 3, message: 'a' })!);
        list = addProblem(list, fromConsole({ level: 3, message: 'a' })!);
        assert.deepEqual(list.map(item => item.count), [2]);
        for (let i = 0; i < 80; i++) {
            list = addProblem(list, fromConsole({ level: 3, message: `h${i}` })!);
        }
        assert.equal(list.length, MAX_PROBLEMS);
    });
});
