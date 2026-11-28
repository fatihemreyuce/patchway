/** Kullanıcının ajan listesine eklediği komutlar; projeden değil bu bilgisayardan okunur. */
const KEY = 'patchway.agents.custom';
export const CUSTOM_CHANGED = 'patchway-custom-commands';

export function customCommands(): string[] {
    try {
        const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
        return Array.isArray(saved) ? saved.filter(command => typeof command === 'string') : [];
    } catch {
        return [];
    }
}

export function saveCustomCommands(commands: string[]): void {
    window.localStorage.setItem(KEY, JSON.stringify(commands));
    window.dispatchEvent(new Event(CUSTOM_CHANGED));
}
