/*
 * İstem kütüphanesi: sık verilen görevler. {ad} biçimindeki alanlar göndermeden önce doldurulur.
 * Proje istemleri depoyla paylaşılsın diye kök klasördeki dosyadadır; kişisel olanlar bu bilgisayarda kalır.
 */
import { tr } from './i18n.js';

export const PROMPTS_FILE = 'patchway.prompts.json';

export type PromptScope = 'project' | 'mine';

export interface Prompt {
    id: string;
    name: string;
    text: string;
    scope: PromptScope;
}

/** Alan adları, metindeki sırayla ve bir kez. */
export const fields = (text: string): string[] => [...new Set([...text.matchAll(/\{([^{}\n]{1,40})\}/g)].map(found => found[1]))];

/** Metni parçalara ayırır; alan parçalarında `field` doludur. */
export const parts = (text: string): { text: string; field?: string }[] =>
    text.split(/(\{[^{}\n]{1,40}\})/).filter(Boolean).map(part => /^\{[^{}\n]{1,40}\}$/.test(part) ? { text: part, field: part.slice(1, -1) } : { text: part });

/** Doldurulmuş metin; boş alan olduğu gibi kalır. */
export const fill = (text: string, values: Record<string, string>): string =>
    parts(text).map(part => part.field ? values[part.field]?.trim() || part.text : part.text).join('');

export const missing = (text: string, values: Record<string, string>): string[] => fields(text).filter(field => !values[field]?.trim());

export function parsePrompts(content: string | null | undefined, scope: PromptScope): Prompt[] {
    let saved: any;
    try {
        saved = JSON.parse(content ?? 'null');
    } catch {
        saved = undefined;
    }
    const list: any[] = Array.isArray(saved?.prompts) ? saved.prompts : [];
    const seen = new Set<string>();
    return list.flatMap(item => {
        if (typeof item?.id !== 'string' || typeof item.name !== 'string' || typeof item.text !== 'string'
            || !item.name.trim() || !item.text.trim() || seen.has(item.id)) {
            return [];
        }
        seen.add(item.id);
        return [{ id: item.id, name: item.name, text: item.text, scope }];
    });
}

export const serializePrompts = (prompts: Prompt[]): string =>
    JSON.stringify({ prompts: prompts.map(({ id, name, text }) => ({ id, name, text })) }, undefined, 2) + '\n';

/** Hiç kişisel istem kaydedilmemişken gösterilen örnekler. */
export const starters = (): Prompt[] => ([
    ['fix-test', tr('Testi düzelt'), tr('{test} testi başarısız.\nÖnce nedenini açıkla, sonra testi değiştirmeden kodu düzelt.')],
    ['review', tr('Kod incelemesi'), tr('Son değişiklikleri hata ve güvenlik açısından incele.\nHiçbir dosyayı değiştirme; bulguları önem sırasıyla yaz.')],
    ['write-test', tr('Test yaz'), tr('{dosya} için birim testleri yaz.\nÖzellikle {durum} durumunu kapsa.')],
    ['simplify', tr('Sadeleştir'), tr('{dosya} dosyasını davranışı değiştirmeden sadeleştir.\nBitince testleri çalıştır.')],
] as const).map(([id, name, text]) => ({ id, name, text, scope: 'mine' as const }));

/** Dosya seçme düğmeleri gösterilen alan adları (her dildeki karşılığı dahil). */
export const isFileField = (field: string): boolean => [tr('dosya'), 'dosya', 'file'].some(name => name.toLowerCase() === field.toLowerCase());
