/**
 * Patchway "yama" simgeleri: her tür, dikişli küçük bir kumaş parçası üzerinde bir işarettir.
 * Klasörler katlanmış kumaş olarak çizilir.
 */
const patch = (color: string, mark: string) =>
    `<rect x="1" y="1" width="14" height="14" rx="3.5" fill="${color}" fill-opacity=".16"/>` +
    `<rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="none" stroke="${color}" stroke-opacity=".55" stroke-dasharray="2.2 1.6"/>` +
    `<g fill="none" stroke="${color}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${mark}</g>`;
const folder = (color: string, mark = '') =>
    `<path d="M1.5 4.2c0-.7.5-1.2 1.200-1.200h3.300l1.600 1.800h5.700c.7 0 1.200.5 1.200 1.200v6.300c0 .7-.5 1.200-1.200 1.200H2.7c-.7 0-1.200-.5-1.200-1.200z" fill="${color}" fill-opacity=".18" stroke="${color}" stroke-width="1.2"/>` +
    `<path d="M3.600 7.200h8.800" stroke="${color}" stroke-width="1" stroke-dasharray="1.600 1.400" opacity=".8"/>` +
    (mark && `<g fill="none" stroke="${color}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">${mark}</g>`);

const BLUE = '#8ec5ff', TEAL = '#6fd0b4', AMBER = '#f4b860', ROSE = '#f2788f', VIOLET = '#a7a4ff', GREY = '#a7a2ba';

export const ICONS = {
    // T ve S harfleri çizgiyle
    ts: patch(BLUE, '<path d="M3.800 6h3.800M5.700 6v5.200M12.2 6.400c-1.8-1-3.400.8-1.600 1.9l.9.5c1.700 1.100.2 3.100-1.8 2.100"/>'),
    js: patch(AMBER, '<path d="M6.4 5.6v4.2c0 1.7-1.7 1.8-2.6.9M12.2 6.400c-1.8-1-3.400.8-1.600 1.9l.9.5c1.700 1.100.2 3.100-1.8 2.100"/>'),
    react: patch(TEAL, '<ellipse cx="8" cy="8" rx="4.6" ry="1.9"/><ellipse cx="8" cy="8" rx="4.6" ry="1.9" transform="rotate(60 8 8)"/><ellipse cx="8" cy="8" rx="4.6" ry="1.9" transform="rotate(-60 8 8)"/>'),
    test: patch(TEAL, '<path d="M6.600 4.200v3l-2.200 3.700c-.3.600 0 1 .7 1h5.800c.7 0 1-.4.7-1L9.400 7.200v-3M5.8 4.2h4.400"/>'),
    json: patch(AMBER, '<path d="M6.400 4.600c-2 0-.4 2.900-2.200 3.400 1.800.5.2 3.400 2.200 3.400M9.600 4.600c2 0 .4 2.900 2.200 3.400-1.8.5-.2 3.400-2.2 3.4"/>'),
    package: patch(ROSE, '<path d="M8 4l3.8 2v4L8 12l-3.800-2V6zM4.200 6L8 8l3.800-2M8 8v4"/>'),
    config: patch(VIOLET, '<path d="M4.200 6h7.6M4.2 10h7.6"/><circle cx="6.4" cy="6" r="1.3"/><circle cx="9.8" cy="10" r="1.3"/>'),
    lock: patch(GREY, '<path d="M5 7.500h6v4H5zM6.200 7.500V6a1.800 1.800 0 0 1 3.6 0v1.500"/>'),
    doc: patch(VIOLET, '<path d="M4.600 5.400h6.8M4.600 8h6.8M4.600 10.6h4"/>'),
    style: patch(VIOLET, '<path d="M6.600 4.400l-1 7.2M10.400 4.400l-1 7.2M4.600 6.600h7.2M4.2 9.4h7.2"/>'),
    markup: patch(ROSE, '<path d="M6 5.400L3.800 8 6 10.600M10 5.400L12.2 8 10 10.600"/>'),
    image: patch(TEAL, '<path d="M4 11.200l2.600-3 1.900 1.900 1.400-1.400 2.1 2.500"/><circle cx="10.2" cy="5.8" r="1"/>'),
    git: patch(ROSE, '<circle cx="5.600" cy="5" r="1.200"/><circle cx="5.600" cy="11" r="1.200"/><circle cx="10.6" cy="7" r="1.2"/><path d="M5.6 6.2v3.600M10.600 8.2c0 1.8-2.6 1.6-4 2.2"/>'),
    file: patch(GREY, '<path d="M5.400 4.400h3.4l2 2v5.2H5.400z"/>'),
    folder: folder(GREY),
    source: folder(BLUE),
    tests: folder(TEAL),
    vendor: folder('#6f6a85'),
};
export type IconKey = keyof typeof ICONS;

const FOLDERS: Record<string, IconKey> = {
    src: 'source', source: 'source', test: 'tests', tests: 'tests', __tests__: 'tests', e2e: 'tests',
    node_modules: 'vendor', dist: 'vendor', build: 'vendor', lib: 'folder',
};
const EXTENSIONS: Record<string, IconKey> = {
    ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'react', jsx: 'react', js: 'js', mjs: 'js', cjs: 'js', json: 'json', jsonc: 'json',
    md: 'doc', txt: 'doc', css: 'style', scss: 'style', less: 'style', html: 'markup', xml: 'markup', vue: 'markup',
    png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image', webp: 'image', ico: 'image',
    yml: 'config', yaml: 'config', toml: 'config', ini: 'config', lock: 'lock',
};

export function iconFor(name: string, isFolder: boolean): IconKey {
    const lower = name.toLowerCase();
    if (isFolder) {
        return FOLDERS[lower] ?? 'folder';
    }
    if (lower === 'package.json') {
        return 'package';
    }
    if (lower === 'package-lock.json' || lower === '.env' || lower.startsWith('.env.')) {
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
