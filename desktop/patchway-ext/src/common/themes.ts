/*
 * Temalar. Koyu ve Açık'ın renkleri style/tokens.css içindedir; diğerlerininki buradan üretilir.
 * Her tema yalnızca renk değil bir "malzeme"dir: zemin dokusu, köşe, çizgi ve başlık yazısı.
 * Dokular dışarıdan dosya indirmeden burada çizilir.
 */
import { tr } from './i18n.js';

export type ThemeGroup = 'classic' | 'material' | 'tradition' | 'workshop' | 'nostalgia' | 'plain';

export interface ThemeColors {
    base: string; pop: string; glass: string; line: string; text: string; dim: string; accent: string;
    /** Ana düğmenin geçiş renkleri ve üstündeki yazı. */
    goA: string; goB: string; onGo: string;
    hover: string; pick: string; green: string; red: string; warn: string; add: string; del: string;
    keyword: string; string: string; call: string;
}

export interface ThemeDef {
    id: string;
    type: 'dark' | 'light';
    group: ThemeGroup;
    name: string;
    note: string;
    colors: ThemeColors;
    /** CSS zemin katmanı. */
    texture: string;
    radius?: string;
    border?: 'dashed';
    heading?: string;
    glow?: string;
}

const svg = (width: number, height: number, body: string): string => `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'>${body}</svg>`)}")`;

/** İnce kâğıt veya tebeşir greni. */
const grain = (r: string, g: string, b: string, alpha: string, frequency = 0.85) => svg(220, 220,
    `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='3' stitchTiles='stitch'/>`
    + `<feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${alpha} 0'/></filter><rect width='220' height='220' filter='url(#n)'/>`);

const sky = (colors: string[], amount: number) => ['60vw 52vw at 2% -8%', '46vw 38vw at 45% 112%', '38vw 34vw at 102% -6%', '52vw 44vw at 104% 106%']
    .map((at, i) => `radial-gradient(${at}, color-mix(in srgb, ${colors[i]} ${Math.round(amount * [1, .7, .6, 1][i])}%, transparent), transparent 70%)`).join(', ');

const grid = (color: string, step: number) =>
    `linear-gradient(${color} 1px, transparent 1px) 0 0 / ${step}px ${step}px, linear-gradient(90deg, ${color} 1px, transparent 1px) 0 0 / ${step}px ${step}px`;

/** Ebru: suyun üstünde dalgalanan boya şeritleri. */
function marbling(): string {
    const paints = ['#1f4f8f', '#0e7c74', '#b8452f', '#d9a441', '#16285c', '#2a8f9c', '#7a2740'];
    let bands = '';
    for (let i = 0; i < 26; i++) {
        bands += `<path d='M-100 ${i * 36 - 40} C 200 ${i * 36 - 130}, 420 ${i * 36 + 90}, 700 ${i * 36 - 20} S 1100 ${i * 36 - 90}, 1400 ${i * 36 + 20}' stroke='${paints[(i * 3) % paints.length]}' stroke-width='${10 + (i * 7) % 24}' fill='none' opacity='.85'/>`;
    }
    return svg(1200, 800, `<filter id='w' x='-10%' y='-10%' width='120%' height='120%'><feTurbulence type='fractalNoise' baseFrequency='.006 .011' numOctaves='3' seed='8'/>`
        + `<feDisplacementMap in='SourceGraphic' scale='170' xChannelSelector='R' yChannelSelector='G'/></filter><g filter='url(#w)'>${bands}</g>`);
}

/** Çini: sekiz köşeli yıldız, lale yaprakları ve köşe halkaları. */
function tile(): string {
    const turns = [0, 90, 180, 270];
    const petal = (turn: number) => `<g transform='rotate(${turn} 48 48)'><path d='M48 36C40 26 42 15 48 8C54 15 56 26 48 36Z' fill='#1450a3'/><path d='M48 30C45 25 45 20 48 16C51 20 51 25 48 30Z' fill='#d2432f'/></g>`;
    const leaf = (turn: number) => `<g transform='rotate(${turn} 48 48)'><path d='M60 36C64 24 74 20 82 14C80 24 74 34 60 36Z' fill='#0d8f8a'/></g>`;
    const rings = [[0, 0], [96, 0], [0, 96], [96, 96]]
        .map(([x, y]) => `<circle cx='${x}' cy='${y}' r='11' fill='none' stroke='#1450a3' stroke-width='2.5'/><circle cx='${x}' cy='${y}' r='4' fill='#0d8f8a'/>`).join('');
    return svg(96, 96, `<g opacity='.55'>${turns.map(petal).join('')}${turns.map(leaf).join('')}`
        + `<path d='M48 36L51.5 44.5 60 48 51.5 51.5 48 60 44.5 51.5 36 48 44.5 44.5Z' fill='#d2432f'/>${rings}</g>`);
}

const SERIF = "Georgia, 'Times New Roman', serif";

const DARK_COLORS: ThemeColors = {
    base: '#080d1c', pop: '#161e3a', glass: '#111830cc', line: '#ffffff1c', text: '#eef2ff', dim: '#a3aecd', accent: '#7db3ff',
    goA: '#2864dc', goB: '#0a7f74', onGo: '#ffffff', hover: '#ffffff12', pick: '#ffffff1f', green: '#4fe0a8', red: '#ff8d9d', warn: '#ffc861',
    add: '#103a35', del: '#43202e', keyword: '#ff9d82', string: '#7ee2b8', call: '#a9c6ff',
};

/** Koyu temanın üstüne yalnızca değişen renkler yazılır. */
const colors = (change: Partial<ThemeColors>): ThemeColors => ({ ...DARK_COLORS, ...change });

export const THEMES: ThemeDef[] = [
    { id: 'dark', type: 'dark', group: 'classic', name: tr('Koyu'), note: tr('Cam ve derinlik; Patchway’in ilk görünümü.'), colors: DARK_COLORS,
        texture: sky(['#2563eb', '#0fb5a6', '#f2704f', '#3b2fb8'], 62) },
    { id: 'light', type: 'light', group: 'classic', name: tr('Açık'), note: tr('Aynı derinlik, gündüz ışığında.'),
        colors: colors({ base: '#e6ecfa', pop: '#ffffff', glass: '#ffffffb8', line: '#2a3c781f', text: '#131a33', dim: '#52608a', accent: '#1d4fd0', goB: '#08716a', hover: '#192d640f', pick: '#2563eb1f', green: '#08764f', red: '#b8233e', warn: '#8a5600', add: '#d3f0e4', del: '#f8dbe1', keyword: '#a53a18', string: '#0b6b3c', call: '#1d4fd0' }),
        texture: sky(['#8fb4ff', '#8ae6da', '#ffc2ae', '#c3c6ff'], 85) },
    { id: 'paper', type: 'light', group: 'material', name: tr('Kâğıt'), note: tr('Grenli kâğıt, koyu mürekkep, defter kenarı.'), radius: '8px', heading: SERIF,
        colors: colors({ base: '#efe6d3', pop: '#fbf5e8', glass: '#fbf5e8e6', line: '#cbb994', text: '#2c2418', dim: '#665a45', accent: '#8a4b14', goA: '#8a4b14', goB: '#6b5410', hover: '#8a4b1412', pick: '#d9c49a80', green: '#33600f', red: '#9c2c1b', warn: '#7d4f06', add: '#dfeac8', del: '#f3d5c8', keyword: '#963812', string: '#33600f', call: '#1c4f73' }),
        texture: `linear-gradient(90deg, transparent 5px, #b5533a59 5px 6px, transparent 6px), ${grain('.36', '.27', '.13', '.5')}` },
    { id: 'copper', type: 'dark', group: 'material', name: tr('Bakır'), note: tr('Oksitlenmiş bakır: yeşil pas ve sıcak metal parıltısı.'), radius: '14px',
        colors: colors({ base: '#10211f', pop: '#16302c', glass: '#142b28db', line: '#e39a6a40', text: '#f3e9e0', dim: '#b3c4bd', accent: '#f0a874', goA: '#9a4c22', goB: '#7d5a1c', hover: '#f0a87417', pick: '#f0a87430', green: '#7fe3c2', red: '#ff9c8f', warn: '#f2c46a', add: '#12463c', del: '#47261f', keyword: '#f0a874', string: '#8fe3c8', call: '#a8d4f0' }),
        texture: `radial-gradient(40% 46% at 6% 4%, #c8743f8f, transparent 70%), radial-gradient(36% 40% at 96% 96%, #b8652f80, transparent 70%), radial-gradient(44% 50% at 76% 8%, #2f9c8670, transparent 70%), ${grain('.45', '.85', '.74', '.34', .55)}` },
    { id: 'ebru', type: 'dark', group: 'tradition', name: tr('Ebru'), note: tr('Suyun üstünde dalgalanan boya; paneller buzlu cam.'), radius: '22px', heading: SERIF,
        colors: colors({ base: '#0b1233', pop: '#10173a', glass: '#0d1436d9', line: '#f1e3c433', text: '#f4eee0', dim: '#bfc3de', accent: '#f0bd57', goA: '#a83b27', goB: '#8a5a08', hover: '#f4eee014', pick: '#f0bd5733', green: '#7fe0bc', red: '#ffa08c', warn: '#f0bd57', add: '#11403f', del: '#4a1f2e', keyword: '#ffa08c', string: '#9fe0c4', call: '#9cc6ff' }),
        texture: `${marbling()} center / cover no-repeat` },
    { id: 'cini', type: 'light', group: 'tradition', name: tr('Çini'), note: tr('Beyaz sır üstüne kobalt, firuze ve mercan.'), radius: '12px', heading: SERIF,
        colors: colors({ base: '#e9f0f4', pop: '#fdfefe', glass: '#fdfefef2', line: '#1450a340', text: '#0c2146', dim: '#44587c', accent: '#1450a3', goA: '#1450a3', goB: '#0a6f6b', hover: '#1450a30f', pick: '#0d8f8a2e', green: '#07695f', red: '#ad2c1b', warn: '#885000', add: '#d5eeea', del: '#f9ddd7', keyword: '#ad2c1b', string: '#07695f', call: '#1450a3' }),
        texture: tile() },
    { id: 'blueprint', type: 'dark', group: 'workshop', name: tr('Mavi Kopya'), note: tr('Mimar çizimi: kareli zemin, ince çizgi, kesik kenar.'), radius: '3px', border: 'dashed', heading: "Bahnschrift, 'DIN Alternate', sans-serif",
        colors: colors({ base: '#0d3a75', pop: '#0f3f7e', glass: '#0f3f7ee0', line: '#bcd8ff80', text: '#f0f7ff', dim: '#bdd4f5', accent: '#ffffff', goA: '#e8f2ff', goB: '#e8f2ff', onGo: '#0b3266', hover: '#ffffff17', pick: '#ffffff2b', green: '#9ff5c8', red: '#ffc0c6', warn: '#ffe08a', add: '#14605f', del: '#5c3360', keyword: '#ffd9a0', string: '#b4f5d4', call: '#ffffff' }),
        texture: `${grid('#ffffff24', 120)}, ${grid('#ffffff12', 24)}` },
    { id: 'chalk', type: 'dark', group: 'workshop', name: tr('Karatahta'), note: tr('Yeşil tahta, tebeşir tozu, el yazısı başlıklar.'), radius: '14px 6px 16px 5px', heading: "'Segoe Print', 'Chalkboard SE', 'Comic Neue', cursive",
        colors: colors({ base: '#1f3a30', pop: '#223f34', glass: '#223f34e6', line: '#eef3e24d', text: '#f1f4e8', dim: '#bfd0c0', accent: '#ffe58a', goA: '#ffe58a', goB: '#ffe58a', onGo: '#1d3329', hover: '#ffffff14', pick: '#ffffff24', green: '#b6f0a8', red: '#ffb3a6', warn: '#ffe58a', add: '#315f3f', del: '#5d3d38', keyword: '#ffc2a0', string: '#c8f2b0', call: '#aedcff' }),
        texture: `radial-gradient(38% 22% at 22% 30%, #ffffff17, transparent 70%), radial-gradient(30% 16% at 76% 78%, #ffffff14, transparent 70%), ${grain('.95', '.97', '.9', '.22', .7)}` },
    { id: 'amber', type: 'dark', group: 'nostalgia', name: tr('Kehribar'), note: tr('Eski ekran fosforu: tarama çizgileri ve hafif ışıma.'), radius: '6px', heading: "'Cascadia Code', Consolas, monospace", glow: '0 0 6px #ff9d0073',
        colors: colors({ base: '#0e0800', pop: '#170e01', glass: '#170e01eb', line: '#ffb33847', text: '#ffc15e', dim: '#c8923f', accent: '#ffd98f', goA: '#ffb338', goB: '#ffb338', onGo: '#190d00', hover: '#ffb33817', pick: '#ffb3382e', green: '#d6e86a', red: '#ff8a66', warn: '#ffe08a', add: '#2c3104', del: '#44160a', keyword: '#fff0c9', string: '#d6e86a', call: '#ffd98f' }),
        texture: 'repeating-linear-gradient(0deg, #ffb3381c 0 1px, transparent 1px 4px), radial-gradient(75% 80% at 50% 50%, #ff9d001f, transparent 75%)' },
    { id: 'riso', type: 'light', group: 'nostalgia', name: tr('Riso Baskı'), note: tr('İki mürekkepli baskı: krem kâğıt, mavi ve floresan pembe.'), radius: '4px', heading: "Bahnschrift, 'Arial Narrow', sans-serif",
        colors: colors({ base: '#f3ede0', pop: '#fbf7ec', glass: '#fbf7ecf0', line: '#2336a880', text: '#17247a', dim: '#4a549a', accent: '#c4125f', goA: '#c4125f', goB: '#c4125f', hover: '#2336a812', pick: '#ff4f9a33', green: '#07675a', red: '#b80f55', warn: '#8a4a00', add: '#d3ecdf', del: '#ffd6e6', keyword: '#b80f55', string: '#07675a', call: '#2336a8' }),
        texture: `radial-gradient(34% 44% at 4% 0, #ff4f9a8c, transparent 70%), radial-gradient(40% 48% at 100% 100%, #2f55d48c, transparent 70%), radial-gradient(#2336a838 1.1px, transparent 1.5px) 0 0 / 7px 7px, ${grain('.1', '.14', '.4', '.3')}` },
    { id: 'midnight', type: 'dark', group: 'plain', name: tr('Gece Yarısı'), note: tr('Tam siyah; OLED ekran ve gece çalışması.'),
        colors: colors({ base: '#000000', pop: '#101319', glass: '#0a0c10', line: '#222833', text: '#e6e9f0', dim: '#98a1b2', accent: '#6ea8ff', hover: '#141922', pick: '#1a2332' }), texture: 'none' },
    { id: 'contrast', type: 'dark', group: 'plain', name: tr('Yüksek karşıtlık'), note: tr('Net çizgiler; eklenen mavi, silinen turuncu.'),
        colors: colors({ base: '#000000', pop: '#000000', glass: '#000000', line: '#ffffff', text: '#ffffff', dim: '#e0e0e0', accent: '#ffe14d', goA: '#0050b3', goB: '#0050b3', hover: '#1f1f1f', pick: '#333333', green: '#6cc0ff', red: '#ffa24d', warn: '#ffe14d', add: '#003a75', del: '#6b3300', keyword: '#ffb86b', string: '#8fd4ff', call: '#ffe14d' }), texture: 'none' },
];

export const THEME_GROUPS: [ThemeGroup, string][] = [
    ['classic', tr('Klasik')], ['material', tr('Malzeme')], ['tradition', tr('Gelenek')], ['workshop', tr('Atölye')], ['nostalgia', tr('Nostalji')], ['plain', tr('Sade')],
];

/** Theia'daki tema kimliği; Koyu ve Açık eski kimliklerini korur. */
export const themeId = (def: ThemeDef): string => def.id === 'dark' ? 'patchway' : `patchway-${def.id}`;

export const themeById = (id: string | undefined): ThemeDef | undefined => THEMES.find(def => themeId(def) === id);

/** Ana düğme için seçilebilen vurgu renkleri; boş değer temanın rengidir. Hepsinde beyaz yazı okunur. */
export const ACCENTS: [string, string][] = [
    ['', tr('Temanın rengi')], ['#2864dc', tr('Mavi')], ['#0a7a70', tr('Turkuaz')], ['#7347d6', tr('Mor')], ['#b92f66', tr('Pembe')], ['#9a4c08', tr('Turuncu')],
];

const variables = (def: ThemeDef): string => {
    const c = def.colors;
    const values: Record<string, string> = {
        base: c.base, pop: c.pop, glass: c.glass, 'glass-strong': def.type === 'light' || def.texture !== 'none' ? `color-mix(in srgb, ${c.pop} 94%, transparent)` : c.pop,
        line: c.line, shine: def.type === 'light' ? '#ffffffb0' : '#ffffff14', shadow: def.type === 'light' ? '0 20px 44px -22px #28386e66' : '0 22px 50px -20px #000000a6',
        dim: c.dim, accent: c.accent, fill: c.text, 'on-fill': c.pop, hover: c.hover, pick: c.pick, add: c.add, del: c.del,
        green: c.green, red: c.red, warn: c.warn, 'go-a': c.goA, 'go-b': c.goB, 'on-go': c.onGo, radius: def.radius ?? '20px',
        border: def.border ?? 'solid', head: def.heading ?? 'inherit', glow: def.glow ?? 'none', tex: def.texture, text: c.text,
    };
    return Object.entries(values).map(([name, value]) => `--pw-${name}: ${value};`).join(' ');
};

/** Klasik iki temanın dışındakilerin gövde renkleri ve bütün temaların kart renkleri. */
export const themeCss = (): string => THEMES.map(def => {
    const card = `.pw-theme-card[data-theme-card='${def.id}']`;
    const body = def.group === 'classic' ? '' : `body[data-pw-theme='${def.id}'][data-pw-theme], `;
    return `${body}${card} { ${variables(def)} }`;
}).join('\n');
