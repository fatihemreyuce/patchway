const SCRIPT = '${CLAUDE_PROJECT_DIR}/.patchway/hook.mjs';
const EVENTS: { name: string; matcher?: string }[] = [
    { name: 'UserPromptSubmit' },
    { name: 'PostToolUse', matcher: 'Read|Edit|Write' },
    { name: 'Stop' },
];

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

const isOurs = (group: any): boolean =>
    Array.isArray(group?.hooks) && group.hooks.some((hook: any) => hook?.args?.includes?.(SCRIPT));

/** `.claude/settings.local.json` içeriğine Patchway hook'larını ekler, var olan ayarlara dokunmaz. */
export function addPatchwayHooks(text: string | undefined): string {
    const settings = read(text);
    const hooks: Record<string, any[]> = { ...settings.hooks };
    for (const { name, matcher } of EVENTS) {
        const groups = hooks[name] ?? [];
        if (!groups.some(isOurs)) {
            const hook = { type: 'command', command: 'node', args: [SCRIPT], timeout: 10 };
            hooks[name] = [...groups, { ...(matcher ? { matcher } : {}), hooks: [hook] }];
        }
    }
    return JSON.stringify({ ...settings, hooks }, undefined, 2) + '\n';
}

export function hasPatchwayHooks(text: string | undefined): boolean {
    try {
        const settings = read(text);
        return EVENTS.every(({ name }) => settings.hooks?.[name]?.some(isOurs));
    } catch {
        return false;
    }
}
