import { Message } from '@theia/core/lib/browser/widgets';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { localUrl } from '../common/preview.js';
import { changedRegions, MAX_PAGES, Pixels, Region, Shot, ShotConfig, ShotRecord } from '../common/shots.js';
import { locale, tr } from '../common/i18n.js';
import { ask } from './dialogs.js';
import { SendToAgent } from './send-to-agent.js';
import { Sheet } from './sheet.js';
import { ShotService } from './shot-service.js';
import { TasksService } from './tasks-service.js';

type Mode = 'slide' | 'side' | 'mark';
const MODES: [Mode, string][] = [['slide', tr('Kaydır')], ['side', tr('Yan yana')], ['mark', tr('Farkı işaretle')]];

interface Loaded { before: string; after: string; regions: Region[]; width: number; height: number }

async function pixels(url: string): Promise<Pixels> {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    // Zemini olmayan sayfa saydam yakalanır; tarayıcı onu beyaz gösterir.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Bir görevin sayfada neyi değiştirdiği ve hangi sayfaların görüntüleneceği. */
@injectable()
export class ShotsView extends Sheet {

    static readonly ID = 'patchway-shots';

    @inject(ShotService) protected readonly shots: ShotService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(SendToAgent) protected readonly agent: SendToAgent;
    @inject(MessageService) protected readonly messages: MessageService;

    protected key: string | undefined;
    protected record: ShotRecord | undefined;
    protected index = 0;
    protected mode: Mode = 'slide';
    protected at = 50;
    protected loaded: Loaded | undefined;
    protected setup: ShotConfig | undefined;
    protected draft = '';

    @postConstruct()
    protected init(): void {
        this.setUp(ShotsView.ID, tr('Görsel fark'));
        this.toDispose.push(this.shots.onDidChange(() => this.isAttached && this.key && !this.setup && this.reveal(this.key)));
    }

    /** @param key görevin klasör adı; verilmezse sayfa ayarı açılır */
    async reveal(key?: string): Promise<void> {
        this.present();
        this.key = key;
        this.record = key ? await this.shots.record(key) : undefined;
        this.setup = key || !this.tasks.root ? undefined : await this.shots.config();
        this.index = Math.min(this.index, Math.max(0, (this.record?.shots.length ?? 1) - 1));
        await this.showShot(this.index);
    }

    protected forget(): void {
        if (this.loaded) {
            URL.revokeObjectURL(this.loaded.before);
            URL.revokeObjectURL(this.loaded.after);
            this.loaded = undefined;
        }
    }

    protected override onBeforeDetach(message: Message): void {
        this.forget();
        super.onBeforeDetach(message);
    }

    protected async showShot(index: number): Promise<void> {
        this.index = index;
        this.forget();
        this.update();
        const shot = this.record?.shots[index];
        if (this.key && shot?.before && shot.after) {
            try {
                const before = await this.shots.image(this.key, shot.before);
                const after = await this.shots.image(this.key, shot.after);
                const [a, b] = [await pixels(before), await pixels(after)];
                this.loaded = { before, after, regions: changedRegions(a, b), width: b.width, height: b.height };
            } catch (error) {
                this.messages.error(tr('Görüntü açılamadı: {0}', String(error)));
            }
            this.update();
        }
    }

    protected async openSetup(): Promise<void> {
        this.setup = await this.shots.config();
        this.update();
    }

    protected async change(config: ShotConfig): Promise<void> {
        this.setup = config;
        this.update();
        try {
            await this.shots.saveConfig(config);
        } catch (error) {
            this.messages.error(tr('Sayfa ayarı kaydedilemedi: {0}', String(error)));
        }
    }

    protected addPage(): void {
        const url = localUrl(this.draft);
        if (!url) {
            this.messages.warn(tr('Yalnızca bu bilgisayardaki adresler açılır, ör. localhost:5173'));
        } else if (this.setup && !this.setup.pages.some(page => page.url === url)) {
            this.draft = '';
            this.change({ ...this.setup, pages: [...this.setup.pages, { url, on: true }] });
        }
    }

    protected async note(shot: Shot): Promise<void> {
        const text = await ask({
            tone: 'info', icon: 'comment', title: tr('Bu görünüm için ajana not'), placeholder: tr('ör. toplam satırı eskisi gibi kalsın'),
            ok: tr('Ajana gönder'), okIcon: 'sparkle', validate: value => !!value.trim(),
        });
        if (text) {
            this.close();
            await this.agent.text(tr('{0} sayfası için: {1}', shot.url, text.trim()) + ' ');
        }
    }

    protected render(): React.ReactNode {
        if (this.setup) {
            return this.renderSetup(this.setup);
        }
        const record = this.record;
        const shot = record?.shots[this.index];
        const ready = !!(shot?.before && shot.after);
        const actions = <React.Fragment>
            {ready && <span className="pw-segment">{MODES.map(([id, name]) =>
                <button key={id} aria-pressed={this.mode === id} onClick={() => { this.mode = id; this.update(); }}>{name}</button>)}</span>}
            <button className="pw-icon-button" title={tr('Hangi sayfalar')} aria-label={tr('Hangi sayfalar')} disabled={!this.tasks.root} onClick={() => this.openSetup()}>
                <span className="codicon codicon-settings-gear" aria-hidden="true" />
            </button>
        </React.Fragment>;
        const note = record ? `${record.title} · ${new Date(record.takenAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}` : '';
        return this.frame(tr('Görsel fark'), note, actions, <div className="pw-shots">
            {!record ? <div className="pw-shots-empty">
                <span className="codicon codicon-device-camera" aria-hidden="true" />
                <b>{tr('Bu görev için görüntü yok')}</b>
                <p>{tr('Geliştirme sunucusu çalışırken verilen görevlerde burada önce ve sonra görünür.')}</p>
            </div> : <React.Fragment>
                <nav aria-label={tr('Sayfalar')}>{record.shots.map((item, i) => <button key={i} aria-pressed={i === this.index} onClick={() => this.showShot(i)}>
                    {item.url.replace(/^https?:\/\//, '')}{item.size === 'phone' ? ` · ${tr('Telefon')}` : ''}
                </button>)}</nav>
                {!ready ? <p className="pw-note">{!shot?.before ? tr('Görev başında bu sayfa açılamadı.') : tr('Sonraki görüntü henüz yok; görev bitince alınır.')}</p>
                    : !this.loaded ? <p className="pw-note">{tr('Yükleniyor…')}</p> : this.renderCompare(this.loaded)}
                {ready && <footer>
                    <span>{this.loaded && (this.loaded.regions.length ? tr('{0} bölge değişti', this.loaded.regions.length) : tr('Görünür bir fark yok'))}</span>
                    <button className="theia-button secondary" onClick={() => this.note(shot!)}>{tr('Bu görünüm için ajana not yaz')}</button>
                </footer>}
            </React.Fragment>}
        </div>);
    }

    protected renderCompare(loaded: Loaded): React.ReactNode {
        const label = (text: string, side: 'left' | 'right') => <em data-side={side}>{text}</em>;
        if (this.mode === 'side') {
            return <div className="pw-shots-side">
                <figure><img src={loaded.before} alt={tr('Önce')} />{label(tr('Önce'), 'left')}</figure>
                <figure><img src={loaded.after} alt={tr('Sonra')} />{label(tr('Sonra'), 'left')}</figure>
            </div>;
        }
        const percent = (value: number, of: number) => `${value / of * 100}%`;
        return <div className="pw-shots-stage" style={{ aspectRatio: `${loaded.width} / ${loaded.height}` }}>
            <img src={loaded.after} alt={tr('Sonra')} />
            {this.mode === 'slide' ? <React.Fragment>
                <img src={loaded.before} alt={tr('Önce')} style={{ clipPath: `inset(0 ${100 - this.at}% 0 0)` }} />
                <i style={{ left: `${this.at}%` }} aria-hidden="true" />
                {label(tr('Önce'), 'left')}{label(tr('Sonra'), 'right')}
                <input type="range" min={0} max={100} value={this.at} aria-label={tr('Önce ve sonra arasında kaydır')}
                    onChange={event => { this.at = Number(event.target.value); this.update(); }} />
            </React.Fragment> : loaded.regions.map((region, i) => <mark key={i} style={{
                left: percent(region.x, loaded.width), top: percent(region.y, loaded.height),
                width: percent(region.width, loaded.width), height: percent(region.height, loaded.height),
            }} />)}
        </div>;
    }

    protected renderSetup(setup: ShotConfig): React.ReactNode {
        const done = <button className="pw-go-button" onClick={() => this.key ? this.reveal(this.key) : this.close()}>{tr('Tamam')}</button>;
        return this.frame(tr('Hangi sayfaların görüntüsü alınsın?'), tr('Bu projeye aittir; görev başında ve sonunda alınır, dışarı gönderilmez.'), done,
            <div className="pw-guard">
                {setup.pages.length > 0 && <ul>{setup.pages.map(page => <li key={page.url}>
                    <div><b>{page.url}</b></div>
                    <button className="pw-switch" role="switch" aria-checked={page.on} aria-label={page.url}
                        onClick={() => this.change({ ...setup, pages: setup.pages.map(other => other === page ? { ...page, on: !page.on } : other) })} />
                    <button className="pw-icon-button" title={tr('Sayfayı sil')} aria-label={tr('Sayfayı sil')}
                        onClick={() => this.change({ ...setup, pages: setup.pages.filter(other => other !== page) })}>
                        <span className="codicon codicon-trash" aria-hidden="true" />
                    </button>
                </li>)}</ul>}
                <form onSubmit={event => { event.preventDefault(); this.addPage(); }}>
                    <input aria-label={tr('Adres')} spellCheck={false} placeholder="localhost:5173" value={this.draft}
                        disabled={setup.pages.length >= MAX_PAGES} onChange={event => { this.draft = event.target.value; this.update(); }} />
                    <button type="submit" className="pw-go-button" disabled={!this.draft.trim()}>{tr('Sayfa ekle')}</button>
                </form>
                <label className="pw-shots-phone">
                    <button className="pw-switch" role="switch" aria-checked={setup.phone} aria-label={tr('Telefon boyutunda da al')}
                        onClick={() => this.change({ ...setup, phone: !setup.phone })} />{tr('Telefon boyutunda da al')}
                </label>
            </div>);
    }
}
