import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, copyFile, mkdir, rename, rm } from 'node:fs/promises';
import { IncomingMessage } from 'node:http';
import { get } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { injectable } from '@theia/core/shared/inversify';
import { UpdateDownload, Updater } from '../common/protocol.js';
import { checksumFor, LATEST_URL, parseRelease, Release, UpdateMethod, updateMethod } from '../common/update.js';
import { tr } from '../common/i18n.js';

/** İndirmenin yönlenebileceği sunucular. */
const HOSTS = /^(api\.github\.com|github\.com|[a-z0-9-]+\.githubusercontent\.com)$/;
const WAIT = 20000;

@injectable()
export class UpdateService implements Updater {

    protected release: Release | undefined;
    protected download: UpdateDownload = { state: 'idle', received: 0, total: 0 };
    protected file: string | undefined;

    async method(): Promise<UpdateMethod> {
        return updateMethod(process.platform, await this.packaged(), process.env.APPIMAGE, process.arch);
    }

    async packaged(): Promise<boolean> {
        return process.env.PATCHWAY_PACKAGED === '1';
    }

    async check(): Promise<Release | undefined> {
        const response = await this.open(LATEST_URL);
        let text = '';
        response.setEncoding('utf8');
        for await (const part of response) {
            text += part;
        }
        this.release = parseRelease(JSON.parse(text), await this.method());
        return this.release;
    }

    /** İndirmeyi başlatır; ilerleme `progress` ile okunur. */
    async start(): Promise<void> {
        const asset = this.release?.asset;
        if (!asset) {
            throw new Error(tr('Bu sürüm uygulama içinden indirilemiyor.'));
        }
        if (this.download.state === 'loading') {
            return;
        }
        this.download = { state: 'loading', received: 0, total: asset.size };
        this.file = undefined;
        this.fetch(asset).catch(error => {
            this.download = { ...this.download, state: 'failed', error: error instanceof Error ? error.message : String(error) };
        });
    }

    protected async fetch(asset: NonNullable<Release['asset']>): Promise<void> {
        let sums = '';
        for await (const part of await this.open(asset.checksums)) {
            sums += part;
        }
        const expected = checksumFor(sums, asset.name);
        if (!expected) {
            throw new Error(tr('Sürümün özet dosyasında bu paket yok.'));
        }
        const folder = join(tmpdir(), 'patchway-guncelleme');
        await mkdir(folder, { recursive: true });
        const part = join(folder, `${asset.name}.part`);
        const hash = createHash('sha256');
        const response = await this.open(asset.url);
        response.on('data', (data: Buffer) => {
            hash.update(data);
            this.download = { ...this.download, received: this.download.received + data.length };
        });
        await pipeline(response, createWriteStream(part));
        if (hash.digest('hex') !== expected) {
            await rm(part, { force: true });
            throw new Error(tr('İndirilen dosyanın özeti tutmuyor; dosya silindi.'));
        }
        const file = join(folder, asset.name);
        await rm(file, { force: true });
        await rename(part, file);
        this.file = file;
        this.download = { ...this.download, state: 'ready' };
    }

    async progress(): Promise<UpdateDownload> {
        return this.download;
    }

    /** Kurulumu başlatır; çağıran ardından pencereyi kapatır. */
    async install(): Promise<void> {
        const file = this.file;
        const method = await this.method();
        if (!file || this.download.state !== 'ready' || method === 'page') {
            throw new Error(tr('Kurulacak indirilmiş bir güncelleme yok.'));
        }
        if (method === 'installer') {
            // Kurucu sessiz çalışır, eski kurulumun yerine kurar ve uygulamayı yeniden açar.
            spawn(file, ['--updated', '--force-run', '/S'], { detached: true, stdio: 'ignore' }).unref();
            return;
        }
        const target = process.env.APPIMAGE!;
        const next = `${target}.yeni`;
        await copyFile(file, next);
        await chmod(next, 0o755);
        await rename(next, target);
        // Eski süreç kapanınca yenisi açılır.
        spawn('sh', ['-c', 'sleep 3; exec "$0"', target], { detached: true, stdio: 'ignore' }).unref();
    }

    /** Yalnızca GitHub'a, yönlendirmeler de denetlenerek bağlanır. Adres dışında bilgi gönderilmez. */
    protected async open(address: string, redirects = 5): Promise<IncomingMessage> {
        const url = new URL(address);
        if (url.protocol !== 'https:' || !HOSTS.test(url.hostname)) {
            throw new Error(tr('Beklenmeyen indirme adresi: {0}', url.host));
        }
        // Bozuk IPv6 yolu olan ağlarda varsayılan bağlantı çok bekletir; önce IPv4 denenir.
        const response = await this.request(url, 4).catch(() => this.request(url, 0));
        const { statusCode = 0, headers } = response;
        if (statusCode >= 300 && statusCode < 400 && headers.location && redirects > 0) {
            response.resume();
            return this.open(new URL(headers.location, url).toString(), redirects - 1);
        }
        if (statusCode !== 200) {
            response.resume();
            throw new Error(tr('GitHub yanıtı: {0}', statusCode));
        }
        return response;
    }

    protected request(url: URL, family: 0 | 4): Promise<IncomingMessage> {
        return new Promise((done, fail) => {
            const request = get(url, { family, headers: { 'User-Agent': 'Patchway', Accept: url.hostname === 'api.github.com' ? 'application/vnd.github+json' : '*/*' } }, done);
            request.setTimeout(WAIT, () => request.destroy(new Error(tr('Bağlantı zaman aşımına uğradı.'))));
            request.on('error', fail);
        });
    }
}
