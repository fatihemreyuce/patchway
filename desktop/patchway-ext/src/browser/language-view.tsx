import * as React from '@theia/core/shared/react';
import { FLAGS } from '../common/flags.js';
import { available, Language, language as current, translate, tr } from '../common/i18n.js';

type Screen = 'main' | 'menu' | 'dialog' | 'welcome';
const SCREENS: [Screen, string][] = [['main', tr('Ana ekran')], ['menu', tr('Menü')], ['dialog', tr('Pencere')], ['welcome', tr('Karşılama')]];

function Flag({ id }: { id: string }): React.ReactElement {
    return <span className="pw-flag" dangerouslySetInnerHTML={{ __html: FLAGS[id] ?? '' }} />;
}

/** Seçilen dilde küçük bir Patchway. */
function Sample({ id, screen }: { id: string; screen: Screen }): React.ReactElement {
    const t = (key: string, ...args: unknown[]) => translate(id, key, ...args);
    if (screen === 'welcome') {
        return <div className="pw-sample-welcome"><span className="pw-tour-logo" /><b>{t('Ajan yazar, sen karar verirsin')}</b>
            <p><span className="pw-sample-primary">{t('Klasör aç')}</span><span>{t('Yeni proje')}</span></p></div>;
    }
    const item = (icon: string, text: string, i: number) => <p key={icon} data-on={i === 0 || undefined}>
        <i className={`codicon codicon-${icon}`} />{text}</p>;
    return <React.Fragment>
        <div className="pw-sample-side"><b>{t('Değişiklikler')}</b>
            <div><b>{t('Kırılan testi düzelt')}</b><em>{t('İnceleme bekliyor')}</em>
                <p><span className="pw-sample-primary">{t('Tut')}</span><span>{t('Geri al')}</span></p></div>
        </div>
        <pre className="pw-sample-code">{'export function toplam(urunler) {\n  return urunler.reduce(\n    (t, u) => t + u.fiyat, 0\n  );\n}'}</pre>
        <div className="pw-sample-dock">
            <span><i className="codicon codicon-files" />{t('Dosyalar')}</span>
            <span><i className="codicon codicon-diff" />{t('Değişiklikler')}</span>
            <span><i className="codicon codicon-sparkle" />{t('Ajan')}</span>
        </div>
        {screen === 'menu' && <React.Fragment>
            <div className="pw-sample-menu">{[['file', t('Dosya')], ['edit', t('Düzen')], ['eye', t('Görünüm')], ['play', t('Çalıştır')]].map(([icon, text], i) => item(icon, text, i))}</div>
            <div className="pw-sample-menu pw-sample-sub">{[['new-file', t('Yeni dosya…')], ['folder-opened', t('Klasör aç…')], ['save', t('Kaydet')], ['settings-gear', t('Ayarlar')]].map(([icon, text], i) => item(icon, text, i))}</div>
        </React.Fragment>}
        {screen === 'dialog' && <div className="pw-sample-veil"><div><b>{t('Görevi başlat')}</b><span>{t('Ne yaptıracağını yaz; boş da bırakabilirsin.')}</span>
            <p><span>{t('Vazgeç')}</span><span className="pw-sample-primary">{t('Başlat')}</span></p></div></div>}
        {screen === 'main' && <div className="pw-sample-toast"><i className="codicon codicon-pass" />{t('{0}: {1} dosya değişti.', t('Ajan bitirdi'), 3)}<span className="pw-sample-primary">{t('İncele')}</span></div>}
    </React.Fragment>;
}

/** Arayüz dili listesi ve canlı önizleme. @param apply seçilen dile geçer */
export function LanguagePicker({ apply }: { apply: (language: Language) => Promise<string | undefined> }): React.ReactElement {
    const [warning, setWarning] = React.useState<string>();
    const [query, setQuery] = React.useState('');
    const [chosen, setChosen] = React.useState(current());
    const [hover, setHover] = React.useState<string>();
    const [screen, setScreen] = React.useState<Screen>('main');
    const languages = available();
    const lower = (text: string) => text.toLocaleLowerCase('tr');
    const found = languages.filter(item => lower(`${item.name} ${tr(item.label)}`).includes(lower(query.trim())));
    const shown = languages.find(item => item.id === (hover ?? chosen))!;
    const target = languages.find(item => item.id === chosen)!;
    return <div className="pw-lang">
        <div className="pw-lang-list">
            <input type="search" className="theia-input" placeholder={tr('Dil ara')} aria-label={tr('Dil ara')} value={query} onChange={event => setQuery(event.target.value)} />
            <div role="radiogroup" aria-label={tr('Arayüz dili')}>
                {found.map(item => <button key={item.id} role="radio" aria-checked={item.id === chosen} data-language={item.id} lang={item.id}
                    onClick={() => { setChosen(item.id); setWarning(undefined); }} onMouseEnter={() => setHover(item.id)} onMouseLeave={() => setHover(undefined)}
                    onFocus={() => setHover(item.id)} onBlur={() => setHover(undefined)}>
                    <Flag id={item.id} />
                    <span><b>{item.name}</b><small lang={current()}>{tr(item.label)}</small></span>
                    <i className="codicon codicon-pass-filled" aria-hidden="true" />
                </button>)}
                {!found.length && <p className="pw-none">{tr('Eşleşen dil yok.')}</p>}
            </div>
        </div>
        <div className="pw-lang-view">
            <div className="pw-lang-hero">
                <Flag id={shown.id} />
                <div><b lang={shown.id}>{shown.name}</b>
                    <small>{tr(shown.label)} · {shown.id === current() ? tr('şu an kullanılan') : shown.id === chosen ? tr('seçildi') : tr('önizleniyor')}</small></div>
            </div>
            <div className="pw-lang-screens" role="group" aria-label={tr('Önizlenen ekran')}>
                {SCREENS.map(([id, label]) => <button key={id} aria-pressed={screen === id} onClick={() => setScreen(id)}>{label}</button>)}
            </div>
            <div className="pw-sample" lang={shown.id} key={shown.id + screen} aria-hidden="true"><Sample id={shown.id} screen={screen} /></div>
            <div className="pw-lang-apply">
                {warning ? <p className="pw-lang-warning" role="alert">{warning}</p>
                    : <p lang={target.id}>{chosen === current() ? '' : translate(chosen, 'Dil değişikliği için Patchway yeniden yüklenir.')}</p>}
                <button className="pw-lang-go" disabled={chosen === current()} lang={target.id} onClick={() => apply(target).then(setWarning)}>
                    <span className="codicon codicon-check" aria-hidden="true" />{translate(chosen, 'Uygula')}
                </button>
            </div>
        </div>
    </div>;
}
