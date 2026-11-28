/*
 * Yasak bölge: ajanın dokunmaması istenen dosya ve klasörler. Engelleme değil tespittir; klasör
 * kuralı "/" ile biter.
 */
import { mention } from './mention.js';
import { tr } from './i18n.js';

export const FORBIDDEN_FILE = '.patchway/forbidden.json';

export function parseRules(text: string | undefined): string[] {
    try {
        const value = JSON.parse(text ?? '[]');
        const rules = Array.isArray(value) ? value.filter(rule => typeof rule === 'string' && rule !== ''
            && !rule.startsWith('/') && !rule.includes(':') && !rule.split('/').includes('..')) : [];
        return [...new Set<string>(rules)].sort();
    } catch {
        return [];
    }
}

/** Yolu kapsayan kural. Windows'ta büyük-küçük harf ayrımı yoktur. */
export function forbiddenBy(rules: string[], path: string): string | undefined {
    const target = path.toLowerCase();
    return rules.find(rule => {
        const own = rule.toLowerCase();
        return own.endsWith('/') ? target.startsWith(own) : target === own;
    });
}

const RISKY = /^(\.env(\.(?!example$|sample$|template$).+)?|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|cargo\.lock|poetry\.lock|go\.sum|migrations\/)$/i;

/** Proje kökündeki riskli adlardan henüz eklenmemiş olanlar. @param names klasör adları "/" ile biter */
export const suggestRules = (names: string[], rules: string[]): string[] =>
    names.filter(name => RISKY.test(name) && !rules.includes(name)).sort();

export const forbiddenPrompt = (rules: string[]): string =>
    tr('Şu dosya ve klasörlere dokunma: {0}', rules.map(rule => mention(rule)).join(''));
