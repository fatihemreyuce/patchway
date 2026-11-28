import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { repositoryName } from '../common/github.js';
import { GitHubService } from './github-service.js';

interface Call { method: string; path: string; token: string; body?: any }

/** Gerçek GitHub'a ve kimlik yöneticisine gidilmez. */
class Fake extends GitHubService {
    calls: Call[] = [];
    commands: { args: string[]; input: string }[] = [];
    listed = 'ali\nveli\n';
    answer: { status: number; body: unknown } = { status: 200, body: [] };

    protected override async git(args: string[], input = ''): Promise<string> {
        this.commands.push({ args, input });
        if (args.includes('list')) {
            return this.listed;
        }
        return args.includes('fill') ? 'protocol=https\nhost=github.com\nusername=ali\npassword=gizli-anahtar\n' : '';
    }

    protected override async send(method: string, path: string, token: string, body?: unknown) {
        this.calls.push({ method, path, token, body });
        return this.answer;
    }
}

describe('GitHubService', () => {
    it('kayıtlı hesapları listeler; kimlik yöneticisi yoksa tanımsızdır', async () => {
        assert.deepEqual(await new Fake().accounts(), ['ali', 'veli']);
        const missing = new class extends Fake {
            protected override async git(): Promise<string> {
                throw new Error('git: credential-manager is not a git command');
            }
        }();
        assert.equal(await missing.accounts(), undefined);
    });

    it('anahtarı pencere açmadan ve seçilen hesap için ister', async () => {
        const service = new Fake();
        await service.repositories('ali');
        const fill = service.commands.find(command => command.args.includes('fill'))!;
        assert.match(fill.input, /host=github\.com\nusername=ali\n\n$/);
        assert.ok(fill.args.includes('credential.interactive=never'));
        assert.equal(service.calls[0].token, 'gizli-anahtar');
    });

    it('gizli depo oluşturur ve adresini döndürür', async () => {
        const service = new Fake();
        service.answer = { status: 201, body: { full_name: 'ali/yeni', clone_url: 'https://github.com/ali/yeni.git', private: true } };
        const created = await service.create('ali', 'yeni', true);
        assert.deepEqual(created, { name: 'ali/yeni', url: 'https://github.com/ali/yeni.git', private: true });
        assert.deepEqual([service.calls[0].method, service.calls[0].path, service.calls[0].body],
            ['POST', '/user/repos', { name: 'yeni', private: true }]);
    });

    it('hataları anlaşılır söyler ve anahtarı mesaja koymaz', async () => {
        const service = new Fake();
        service.answer = { status: 422, body: { errors: [{ message: 'name already exists on this account' }] } };
        await assert.rejects(service.create('ali', 'var', true), /zaten var/);
        service.answer = { status: 401, body: { message: 'Bad credentials gizli-anahtar' } };
        await assert.rejects(service.repositories('ali'), (error: Error) => /yeniden giriş/i.test(error.message) && !error.message.includes('gizli-anahtar'));
    });

    it('geçersiz depo ve hesap adını istek göndermeden reddeder', async () => {
        const service = new Fake();
        await assert.rejects(service.create('ali', '../x', true), /Depo adı/);
        await assert.rejects(service.repositories('a\nhost=baska'), /hesap/i);
        assert.deepEqual(service.calls, []);
    });
});

describe('repositoryName', () => {
    it('klasör adından depo adı önerir', () => {
        assert.equal(repositoryName('Yeni klasör'), 'yeni-klasor');
        assert.equal(repositoryName('  Şu Proje (2) '), 'su-proje-2');
        assert.equal(repositoryName('my_app.v2'), 'my_app.v2');
        assert.equal(repositoryName('///'), 'yeni-proje');
    });
});
