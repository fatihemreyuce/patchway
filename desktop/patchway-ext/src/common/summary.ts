/*
 * Görev özeti: incelemeye nereden başlanacağı. Basit kurallardır; kodun doğruluğunu yargılamaz.
 */
import { diffLines } from 'diff';
import { sensitive } from './git.js';
import { tr } from './i18n.js';

export interface SummaryFile {
    path: string;
    kind: 'added' | 'modified' | 'deleted';
    /** Metin olarak okunamayan taraf tanımsızdır; eklenen ve silinen dosyada olmayan taraf da. */
    before?: string;
    after?: string;
}
export type Category = 'code' | 'test' | 'config';
export type Level = 'high' | 'mid' | 'low';
export interface Item { path: string; level: Level; reason: string; icon: string; added: number; removed: number }
export interface Summary {
    added: number;
    removed: number;
    /** Türlere göre değişen satır sayısı. */
    groups: Record<Category, number>;
    /** Önce bakılması gerekenler başta. */
    items: Item[];
    /** Kod değişti ama hiçbir test dosyası değişmedi. */
    untested: boolean;
}

const TEST = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[a-z]+$|(^|\/)test_[^/]*\.py$|_test\.(go|py)$/i;
const CONFIG = /(^|\/)(package(-lock)?\.json|[^/]*\.(yml|yaml|toml|ini|lock)|tsconfig[^/]*\.json|dockerfile|makefile|requirements\.txt|go\.(mod|sum)|\.[a-z]+rc(\.[a-z]+)?|[^/]*\.config\.[a-z]+)$/i;
const CODE = /\.(c|cc|cpp|h|hpp|cs|go|java|kt|js|jsx|mjs|cjs|ts|tsx|py|rb|rs|php|swift|scala|vue|svelte|dart|sql|sh|ps1)$/i;
const CASE = /^\s*(?:(?:test|it)(?:\.\w+)?\s*\(|(?:async\s+)?def\s+test_|func\s+Test\w*\s*\(|#\[test\])/gm;
const LARGE = 40;

export const categoryOf = (path: string): Category => TEST.test(path) ? 'test' : CONFIG.test(path) ? 'config' : 'code';

function counts(before: string, after: string): { added: number; removed: number } {
    let added = 0;
    let removed = 0;
    for (const part of diffLines(before, after)) {
        added += part.added ? part.count ?? 0 : 0;
        removed += part.removed ? part.count ?? 0 : 0;
    }
    return { added, removed };
}

function newDependencies(before: string | undefined, after: string | undefined): string[] {
    const names = (text: string | undefined) => {
        try {
            const manifest = JSON.parse(text ?? '{}');
            return ['dependencies', 'devDependencies', 'optionalDependencies'].flatMap(key => Object.keys(manifest[key] ?? {}));
        } catch {
            return undefined;
        }
    };
    const old = names(before);
    return old ? names(after)?.filter(name => !old.includes(name)) ?? [] : [];
}

export function summarize(files: SummaryFile[], covers: (path: string) => boolean): Summary {
    const summary: Summary = { added: 0, removed: 0, groups: { code: 0, test: 0, config: 0 }, items: [], untested: false };
    let largest: Item | undefined;
    for (const file of files) {
        const readable = (file.kind === 'added' || file.before !== undefined) && (file.kind === 'deleted' || file.after !== undefined);
        const { added, removed } = readable ? counts(file.before ?? '', file.after ?? '') : { added: 0, removed: 0 };
        const category = categoryOf(file.path);
        summary.added += added;
        summary.removed += removed;
        summary.groups[category] += added + removed;
        const cases = (text: string | undefined) => text?.match(CASE)?.length ?? 0;
        const lost = category === 'test' && readable ? cases(file.before) - cases(file.after) : 0;
        const dependencies = /(^|\/)package\.json$/.test(file.path) ? newDependencies(file.before, file.after) : [];
        const [level, reason, icon]: [Level, string, string] = covers(file.path) ? ['high', tr('Yasak bölgede'), 'lock']
            : lost > 0 ? ['high', tr('{0} test silinmiş', lost), 'beaker']
                : sensitive(file.path) ? ['high', tr('Gizli bilgi taşıyabilir'), 'key']
                    : dependencies.length ? ['mid', tr('Yeni bağımlılık: {0}', dependencies.slice(0, 3).join(', ')), 'package']
                        : file.kind === 'deleted' ? ['mid', tr('Dosya silinmiş'), 'trash']
                            : category === 'config' ? ['mid', tr('Ayar veya paket dosyası'), 'settings-gear']
                                : ['low', !readable ? tr('İkili veya çok büyük dosya') : file.kind === 'added' ? tr('Yeni dosya: +{0}', added) : `+${added} −${removed}`,
                                    file.kind === 'added' ? 'new-file' : category === 'test' ? 'beaker' : 'file-code'];
        const item = { path: file.path, level, reason, icon, added, removed };
        summary.items.push(item);
        if (level === 'low' && category === 'code' && added + removed >= Math.max(LARGE, (largest?.added ?? 0) + (largest?.removed ?? 0))) {
            largest = item;
        }
    }
    if (largest) {
        largest.reason = tr('En büyük değişiklik: +{0} −{1}', largest.added, largest.removed);
    }
    const rank = { high: 0, mid: 1, low: 2 };
    const order = ['lock', 'beaker', 'key', 'package', 'trash'];
    const priority = (item: Item) => item.level === 'low' ? 9 : order.includes(item.icon) ? order.indexOf(item.icon) : 8;
    summary.items.sort((a, b) => rank[a.level] - rank[b.level] || priority(a) - priority(b) || b.added + b.removed - a.added - a.removed);
    summary.untested = files.some(file => CODE.test(file.path) && categoryOf(file.path) === 'code')
        && !files.some(file => categoryOf(file.path) === 'test');
    return summary;
}
