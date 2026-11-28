import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { injectable } from '@theia/core/shared/inversify';
import { Duel, DuelFile } from '../common/protocol.js';
import { tr } from '../common/i18n.js';

const PREFIX = 'patchway-duello-';
const same = (a: string, b: string) => relative(a, b) === '';

/** Düellodaki ajanların her biri deponun ayrı bir çalışma klasöründe (worktree) çalışır. */
@injectable()
export class DuelService implements Duel {

    async create(root: string, count: number): Promise<{ base: string; folders: string[]; dirty: boolean }> {
        const top = (await this.git(root, ['rev-parse', '--show-toplevel']).catch(() => '')).trim();
        if (!top || !same(realpathSync.native(top), realpathSync.native(root))) {
            throw new Error(tr('Düello için açık klasör bir Git deposunun kökü olmalı.'));
        }
        const base = (await this.git(root, ['rev-parse', '--verify', 'HEAD']).catch(() => {
            throw new Error(tr('Düello için depoda en az bir commit olmalı.'));
        })).trim();
        const dirty = !!(await this.git(root, ['status', '--porcelain'])).trim();
        const parent = realpathSync.native(await mkdtemp(join(tmpdir(), PREFIX)));
        const folders: string[] = [];
        for (let i = 0; i < Math.min(Math.max(count, 2), 4); i++) {
            const folder = join(parent, String.fromCharCode(97 + i));
            await this.git(root, ['worktree', 'add', '-q', '--detach', folder, base]);
            folders.push(folder);
        }
        return { base, folders, dirty };
    }

    async changes(folder: string, base: string): Promise<DuelFile[]> {
        await this.stage(folder);
        const output = await this.git(folder, ['diff', '--cached', '--numstat', '--no-renames', '-z', base]);
        return output.split('\0').filter(Boolean).map(line => {
            const [added, removed, ...path] = line.split('\t');
            const count = (value: string) => value === '-' ? undefined : Number(value);
            return { path: path.join('\t'), added: count(added), removed: count(removed) };
        });
    }

    async apply(root: string, folder: string, base: string): Promise<void> {
        await this.stage(folder);
        const parent = dirname(folder);
        const patch = join(parent, `${basename(folder)}.patch`);
        await this.git(folder, ['diff', '--cached', '--binary', '--no-renames', `--output=${patch}`, base]);
        try {
            await this.git(root, ['apply', '--whitespace=nowarn', patch]);
        } catch (error) {
            throw new Error(tr('Fark uygulanamadı, dosyalara dokunulmadı: {0}', (error as Error).message));
        } finally {
            await rm(patch, { force: true });
        }
    }

    async remove(root: string, folders: string[]): Promise<void> {
        folders.forEach(folder => this.assertOwn(folder));
        for (const folder of folders) {
            await this.git(root, ['worktree', 'remove', '--force', folder]).catch(async () => {
                await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
                await this.git(root, ['worktree', 'prune']);
            });
        }
        for (const parent of new Set(folders.map(folder => dirname(folder)))) {
            await rmdir(parent).catch(() => undefined);
        }
    }

    /** Yalnızca bu servisin geçici klasörde açtığı yollar değiştirilir veya silinir. */
    protected assertOwn(folder: string): void {
        const parent = dirname(resolve(folder));
        if (!basename(parent).startsWith(PREFIX) || !same(dirname(parent), realpathSync.native(tmpdir())) || !/^[a-d]$/.test(basename(folder))) {
            throw new Error(tr('Düello klasörü değil: {0}', folder));
        }
    }

    /** Yeni ve silinen dosyalar da farka girsin diye her şey o klasörün kendi dizinine alınır. */
    protected async stage(folder: string): Promise<void> {
        this.assertOwn(folder);
        await this.git(folder, ['add', '-A', '--', '.', ':(exclude).patchway']);
    }

    protected git(folder: string, args: string[]): Promise<string> {
        return new Promise((done, fail) => {
            execFile('git', ['-C', folder, ...args], {
                encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120000, windowsHide: true,
                env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
            }, (error, stdout, stderr) => error ? fail(new Error((stderr || stdout || error.message).trim())) : done(stdout));
        });
    }
}
