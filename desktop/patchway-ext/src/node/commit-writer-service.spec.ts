import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { CommitWriterService } from './commit-writer-service.js';
import { GitService } from './git-service.js';

const temp = () => realpathSync.native(mkdtempSync(join(tmpdir(), 'patchway-yaz-')));
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

async function repository() {
    const root = join(temp(), 'örnek depo');
    mkdirSync(root);
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.name', 'Deneme');
    git(root, 'config', 'user.email', 'deneme@example.com');
    writeFileSync(join(root, 'a.txt'), 'bir\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'eski başlık');
    writeFileSync(join(root, 'a.txt'), 'iki\n');
    writeFileSync(join(root, 'yeni.txt'), 'taze satır\n');
    writeFileSync(join(root, '.env'), 'PAROLA=cok-gizli\n');
    const service = new GitService();
    const files = (await service.status(root))!.files;
    /** Ajan yerine geçen komut: isteği kaydeder, klasörünü ve bir yanıt yazar. */
    const seen = join(temp(), 'istek.json');
    const script = join(temp(), 'ajan.mjs');
    writeFileSync(script, `import { writeFileSync } from 'node:fs';
let input = '';
process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
    writeFileSync(process.argv[2], JSON.stringify({ input, cwd: process.cwd(), claude: process.env.CLAUDE_CODE_ENTRYPOINT ?? null }));
    console.log('\\u0060\\u0060\\u0060\\nyeni başlık\\n\\u0060\\u0060\\u0060');
});
`);
    return { root, files, command: `node "${script}" "${seen}"`, read: () => JSON.parse(readFileSync(seen, 'utf8')) };
}

describe('CommitWriterService', () => {
    const writer = () => new CommitWriterService(new GitService());

    it('seçilen dosyaların farkını gönderir ve temizlenmiş mesajı döndürür', async () => {
        const repo = await repository();
        process.env.CLAUDE_CODE_ENTRYPOINT = 'deneme';
        const message = await writer().write(repo.root, repo.files, { command: repo.command }, '1');
        delete process.env.CLAUDE_CODE_ENTRYPOINT;
        const seen = repo.read();
        assert.equal(message, 'yeni başlık');
        for (const part of ['-bir', '+iki', 'taze satır', '- eski başlık']) {
            assert.ok(seen.input.includes(part), part);
        }
        // Gizli dosya seçili olsa bile içeriği gitmez; ajan proje klasöründe çalışmaz.
        assert.ok(!seen.input.includes('cok-gizli'));
        assert.ok(!seen.cwd.startsWith(repo.root));
        assert.equal(seen.claude, null);
    });

    it('gönderilecek dosya kalmazsa ajanı çalıştırmaz', async () => {
        const repo = await repository();
        await assert.rejects(writer().write(repo.root, repo.files.filter(file => file.path === '.env'), { command: repo.command }, '2'), /gönderilecek/i);
    });

    it('ajanın hatasını ve boş yanıtını bildirir', async () => {
        const repo = await repository();
        await assert.rejects(writer().write(repo.root, repo.files, { command: 'node -e "console.error(\'oturum yok\'); process.exit(1)"' }, '3'), /oturum yok/);
        await assert.rejects(writer().write(repo.root, repo.files, { command: 'node -e "0"' }, '4'), /boş/);
    });

    it('iptal edilen çalışma durur', async () => {
        const repo = await repository();
        const service = writer();
        const running = service.write(repo.root, repo.files, { command: 'node -e "setTimeout(() => {}, 60000)"' }, '5');
        setTimeout(() => service.cancel('5'), 1500);
        await assert.rejects(running, /iptal/i);
    });
});
