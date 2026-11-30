import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { UpdateService } from './update-service.js';

const base = 'https://github.com/fatihemreyuce/patchway/releases/download/v9.0.0/';
const NAME = 'Patchway-Setup-windows-x64.exe';

/** Ağ yerine bellekten yanıt verir. */
class Offline extends UpdateService {
    pages = new Map<string, { status?: number; location?: string; body?: string }>();
    asked: string[] = [];

    override async method() {
        return 'installer' as const;
    }

    protected override async request(url: URL): Promise<IncomingMessage> {
        this.asked.push(url.toString());
        const page = this.pages.get(url.toString()) ?? { status: 404 };
        const stream = Readable.from([Buffer.from(page.body ?? '')]) as unknown as IncomingMessage;
        stream.statusCode = page.status ?? 200;
        stream.headers = page.location ? { location: page.location } : {};
        return stream;
    }
}

function service(content: string, sum = createHash('sha256').update('paket').digest('hex')) {
    const offline = new Offline();
    offline.pages.set('https://api.github.com/repos/fatihemreyuce/patchway/releases/latest', {
        body: JSON.stringify({ tag_name: 'v9.0.0', body: '## Changes\n- yeni', assets: [NAME, 'SHA256SUMS.txt'].map(name => ({ name, browser_download_url: base + name, size: content.length })) }),
    });
    offline.pages.set(base + 'SHA256SUMS.txt', { body: `${sum}  ${NAME}\n` });
    offline.pages.set(base + NAME, { status: 302, location: 'https://objects.githubusercontent.com/x' });
    offline.pages.set('https://objects.githubusercontent.com/x', { body: content });
    return offline;
}

async function finished(updater: UpdateService) {
    for (let i = 0; i < 100; i++) {
        const progress = await updater.progress();
        if (progress.state !== 'loading') {
            return progress;
        }
        await new Promise(done => setTimeout(done, 20));
    }
    assert.fail('indirme bitmedi');
}

describe('UpdateService', () => {
    const file = join(tmpdir(), 'patchway-guncelleme', NAME);

    it('son sürümü okur, yönlendirmeyi izleyip özeti tutan dosyayı kaydeder', async () => {
        const updater = service('paket');
        assert.deepEqual((await updater.check())?.notes, ['yeni']);
        await updater.start();
        assert.deepEqual(await finished(updater), { state: 'ready', received: 5, total: 5 });
        assert.equal(readFileSync(file, 'utf8'), 'paket');
    });

    it('özeti tutmayan dosyayı siler ve kurmaz', async () => {
        const updater = service('değişmiş');
        await updater.check();
        await updater.start();
        assert.equal((await finished(updater)).state, 'failed');
        assert.ok(!existsSync(`${file}.part`));
        await assert.rejects(updater.install());
    });

    it('GitHub dışına yönlendiren adrese bağlanmaz', async () => {
        const updater = service('paket');
        updater.pages.set(base + NAME, { status: 302, location: 'https://baska.example/x' });
        await updater.check();
        await updater.start();
        assert.equal((await finished(updater)).state, 'failed');
        assert.ok(!updater.asked.some(url => url.includes('baska.example')));
    });

    it('denetlenmeden indirme başlatılamaz', async () => {
        await assert.rejects(new Offline().start());
    });
});
