import { Event } from '@theia/core';
import { injectable } from '@theia/core/shared/inversify';
import { getThemes, MonacoThemeState, ThemeServiceWithDB } from '@theia/monaco/lib/browser/monaco-indexed-db';
import { MonacoThemingService } from '@theia/monaco/lib/browser/monaco-theming-service';
import { DARK_THEME, LIGHT_THEME } from './theme.js';

/*
 * Theia kayıtlı temaları tarayıcı veritabanında saklar ve açılışta geri yükler. Bu, Patchway
 * temalarının önceki sürümden kalan renklerini yenilerinin üstüne yazar. Patchway temaları koddan
 * kaydedildiği için veritabanındaki kopyaları kullanılmaz.
 */
const OWN = new Set<string | undefined>([DARK_THEME.id, LIGHT_THEME.id]);

@injectable()
export class PatchwayThemingService extends MonacoThemingService {

    protected override async restore(): Promise<void> {
        try {
            for (const state of await getThemes()) {
                if (!OWN.has(state.id)) {
                    this.monacoThemeRegistry.setTheme(state.data.name!, state.data);
                    this.doRegisterParsedTheme(state);
                }
            }
        } catch (error) {
            console.error('Saklanan temalar geri yüklenemedi', error);
        }
    }
}

/** Seçili tema açılışta veritabanından da okunur; o kopya renklerin üstüne yazılmaz. */
@injectable()
export class PatchwayThemeService extends ThemeServiceWithDB {

    override get onDidRetrieveTheme(): Event<MonacoThemeState> {
        return Event.filter(super.onDidRetrieveTheme, state => !OWN.has(state.id));
    }
}
