/*
 * Tek kural dosyası: `.patchway/rules.md` içindeki metin, ajanların okuduğu dosyalara iki işaret
 * satırı arasına yazılır. İşaretlerin dışındaki hiçbir şeye dokunulmaz.
 */
export const RULES_FILE = '.patchway/rules.md';
export const RULES_CONFIG = '.patchway/rules.json';

export interface Target {
    file: string;
    agent: string;
    /** İlk kullanımda seçili gelir. */
    on: boolean;
}

export const TARGETS: Target[] = [
    { file: 'CLAUDE.md', agent: 'Claude Code', on: true },
    { file: 'AGENTS.md', agent: 'Codex', on: true },
    { file: 'GEMINI.md', agent: 'Gemini CLI', on: true },
    { file: '.github/copilot-instructions.md', agent: 'GitHub Copilot', on: false },
];

/** `edited`: işaretlerin içi Patchway dışında değiştirilmiş. `broken`: işaretler eşleşmiyor, yazılmaz. */
export type RulesStatus = 'current' | 'change' | 'edited' | 'broken';

const START = /<!-- patchway:rules start ([0-9a-f]{8}) -->/g;
const END = /<!-- patchway:rules end -->/g;

export interface Block {
    before: string;
    body: string;
    after: string;
    edited: boolean;
}

const normal = (text: string): string => text.replace(/\r\n/g, '\n').trim();

/** FNV-1a; yalnızca elle değişikliği fark etmek içindir. */
function hash(text: string): string {
    let value = 0x811c9dc5;
    for (const letter of normal(text)) {
        value = Math.imul(value ^ letter.codePointAt(0)!, 0x01000193);
    }
    return (value >>> 0).toString(16).padStart(8, '0');
}

/** İşaret satırları kural metninde yer alamaz; yoksa blok sınırları bozulur. */
export const cleanRules = (rules: string): string =>
    normal(rules.split('\n').filter(line => !line.includes('patchway:rules')).join('\n'));

export function findBlock(content: string): Block | 'broken' | undefined {
    const starts = [...content.matchAll(START)];
    const ends = [...content.matchAll(END)];
    if (!starts.length && !ends.length) {
        return undefined;
    }
    const [start] = starts;
    const [end] = ends;
    if (starts.length !== 1 || ends.length !== 1 || end.index < start.index) {
        return 'broken';
    }
    const body = normal(content.slice(start.index + start[0].length, end.index));
    return { before: content.slice(0, start.index), body, after: content.slice(end.index + end[0].length), edited: hash(body) !== start[1] };
}

/** Dosyanın yeni içeriği; değişmesi gerekmiyorsa veya yazılamıyorsa tanımsız. */
export function applyRules(content: string | undefined, rules: string): string | undefined {
    const text = cleanRules(rules);
    const block = findBlock(content ?? '');
    if (block === 'broken') {
        return undefined;
    }
    const eol = content?.includes('\r\n') ? '\r\n' : '\n';
    const marked = [`<!-- patchway:rules start ${hash(text)} -->`, ...text.split('\n'), '<!-- patchway:rules end -->'].join(eol);
    if (!block) {
        if (!text) {
            return undefined;
        }
        const own = (content ?? '').trimEnd();
        return (own ? own + eol + eol : '') + marked + eol;
    }
    let next: string;
    if (text) {
        next = block.before + marked + block.after;
    } else {
        const before = block.before.trimEnd();
        const after = block.after.replace(/^\s+/, '');
        next = before + (before && after ? eol + eol : before ? eol : '') + after;
    }
    return next === content ? undefined : next;
}

export function rulesStatus(content: string | undefined, rules: string): RulesStatus {
    const block = findBlock(content ?? '');
    if (block === 'broken') {
        return 'broken';
    }
    if (applyRules(content, rules) === undefined) {
        return 'current';
    }
    return block?.edited ? 'edited' : 'change';
}

export interface RulesChange {
    removed: string[];
    added: string[];
}

/** Yazmadan önce gösterilen fark: yalnızca blok satırları. */
export function rulesChange(content: string | undefined, rules: string): RulesChange {
    const block = findBlock(content ?? '');
    const old = block && block !== 'broken' ? block.body.split('\n') : [];
    const text = cleanRules(rules);
    return { removed: old, added: text ? text.split('\n') : [] };
}

/** Kayıtlı hedef seçimi; okunamazsa varsayılanlar. */
export function parseTargets(text: string | undefined): string[] {
    try {
        const value = JSON.parse(text ?? '');
        if (Array.isArray(value)) {
            return TARGETS.map(target => target.file).filter(file => value.includes(file));
        }
    } catch {
        // Dosya yok veya bozuk.
    }
    return TARGETS.filter(target => target.on).map(target => target.file);
}
