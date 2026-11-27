import { LOGOS } from './language-logos.js';

/** Dil dosyaları logolarıyla, diğerleri kutusuz düz simgelerle gösterilir. Renkler koyu ve açık zeminde okunacak orta tonlardır. */
const glyph = (color: string, mark: string) =>
    `<g fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${mark}</g>`;
const sheet = (color: string, mark = '') =>
    glyph(color, `<path d="M3.500 1.500h6l3 3v10h-9z"/><path d="M9.500 1.500v3h3"/>${mark}`);
const folder = (color: string, mark = '') =>
    glyph(color, `<path d="M1.500 3.500h4.200l1.500 1.700h7.300v7.800h-13z"/>${mark}`);

/** Dil simgesi: harfleri renkli yazar. */
const word = (color: string, letters: string) =>
    `<text x="8" y="12" text-anchor="middle" font-family="Segoe UI,sans-serif" font-weight="700" font-size="${[12.5, 10, 8][letters.length - 1]}" fill="${color}">${letters}</text>`;

const GREEN = '#4c9f45', ORANGE = '#d9772e', RED = '#d9534f';
const BLUE = '#3f8cf3', TEAL = '#1fa38f', AMBER = '#c4941f', ROSE = '#e0607a', VIOLET = '#9a7be8', GREY = '#8a8f99';

export const ICONS = {
    test: glyph(TEAL, '<path d="M6 2v4.500L2.800 12.500c-.4.8 0 1.500.9 1.500h8.600c.9 0 1.300-.7.9-1.500L10 6.500V2M5 2h6M4.500 10h7"/>'),
    json: glyph(AMBER, '<path d="M6 2.5c-3 0-.7 4.300-3.500 5.500 2.800 1.200.5 5.500 3.500 5.5M10 2.500c3 0 .7 4.300 3.500 5.500-2.800 1.200-.5 5.5-3.5 5.5"/>'),
    package: glyph(ROSE, '<path d="M8 1.500l5.500 3v7l-5.500 3-5.500-3v-7zM2.5 4.500L8 7.500l5.5-3M8 7.500v7"/>'),
    config: glyph(VIOLET, '<path d="M2 5h12M2 11h12"/><circle cx="6" cy="5" r="1.8"/><circle cx="10" cy="11" r="1.8"/>'),
    lock: glyph(GREY, '<path d="M3.500 7.500h9v6h-9zM5.500 7.500v-2a2.500 2.500 0 0 1 5 0v2"/>'),
    doc: sheet(BLUE, '<path d="M5.500 8h5M5.500 11h5"/>'),
    style: glyph(VIOLET, '<path d="M6 2.500L4.500 13.500M11.500 2.500L10 13.500M2.500 6h11.500M2 10.500h11.500"/>'),
    markup: glyph(ROSE, '<path d="M5 4.500L1.500 8 5 11.500M11 4.500L14.500 8 11 11.500"/>'),
    image: glyph(TEAL, '<path d="M2 2.500h12v11H2zM2.500 12l3.500-4 2.5 2.5 2-2 3 3.5"/>'),
    header: word(VIOLET, 'H'),
    pdf: word(RED, 'pdf'),
    shell: glyph(GREEN, '<path d="M2.500 3.500L7 8l-4.500 4.500M8.500 12.500h5"/>'),
    database: glyph(AMBER, '<ellipse cx="8" cy="4" rx="5.500" ry="2.200"/><path d="M2.500 4v8c0 1.200 2.500 2.2 5.500 2.2s5.500-1 5.500-2.2V4M2.500 8c0 1.200 2.500 2.200 5.500 2.200S13.500 9.200 13.500 8"/>'),
    table: glyph(GREEN, '<path d="M2 3h12v10H2zM2 6.500h12M2 10h12M6.500 3v10"/>'),
    archive: glyph(GREY, '<path d="M2 3h12v3H2zM3 6v7.500h10V6M6.500 8.500h3"/>'),
    file: sheet(GREY),
    folder: folder(GREY),
    source: folder(BLUE),
    tests: folder(TEAL),
    vendor: folder('#8a8f9980'),
};
export type IconKey = keyof typeof ICONS | keyof typeof LOGOS;

const FOLDERS: Record<string, IconKey> = {
    src: 'source', source: 'source', test: 'tests', tests: 'tests', __tests__: 'tests', e2e: 'tests',
    node_modules: 'vendor', dist: 'vendor', build: 'vendor', lib: 'folder',
};
const EXTENSIONS: Record<string, IconKey> = {
    ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'react', jsx: 'react', js: 'js', mjs: 'js', cjs: 'js', json: 'json', jsonc: 'json',
    md: 'markdown', mdx: 'markdown', txt: 'doc', css: 'css', scss: 'sass', sass: 'sass', less: 'style', html: 'html', htm: 'html',
    xml: 'markup', vue: 'vue', svelte: 'svelte',
    c: 'c', h: 'header', hpp: 'header', hh: 'header', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', cs: 'csharp',
    py: 'python', pyw: 'python', pyi: 'python', ipynb: 'python', java: 'java', kt: 'kotlin', kts: 'kotlin', go: 'go', rs: 'rust',
    rb: 'ruby', php: 'php', swift: 'swift', dart: 'dart', lua: 'lua', r: 'rlang',
    sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell', psm1: 'powershell', bat: 'shell', cmd: 'shell',
    sql: 'database', db: 'database', sqlite: 'database', csv: 'table', tsv: 'table', xls: 'table', xlsx: 'table',
    pdf: 'pdf', zip: 'archive', tar: 'archive', gz: 'archive', rar: 'archive', '7z': 'archive', jar: 'archive',
    png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image', webp: 'image', ico: 'image',
    yml: 'config', yaml: 'config', toml: 'config', ini: 'config', lock: 'lock',
};

/** Uzantısından önce adıyla tanınan dosyalar. */
const NAMES: Record<string, IconKey> = {
    'package.json': 'package', 'requirements.txt': 'package', 'pyproject.toml': 'package', 'cargo.toml': 'package',
    'go.mod': 'package', 'pom.xml': 'package', 'package-lock.json': 'lock', 'cargo.lock': 'lock',
    dockerfile: 'docker', 'docker-compose.yml': 'docker', 'docker-compose.yaml': 'docker', 'compose.yaml': 'docker',
    makefile: 'config', 'cmakelists.txt': 'config',
};

export function iconFor(name: string, isFolder: boolean): IconKey {
    const lower = name.toLowerCase();
    if (isFolder) {
        return FOLDERS[lower] ?? 'folder';
    }
    if (NAMES[lower]) {
        return NAMES[lower];
    }
    if (lower === '.env' || lower.startsWith('.env.')) {
        return 'lock';
    }
    if (lower.startsWith('.git')) {
        return 'git';
    }
    if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(lower)) {
        return 'test';
    }
    if (/^tsconfig.*\.json$|\.config\.[cm]?[jt]s$/.test(lower)) {
        return 'config';
    }
    return EXTENSIONS[lower.split('.').pop()!] ?? 'file';
}
