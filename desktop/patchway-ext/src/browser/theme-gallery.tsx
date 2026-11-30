import * as React from '@theia/core/shared/react';
import { tr } from '../common/i18n.js';
import { PatchwaySettings } from '../common/settings.js';
import { ACCENTS, THEME_GROUPS, ThemeDef, ThemeGroup, THEMES } from '../common/themes.js';

export interface GalleryProps {
    current: ThemeDef;
    group: ThemeGroup | 'all';
    settings: PatchwaySettings;
    pick(def: ThemeDef): void;
    filter(group: ThemeGroup | 'all'): void;
    set(change: Partial<PatchwaySettings>): void;
}

const lines = (count: number) => Array.from({ length: count }, (_, i) => <i key={i} />);

/** Tema kartları; her kart temanın kendi dokusu ve renkleriyle çizilir. */
export function ThemeGallery({ current, group, settings, pick, filter, set }: GalleryProps): React.ReactElement {
    const groups: [ThemeGroup | 'all', string][] = [['all', tr('Tümü')], ...THEME_GROUPS];
    const name = (id: string) => THEMES.find(def => def.id === id)?.name ?? '';
    return <div className="pw-gallery">
        <div className="pw-gallery-groups" role="group" aria-label={tr('Tema grupları')}>
            {groups.map(([id, label]) => <button key={id} aria-pressed={group === id} onClick={() => filter(id)}>{label}</button>)}
        </div>
        <div className="pw-gallery-cards" role="radiogroup" aria-label={tr('Tema')}>
            {THEMES.filter(def => group === 'all' || def.group === group).map(def =>
                <button key={def.id} role="radio" aria-checked={def.id === current.id} aria-label={def.name} className="pw-theme-card" data-theme-card={def.id} onClick={() => pick(def)}>
                    <span className="pw-theme-mini" aria-hidden="true"><span>{lines(3)}</span><span>{lines(4)}</span></span>
                    <span className="pw-theme-name">{def.name}</span>
                </button>)}
        </div>
        <div className="pw-gallery-options">
            <p><b>{current.name}</b>{current.note}</p>
            <div><span>{tr('Vurgu rengi')}</span>
                <div role="radiogroup" aria-label={tr('Vurgu rengi')}>
                    {ACCENTS.map(([color, label]) => <button key={color || 'theme'} role="radio" className="pw-accent" aria-checked={settings.accent === color}
                        aria-label={label} title={label} style={color ? { background: color } : undefined} onClick={() => set({ accent: color })} />)}
                </div>
            </div>
            <div><span>{tr('Doku')}</span>
                <div role="radiogroup" aria-label={tr('Doku')}>
                    {([['off', tr('Kapalı')], ['soft', tr('Hafif')], ['full', tr('Tam')]] as const).map(([value, label]) =>
                        <button key={value} role="radio" className="pw-chip" aria-checked={settings.sky === value} onClick={() => set({ sky: value })}>{label}</button>)}
                </div>
            </div>
            <div><span>{tr('Sisteme uy')}</span>
                <button className="pw-toggle" role="switch" aria-checked={settings.followSystem} aria-label={tr('Sisteme uy')}
                    onClick={() => set({ followSystem: !settings.followSystem })}><i /></button>
                <small>{tr('Gündüz: {0} · Gece: {1}', name(settings.dayTheme), name(settings.nightTheme))}</small>
            </div>
        </div>
    </div>;
}
