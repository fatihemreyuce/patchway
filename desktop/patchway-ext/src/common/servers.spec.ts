import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { localAddress, looksWrong, parseServers, plain, runnerFor, serverPrompt, serverReport, suggestServers } from './servers.js';

describe('sunucular', () => {
    it('uzun süren betikleri paket yöneticisine göre önerir', () => {
        const manifest = '{"scripts":{"dev":"vite","build":"x","test":"y","test:watch":"z","start:api":"a","lint":"l","kötü ad":"k"}}';
        assert.deepEqual(suggestServers(manifest, 'pnpm').map(spec => spec.command),
            ['pnpm run dev', 'pnpm run test:watch', 'pnpm run start:api']);
        assert.deepEqual(suggestServers('bozuk'), []);
        assert.equal(runnerFor(['yarn.lock']), 'yarn');
        assert.equal(runnerFor(['package-lock.json']), 'npm');
    });

    it('yalnızca geçerli kayıtlı komutları okur', () => {
        assert.deepEqual(parseServers('[{"id":"a","name":"A","command":"x"},{"id":"b","name":"B","command":" "},3]'),
            [{ id: 'a', name: 'A', command: 'x', custom: true }]);
        assert.deepEqual(parseServers('{'), []);
    });

    it('renk kodlarını siler ve yerel adresi bulur', () => {
        assert.equal(plain('\x1b[32m➜\x1b[39m \x1b[1mhazır\x1b[0m'), '➜ hazır');
        assert.equal(localAddress('Local:   http://localhost:5173/'), 'http://localhost:5173/');
        assert.equal(localAddress('on http://0.0.0.0:3000.'), 'http://localhost:3000');
        assert.equal(localAddress('API listening on port 4010'), 'http://localhost:4010/');
        assert.equal(localAddress('https://example.com:8080/'), undefined);
        assert.equal(localAddress('port the code to TypeScript'), undefined);
    });

    it('hata gibi görünen satırları ayırır', () => {
        assert.ok(looksWrong('Error: listen EADDRINUSE') && looksWrong('  ✕ sepet toplamı') && looksWrong('FAIL src/a.test.ts'));
        assert.ok(!looksWrong('0 errors, 12 passed') && !looksWrong('Found 0 errors.') && !looksWrong('GET /api 200'));
    });

    it('raporda çıktının sonu, ajana yalnızca dosya yazılır', () => {
        const spec = { id: 'a', name: 'dev', command: 'npm run dev' };
        const report = serverReport(spec, { id: 'a', status: 'err', exitCode: 1 }, [{ at: 0, text: 'Error: ```x' }]);
        assert.ok(report.includes('npm run dev') && report.includes("Error: '''x") && report.includes('1'));
        assert.ok(serverPrompt(spec).includes('.patchway/sunucu-hatasi.md'));
        assert.ok(!serverPrompt(spec).includes('\n'));
    });
});
