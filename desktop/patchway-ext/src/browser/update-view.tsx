import { Saveable } from '@theia/core/lib/browser';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { EditorManager } from '@theia/editor/lib/browser';
import { RELEASES_PAGE } from '../common/update.js';
import { tr } from '../common/i18n.js';
import { confirm } from './dialogs.js';
import { SettingsStore } from './settings-store.js';
import { Sheet } from './sheet.js';
import { UpdateModel } from './update-model.js';

const megabytes = (bytes: number) => Math.round(bytes / 1024 / 1024);

/** Yeni sürümün ayrıntıları, indirme ve kurulum. */
@injectable()
export class UpdateView extends Sheet {

    static readonly ID = 'patchway-update';

    @inject(UpdateModel) protected readonly model: UpdateModel;
    @inject(SettingsStore) protected readonly settings: SettingsStore;
    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(MessageService) protected readonly messages: MessageService;

    @postConstruct()
    protected init(): void {
        this.setUp(UpdateView.ID, tr('Güncelleme'));
        this.toDispose.push(this.model.onDidChange(() => this.update()));
        this.toDispose.push(this.settings.onDidChange(() => this.update()));
    }

    reveal(check = false): void {
        this.present();
        if (check || !this.model.release) {
            this.model.check(true);
        }
    }

    protected async act(run: () => Promise<unknown>): Promise<void> {
        try {
            await run();
        } catch (error) {
            this.messages.error(tr('Güncelleme yapılamadı: {0}', error instanceof Error ? error.message : String(error)));
        }
    }

    protected async install(): Promise<void> {
        if (this.editors.all.some(widget => Saveable.isDirty(widget))) {
            this.messages.warn(tr('Önce kaydedilmemiş dosyaları kaydet.'));
            return;
        }
        const ok = await confirm({
            tone: 'info', icon: 'debug-restart', title: tr('Kurulup yeniden başlatılsın mı?'),
            lead: tr('Patchway kapanır; çalışan ajanlar, terminaller ve sunucular durur.'), ok: tr('Şimdi kur'), cancel: tr('Sonra'),
        });
        if (ok) {
            await this.act(async () => {
                await this.model.install();
                window.close();
            });
        }
    }

    protected renderBody(): React.ReactNode {
        const { release, download, method, checking, error, latest } = this.model;
        if (checking) {
            return <p className="pw-update-line" role="status">{tr('Denetleniyor…')}</p>;
        }
        if (!release) {
            return <React.Fragment>
                <p className="pw-update-line" role="status">{error ? tr('Denetlenemedi: {0}', error) : latest ? tr('En güncel sürümü kullanıyorsun.') : ''}</p>
                <footer>
                    <span />
                    {error && <a className="theia-button secondary" href={RELEASES_PAGE} target="_blank" rel="noreferrer">{tr('İndirme sayfasını aç')}</a>}
                    <button className="pw-go-button" onClick={() => this.model.check(true)}>{tr('Yeniden denetle')}</button>
                </footer>
            </React.Fragment>;
        }
        const inside = method !== 'page' && !!release.asset;
        const percent = download.total ? Math.min(100, Math.round(download.received / download.total * 100)) : 0;
        return <React.Fragment>
            {!!release.notes.length && <ul>{release.notes.map((note, i) => <li key={i}>{note}</li>)}</ul>}
            {!inside && <p className="pw-update-line">{tr('Bu paket uygulama içinden güncellenemiyor. İndirme tarayıcıda açılır; kurulumu sen yaparsın.')}</p>}
            {download.state === 'loading' && <React.Fragment>
                <div className="pw-update-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={tr('İndiriliyor')}><div style={{ width: `${percent}%` }} /></div>
                <p className="pw-update-line">{tr('İndiriliyor: {0} / {1} MB. Çalışmaya devam edebilirsin.', megabytes(download.received), megabytes(download.total))}</p>
            </React.Fragment>}
            {download.state === 'ready' && <p className="pw-update-line" role="status">{tr('İndirildi ve özeti doğrulandı.')}</p>}
            {download.state === 'failed' && <p className="pw-update-line" role="alert" data-tone="bad">{tr('İndirilemedi: {0}', download.error)}</p>}
            <footer>
                <button className="pw-quiet-button" onClick={() => { this.model.skip(); this.close(); }}>{tr('Bu sürümü atla')}</button>
                <span />
                <button className="theia-button secondary" onClick={() => this.close()}>{tr('Sonra')}</button>
                {!inside || download.state === 'failed'
                    ? <a className={inside ? 'theia-button secondary' : 'pw-go-button'} href={RELEASES_PAGE} target="_blank" rel="noreferrer">{tr('İndirme sayfasını aç')}</a>
                    : undefined}
                {inside && (download.state === 'ready'
                    ? <button className="pw-go-button" onClick={() => this.install()}>{tr('Kur ve yeniden başlat')}</button>
                    : <button className="pw-go-button" disabled={download.state === 'loading'} onClick={() => this.act(() => this.model.start())}>{tr('İndir')}</button>)}
            </footer>
        </React.Fragment>;
    }

    protected render(): React.ReactNode {
        const { release, current } = this.model;
        const title = release ? tr('Patchway {0} hazır', release.version) : tr('Güncelleme');
        const note = current ? tr('Sende {0} var.', current) : '';
        const auto = this.settings.value.checkUpdates;
        return this.frame(title, note, undefined, <div className="pw-update">
            {this.renderBody()}
            <label>
                <button type="button" className="pw-switch" role="switch" aria-checked={auto} aria-label={tr('Açılışta güncellemeleri denetle')}
                    onClick={() => this.settings.set({ checkUpdates: !auto })} />
                <span>{tr('Açılışta güncellemeleri denetle')}<small>{tr('Yalnızca GitHub’a sürüm sorulur; proje bilgisi gönderilmez.')}</small></span>
            </label>
        </div>);
    }
}
