import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { agentOrigin, parseLog, parseNumstat, parseStatus, sensitive, suggestMessage } from './git.js';

const z = (...parts: string[]) => parts.map(part => part + '\0').join('');

describe('parseStatus', () => {
    it('dalı, uzak farkını ve dosya durumlarını okur', () => {
        const status = parseStatus(z('## main...origin/main [ahead 2, behind 1]', ' M src/a b.ts', '?? yeni.py', 'D  eski.c', 'A  ek.js', 'UU iki.txt'));
        assert.deepEqual([status.branch, status.upstream, status.ahead, status.behind], ['main', true, 2, 1]);
        assert.deepEqual(status.files.map(file => [file.path, file.state]), [
            ['src/a b.ts', 'modified'], ['yeni.py', 'untracked'], ['eski.c', 'deleted'], ['ek.js', 'added'], ['iki.txt', 'conflict'],
        ]);
    });
    it('yeniden adlandırmada eski yolu da tutar', () => {
        assert.deepEqual(parseStatus(z('## main', 'R  yeni.ts', 'eski.ts', ' M a.ts')).files,
            [{ path: 'yeni.ts', from: 'eski.ts', state: 'renamed' }, { path: 'a.ts', state: 'modified' }]);
    });
    it('commit yokken ve dal dışındayken de dalı söyler', () => {
        assert.equal(parseStatus(z('## No commits yet on main')).branch, 'main');
        assert.equal(parseStatus(z('## HEAD (no branch)')).branch, 'HEAD');
        assert.equal(parseStatus(z('## main')).upstream, false);
    });
});

describe('parseNumstat', () => {
    it('eklenen ve silinen satır sayılarını okur; ikili dosyada sayı yoktur', () => {
        assert.deepEqual(parseNumstat(z('3\t1\tsrc/a b.ts', '-\t-\tresim.png', '0\t0\t', 'eski.ts', 'yeni.ts')), {
            'src/a b.ts': { added: 3, removed: 1 }, 'yeni.ts': { added: 0, removed: 0 },
        });
    });
});

describe('parseLog', () => {
    it('commit listesini okur', () => {
        const record = (...fields: string[]) => fields.join('\u001f') + '\u001e';
        assert.deepEqual(parseLog(record('ab12', 'başlık: iki | parça', 'Deneme', '1700000000') + '\n' + record('cd34', 'ilk', 'D', '1600000000')), [
            { hash: 'ab12', subject: 'başlık: iki | parça', author: 'Deneme', at: 1700000000000 },
            { hash: 'cd34', subject: 'ilk', author: 'D', at: 1600000000000 },
        ]);
        assert.deepEqual(parseLog(''), []);
    });
});

describe('agentOrigin', () => {
    const tasks = [{ id: 'yeni', title: 'İndirimi düzelt\nikinci satır' }, { id: 'eski', title: 'Test ekle' }];
    const file = (path: string, decision?: string) => ({ path, decision });
    const reviews = { yeni: { files: [file('a.js'), file('b.js', 'reverted')] }, eski: { files: [file('a.js', 'kept'), file('b.js', 'kept'), file('c.js', 'kept')] } };
    const of = (path: string, folder = '') => agentOrigin(path, folder, tasks, reviews);
    it('dosyaya dokunan en yeni görevi ve karar durumunu verir', () => {
        assert.deepEqual(of('a.js'), { task: 'İndirimi düzelt', pending: true });
        assert.deepEqual(of('c.js'), { task: 'Test ekle', pending: false });
    });
    it('geri alınan görev değişikliğini saymaz', () => {
        assert.deepEqual(of('b.js'), { task: 'Test ekle', pending: false });
    });
    it('proje deponun alt klasörüyse yolu ona göre eşler', () => {
        assert.deepEqual(of('uygulama/c.js', 'uygulama'), { task: 'Test ekle', pending: false });
        assert.equal(of('c.js', 'uygulama'), undefined);
        assert.equal(of('baska.js'), undefined);
    });
});

describe('suggestMessage', () => {
    it('seçili dosyaların görevlerinden başlık önerir', () => {
        assert.equal(suggestMessage([]), '');
        assert.equal(suggestMessage(['A', 'A']), 'A');
        assert.equal(suggestMessage(['A', 'B', 'C', 'B']), 'A\n\n- B\n- C');
    });
    it('çok uzun başlığı kısaltır', () => {
        assert.equal(suggestMessage(['x'.repeat(100)]).length, 72);
    });
});

describe('sensitive', () => {
    it('gizli bilgi taşıyabilecek dosyaları tanır', () => {
        assert.deepEqual(['.env', 'a/.env.local', 'anahtar.pem', 'x/id_rsa', 'gizli.key', '.claude/settings.local.json'].filter(path => !sensitive(path)), []);
        assert.deepEqual(['env.ts', 'a/keyboard.js', 'README.md'].filter(sensitive), []);
    });
});
