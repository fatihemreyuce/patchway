import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ServerService } from './server-service.js';
import { SUPERVISOR } from './supervisor.js';

const folder = () => {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'patchway-sunucu-')));
    writeFileSync(join(root, 'sunucu.mjs'), "import { createServer } from 'node:http';\nconst s = createServer((q, r) => r.end('ok'));\ns.listen(0, () => console.log(`\\x1b[32mhazır\\x1b[0m http://localhost:${s.address().port}/`));\n");
    writeFileSync(join(root, 'bozuk.mjs'), "console.log('başlıyor');\nconsole.error('Error: olmadı');\nprocess.exit(3);\n");
    return root;
};

async function until(check: () => Promise<boolean>): Promise<void> {
    for (let i = 0; i < 100; i++) {
        if (await check()) {
            return;
        }
        await new Promise(done => setTimeout(done, 100));
    }
    assert.fail('beklenen durum oluşmadı');
}

/** Kapı boşsa yeniden dinlenebilir. */
const free = (port: number) => new Promise<boolean>(done => {
    const probe = createServer().once('error', () => done(false));
    probe.listen(port, () => probe.close(() => done(true)));
});

describe('ServerService', () => {
    it('komutu başlatır, adresini bulur ve durdurunca süreci kapatır', async () => {
        const service = new ServerService();
        await service.start(folder(), 'web', 'node sunucu.mjs');
        await until(async () => !!(await service.states())[0].url);
        const [state] = await service.states();
        assert.equal(state.status, 'on');
        const port = Number(new URL(state.url!).port);
        assert.equal(await (await fetch(state.url!)).text(), 'ok');
        assert.ok((await service.log('web'))[0].text.startsWith('hazır'));
        await service.stop('web');
        assert.equal((await service.states())[0].status, 'off');
        await until(() => free(port));
        service.dispose();
    });

    it('hata ile biten komutu işaretler ve çıktısını saklar', async () => {
        const service = new ServerService();
        await service.start(folder(), 'x', 'node bozuk.mjs');
        await until(async () => (await service.states())[0].status !== 'on');
        const [state] = await service.states();
        assert.equal(state.status, 'err');
        assert.equal(state.exitCode, 3);
        assert.equal(state.problem, 'Error: olmadı');
        assert.deepEqual((await service.log('x')).map(line => [line.text, !!line.error]), [['başlıyor', false], ['Error: olmadı', true]]);
        service.dispose();
    });

    it('kapatılırken çalışan her şeyi durdurur', async () => {
        const service = new ServerService();
        await service.start(folder(), 'web', 'node sunucu.mjs');
        await until(async () => !!(await service.states())[0].url);
        const port = Number(new URL((await service.states())[0].url!).port);
        service.dispose();
        await until(() => free(port));
    });
});

describe('gözetçi', () => {
    it('onu başlatan süreç zorla öldürülünce komutu da durdurur', async () => {
        const root = folder();
        // Ayrı bir süreç gözetçiyi başlatır ve hemen öldürülür.
        const host = spawn(process.execPath, ['--input-type=module', '-e', `import { spawn } from 'node:child_process';
            const child = spawn(process.execPath, ['-e', ${JSON.stringify(SUPERVISOR)}, 'node sunucu.mjs'], { cwd: ${JSON.stringify(root)}, detached: true, windowsHide: true });
            child.stdout.pipe(process.stdout);`], { stdio: ['ignore', 'pipe', 'inherit'] });
        const port = await new Promise<number>(done => host.stdout.on('data', data => {
            const found = /localhost:(\d+)/.exec(String(data));
            if (found) {
                done(Number(found[1]));
            }
        }));
        assert.equal(await free(port), false);
        host.kill('SIGKILL');
        await until(() => free(port));
    });
});
