import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addedLines, mask, scanLines, secretsPrompt } from './secrets.js';

// Deneme anahtarları parça parça kurulur; depoya anahtar biçiminde metin yazılmaz.
const body = 'Ab3'.repeat(14);
const stripe = ['sk', 'live', body.slice(0, 24)].join('_');
const github = 'gh' + 'p_' + body.slice(0, 36);
const scan = (text: string, path = 'src/a.ts') => scanLines([{ path, line: 3, text }]);

describe('sır taraması', () => {
    it('biçimi bilinen anahtarları kesin bulgu sayar', () => {
        assert.equal(scan(`const k = "${stripe}";`)[0].rule, 'stripe');
        assert.equal(scan(`token: ${github}`)[0].rule, 'github');
        assert.equal(scan('-----BEGIN ' + 'RSA PRIVATE KEY-----')[0].rule, 'private-key');
        assert.equal(scan('id = "AK' + 'IA' + 'Q7W2'.repeat(4) + '"')[0].rule, 'aws');
        assert.ok(scan(`x = "${stripe}"`)[0].certain);
    });

    it('parolalı adresi ve gizli adlı atamayı bulur', () => {
        const url = scan('DB="postgres://admin:' + 'S3cretPw9' + '@db.local:5432/x"')[0];
        assert.equal(url.rule, 'url');
        assert.ok(!url.masked.includes('S3cretPw9'));
        assert.equal(scan('const apiKey = "' + '9fQ2kLm8Pz4tRw1x' + '";')[0].certain, false);
        assert.equal(scan('API_TOKEN=' + '9fQ2kLm8Pz4tRw1x', '.env.yedek')[0].rule, 'assigned');
    });

    it('örnekleri, değişkenleri ve sıradan metni atlar', () => {
        for (const text of [
            'const password = "changeme123";', 'apiKey: "<your-api-key>"', 'const token = process.env.TOKEN;', 'secret = "${SECRET_VALUE}"',
            'const tokenName = "access_token";', 'password: "Parolanızı girin"', 'url = "https://user:password@example.com"',
            'API_KEY=your_key_here', 'const passwordField = "password-input";', 'const sk = "sk-test";',
        ]) {
            assert.deepEqual(scan(text, text.startsWith('API_KEY') ? '.env' : 'a.ts'), [], text);
        }
        // Tırnaksız değer yalnızca .env dosyasında sayılır.
        assert.deepEqual(scan('API_TOKEN=' + '9fQ2kLm8Pz4tRw1x', 'a.sh.txt'), []);
    });

    it('değeri gizler; iz aynı değer ve dosyada aynıdır', () => {
        const [finding] = scan(`k="${stripe}"`);
        assert.ok(!JSON.stringify(finding).includes(stripe.slice(8, 24)));
        assert.equal(mask('abcdefgh'), 'abc••••••');
        assert.equal(finding.mark, scanLines([{ path: 'src/a.ts', line: 90, text: `k="${stripe}"` }])[0].mark);
        assert.notEqual(finding.mark, scan(`k="${stripe}"`, 'src/b.ts')[0].mark);
    });

    it('farktan yalnızca eklenen satırları yeni numaralarıyla alır', () => {
        const diff = 'diff --git a/a b.ts b/a b.ts\n--- a/a b.ts\t\n+++ b/a b.ts\t\n@@ -2,1 +2,2 @@\n-eski\n+yeni\n+++ iki artıyla başlayan\n@@ -9,0 +11 @@\n+son\r\n'
            + 'diff --git a/s.ts b/s.ts\n--- a/s.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-gitti\n';
        assert.deepEqual(addedLines(diff), [
            { path: 'a b.ts', line: 2, text: 'yeni' }, { path: 'a b.ts', line: 3, text: '++ iki artıyla başlayan' }, { path: 'a b.ts', line: 11, text: 'son' },
        ]);
    });

    it('ajana yalnızca yerleri yazar', () => {
        const text = secretsPrompt(scan(`k="${stripe}"`));
        assert.ok(text.includes('src/a.ts:3') && !text.includes('sk_') && !text.includes('\n'));
    });
});
