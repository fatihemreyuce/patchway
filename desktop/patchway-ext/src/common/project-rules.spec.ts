import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyRules, findBlock, parseTargets, rulesChange, rulesStatus } from './project-rules.js';

describe('tek kural dosyası', () => {
    const own = '# sepet\n\nBu proje Vite kullanır.\n';

    it('kendi notları koruyarak sona blok ekler', () => {
        const next = applyRules(own, '- Test yaz.\n')!;
        assert.ok(next.startsWith(own));
        assert.match(next, /<!-- patchway:rules start [0-9a-f]{8} -->\n- Test yaz\.\n<!-- patchway:rules end -->\n$/);
        assert.equal(rulesStatus(next, '- Test yaz.'), 'current');
    });
    it('yeni dosyada yalnızca bloğu yazar', () => {
        assert.match(applyRules(undefined, 'a')!, /^<!-- patchway:rules start /);
    });
    it('yalnızca blok içini değiştirir; öncesi ve sonrası aynen kalır', () => {
        const first = applyRules(own, 'eski')! + '\nSonradan eklenen not.\n';
        const next = applyRules(first, 'yeni')!;
        assert.ok(next.startsWith(own));
        assert.ok(next.endsWith('\nSonradan eklenen not.\n'));
        assert.ok(!next.includes('eski'));
        assert.equal(rulesStatus(first, 'yeni'), 'change');
        assert.deepEqual(rulesChange(first, 'yeni'), { removed: ['eski'], added: ['yeni'] });
    });
    it('CRLF satır sonlarını korur', () => {
        const next = applyRules('a\r\nb\r\n', 'x\ny')!;
        assert.ok(!/[^\r]\n/.test(next));
        assert.equal(rulesStatus(next, 'x\ny'), 'current');
    });
    it('blok içindeki elle değişikliği fark eder', () => {
        const edited = applyRules(own, 'kural')!.replace('\nkural\n', '\nelle\n');
        assert.equal(rulesStatus(edited, 'kural'), 'edited');
    });
    it('eşleşmeyen işaretlerde yazmaz', () => {
        const broken = own + '<!-- patchway:rules end -->\n';
        assert.equal(findBlock(broken), 'broken');
        assert.equal(applyRules(broken, 'x'), undefined);
        assert.equal(rulesStatus(broken, 'x'), 'broken');
    });
    it('boş kuralda bloğu kaldırır, bloksuz dosyaya dokunmaz', () => {
        assert.equal(applyRules(applyRules(own, 'x'), ''), own);
        assert.equal(applyRules(own, '  '), undefined);
        assert.equal(applyRules(undefined, ''), undefined);
    });
    it('kural metnindeki işaret satırlarını atar', () => {
        const next = applyRules(undefined, 'a\n<!-- patchway:rules end -->\nb')!;
        assert.notEqual(findBlock(next), 'broken');
    });
    it('hedef seçimini okur, bozuksa varsayılanı verir', () => {
        assert.deepEqual(parseTargets('["GEMINI.md","../x"]'), ['GEMINI.md']);
        assert.deepEqual(parseTargets('{'), ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md']);
    });
});
