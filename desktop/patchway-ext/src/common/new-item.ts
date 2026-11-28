import { tr } from './i18n.js';
export type NewKind = 'file' | 'ts' | 'react' | 'folder';
export interface NewItem {
    kind: NewKind;
    /** Seçili klasöre göre yol; parçalar `/` ile ayrılır. */
    path: string;
    content: string;
}

export const KINDS: { kind: NewKind; label: string; hint: string; sample: string }[] = [
    { kind: 'file', label: tr('Dosya'), hint: tr('uzantısını sen yaz'), sample: 'dosya' },
    { kind: 'ts', label: tr('TypeScript'), hint: '.ts', sample: 'a.ts' },
    { kind: 'react', label: tr('React bileşeni'), hint: '.tsx, iskeletle', sample: 'a.tsx' },
    { kind: 'folder', label: tr('Klasör'), hint: tr('veya sona / ekle'), sample: 'klasor' },
];

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

function segmentError(name: string): string | undefined {
    if (!name || name === '.' || name === '..') {
        return tr('Boş, "." veya ".." parçası olamaz.');
    }
    if (/[:*?"<>|\u0000-\u001f]/.test(name)) {
        return tr('Adda : * ? " < > | kullanılamaz.');
    }
    if (name !== name.trim() || name.endsWith('.')) {
        return tr('Ad boşlukla başlayıp bitemez, nokta ile bitemez.');
    }
    return RESERVED.test(name) ? tr('"{0}" Windows tarafından ayrılmış.', name) : undefined;
}

function componentName(file: string): string {
    const name = file.replace(/\.tsx$/i, '').split(/[^\p{L}\p{N}]+/u)
        .map(word => word.charAt(0).toLocaleUpperCase('tr-TR') + word.slice(1)).join('');
    return /^\p{L}/u.test(name) ? name : `Bilesen${name}`;
}

/**
 * Yazılan adı yoruma çevirir. Tür seçilmediyse addan anlaşılır:
 * sondaki `/` klasör, `.ts` TypeScript, `.tsx` React bileşeni demektir.
 */
export function planNewItem(input: string, chosen?: NewKind): NewItem | { error: string } {
    let path = input.trim().replace(/\\/g, '/');
    if (!path) {
        return { error: tr('Bir ad yaz.') };
    }
    const trailing = path.endsWith('/');
    path = trailing ? path.slice(0, -1) : path;
    const kind = chosen ?? (trailing ? 'folder' : /\.tsx$/i.test(path) ? 'react' : /\.ts$/i.test(path) ? 'ts' : 'file');
    const extension = kind === 'ts' ? '.ts' : kind === 'react' ? '.tsx' : '';
    const parts = path.split('/');
    const last = parts.at(-1)!;
    if (extension && /^\.tsx?$/i.test(last)) {
        return { error: tr('Uzantıdan önce bir ad yaz.') };
    }
    if (extension && last && !last.toLowerCase().endsWith(extension)) {
        parts[parts.length - 1] = last + extension;
    }
    const error = parts.map(segmentError).find(Boolean);
    if (error) {
        return { error };
    }
    let content = '';
    if (kind === 'react') {
        const name = componentName(parts.at(-1)!);
        content = `export function ${name}() {\n  return <div>${name}</div>;\n}\n`;
    }
    return { kind, path: parts.join('/'), content };
}
