/*
 * Sır taraması: commit'e girecek satırlarda anahtar ve parola arar. Her sırrı bulacağı garanti
 * edilemez. Bulunan değer dışarı verilmez; yalnızca gizlenmiş hali ve parmak izi döner.
 */
import { tr } from './i18n.js';

export type SecretRule = 'private-key' | 'aws' | 'github' | 'gitlab' | 'slack' | 'stripe' | 'google' | 'anthropic' | 'openai' | 'npm' | 'url' | 'assigned';

export interface SecretFinding {
    path: string;
    line: number;
    rule: SecretRule;
    /** Biçimi bilinen bir anahtar; değilse yalnızca öyle görünüyor. */
    certain: boolean;
    masked: string;
    /** "Sır değil" denince hatırlanan iz; değeri geri vermez. */
    mark: string;
}

export interface AddedLine { path: string; line: number; text: string }

const KNOWN: [SecretRule, RegExp][] = [
    ['private-key', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/],
    ['aws', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
    ['github', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/],
    ['gitlab', /\bglpat-[A-Za-z0-9_-]{20,}/],
    ['slack', /\bxox[baprs]-[A-Za-z0-9-]{20,}/],
    ['stripe', /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/],
    ['google', /\bAIza[0-9A-Za-z_-]{35}/],
    ['anthropic', /\bsk-ant-[A-Za-z0-9_-]{30,}/],
    ['openai', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/],
    ['npm', /\bnpm_[A-Za-z0-9]{36}\b/],
];

/** Parolası içinde yazan bağlantı adresi. */
const URL_PASSWORD = /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@'"`]+:([^\s@/'"`]{3,})@[^\s'"`]+/i;
/** `password = "…"`, `API_KEY: '…'` gibi atamalar. */
const ASSIGNED = /\b([\w.-]*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret)[\w.-]*)["']?\s*(?::|=|=>)\s*(["'`])([^"'`]{8,})\2/i;
/** `.env` dosyalarında tırnaksız değer. */
const ENV_LINE = /^\s*(?:export\s+)?([A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*)\s*=\s*([^\s"'#]{8,})/;

/** Örnek veya yer tutucu olduğu belli değerler. */
const PLACEHOLDER = /^(?:x+|\*+|\.+|•+)$|example|sample|changeme|change[_-]me|placeholder|your[_-]|dummy|fake|redacted|<[^>]*>|\$\{|\{\{|process\.env|import\.meta|%[sd]|^\$[A-Z_]/i;

/** Rastgele görünen değer: harf yanında rakam veya karışık büyüklük, boşluksuz. */
function random(value: string): boolean {
    const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(kind => kind.test(value)).length;
    return !/\s/.test(value) && new Set(value).size >= 6 && kinds >= 2 && /[\d!@#$%^&*+=]|[a-z][A-Z]/.test(value);
}

/** Başı ve sonu kalır, ortası gizlenir; kısa değerlerde yalnızca başı. */
export const mask = (value: string): string =>
    value.length > 16 ? `${value.slice(0, 6)}••••••••${value.slice(-3)}` : `${value.slice(0, 3)}••••••`;

/** Kısa, geri döndürülemeyen parmak izi (FNV-1a). */
function fingerprint(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
}

function find(path: string, text: string): { rule: SecretRule; value: string; certain: boolean } | undefined {
    for (const [rule, pattern] of KNOWN) {
        const found = pattern.exec(text);
        if (found && !PLACEHOLDER.test(found[0])) {
            return { rule, value: found[0], certain: true };
        }
    }
    const url = URL_PASSWORD.exec(text);
    if (url && !PLACEHOLDER.test(url[1]) && !['password', 'pass', 'parola'].includes(url[1].toLowerCase())) {
        return { rule: 'url', value: url[1], certain: true };
    }
    const environment = /(^|\/)\.env[^/]*$/.test(path) ? ENV_LINE.exec(text) : null;
    const assigned = ASSIGNED.exec(text);
    const value = environment?.[2] ?? assigned?.[3];
    if (value && !PLACEHOLDER.test(value) && random(value)) {
        return { rule: 'assigned', value, certain: false };
    }
    return undefined;
}

/** Her satırdan en fazla bir bulgu. */
export const scanLines = (lines: AddedLine[]): SecretFinding[] => lines.flatMap(({ path, line, text }) => {
    // Çok uzun satırlar (küçültülmüş dosyalar) taramayı kilitlemesin.
    const found = find(path, text.length > 4000 ? text.slice(0, 4000) : text);
    return found ? [{
        path, line, rule: found.rule, certain: found.certain,
        masked: found.rule === 'private-key' ? found.value : mask(found.value),
        mark: fingerprint(`${path}\n${found.rule}\n${found.value}`),
    }] : [];
});

/** `git diff -U0` çıktısından eklenen satırlar ve yeni dosyadaki numaraları. */
export function addedLines(diff: string): AddedLine[] {
    const lines: AddedLine[] = [];
    let path: string | undefined;
    let next = 0;
    let inside = false;
    for (const text of diff.split('\n')) {
        if (text.startsWith('diff --git ')) {
            inside = false;
            path = undefined;
        } else if (!inside && text.startsWith('+++ ')) {
            // Boşluklu adların sonuna sekme eklenir; silinen dosyada /dev/null yazar.
            path = text.startsWith('+++ b/') ? text.slice(6).replace(/\t$/, '') : undefined;
        } else if (text.startsWith('@@')) {
            inside = true;
            next = Number(/\+(\d+)/.exec(text)?.[1] ?? 0);
        } else if (inside && text.startsWith('+') && path) {
            lines.push({ path, line: next++, text: text.slice(1).replace(/\r$/, '') });
        }
    }
    return lines;
}

export const ruleName = (rule: SecretRule): string => ({
    'private-key': tr('Özel anahtar'), aws: tr('AWS erişim anahtarı'), github: tr('GitHub anahtarı'), gitlab: tr('GitLab anahtarı'),
    slack: tr('Slack anahtarı'), stripe: tr('Ödeme servisi gizli anahtarı'), google: tr('Google API anahtarı'), anthropic: tr('Anthropic API anahtarı'),
    openai: tr('OpenAI API anahtarı'), npm: tr('npm anahtarı'), url: tr('Parolalı bağlantı adresi'), assigned: tr('Gizli görünen değer'),
})[rule];

/** Ajana yalnızca yerler yazılır, değerler yazılmaz. Satır sonu Enter sayıldığı için tek satırdır. */
export const secretsPrompt = (findings: SecretFinding[]): string =>
    tr('Şu satırlardaki gizli değerleri koddan çıkar, ortam değişkeninden oku ve değer içeren dosyaları .gitignore’a ekle: {0}',
        findings.map(finding => `${finding.path}:${finding.line}`).join(', '));
