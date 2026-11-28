import { execFile } from 'node:child_process';
import { request } from 'node:https';
import { injectable } from '@theia/core/shared/inversify';
import { validRepositoryName } from '../common/github.js';
import { GitHub, GitHubRepository } from '../common/protocol.js';
import { tr } from '../common/i18n.js';

/** Tarayıcıda giriş için beklenen en uzun süre. */
const LOGIN = 5 * 60 * 1000;

/**
 * GitHub girişi ve depo işlemleri. Giriş, Git for Windows ile gelen Git Credential Manager'a
 * bırakılır; kimliği o saklar. Anahtar yalnızca istek anında okunur, uygulamaya veya diske geçmez.
 */
@injectable()
export class GitHubService implements GitHub {

    async accounts(): Promise<string[] | undefined> {
        try {
            const output = await this.git(['credential-manager', 'github', 'list']);
            return output.split('\n').map(line => line.trim()).filter(Boolean);
        } catch {
            return undefined;
        }
    }

    async login(): Promise<void> {
        await this.git(['credential-manager', 'github', 'login', '--browser'], '', LOGIN);
    }

    async repositories(account: string): Promise<GitHubRepository[]> {
        const body = await this.call(account, 'GET', '/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator');
        return (body as any[]).map(repository => this.describe(repository));
    }

    async create(account: string, name: string, isPrivate: boolean): Promise<GitHubRepository> {
        if (!validRepositoryName(name)) {
            throw new Error(tr('Depo adı yalnızca harf, rakam, tire, nokta ve alt çizgi içerebilir.'));
        }
        return this.describe(await this.call(account, 'POST', '/user/repos', { name, private: isPrivate }));
    }

    protected describe(repository: any): GitHubRepository {
        return { name: repository.full_name, url: repository.clone_url, private: repository.private };
    }

    protected async call(account: string, method: string, path: string, body?: unknown): Promise<unknown> {
        // Satır sonu kimlik isteğine başka alan ekleyebilir.
        if (!/^[\w.-]+$/.test(account)) {
            throw new Error(tr('Geçersiz hesap adı.'));
        }
        const filled = await this.git(['-c', 'credential.interactive=never', 'credential', 'fill'],
            `protocol=https\nhost=github.com\nusername=${account}\n\n`).catch(() => '');
        const token = /^password=(.+)$/m.exec(filled)?.[1].trim();
        if (!token) {
            throw new Error(tr('GitHub kimliği okunamadı. Yeniden giriş yap.'));
        }
        const answer = await this.send(method, path, token, body);
        if (answer.status < 300) {
            return answer.body;
        }
        const detail = JSON.stringify(answer.body ?? '');
        if (answer.status === 401) {
            throw new Error(tr('GitHub kimliği kabul etmedi. Yeniden giriş yap.'));
        }
        if (answer.status === 422 && detail.includes('already exists')) {
            throw new Error(tr('Bu adda bir depon zaten var. Başka bir ad seç veya var olanı bağla.'));
        }
        throw new Error(tr('GitHub isteği başarısız oldu ({0}).', answer.status));
    }

    protected git(args: string[], input = '', timeout = 30000): Promise<string> {
        return new Promise((done, fail) => {
            const child = execFile('git', args, {
                encoding: 'utf8', timeout, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
            }, (error, stdout, stderr) => error ? fail(new Error((stderr || error.message).trim())) : done(stdout));
            child.stdin?.on('error', () => undefined);
            child.stdin?.end(input);
        });
    }

    protected send(method: string, path: string, token: string, body?: unknown): Promise<{ status: number; body: unknown }> {
        return new Promise((done, fail) => {
            const data = body === undefined ? undefined : JSON.stringify(body);
            // IPv4: bazı ağlarda varsayılan bağlantı GitHub'a ulaşamıyor.
            const outgoing = request({
                host: 'api.github.com', path, method, family: 4, timeout: 20000,
                headers: {
                    'user-agent': 'Patchway', accept: 'application/vnd.github+json', authorization: `Bearer ${token}`,
                    ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}),
                },
            }, response => {
                let text = '';
                response.setEncoding('utf8').on('data', chunk => text += chunk).on('end', () => {
                    try {
                        done({ status: response.statusCode ?? 0, body: text ? JSON.parse(text) : undefined });
                    } catch {
                        fail(new Error(tr('GitHub’dan okunamayan yanıt geldi.')));
                    }
                });
            });
            outgoing.on('timeout', () => outgoing.destroy(new Error(tr('GitHub’a ulaşılamadı.'))));
            outgoing.on('error', fail);
            outgoing.end(data);
        });
    }
}
