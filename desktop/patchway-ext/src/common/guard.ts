/*
 * Komut bekçisi: Claude Code bir komutu çalıştırmadan veya dosya yazmadan önce hook betiği bu
 * ayarla karşılaştırır. Güvenlik sınırı değildir; kılık değiştirmiş komut kaçabilir.
 */
import { tr } from './i18n.js';

export const GUARD_FILE = '.patchway/guard.json';
export const GUARD_FOLDER = '.patchway/guard';

export type GuardMode = 'ask' | 'block' | 'off';

export interface BuiltIn {
    id: string;
    title: string;
    why: string;
    /** Komutta aranan düzenli ifade; yoksa kural dosya yoluna bakar ve betikte tanımlıdır. */
    pattern?: string;
}

/** Aynı komut içinde, `;`, `|` veya `&` ile ayrılmadan. */
const SAME = '[^;|&\\n]*';

export const BUILT_IN: BuiltIn[] = [
    {
        id: 'force-push', title: 'git push --force', why: tr('Uzaktaki commit’leri silebilir'),
        pattern: `\\bgit\\b${SAME}\\bpush\\b${SAME}(\\s--force(-with-lease)?\\b|\\s-[a-z]*f\\b|\\s\\+\\S)`,
    },
    {
        id: 'delete', title: 'rm -rf · Remove-Item -Recurse', why: tr('Klasörü geri dönüşsüz siler'),
        pattern: `\\brm\\s(${SAME}\\s)?(-[a-z]*r[a-z]*|--recursive)\\b|\\b(Remove-Item|ri|rm|del|rmdir)\\b${SAME}\\s-Recurse\\b|\\b(rmdir|rd|del)\\b${SAME}\\s/s\\b`,
    },
    {
        id: 'discard', title: 'git reset --hard · git clean', why: tr('Commit edilmemiş işi yok eder'),
        pattern: `\\bgit\\b${SAME}\\b(reset\\b${SAME}--hard|clean\\b${SAME}\\s-[a-z]*f|checkout\\s+(--\\s+)?\\.(\\s|$)|restore\\s+\\.(\\s|$))`,
    },
    { id: 'database', title: 'DROP TABLE · DELETE FROM', why: tr('Veritabanı verisini siler'), pattern: '\\b(drop\\s+(table|database|schema)|truncate\\s+table|delete\\s+from)\\b' },
    {
        id: 'remote-script', title: 'curl … | sh · irm … | iex', why: tr('İnternetten gelen betiği çalıştırır'),
        pattern: '\\b(curl|wget|irm|iwr|Invoke-WebRequest|Invoke-RestMethod)\\b[^;&\\n]*\\|\\s*(sudo\\s+)?(sh|bash|zsh|iex|Invoke-Expression|pwsh|powershell)\\b',
    },
    { id: 'publish', title: 'npm publish', why: tr('Paketi herkese yayımlar'), pattern: '\\b(npm|pnpm|yarn|cargo)\\s+publish\\b' },
    { id: 'outside', title: tr('Proje klasörü dışına yazma'), why: tr('Başka klasörlerdeki dosyaları değiştirir') },
    { id: 'patchway', title: tr('Bekçi ve bağlantı dosyaları'), why: tr('Bekçiyi veya bağlantıyı devre dışı bırakabilir') },
];

export interface Guard {
    enabled: boolean;
    modes: Record<string, GuardMode>;
    custom: { text: string; mode: GuardMode }[];
}

const MODES: GuardMode[] = ['ask', 'block', 'off'];
const mode = (value: unknown): GuardMode => MODES.includes(value as GuardMode) ? value as GuardMode : 'ask';

/** Kayıtlı ayar; dosya yoksa veya bozuksa bütün kurallar "Sor". */
export function parseGuard(text: string | undefined): Guard {
    let saved: any;
    try {
        saved = JSON.parse(text ?? 'null');
    } catch {
        saved = undefined;
    }
    const rules: any[] = Array.isArray(saved?.rules) ? saved.rules : [];
    const custom: any[] = Array.isArray(saved?.custom) ? saved.custom : [];
    return {
        enabled: saved?.enabled !== false,
        modes: Object.fromEntries(BUILT_IN.map(rule => [rule.id, mode(rules.find(other => other?.id === rule.id)?.mode)])),
        custom: custom.flatMap(rule => typeof rule?.text === 'string' && rule.text.trim()
            ? [{ text: rule.text.trim(), mode: mode(rule.mode) }] : []),
    };
}

/** Betiğin okuduğu biçim: kural desenleri ve ajana söylenecek cümleler de yazılır. */
export function serializeGuard(guard: Guard): string {
    return JSON.stringify({
        enabled: guard.enabled,
        rules: BUILT_IN.map(({ id, pattern }) => ({ id, pattern, mode: guard.modes[id] })),
        custom: guard.custom.map(({ text, mode: own }) => ({ id: text, text, mode: own })),
        messages: {
            blocked: tr('Kullanıcı bu işlemi Patchway’de engelledi. Başka bir yol öner veya sor.'),
            allowed: tr('Kullanıcı Patchway’de izin verdi.'),
            closed: tr('Patchway açık değil; bu riskli işlemi sen onayla.'),
            timeout: tr('Kullanıcı 10 dakika yanıt vermedi; işlem engellendi.'),
        },
    }, undefined, 2) + '\n';
}

export interface GuardRequest { id: string; tool: string; command: string; rule: string; until: number }

export function parseRequest(text: string): GuardRequest | undefined {
    try {
        const value = JSON.parse(text);
        return /^[\w-]+$/.test(value.id) && typeof value.command === 'string' && typeof value.until === 'number'
            ? { id: value.id, tool: String(value.tool), command: value.command, rule: String(value.rule), until: value.until } : undefined;
    } catch {
        return undefined;
    }
}

/** Komutun kurala uyan parçası; pencerede işaretlenir. */
export function matchedPart(command: string, rule: string, custom: string[] = []): [number, number] | undefined {
    const built = BUILT_IN.find(candidate => candidate.id === rule);
    if (built?.pattern) {
        const found = new RegExp(built.pattern, 'i').exec(command);
        return found ? [found.index, found.index + found[0].length] : undefined;
    }
    const at = custom.includes(rule) ? command.toLowerCase().indexOf(rule.toLowerCase()) : -1;
    return at < 0 ? undefined : [at, at + rule.length];
}

export type Outcome = 'allowed' | 'blocked' | 'rule' | 'timeout' | 'passed';
export interface LogEntry { at: string; command: string; rule: string; outcome: Outcome; note?: string }

/** Geçmiş, en yeni başta. */
export function parseGuardLog(text: string | undefined, limit = 100): LogEntry[] {
    const outcomes: Outcome[] = ['allowed', 'blocked', 'rule', 'timeout', 'passed'];
    return (text ?? '').split('\n').flatMap(line => {
        try {
            const value = JSON.parse(line);
            return typeof value?.command === 'string' && outcomes.includes(value.outcome) ? [value as LogEntry] : [];
        } catch {
            return [];
        }
    }).slice(-limit).reverse();
}
