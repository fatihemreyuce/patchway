import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { TOUR_KEY } from '../common/tour.js';
import { tr } from '../common/i18n.js';
import { Sheet } from './sheet.js';

/** Bu ekranın anlattığı sürüm; yeni yenilik listesiyle birlikte değiştirilir. */
export const NEWS_VERSION = '0.2.0';
const SEEN = 'patchway.news.seen';

interface Item { icon: string; title: string; short: string; text: string; action: string; command: string; demo: () => React.ReactNode }

const rows = (items: [string, string, string?][]) => <div className="pw-news-demo">
    {items.map(([title, detail, tone]) => <p key={title}><b>{title}</b><em data-tone={tone}>{detail}</em></p>)}
</div>;

const items = (): Item[] => [
    {
        icon: 'symbol-color', title: tr('Yeni temalar'), short: tr('Kâğıt, Ebru, Çini ve dahası'), command: 'patchway.themes.open', action: tr('Temaları dene'),
        text: tr('Her biri ayrı bir malzeme: zemin dokusu, köşeler ve başlık yazısı da değişir. Vurgu rengi ve doku yoğunluğu senin.'),
        demo: () => <div className="pw-news-themes">{['paper', 'cini', 'ebru'].map(id =>
            <span key={id} className="pw-theme-card" data-theme-card={id}><span className="pw-theme-mini"><span><i /><i /><i /></span><span><i /><i /><i /><i /></span></span></span>)}</div>,
    },
    {
        icon: 'shield', title: tr('Sır taraması'), short: tr('Anahtar commit’e girmesin'), command: 'patchway.panel.git', action: tr('Git panelini aç'),
        text: tr('Commit’ten önce değişiklikler bu bilgisayarda taranır. Anahtar ve parolalar gizlenerek gösterilir; istersen ajana düzelttirirsin.'),
        demo: () => rows([[tr('Ödeme servisi gizli anahtarı'), tr('Kesin'), 'bad'], [tr('Gizli görünen değer'), tr('Olası'), 'warn']]),
    },
    {
        icon: 'server-process', title: tr('Sunucular'), short: tr('Tek tıkla başlat'), command: 'patchway.servers.open', action: tr('Paneli aç'),
        text: tr('Projendeki betikleri bulur, durumunu ve çıktısını gösterir. Çalışan siteyi önizlemede açar, hatayı ajana gönderir.'),
        demo: () => rows([['dev', tr('Çalışıyor'), 'ok'], ['api', tr('Çalışıyor'), 'ok'], ['test:watch', tr('Hata ile durdu'), 'bad']]),
    },
    {
        icon: 'book', title: tr('İstem kütüphanesi'), short: tr('Bir kez yaz, hep kullan'), command: 'patchway.prompts.open', action: tr('Kütüphaneyi aç'),
        text: tr('Sık verdiğin görevleri boşluklarıyla kaydet. Doldur, ajan terminaline yaz ya da kuyruğa ekle.'),
        demo: () => <div className="pw-news-demo"><code><mark>src/sepet.ts</mark> {tr('için birim testleri yaz.')}</code></div>,
    },
    {
        icon: 'layout', title: tr('Yan yana görünüm'), short: tr('Ajanları birlikte izle'), command: 'patchway.layouts.open', action: tr('Düzenleri dene'),
        text: tr('Dosyaları yan yana koy veya iki ya da dört ajan terminalini aynı anda gör. Bekleyen ajan sarı çerçeveyle belli olur.'),
        demo: () => <div className="pw-news-panes">{[[tr('Çalışıyor'), ''], [tr('Seni bekliyor'), 'warn']].map(([state, tone]) => <span key={state} data-tone={tone}><i /><i /><em>{state}</em></span>)}</div>,
    },
];

/** Güncellemeden sonra bir kez açılan yenilikler. */
@injectable()
export class NewsView extends Sheet {

    static readonly ID = 'patchway-news';

    @inject(CommandRegistry) protected readonly commands: CommandRegistry;

    protected index = 0;

    @postConstruct()
    protected init(): void {
        this.setUp(NewsView.ID, tr('Yenilikler'));
    }

    reveal(): void {
        this.index = 0;
        this.present();
    }

    override close(): void {
        window.localStorage.setItem(SEEN, NEWS_VERSION);
        super.close();
    }

    protected go(command: string): void {
        this.close();
        // Dock paneli komutu yoksa Git paneli kendi komutuyla açılır.
        this.commands.executeCommand(command);
    }

    protected render(): React.ReactNode {
        const list = items();
        const item = list[this.index];
        const last = this.index === list.length - 1;
        const show = (index: number) => { this.index = index; this.update(); };
        return this.frame(tr('Yenilikler'), `Patchway ${NEWS_VERSION}`, undefined, <div className="pw-news">
            <nav aria-label={tr('Yenilikler')}>{list.map((entry, i) => <button key={entry.title} aria-current={i === this.index} onClick={() => show(i)}>
                <span className={`codicon codicon-${entry.icon}`} aria-hidden="true" />
                <span><b>{entry.title}</b><small>{entry.short}</small></span>
            </button>)}</nav>
            <section>
                <div className="pw-news-stage" aria-hidden="true">{item.demo()}</div>
                <h2>{item.title}</h2>
                <p>{item.text}</p>
                <footer>
                    <span className="pw-news-steps">{list.map((entry, i) => <button key={entry.title} aria-label={entry.title} aria-current={i === this.index} onClick={() => show(i)} />)}</span>
                    <button className="theia-button secondary" onClick={() => this.go(item.command)}>{item.action}</button>
                    <button className="pw-go-button" onClick={() => last ? this.close() : show(this.index + 1)}>{last ? tr('Başla') : tr('Sonraki')}</button>
                </footer>
            </section>
        </div>);
    }
}

const SHOW_NEWS: Command = { id: 'patchway.news.show', category: 'Patchway', label: tr('Yenilikler') };

/** Yeni kurulumda gösterilmez; daha önce Patchway kullanmış olana güncellemeden sonra bir kez açılır. */
@injectable()
export class News implements FrontendApplicationContribution, CommandContribution, MenuContribution {

    @inject(NewsView) protected readonly view: NewsView;

    protected returning = false;

    initialize(): void {
        // Tur kaydı, tur bu açılışta yazmadan önce okunur.
        this.returning = window.localStorage.getItem(TOUR_KEY) !== null;
        if (!this.returning) {
            window.localStorage.setItem(SEEN, NEWS_VERSION);
        }
    }

    onDidInitializeLayout(): void {
        if (this.returning && window.localStorage.getItem(SEEN) !== NEWS_VERSION) {
            window.setTimeout(() => this.view.reveal(), 1500);
        }
    }

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(SHOW_NEWS, { execute: () => this.view.reveal() });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(['menubar', '6_debug', '3_patchway'], { commandId: SHOW_NEWS.id });
    }
}
