import { ThemeService } from '@theia/core/lib/browser/theming';
import { PreferenceScope, PreferenceService } from '@theia/core/lib/common/preferences';
import { inject, injectable } from '@theia/core/shared/inversify';
import { themeById, themeId, THEMES } from '../common/themes.js';
import { SettingsStore } from './settings-store.js';
import { rememberTheme } from './theme-choice.js';

/** Temanın uygulandığı tek yer: seçim, gündüz ve gece temaları ve gövdedeki işaretler. */
@injectable()
export class ThemeSelection {

    @inject(ThemeService) protected readonly themes: ThemeService;
    @inject(PreferenceService) protected readonly preferences: PreferenceService;
    @inject(SettingsStore) protected readonly settings: SettingsStore;

    async use(id: string): Promise<void> {
        rememberTheme(id);
        this.themes.setCurrentTheme(id, false);
        await this.preferences.set('workbench.colorTheme', id, PreferenceScope.User);
    }

    /** Kullanıcının elle seçimi: sistemi izlemeyi kapatır ve gündüz ya da gece teması olur. */
    async choose(id: string): Promise<void> {
        const def = themeById(id);
        if (!def) {
            return;
        }
        this.settings.set({ followSystem: false, ...def.type === 'light' ? { dayTheme: def.id } : { nightTheme: def.id } });
        await this.use(id);
    }

    /** Açık veya koyu istendiğinde kullanılacak tema. */
    preferred(dark: boolean): string {
        const { dayTheme, nightTheme } = this.settings.value;
        const type = dark ? 'dark' : 'light';
        const def = THEMES.find(candidate => candidate.id === (dark ? nightTheme : dayTheme) && candidate.type === type)
            ?? THEMES.find(candidate => candidate.id === type)!;
        return themeId(def);
    }

    /** Stil dosyaları temayı, vurguyu ve doku yoğunluğunu gövdeden okur. */
    mark(): void {
        const def = themeById(this.themes.getCurrentTheme().id) ?? THEMES[0];
        const { accent, sky } = this.settings.value;
        const body = document.body;
        body.dataset.pwTheme = def.id;
        body.dataset.pwSky = sky;
        body.toggleAttribute('data-pw-textured', def.group !== 'classic');
        body.toggleAttribute('data-pw-accent', !!accent);
        body.style.setProperty('--pw-chosen', accent || 'transparent');
    }
}
