import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fields, fill, isFileField, missing, parsePrompts, parts, serializePrompts, starters } from './prompts.js';

describe('istem kütüphanesi', () => {
    it('alanları sırayla ve bir kez bulur; kod parantezlerini alan saymaz', () => {
        assert.deepEqual(fields('{dosya} için {durum}, yine {dosya}'), ['dosya', 'durum']);
        assert.deepEqual(fields('boş {} ve çok satırlı {a\nb}'), []);
        assert.deepEqual(parts('a {x} b').map(part => part.field), [undefined, 'x', undefined]);
    });

    it('doldurulan alanı yazar, boş kalanı olduğu gibi bırakır', () => {
        assert.equal(fill('{dosya}: {durum}', { dosya: ' src/a.ts ', durum: '  ' }), 'src/a.ts: {durum}');
        assert.deepEqual(missing('{dosya}: {durum}', { dosya: 'a' }), ['durum']);
        // Değerin içindeki parantez yeniden doldurulmaz.
        assert.equal(fill('{a} {b}', { a: '{b}', b: 'c' }), '{b} c');
    });

    it('bozuk dosyayı ve eksik kayıtları atlar, yazdığını geri okur', () => {
        assert.deepEqual(parsePrompts('bozuk', 'project'), []);
        const read = parsePrompts('{"prompts":[{"id":"a","name":"A","text":"x"},{"id":"a","name":"B","text":"y"},{"id":"c","name":" ","text":"z"},7]}', 'project');
        assert.deepEqual(read, [{ id: 'a', name: 'A', text: 'x', scope: 'project' }]);
        assert.deepEqual(parsePrompts(serializePrompts(read), 'project'), read);
    });

    it('örnekler doldurulabilir ve dosya alanı tanınır', () => {
        assert.ok(starters().every(prompt => prompt.scope === 'mine' && prompt.text));
        assert.ok(isFileField('dosya') && isFileField('File') && !isFileField('durum'));
    });
});
