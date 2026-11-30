/* Yan yana görünüm: hazır düzenler ve ajan panelinde aynı anda gösterilen sekmeler. */
import { tr } from './i18n.js';

export type LayoutId = 'one' | 'files' | 'beside' | 'two' | 'four';

export interface WorkLayout {
    id: LayoutId;
    name: string;
    note: string;
    /** Aynı anda görünen ajan sekmesi. */
    agents: 1 | 2 | 4;
    /** Editör yan yana iki gruba ayrılır. */
    files: boolean;
    /** Ajan panelinin pencere genişliğine oranı; 0 ise panel kapanır. */
    panel: number;
}

export const LAYOUTS: WorkLayout[] = [
    { id: 'one', name: tr('Tek'), note: tr('Tek editör, tek ajan'), agents: 1, files: false, panel: .31 },
    { id: 'files', name: tr('İki dosya'), note: tr('Dosyalar yan yana, ajan paneli kapalı'), agents: 1, files: true, panel: 0 },
    { id: 'beside', name: tr('Kod + ajan'), note: tr('Kod ve ajan yarı yarıya'), agents: 1, files: false, panel: .42 },
    { id: 'two', name: tr('Kod + iki ajan'), note: tr('İki ajan alt alta'), agents: 2, files: false, panel: .42 },
    { id: 'four', name: tr('Dörtlü'), note: tr('Dört ajan ızgarada'), agents: 4, files: false, panel: .56 },
];

export const layoutById = (id: unknown): WorkLayout => LAYOUTS.find(layout => layout.id === id) ?? LAYOUTS[0];

/**
 * Gösterilecek sekmelerin ilki. Seçili sekme zaten görünüyorsa yerler değişmez; görünmüyorsa
 * pencere onu kapsayacak kadar kayar.
 */
export function windowStart(count: number, size: number, current: number, previous: number): number {
    const last = Math.max(0, count - size);
    let start = Math.min(Math.max(0, previous), last);
    if (current >= 0 && current < start) {
        start = current;
    } else if (current >= start + size) {
        start = current - size + 1;
    }
    return Math.min(start, last);
}

/** Bölmelerin ızgaradaki yeri: her bölme bir başlık ve altında bir terminal satırıdır. */
export function cells(shown: number): { column: number; row: number }[] {
    const columns = shown > 2 ? 2 : 1;
    return Array.from({ length: shown }, (_, i) => ({ column: i % columns + 1, row: Math.floor(i / columns) }));
}
