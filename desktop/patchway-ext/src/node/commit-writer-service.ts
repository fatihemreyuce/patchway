import { ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inject, injectable } from '@theia/core/shared/inversify';
import { findCommands } from '../common/agents.js';
import { buildPrompt, cleanMessage, WRITERS } from '../common/commit-writer.js';
import { GitFile, sensitive } from '../common/git.js';
import { CommitWriter, WriterChoice } from '../common/protocol.js';
import { GitService } from './git-service.js';
import { tr } from '../common/i18n.js';
import { killTree, OWN_GROUP } from './kill-tree.js';

const TIMEOUT = 3 * 60 * 1000;

@injectable()
export class CommitWriterService implements CommitWriter {

    protected readonly running = new Map<string, ChildProcess>();
    protected readonly cancelled = new Set<string>();

    constructor(@inject(GitService) protected readonly git: GitService) { }

    async write(root: string, files: GitFile[], choice: WriterChoice, id: string): Promise<string> {
        const shared = files.filter(file => !sensitive(file.path) && !(file.from && sensitive(file.from)));
        if (!shared.length) {
            throw new Error(tr('Ajana gönderilecek dosya yok; gizli bilgi taşıyabilecek dosyalar gönderilmez.'));
        }
        const subjects = (await this.git.log(root)).slice(0, 8).map(commit => commit.subject);
        const prompt = buildPrompt(await this.git.diff(root, shared), subjects);
        const message = cleanMessage(await this.ask(prompt, choice, id));
        if (!message) {
            throw new Error(tr('Ajan boş yanıt verdi.'));
        }
        return message;
    }

    async ask(prompt: string, choice: WriterChoice, id: string): Promise<string> {
        // Boş klasör: ajan projeye dokunamaz ve projedeki hook'lar çalışmaz.
        const folder = await mkdtemp(join(tmpdir(), 'patchway-mesaj-'));
        try {
            return (await this.run(folder, choice, prompt, id)).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').trim();
        } finally {
            this.cancelled.delete(id);
            await rm(folder, { recursive: true, force: true }).catch(() => undefined);
        }
    }

    async cancel(id: string): Promise<void> {
        const child = this.running.get(id);
        if (child?.pid) {
            this.cancelled.add(id);
            killTree(child);
        }
    }

    protected async run(folder: string, choice: WriterChoice, prompt: string, id: string): Promise<string> {
        const writer = 'agent' in choice ? WRITERS[choice.agent] : undefined;
        let command: string;
        let args: string[] = [];
        let shell = false;
        let input = prompt;
        if ('command' in choice) {
            // Kullanıcının kendi komutu; istek standart girdiden verilir.
            command = choice.command;
            shell = true;
        } else {
            if (!writer) {
                throw new Error(tr('Bu ajan arka planda çalıştırılamıyor.'));
            }
            const file = findCommands([writer.command], process.env.PATH ?? '', existsSync)[writer.command];
            if (!file) {
                throw new Error(tr('{0} komutu bulunamadı.', writer.command));
            }
            if (writer.requestFile) {
                await writeFile(join(folder, writer.requestFile), prompt);
                input = '';
            }
            // macOS ve Linux'ta komut doğrudan çalışır; Windows'ta uzantıya göre kabuk gerekir.
            if (process.platform !== 'win32' || file.endsWith('.exe')) {
                command = file;
                args = writer.args;
            } else if (file.endsWith('.ps1')) {
                command = 'powershell.exe';
                args = ['-NoProfile', '-File', file, ...writer.args];
            } else {
                // .cmd yalnızca kabukla çalışır; argümanlar sabittir.
                command = [file, ...writer.args].map(part => `"${part}"`).join(' ');
                shell = true;
            }
        }
        const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|AI_AGENT)/.test(name)));
        const output = await new Promise<string>((done, fail) => {
            const child = spawn(command, args, { cwd: folder, env, shell, windowsHide: true, detached: OWN_GROUP });
            this.running.set(id, child);
            let out = '';
            let errors = '';
            const timer = setTimeout(() => killTree(child), TIMEOUT);
            child.stdout!.setEncoding('utf8').on('data', chunk => out = (out + chunk).slice(-100000));
            child.stderr!.setEncoding('utf8').on('data', chunk => errors = (errors + chunk).slice(-2000));
            child.on('error', error => fail(error));
            child.on('close', code => {
                clearTimeout(timer);
                this.running.delete(id);
                if (this.cancelled.has(id)) {
                    fail(new Error(tr('İşlem iptal edildi.')));
                } else if (code !== 0) {
                    fail(new Error((errors || out).trim().slice(-600) || tr('Ajan yanıt vermeden durdu (en fazla 3 dakika beklenir).')));
                } else {
                    done(out);
                }
            });
            child.stdin!.on('error', () => undefined);
            child.stdin!.end(input);
        });
        return writer?.answerFile ? readFile(join(folder, writer.answerFile), 'utf8') : output;
    }
}
