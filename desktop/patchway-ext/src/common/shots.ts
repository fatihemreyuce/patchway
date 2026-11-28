/*
 * Önce / sonra görüntüsü: görevin başında ve sonunda yerel sayfaların görüntüsü alınır ve
 * `.patchway/shots` içinde durur.
 */
import { localUrl } from './preview.js';

export const SHOTS_CONFIG = '.patchway/shots.json';
export const SHOTS_FOLDER = '.patchway/shots';
export const MAX_PAGES = 5;
/** Daha eski görevlerin görüntüleri silinir. */
export const KEPT_TASKS = 20;
export type Size = 'desktop' | 'phone';
export const SHOT_SIZES: Record<Size, [number, number]> = { desktop: [1280, 800], phone: [390, 800] };

export interface Page { url: string; on: boolean }
export interface ShotConfig { pages: Page[]; phone: boolean }

/** @param fallback ayar hiç kaydedilmemişse canlı önizlemede açılan adres */
export function parseShotConfig(text: string | undefined, fallback?: string): ShotConfig {
    let saved: any;
    try {
        saved = JSON.parse(text ?? 'null');
    } catch {
        saved = undefined;
    }
    if (!Array.isArray(saved?.pages)) {
        return { pages: fallback ? [{ url: fallback, on: true }] : [], phone: false };
    }
    const pages: Page[] = [];
    for (const page of saved.pages) {
        const url = typeof page?.url === 'string' ? localUrl(page.url) : undefined;
        if (url && !pages.some(other => other.url === url)) {
            pages.push({ url, on: page.on !== false });
        }
    }
    return { pages: pages.slice(0, MAX_PAGES), phone: saved.phone === true };
}

export interface Shot { url: string; size: Size; before?: string; after?: string }
export interface ShotRecord { title: string; takenAt: string; shots: Shot[] }

export const shotName = (when: 'before' | 'after', index: number): string => `${when}-${index}.png`;

/** Görevin klasör adı; görüntü kimliği yalnızca harf, rakam ve tire içerir. */
export const shotKey = (snapshot: string | undefined): string | undefined =>
    snapshot && /^[\w-]+$/.test(snapshot) ? snapshot : undefined;

export function parseRecord(text: string | undefined): ShotRecord | undefined {
    try {
        const value = JSON.parse(text ?? 'null');
        const name = (file: unknown) => typeof file === 'string' && /^(before|after)-\d+\.png$/.test(file) ? file : undefined;
        const shots = (value.shots as any[]).flatMap(shot => typeof shot?.url === 'string' ? [{
            url: shot.url, size: shot.size === 'phone' ? 'phone' as const : 'desktop' as const,
            before: name(shot.before), after: name(shot.after),
        }] : []);
        return { title: String(value.title ?? ''), takenAt: String(value.takenAt ?? ''), shots };
    } catch {
        return undefined;
    }
}

export interface Region { x: number; y: number; width: number; height: number }
export interface Pixels { width: number; height: number; data: Uint8ClampedArray | Uint8Array }

const CELL = 16;
/** Kanal farkı bundan küçükse yumuşatma gürültüsü sayılır. */
const NOISE = 24;

/** İki görüntünün farklı olduğu dikdörtgenler; boyutları farklıysa bütün alan değişmiştir. */
export function changedRegions(a: Pixels, b: Pixels): Region[] {
    if (a.width !== b.width || a.height !== b.height) {
        return [{ x: 0, y: 0, width: Math.max(a.width, b.width), height: Math.max(a.height, b.height) }];
    }
    const columns = Math.ceil(a.width / CELL);
    const rows = Math.ceil(a.height / CELL);
    const changed = new Array<boolean>(columns * rows).fill(false);
    for (let y = 0; y < a.height; y++) {
        for (let x = 0; x < a.width; x++) {
            const at = (y * a.width + x) * 4;
            if (Math.abs(a.data[at] - b.data[at]) > NOISE || Math.abs(a.data[at + 1] - b.data[at + 1]) > NOISE
                || Math.abs(a.data[at + 2] - b.data[at + 2]) > NOISE) {
                changed[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] = true;
            }
        }
    }
    // Komşu (köşeden de olsa) hücreler tek bölge olur.
    const regions: Region[] = [];
    for (let start = 0; start < changed.length; start++) {
        if (!changed[start]) {
            continue;
        }
        changed[start] = false;
        const queue = [start];
        let left = columns, top = rows, right = 0, bottom = 0;
        while (queue.length) {
            const cell = queue.pop()!;
            const column = cell % columns;
            const row = Math.floor(cell / columns);
            left = Math.min(left, column);
            right = Math.max(right, column);
            top = Math.min(top, row);
            bottom = Math.max(bottom, row);
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const next = (row + dy) * columns + column + dx;
                    if (column + dx >= 0 && column + dx < columns && row + dy >= 0 && row + dy < rows && changed[next]) {
                        changed[next] = false;
                        queue.push(next);
                    }
                }
            }
        }
        regions.push({
            x: left * CELL, y: top * CELL,
            width: Math.min((right + 1) * CELL, a.width) - left * CELL, height: Math.min((bottom + 1) * CELL, a.height) - top * CELL,
        });
    }
    return regions;
}
