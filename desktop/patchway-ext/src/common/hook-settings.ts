const SCRIPT = '${CLAUDE_PROJECT_DIR}/.patchway/hook.mjs';
/** Anlık görüntü büyük projede zaman alabilir. */
const TIMEOUT = 30;
const EVENTS: { name: string; matcher?: string }[] = [
    { name: 'UserPromptSubmit' },
    { name: 'PostToolUse', matcher: 'Read|Edit|Write|Bash|PowerShell' },
    { name: 'Stop' },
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
        throw new Error('Ayar dosyasının yapısı beklenenden farklı.');
    }
    for (const { name } of EVENTS) {
        const groups = settings.hooks?.[name];
        if (groups !== undefined && !Array.isArray(groups)) {
            throw new Error(`Ayar dosyasında hooks.${name} bir liste olmalı.`);
        }
    }
    return settings;
}

const isOurHook = (hook: any): boolean => !!hook?.args?.includes?.(SCRIPT);
const isOurs = (group: any): boolean => Array.isArray(group?.hooks) && group.hooks.some(isOurHook);
const isCurrent = (group: any, matcher: string | undefined): boolean =>
    isOurs(group) && group.matcher === matcher && group.hooks.some((hook: any) => isOurHook(hook) && hook.timeout === TIMEOUT);

/**
 * `.claude/settings.local.json` içeriğine Patchway hook'larını ekler veya eskisini günceller.
 * Kullanıcının kendi ayarlarına ve hook'larına dokunmaz.
 */
export function addPatchwayHooks(text: string | undefined): string {
    const settings = read(text);
    const hooks: Record<string, any[]> = { ...settings.hooks };
    for (const { name, matcher } of EVENTS) {
        const groups = hooks[name] ?? [];
        if (groups.some(group => isCurrent(group, matcher))) {
            continue;
        }
        const others = groups.flatMap(group => {
            if (!isOurs(group)) {
                return [group];
            }
            const rest = group.hooks.filter((hook: any) => !isOurHook(hook));
            return rest.length ? [{ ...group, hooks: rest }] : [];
        });
        const hook = { type: 'command', command: 'node', args: [SCRIPT], timeout: TIMEOUT };
        hooks[name] = [...others, { ...(matcher ? { matcher } : {}), hooks: [hook] }];
    }
    return JSON.stringify({ ...settings, hooks }, undefined, 2) + '\n';
}

export function patchwayHookStatus(text: string | undefined): HookStatus {
    try {
        const settings = read(text);
        const groups = (name: string): any[] => settings.hooks?.[name] ?? [];
        if (EVENTS.every(({ name, matcher }) => groups(name).some(group => isCurrent(group, matcher)))) {
            return 'current';
        }
        return EVENTS.some(({ name }) => groups(name).some(isOurs)) ? 'outdated' : 'none';
    } catch {
        return 'none';
    }
}
