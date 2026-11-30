import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { injectable } from '@theia/core/shared/inversify';
import { GitCommit, GitFile, parseLog, parseNumstat, parseStatus } from '../common/git.js';
import { validRemote } from '../common/commit-writer.js';
import { Git, GitRepository } from '../common/protocol.js';
import { tr } from '../common/i18n.js';
import { AddedLine, addedLines, scanLines, SecretFinding } from '../common/secrets.js';

/** Satırları sayılacak en büyük yeni dosya. */
const COUNTED = 1024 * 1024;
/** Geçmişte gösterilen commit sayısı. */
const HISTORY = 20;

@injectable()
export class GitService implements Git {

    async status(folder: string): Promise<GitRepository | undefined> {
        let root: string;
        try {
            root = (await this.run(folder, ['rev-parse', '--show-toplevel'])).trim();
        } catch {
            return undefined;
        }
        // Yalnızca açık klasörün altı listelenir; yollar depo köküne göredir.
        const output = await this.run(folder, ['status', '--porcelain=v1', '-z', '-b', '--untracked-files=all', '--', '.']);
        const status = parseStatus(output);
        // Henüz commit yoksa HEAD de yoktur; sayılar boş kalır.
        const counts = parseNumstat(await this.run(folder, ['diff', '--numstat', '-z', '-M', 'HEAD', '--', '.']).catch(() => ''));
        for (const file of status.files) {
            Object.assign(file, counts[file.path] ?? (file.state === 'untracked' ? await this.lines(join(root, file.path)) : undefined));
        }
        const remote = (await this.run(root, ['remote', 'get-url', 'origin']).catch(() => '')).trim();
        return { root, ...status, ...(remote ? { remote } : {}) };
    }

    async init(folder: string): Promise<void> {
        await this.run(folder, ['init', '-b', 'main']);
    }

    async setRemote(root: string, url: string): Promise<void> {
        if (!validRemote(url)) {
            throw new Error(tr('Adres https://, ssh:// veya git@sunucu:depo biçiminde olmalı.'));
        }
        const known = (await this.run(root, ['remote'])).split('\n').includes('origin');
        await this.run(root, ['remote', known ? 'set-url' : 'add', 'origin', url]);
    }

    /** Seçili dosyaların son commit'e göre farkı; yeni dosyalar içerikleriyle verilir. */
    async diff(root: string, files: GitFile[]): Promise<string> {
        const fresh = files.filter(file => file.state === 'untracked');
        const tracked = files.filter(file => file.state !== 'untracked').flatMap(file => file.from ? [file.from, file.path] : [file.path]);
        let text = tracked.length
            ? await this.run(root, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '-M', 'HEAD', '--', ...tracked])
                // Henüz commit yoksa hazırlanmış dosyalar gösterilir.
                .catch(() => this.run(root, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--cached', '--', ...tracked]))
            : '';
        for (const file of fresh) {
            const content = await this.text(join(root, file.path));
            text += `\nyeni dosya: ${file.path}\n${content === undefined ? tr('(ikili veya büyük dosya)') : content.replace(/^/gm, '+')}\n`;
        }
        return text;
    }

    async secrets(root: string, files: GitFile[]): Promise<SecretFinding[]> {
        const lines: AddedLine[] = [];
        const tracked = files.filter(file => file.state !== 'untracked').flatMap(file => file.from ? [file.from, file.path] : [file.path]);
        if (tracked.length) {
            const options = ['-c', 'core.quotepath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', '-U0', '-M'];
            const diff = await this.run(root, [...options, 'HEAD', '--', ...tracked])
                // Henüz commit yoksa hazırlanmış dosyalar taranır.
                .catch(() => this.run(root, [...options, '--cached', '--', ...tracked]));
            lines.push(...addedLines(diff));
        }
        for (const file of files.filter(candidate => candidate.state === 'untracked')) {
            const content = await this.text(join(root, file.path));
            content?.split('\n').forEach((text, i) => lines.push({ path: file.path, line: i + 1, text: text.replace(/\r$/, '') }));
        }
        return scanLines(lines);
    }

    /** Okunabilir ve küçük metin dosyasının içeriği. */
    protected async text(file: string): Promise<string | undefined> {
        try {
            if ((await stat(file)).size > COUNTED) {
                return undefined;
            }
            const bytes = await readFile(file);
            return bytes.includes(0) ? undefined : bytes.toString('utf8');
        } catch {
            return undefined;
        }
    }

    protected async lines(file: string): Promise<{ added: number; removed: number } | undefined> {
        const parts = (await this.text(file))?.split('\n');
        return parts && { added: parts.at(-1) ? parts.length : parts.length - 1, removed: 0 };
    }

    async log(root: string): Promise<GitCommit[]> {
        const output = await this.run(root, ['log', `-n${HISTORY}`, '--pretty=format:%h%x1f%s%x1f%an%x1f%ct%x1e']).catch(() => '');
        return parseLog(output);
    }

    async branches(root: string): Promise<string[]> {
        const output = await this.run(root, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']);
        return output.split('\n').filter(Boolean);
    }

    async switch(root: string, branch: string, create: boolean): Promise<void> {
        // Seçenek gibi görünen ad git komutuna geçmez.
        if (!branch || branch.startsWith('-')) {
            throw new Error(tr('Geçersiz dal adı.'));
        }
        await this.run(root, create ? ['switch', '-c', branch] : ['switch', branch]);
    }

    async pull(root: string): Promise<void> {
        await this.run(root, ['pull', '--ff-only']);
    }

    async restore(root: string, files: GitFile[]): Promise<void> {
        const fresh = files.filter(file => ['added', 'untracked', 'renamed'].includes(file.state)).map(file => file.path);
        if (fresh.length) {
            // `--cached` ile dosyaya dokunulmaz; `-f` yalnızca hazırlanmış kaydın silinmesine izin verir.
            await this.run(root, ['rm', '-q', '-f', '--cached', '--ignore-unmatch', '--', ...fresh]);
        }
        const tracked = files.flatMap(file => file.from ?? (['modified', 'deleted', 'conflict'].includes(file.state) ? file.path : []));
        if (tracked.length) {
            await this.run(root, ['restore', '--source=HEAD', '--staged', '--worktree', '--', ...tracked]);
        }
    }

    async original(root: string, path: string): Promise<string> {
        try {
            return await this.run(root, ['show', `HEAD:${path}`]);
        } catch {
            return '';
        }
    }

    async commit(root: string, files: GitFile[], message: string): Promise<void> {
        if (!files.length) {
            throw new Error(tr('Commit edilecek dosya seçilmedi.'));
        }
        if (files.some(file => file.state === 'conflict')) {
            throw new Error(tr('Çakışan dosyalar çözülmeden commit edilemez.'));
        }
        const paths = files.map(file => file.path);
        // Silinmesi zaten hazırlanmış dosya `add` ile bulunamaz.
        const unstaged = files.filter(file => file.state !== 'renamed' && file.state !== 'deleted').map(file => file.path);
        if (unstaged.length) {
            await this.run(root, ['add', '-A', '--', ...unstaged]);
        }
        const deleted = files.filter(file => file.state === 'deleted').map(file => file.path);
        if (deleted.length) {
            await this.run(root, ['rm', '-q', '--cached', '--ignore-unmatch', '--', ...deleted]);
        }
        const old = files.flatMap(file => file.from ?? []);
        await this.run(root, ['commit', '-q', '-m', message, '--', ...paths, ...old]);
    }

    async push(root: string): Promise<void> {
        const status = await this.status(root);
        await this.run(root, status?.upstream ? ['push'] : ['push', '-u', 'origin', 'HEAD']);
    }

    /** Kabuk kullanılmaz; yollar kalıp olarak yorumlanmaz ve parola için terminalde beklenmez. */
    protected run(folder: string, args: string[]): Promise<string> {
        return new Promise((done, fail) => {
            execFile('git', ['--literal-pathspecs', '--no-optional-locks', '-C', folder, ...args], {
                encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120000, windowsHide: true,
                env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
            }, (error, stdout, stderr) => {
                if (error) {
                    fail(new Error((stderr || stdout || error.message).trim()));
                } else {
                    done(stdout);
                }
            });
        });
    }
}
