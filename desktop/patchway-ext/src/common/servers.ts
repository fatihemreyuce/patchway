/*
 * Geliştirme sunucuları: projedeki uzun süren komutlar tek yerden başlatılır, izlenir ve durdurulur.
 * Hiçbiri kendiliğinden başlamaz. Eklenen komutlar depoya yazılmaz; depodaki bir dosyanın komut
 * çalıştırabilmesi güvenli olmazdı.
 */
import { oneLine } from './handoff.js';
import { tr } from './i18n.js';

export interface ServerSpec {
    id: string;
    name: string;
    command: string;
    /** Kullanıcının eklediği komut; silinebilir. */
    custom?: boolean;
}

export type ServerStatus = 'on' | 'off' | 'err';

export interface ServerState {
    id: string;
    status: ServerStatus;
    /** Çıktıda görülen yerel adres. */
    url?: string;
    startedAt?: number;
    exitCode?: number | null;
    /** Son hata gibi görünen satır. */
    problem?: string;
}

export interface LogLine { at: number; text: string; error?: boolean }

export const SERVER_REPORT = '.patchway/sunucu-hatasi.md';

/** Uzun süre çalışan betik adları. */
const LASTING = /^(dev|start|serve|watch|preview|api|server|storybook)$|^(dev|start|serve|watch)[:-]|:(dev|watch|serve)$/;

export type Runner = 'npm' | 'pnpm' | 'yarn' | 'bun';

export const runnerFor = (files: string[]): Runner =>
    files.includes('pnpm-lock.yaml') ? 'pnpm' : files.includes('yarn.lock') ? 'yarn'
        : files.includes('bun.lock') || files.includes('bun.lockb') ? 'bun' : 'npm';

export function suggestServers(packageJson: string | undefined, runner: Runner = 'npm'): ServerSpec[] {
    try {
        const scripts = JSON.parse(packageJson ?? 'null')?.scripts ?? {};
        return Object.keys(scripts).filter(name => LASTING.test(name) && /^[\w:.-]+$/.test(name))
            .map(name => ({ id: `script:${name}`, name, command: `${runner} run ${name}` }));
    } catch {
        return [];
    }
}

export function parseServers(raw: string | null): ServerSpec[] {
    let saved: any;
    try {
        saved = JSON.parse(raw ?? '[]');
    } catch {
        saved = [];
    }
    return (Array.isArray(saved) ? saved : []).flatMap(item =>
        typeof item?.id === 'string' && typeof item.name === 'string' && typeof item.command === 'string' && item.command.trim()
            ? [{ id: item.id, name: item.name, command: item.command, custom: true }] : []);
}

/** Terminal renk ve imleç kodları. */
export const plain = (text: string): string => text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b[@-_]/g, '');

/** Satırdaki yerel adres; yalnızca bu bilgisayarın adresleri alınır. */
export function localAddress(line: string): string | undefined {
    const url = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):\d{2,5}[^\s'"<>)\]]*/i.exec(line)?.[0];
    if (url) {
        return url.replace(/\/\/(0\.0\.0\.0|\[::\])/, '//localhost').replace(/[.,;]+$/, '');
    }
    const port = /\b(?:listening|running|started|ready|server)\b[^\n]*?\bport\s*:?\s*(\d{2,5})\b/i.exec(line)?.[1];
    return port ? `http://localhost:${port}/` : undefined;
}

export const looksWrong = (line: string): boolean =>
    /(^|\s)(✕|✖|✗)\s|\b(error|exception|unhandled|failed|EADDRINUSE|ENOENT)\b|\bFAIL\b/i.test(line) && !/\b0 (errors?|failed)\b/i.test(line);

/** Ajana verilen rapor: komut, çıkış kodu ve çıktının sonu. */
export const serverReport = (spec: ServerSpec, state: ServerState, lines: LogLine[]): string => [
    `# ${tr('Sunucu hatası')}`,
    '',
    `- ${tr('Komut')}: \`${spec.command}\``,
    `- ${tr('Durum')}: ${state.status === 'on' ? tr('Çalışıyor') : tr('Durdu (kod {0})', state.exitCode ?? '?')}`,
    '',
    '```text',
    ...lines.slice(-80).map(line => line.text.replaceAll('```', "'''")),
    '```',
    '',
].join('\n');

/** Ajana yazılan tek satır; çıktı rapor dosyasındadır. */
export const serverPrompt = (spec: ServerSpec): string =>
    oneLine(tr('“{0}” komutu hata veriyor. Çıktı {1} dosyasında. Nedenini bul ve düzelt.', spec.command, SERVER_REPORT));
