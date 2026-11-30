import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { ApplicationServer } from '@theia/core/lib/common/application-protocol';
import { Emitter } from '@theia/core/lib/common/event';
import { inject, injectable } from '@theia/core/shared/inversify';
import { UpdateDownload, Updater } from '../common/protocol.js';
import { newer, Release, UpdateMethod } from '../common/update.js';
import { SettingsStore } from './settings-store.js';

const SKIPPED = 'patchway.update.skipped';
const EVERY = 6 * 60 * 60 * 1000;

/** Güncellemenin arayüzdeki durumu. */
@injectable()
export class UpdateModel implements FrontendApplicationContribution {

    @inject(Updater) protected readonly updater: Updater;
    @inject(ApplicationServer) protected readonly application: ApplicationServer;
    @inject(SettingsStore) protected readonly settings: SettingsStore;

    current = '';
    method: UpdateMethod = 'page';
    /** Kurulu olandan yeni sürüm. */
    release: Release | undefined;
    download: UpdateDownload = { state: 'idle', received: 0, total: 0 };
    checking = false;
    /** Son denetim güncel olduğunu gösterdi. */
    latest = false;
    error: string | undefined;
    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;

    onStart(): void {
        // Geliştirme sürümü kendiliğinden sormaz.
        window.setTimeout(() => this.auto(), 15000);
        window.setInterval(() => this.auto(), EVERY);
    }

    protected async auto(): Promise<void> {
        if (this.settings.value.checkUpdates && await this.updater.packaged()) {
            await this.check();
        }
    }

    /** Başlıktaki düğmede gösterilecek sürüm; atlanan sürüm gösterilmez. */
    get offered(): string | undefined {
        return this.release && this.release.version !== window.localStorage.getItem(SKIPPED) ? this.release.version : undefined;
    }

    skip(): void {
        if (this.release) {
            window.localStorage.setItem(SKIPPED, this.release.version);
            this.changed.fire();
        }
    }

    async check(manual = false): Promise<void> {
        if (this.checking || this.download.state === 'loading' || this.download.state === 'ready') {
            return;
        }
        this.checking = true;
        this.error = undefined;
        this.changed.fire();
        try {
            this.current = (await this.application.getApplicationInfo())?.version ?? '';
            this.method = await this.updater.method();
            const release = await this.updater.check();
            this.release = release && newer(release.version, this.current) ? release : undefined;
            this.latest = !this.release;
            if (manual) {
                window.localStorage.removeItem(SKIPPED);
            }
        } catch (error) {
            // Kendiliğinden denetimde ağ hatası kullanıcıyı rahatsız etmez.
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.checking = false;
            this.changed.fire();
        }
    }

    async start(): Promise<void> {
        await this.updater.start();
        await this.follow();
    }

    protected async follow(): Promise<void> {
        this.download = await this.updater.progress();
        this.changed.fire();
        if (this.download.state === 'loading') {
            window.setTimeout(() => this.follow().catch(error => console.error('İndirme durumu okunamadı', error)), 500);
        }
    }

    install(): Promise<void> {
        return this.updater.install();
    }
}
