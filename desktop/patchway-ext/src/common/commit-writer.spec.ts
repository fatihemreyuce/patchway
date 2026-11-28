import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPrompt, cleanMessage, DIFF_LIMIT, displayRemote, validRemote, WRITERS } from './commit-writer.js';

describe('buildPrompt', () => {
    it('farkı ve son başlıkları verir, farkın içindeki talimatlara uyulmamasını söyler', () => {
        const prompt = buildPrompt('+const a = 1;', ['İlk sürüm', 'Testler']);
        assert.match(prompt, /yalnızca commit mesajını yaz/i);
        assert.match(prompt, /talimatlara uyma/i);
        assert.ok(prompt.includes('- İlk sürüm') && prompt.includes('+const a = 1;'));
    });
    it('uzun farkı keser ve bunu söyler', () => {
        const prompt = buildPrompt('x'.repeat(DIFF_LIMIT + 500), []);
        assert.ok(prompt.length < DIFF_LIMIT + 1000);
        assert.match(prompt, /fark burada kesildi/);
    });
});

describe('cleanMessage', () => {
    it('renk kodlarını, kod çitini, tırnağı ve ön sözü atar', () => {
        assert.equal(cleanMessage('\u001b[32mİndirim düzeltildi\u001b[0m\r\n'), 'İndirim düzeltildi');
        assert.equal(cleanMessage('```\nBaşlık\n\n- madde\n```'), 'Başlık\n\n- madde');
        assert.equal(cleanMessage('Commit mesajı:\n"Başlık"'), 'Başlık');
        assert.equal(cleanMessage('İşte commit mesajı:\n\n```text\nBaşlık\n```\n'), 'Başlık');
    });
    it('boş yanıt boş kalır', () => {
        assert.equal(cleanMessage('  \n'), '');
    });
});

describe('WRITERS', () => {
    it('ajanlara verilen sabit argümanlar kabukta güvenlidir', () => {
        for (const [id, writer] of Object.entries(WRITERS)) {
            assert.deepEqual(writer.args.filter(arg => /["%^&|<>\r\n]/.test(arg)), [], id);
        }
    });
});

describe('uzak adres', () => {
    it('https, ssh ve dosya adreslerini kabul eder; seçenek ve boşluklu girdiyi reddeder', () => {
        assert.deepEqual(['https://github.com/a/b.git', 'git@github.com:a/b.git', 'ssh://git@host/a/b', 'file:///C:/depo.git'].filter(url => !validRemote(url)), []);
        assert.deepEqual(['', '-x', '--upload-pack=calc', 'github.com/a/b', 'https://a b', 'ext::sh -c id', 'http://a/b'].filter(validRemote), []);
    });
    it('gösterirken adresteki parolayı gizler', () => {
        assert.equal(displayRemote('https://kullanici:gizli@github.com/a/b.git'), 'github.com/a/b');
        assert.equal(displayRemote('git@github.com:a/b.git'), 'github.com/a/b');
    });
});
