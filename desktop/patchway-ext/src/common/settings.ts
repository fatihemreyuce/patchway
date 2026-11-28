/** Theia ayarlarında karşılığı olmayan Patchway seçimleri. */
export interface PatchwaySettings {
    /** Açık veya koyu tema Windows'u izler. */
    followSystem: boolean;
    /** Cam panellerin arkasındaki renklerin yoğunluğu. */
    sky: 'full' | 'soft' | 'off';
    /** Ajan listesinde gösterilmeyen ajanların kimlikleri. */
    hiddenAgents: string[];
    /** Bakılmayan ajan durunca bildirim çıkar. */
    notifyIdle: boolean;
    /** Pencere arkadayken bekleyen ajan Windows bildirimi gösterir. */
    notifyDesktop: boolean;
    /** Bekleyen ajan için kısa ses. */
    notifySound: boolean;
    /** Terminal isteminde yalnızca klasör adı görünür. */
    shortPrompt: boolean;
    /** Panelden oluşturulan depo gizli başlar. */
    privateRepo: boolean;
    /** Commit mesajı için ajan her seferinde sorulur. */
    askWriter: boolean;
}

export const SETTINGS_KEY = 'patchway.settings';

export const DEFAULTS: PatchwaySettings = {
    followSystem: false, sky: 'full', hiddenAgents: [], notifyIdle: true, notifyDesktop: true, notifySound: false, shortPrompt: true, privateRepo: true, askWriter: false,
};

const SKIES: PatchwaySettings['sky'][] = ['full', 'soft', 'off'];

export function parseSettings(raw: string | null): PatchwaySettings {
    let saved: any;
    try {
        saved = JSON.parse(raw ?? 'null');
    } catch {
        saved = undefined;
    }
    const flag = (name: 'followSystem' | 'notifyIdle' | 'notifyDesktop' | 'notifySound' | 'shortPrompt' | 'privateRepo' | 'askWriter') =>
        typeof saved?.[name] === 'boolean' ? saved[name] : DEFAULTS[name];
    return {
        followSystem: flag('followSystem'),
        sky: SKIES.includes(saved?.sky) ? saved.sky : DEFAULTS.sky,
        hiddenAgents: Array.isArray(saved?.hiddenAgents) ? saved.hiddenAgents.filter((id: unknown) => typeof id === 'string') : [],
        notifyIdle: flag('notifyIdle'),
        notifyDesktop: flag('notifyDesktop'),
        notifySound: flag('notifySound'),
        shortPrompt: flag('shortPrompt'),
        privateRepo: flag('privateRepo'),
        askWriter: flag('askWriter'),
    };
}

/** Ayar araması: metinlerden biri aranan sözcüğü içerir. */
export const matches = (query: string, ...texts: string[]): boolean => {
    const lower = (text: string) => text.toLocaleLowerCase('tr').replace(/ı/g, 'i');
    return texts.some(text => lower(text).includes(lower(query.trim())));
};
