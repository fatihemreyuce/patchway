import { tr } from './i18n.js';
const SCRIPT = '${CLAUDE_PROJECT_DIR}/.patchway/hook.mjs';
/** Anlık görüntü büyük projede zaman alabilir. */
const TIMEOUT = 30;
/** Komut bekçisi kullanıcının kararını 10 dakika bekler. */
const GUARD_TIMEOUT = 630;
const EVENTS: { name: string; matcher?: string; timeout?: number }[] = [
    { name: 'UserPromptSubmit' },
    { name: 'PostToolUse', matcher: 'Read|Edit|Write|Bash|PowerShell' },
    { name: 'Stop' },
    // Onay veya cevap beklendiği buradan bilinir.
    { name: 'Notification' },
    { name: 'PreToolUse', matcher: 'Bash|PowerShell|Edit|Write', timeout: GUARD_TIMEOUT },
];

export type HookStatus = 'none' | 'outdated' | 'current';

const isObject = (value: unknown): value is Record<string, any> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function read(text: string | undefined): Record<string, any> {
    if (text === undefined || !text.trim()) {
        return {};
    }
    const settings = JSON.parse(text);
    if (!isObject(settings) || (settings.hooks !== undefined && !isObject(settings.hooks))) {
        throw new Error(tr('Ayar dosyasının yapısı beklenenden farklı.'));
    }
    for (const { name } of EVENTS) {
        const groups = settings.hooks?.[name];
        if (groups !== undefined && !Array.isArray(groups)) {
            throw new Error(tr('Ayar dosyasında hooks.{0} bir liste olmalı.', name));
        }
    }
    return settings;
}

const isOurHook = (hook: any): boolean => !!hook?.args?.includes?.(SCRIPT);
const isOurs = (group: any): boolean => Array.isArray(group?.hooks) && group.hooks.some(isOurHook);
const isCurrent = (group: any, matcher: string | undefined, timeout: number): boolean =>
    isOurs(group) && group.matcher === matcher && group.hooks.some((hook: any) => isOurHook(hook) && hook.timeout === timeout);

/**
 * `.claude/settings.local.json` içeriğine Patchway hook'larını ekler veya eskisini günceller.
 * Kullanıcının kendi ayarlarına ve hook'larına dokunmaz.
 */
export function addPatchwayHooks(text: string | undefined): string {
    const settings = read(text);
    const hooks: Record<string, any[]> = { ...settings.hooks };
    for (const { name, matcher, timeout = TIMEOUT } of EVENTS) {
        const groups = hooks[name] ?? [];
        if (groups.some(group => isCurrent(group, matcher, timeout))) {
            continue;
        }
        const others = groups.flatMap(group => {
            if (!isOurs(group)) {
                return [group];
            }
            const rest = group.hooks.filter((hook: any) => !isOurHook(hook));
            return rest.length ? [{ ...group, hooks: rest }] : [];
        });
        const hook = { type: 'command', command: 'node', args: [SCRIPT], timeout };
        hooks[name] = [...others, { ...(matcher ? { matcher } : {}), hooks: [hook] }];
    }
    return JSON.stringify({ ...settings, hooks }, undefined, 2) + '\n';
}

export function patchwayHookStatus(text: string | undefined): HookStatus {
    try {
        const settings = read(text);
        const groups = (name: string): any[] => settings.hooks?.[name] ?? [];
        if (EVENTS.every(({ name, matcher, timeout = TIMEOUT }) => groups(name).some(group => isCurrent(group, matcher, timeout)))) {
            return 'current';
        }
        return EVENTS.some(({ name }) => groups(name).some(isOurs)) ? 'outdated' : 'none';
    } catch {
        return 'none';
    }
}
