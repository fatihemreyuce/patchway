import { Widget } from '@theia/core/lib/browser';
import { ThemeService } from '@theia/core/lib/browser/theming';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { tr } from '../common/i18n.js';
import { themeById, ThemeGroup, THEMES, themeId } from '../common/themes.js';
import { SettingsStore } from './settings-store.js';
import { closeOtherSheets } from './sheet.js';
import { ThemeGallery } from './theme-gallery.js';
import { ThemeSelection } from './theme-selection.js';

/**
 * Sağda duran tema paneli. Diğer ekranlardan farkı arkayı kapatmamasıdır: seçilen tema editörde,
 * terminalde ve dock'ta hemen görülür.
 */
@injectable()
export class ThemesPanel extends ReactWidget {

    static readonly ID = 'patchway-themes';

    @inject(ThemeService) protected readonly themes: ThemeService;
    @inject(SettingsStore) protected readonly store: SettingsStore;
    @inject(ThemeSelection) protected readonly selection: ThemeSelection;

    protected group: ThemeGroup | 'all' = 'all';

    @postConstruct()
    protected init(): void {
        this.id = ThemesPanel.ID;
        this.node.setAttribute('role', 'dialog');
        this.node.setAttribute('aria-label', tr('Temalar'));
        this.node.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                this.close();
            }
        });
        this.toDispose.push(this.themes.onDidColorThemeChange(() => this.update()));
        this.toDispose.push(this.store.onDidChange(() => this.update()));
    }

    reveal(): void {
        closeOtherSheets(this);
        if (!this.isAttached) {
            Widget.attach(this, document.body);
        }
        this.update();
        window.setTimeout(() => this.node.querySelector<HTMLElement>('[data-focus]')?.focus(), 50);
    }

    override close(): void {
        if (this.isAttached) {
            Widget.detach(this);
        }
    }

    protected render(): React.ReactNode {
        const current = themeById(this.themes.getCurrentTheme().id) ?? THEMES[0];
        return <React.Fragment>
            <header>
                <h1>{tr('Temalar')}</h1>
                <button className="pw-themes-reset" disabled={current.id === 'dark'} onClick={() => this.selection.choose(themeId(THEMES[0]))}>{tr('Koyu temaya dön')}</button>
                <button className="pw-icon-button" data-focus title={tr('Kapat (Esc)')} aria-label={tr('Kapat')} onClick={() => this.close()}>
                    <span className="codicon codicon-close" aria-hidden="true" />
                </button>
            </header>
            <ThemeGallery current={current} group={this.group} settings={this.store.value}
                pick={def => this.selection.choose(themeId(def))}
                filter={group => { this.group = group; this.update(); }}
                set={change => this.store.set(change)} />
        </React.Fragment>;
    }
}
