import { Emitter } from '@theia/core/lib/common/event';
import { injectable } from '@theia/core/shared/inversify';
import { parseSettings, PatchwaySettings, SETTINGS_KEY } from '../common/settings.js';

export const readSettings = (): PatchwaySettings => parseSettings(window.localStorage.getItem(SETTINGS_KEY));

/** Patchway seçimleri bu bilgisayarda saklanır ve bütün projelerde geçerlidir. */
@injectable()
export class SettingsStore {

    protected readonly changed = new Emitter<PatchwaySettings>();
    readonly onDidChange = this.changed.event;

    get value(): PatchwaySettings {
        return readSettings();
    }

    set(change: Partial<PatchwaySettings>): void {
        const next = { ...readSettings(), ...change };
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
        this.changed.fire(next);
    }
}
