import { tr } from './i18n.js';
/* İlk açılış turu: adımlar, balonun yeri ve "İlk görevin" listesi. */

export interface Rect { left: number; top: number; width: number; height: number }
export type Side = 'left' | 'right' | 'top' | 'none';
/** `side`: balonun hedefe göre yanı; `arrow`: okun balon kenarındaki uzaklığı. */
export interface Placement { left: number; top: number; side: Side; arrow: number }

const GAP = 22;
const EDGE = 12;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));

export function place(target: Rect | undefined, card: { width: number; height: number }, view: { width: number; height: number }): Placement {
    const center: Placement = {
        left: Math.round((view.width - card.width) / 2), top: Math.round((view.height - card.height) / 2), side: 'none', arrow: 0,
    };
    if (!target) {
        return center;
    }
    const beside = (side: 'left' | 'right'): Placement => {
        const top = clamp(target.top + 20, EDGE, view.height - card.height - EDGE);
        const aim = target.top + Math.min(54, target.height / 2);
        return {
            left: side === 'right' ? target.left + target.width + GAP : target.left - GAP - card.width, top, side,
            arrow: clamp(aim - top, 18, card.height - 18),
        };
    };
    const fits = {
        left: target.left - GAP - card.width >= EDGE,
        right: target.left + target.width + GAP + card.width <= view.width - EDGE,
        top: target.top - GAP - card.height >= EDGE,
    };
    const middle = target.left + target.width / 2;
    const above = (): Placement => {
        const left = clamp(Math.round(middle - card.width / 2), EDGE, view.width - card.width - EDGE);
        return { left, top: target.top - GAP - card.height, side: 'top', arrow: clamp(middle - left, 18, card.width - 18) };
    };
    // Yatay çubuk üstünden, paneller yanından anlatılır.
    if (target.width > target.height * 3 && fits.top) {
        return above();
    }
    const order: ('left' | 'right')[] = middle > view.width / 2 ? ['left', 'right'] : ['right', 'left'];
    const side = order.find(candidate => fits[candidate]);
    return side ? beside(side) : fits.top ? above() : center;
}

export type Target = 'agent' | 'changes' | 'dock' | 'files';
export interface Step { target: Target; icon: string; tone: string; title: string; text: string; tip: string }

export const STEPS: Step[] = [
    {
        target: 'agent', icon: 'sparkle', tone: 'info', title: tr('Ajanını seç'),
        text: tr('Bu bilgisayarda kurulu ajanlar burada. Birine tıkla; kendi girişinle terminalde açılır.'),
        tip: tr('Listede yoksa komutunu arama kutusuna yazıp Enter’a bas.'),
    },
    {
        target: 'changes', icon: 'diff', tone: 'purple', title: tr('Değişiklikleri incele'),
        text: tr('Ajan bitince değişen dosyalar burada. Riskli olanlar öne çıkar; her birini tut veya geri al.'),
        tip: tr('Claude Code dışındaki ajanlarda görevden önce “Görevi başlat”a bas.'),
    },
    {
        target: 'dock', icon: 'beaker', tone: 'ok', title: tr('Testle doğrula'),
        text: tr('Projende test varsa alttaki çubukta “Test bağla” çıkar. Önce ve sonra sonuçları görev kartında karşılaştırılır.'),
        tip: tr('Test kırılırsa tek tuşla hatayı ajana geri gönderirsin.'),
    },
    {
        target: 'files', icon: 'files', tone: 'mid', title: tr('Korkmadan dene'),
        text: tr('Beğenmediğin bir görevin öncesine dönebilirsin. Dokunulmasını istemediğin dosyaya sağ tıklayıp yasak bölgeye ekle.'),
        tip: tr('Bu turu Menü → Yardım → Tanıtım turu ile yeniden açabilirsin.'),
    },
];

export type Item = 'agent' | 'task' | 'decide' | 'test';
export const ITEMS: [Item, string][] = [
    ['agent', tr('Bir ajan veya terminal başlat')], ['task', tr('Ajana küçük bir görev ver')],
    ['decide', tr('Bir değişikliği tut veya geri al')], ['test', tr('Testi çalıştır')],
];

/** Turdan sonra yapılmış liste maddeleri. */
export function checklist(since: string, now: { agent: boolean; tasks: { startedAt: string; decided: boolean }[]; tests: string[] }): Item[] {
    const after = (time: string) => Date.parse(time) >= Date.parse(since);
    const tasks = now.tasks.filter(task => after(task.startedAt));
    const done: Record<Item, boolean> = {
        agent: now.agent, task: tasks.length > 0, decide: tasks.some(task => task.decided), test: now.tests.some(after),
    };
    return ITEMS.map(([item]) => item).filter(item => done[item]);
}

export const TOUR_KEY = 'patchway.tour';
/** Turu görmüş kullanıcının kaydı. */
export interface TourState { since: string; done: Item[]; hidden: boolean }

export function parseTour(text: string | null): TourState | undefined {
    try {
        const value = JSON.parse(text ?? 'null');
        return typeof value?.since === 'string' ? {
            since: value.since, hidden: value.hidden === true,
            done: ITEMS.map(([item]) => item).filter(item => Array.isArray(value.done) && value.done.includes(item)),
        } : undefined;
    } catch {
        return undefined;
    }
}
