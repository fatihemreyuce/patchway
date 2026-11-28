import { ApplicationShell, open, OpenerService, QuickInputService } from '@theia/core/lib/browser';
import { ask, confirm } from './dialogs.js';
import { DiffUris } from '@theia/core/lib/browser/diff-uris';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { FileUri } from '@theia/core/lib/common/file-uri';
import { MessageService } from '@theia/core/lib/common/message-service';
import { InMemoryResources } from '@theia/core/lib/common/resource';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { displayRemote, validRemote } from '../common/commit-writer.js';
import { iconFor } from '../common/file-icons.js';
import { AgentOrigin, agentOrigin, GitCommit, GitFile, GitState, sensitive, suggestMessage } from '../common/git.js';
import { Git, GitHub, GitRepository } from '../common/protocol.js';
import { repositoryName } from '../common/github.js';
import { ConnectCard, repositoryItems } from './git-connect.js';
import { GitModel } from './git-model.js';
import { MessageWriter, Selected } from './message-writer.js';
import { readSettings } from './settings-store.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';

const MARK: Record<GitState, { mark: string; label: string }> = {
    added: { mark: 'E', label: 'Eklendi' }, modified: { mark: 'D', label: 'Değişti' }, deleted: { mark: 'S', label: 'Silindi' },
    renamed: { mark: 'A', label: 'Adı değişti' }, untracked: { mark: 'Y', label: 'Yeni' }, conflict: { mark: '!', label: 'Çakışma' },
};
const NEW_BRANCH = 'Yeni dal oluştur…';

type Work = 'commit' | 'push' | 'pull' | 'switch' | 'discard' | 'init' | 'remote';

interface Entry { file: GitFile; origin?: AgentOrigin }

const ago = (at: number): string => {
    const minutes = Math.max(0, Math.round((Date.now() - at) / 60000));
    if (minutes < 1) {
        return 'şimdi';
    }
    if (minutes < 60) {
        return `${minutes} dk`;
    }
    return minutes < 1440 ? `${Math.round(minutes / 60)} sa` : `${Math.round(minutes / 1440)} gün`;
};

/**
 * Sol panel: commit mesajı, ajanın ve kullanıcının değişiklikleri ayrı gruplarda, altında geçmiş.
 * Ajan görevleri commit'e bağlanır: hangi dosyanın hangi görevden geldiği ve incelenip incelenmediği görünür.
 */
@injectable()
export class GitWidget extends ReactWidget {

    static readonly ID = 'patchway-git';

    @inject(GitModel) protected readonly model: GitModel;
    @inject(Git) protected readonly git: Git;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(OpenerService) protected readonly opener: OpenerService;
    @inject(InMemoryResources) protected readonly memory: InMemoryResources;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(QuickInputService) protected readonly quickInput: QuickInputService;
    @inject(FileService) protected readonly files: FileService;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(MessageWriter) protected readonly writer: MessageWriter;
    @inject(GitHub) protected readonly github: GitHub;

    protected message = '';
    protected busy: Work | undefined;
    protected history = true;
    /** Mesajı o an yazan ajanın adı. */
    protected writing: string | undefined;
    /** GitHub hesapları; kart ilk gösterildiğinde okunur. */
    protected accounts: string[] | undefined | 'loading' = 'loading';
    protected account: string | undefined;
    protected accountsRead = false;
    protected signingIn = false;
    /** Kullanıcı yazmadıysa klasör adından önerilir. */
    protected newName: string | undefined;
    /** Kullanıcı kartta seçmediyse ayardaki görünürlük kullanılır. */
    protected newPrivate: boolean | undefined;
    /** Kullanıcının işaretini değiştirdiği dosyalar; diğerleri varsayılanı izler. */
    protected readonly chosen = new Map<string, boolean>();
    protected readonly originals = new Set<string>();

    @postConstruct()
    protected init(): void {
        this.id = GitWidget.ID;
        this.title.label = 'Git';
        this.title.caption = 'Git';
        this.title.iconClass = 'codicon codicon-git-commit';
        this.title.closable = false;
        this.addClass('pw-git');
        this.node.tabIndex = 0;
        this.toDispose.push(this.model.onDidChange(() => this.update()));
        this.toDispose.push(this.tasks.onDidChange(() => this.update()));
        this.update();
    }

    protected override onActivateRequest(message: any): void {
        super.onActivateRequest(message);
        this.node.focus();
        this.model.refresh();
    }

    protected included(file: GitFile): boolean {
        return this.chosen.get(file.path) ?? (!sensitive(file.path) && file.state !== 'conflict');
    }

    protected entries(repository: GitRepository): Entry[] {
        const state = this.tasks.state;
        return repository.files.map(file => ({
            file,
            origin: state.kind === 'connected'
                ? agentOrigin(file.path, this.model.folder, state.tasks, state.reviews) : undefined,
        }));
    }

    protected render(): React.ReactNode {
        const repository = this.model.repository;
        if (repository === undefined) {
            return <p className="pw-empty">Yükleniyor…</p>;
        }
        if (repository === null) {
            return <div className="pw-start-repo">
                <span className="codicon codicon-git-branch" aria-hidden="true" />
                <h3>Sürüm geçmişi tut</h3>
                <p>Bu klasör henüz bir Git deposu değil. Başlatınca değişikliklerini commit’leyip GitHub’a gönderebilirsin.</p>
                <button className="pw-connect-main" disabled={!!this.busy} onClick={() => this.work('init', async () => {
                    const folder = await this.model.projectPath();
                    if (folder) {
                        await this.git.init(folder);
                    }
                })}>Depo başlat</button>
            </div>;
        }
        const entries = this.entries(repository);
        const agent = entries.filter(entry => entry.origin);
        const own = entries.filter(entry => !entry.origin);
        return <React.Fragment>
            {this.renderBranch(repository)}
            {this.renderTarget(repository)}
            {entries.length > 0 && this.renderComposer(repository, entries)}
            <div className="pw-git-scroll">
                {entries.length === 0 && <p className="pw-git-clean">
                    <span className="codicon codicon-check" aria-hidden="true" />Commit edilecek değişiklik yok.
                </p>}
                {this.renderGroup(repository, 'Ajanın değiştirdikleri', 'sparkle', agent)}
                {this.renderGroup(repository, agent.length ? 'Senin değişikliklerin' : 'Değişiklikler', 'edit', own)}
                {entries.some(entry => sensitive(entry.file.path)) &&
                    <p className="pw-note">Gizli bilgi taşıyabilecek dosyalar işaretsiz başlar.</p>}
            </div>
            {this.renderHistory(repository)}
        </React.Fragment>;
    }

    protected renderBranch(repository: GitRepository): React.ReactNode {
        const { branch, ahead, behind, upstream } = repository;
        return <div className="pw-git-head">
            <button className="pw-git-branch" title="Dal değiştir" disabled={!!this.busy}
                onClick={() => this.act(() => this.pickBranch(repository))}>
                <span className="codicon codicon-git-branch" aria-hidden="true" />
                <b>{branch}</b>
                <span className="codicon codicon-chevron-down" aria-hidden="true" />
            </button>
            {behind > 0 && <button className="pw-git-sync" title="Uzaktaki commit'leri al" disabled={!!this.busy}
                onClick={() => this.work('pull', () => this.git.pull(repository.root))}>↓ {behind} Al</button>}
            {repository.remote && this.model.commits.length > 0 && (ahead > 0 || !upstream) && <button className="pw-git-sync" title="Gönder (push)" aria-label="Gönder (push)"
                disabled={!!this.busy} onClick={() => this.push(repository)}>
                {this.busy === 'push' ? 'Gönderiliyor…' : ahead > 0 ? `↑ ${ahead} Gönder` : 'Yayınla'}
            </button>}
            <button className="pw-git-icon" title="Yenile" aria-label="Yenile" onClick={() => this.model.refresh()}>
                <span className="codicon codicon-refresh" aria-hidden="true" />
            </button>
        </div>;
    }

    /** Hangi depoda çalışıldığı ve gönderilenin nereye gideceği. */
    protected renderTarget(repository: GitRepository): React.ReactNode {
        const name = repository.root.split(/[\\/]/).pop()!;
        if (!repository.remote && !this.accountsRead) {
            this.readAccounts();
        }
        return <div className="pw-git-target">
            {this.model.folder && <p className="pw-git-nested">
                <span className="codicon codicon-warning" aria-hidden="true" />
                <span>Bu klasör <b>{name}</b> deposunun içinde; commit ve gönderme o depoya gider.</span>
            </p>}
            {repository.remote
                ? <button className="pw-git-remote" title="Uzak depo adresini değiştir" disabled={!!this.busy}
                    onClick={() => this.act(() => this.connect(repository))}>
                    <span className="codicon codicon-cloud" aria-hidden="true" /><span>{displayRemote(repository.remote)}</span>
                </button>
                : <ConnectCard accounts={this.accounts} account={this.account} busy={!!this.busy} signingIn={this.signingIn}
                    name={this.newName ?? repositoryName(name)} isPrivate={this.newPrivate ?? readSettings().privateRepo}
                    onAccount={account => { this.account = account; this.update(); }}
                    onName={value => { this.newName = value; this.update(); }}
                    onPrivate={value => { this.newPrivate = value; this.update(); }}
                    onLogin={() => this.login()}
                    onCreate={() => this.act(() => this.createRepository(repository, this.newName ?? repositoryName(name)))}
                    onPick={() => this.act(() => this.pickRepository(repository))}
                    onAddress={() => this.act(() => this.connect(repository))} />}
        </div>;
    }

    protected async readAccounts(): Promise<void> {
        this.accountsRead = true;
        this.accounts = await this.github.accounts().catch(() => undefined);
        if (!this.account || !this.accounts?.includes(this.account)) {
            this.account = this.accounts?.[0];
        }
        this.update();
    }

    protected async login(): Promise<void> {
        this.signingIn = true;
        this.update();
        await this.act(() => this.github.login());
        this.signingIn = false;
        await this.readAccounts();
    }

    protected async createRepository(repository: GitRepository, name: string): Promise<void> {
        const account = this.account!;
        const isPrivate = this.newPrivate ?? readSettings().privateRepo;
        if (!isPrivate) {
            const confirmed = await confirm({
                tone: 'warn', icon: 'globe', title: 'Herkese açık depo oluşturulsun mu?', lead: `${account}/${name} herkese açık olacak.`,
                facts: [{ icon: 'eye', title: 'Gönderdiğin kodu herkes görebilir' }], ok: 'Oluştur', okIcon: 'repo',
            });
            if (!confirmed) {
                return;
            }
        }
        await this.work('remote', async () => {
            const created = await this.github.create(account, name, isPrivate);
            await this.git.setRemote(repository.root, created.url);
            this.messages.info(this.model.commits.length
                ? `${created.name} oluşturuldu. Göndermek için “Yayınla” düğmesine bas.`
                : `${created.name} oluşturuldu. İlk commit’ini atınca “Yayınla” düğmesi çıkar.`);
        });
    }

    protected async pickRepository(repository: GitRepository): Promise<void> {
        const items = repositoryItems(await this.github.repositories(this.account!));
        const picked = await this.quickInput.showQuickPick(items, { placeholder: 'Bağlanacak depoyu seç' });
        if (picked) {
            await this.work('remote', () => this.git.setRemote(repository.root, picked.url));
        }
    }

    protected async connect(repository: GitRepository): Promise<void> {
        const url = await ask({
            tone: 'info', icon: 'link', title: 'Uzak depo adresi', initial: repository.remote ?? '',
            placeholder: 'https://github.com/kullanici/depo.git', ok: 'Bağla', okIcon: 'check',
            validate: input => !input.trim() ? false : validRemote(input.trim()) ? true : 'https://, ssh:// veya git@sunucu:depo biçiminde olmalı.',
        });
        if (url) {
            await this.work('remote', () => this.git.setRemote(repository.root, url.trim()));
        }
    }

    protected async writeMessage(repository: GitRepository, files: GitFile[], change: boolean): Promise<void> {
        const selected: Selected | undefined = (!change && this.writer.preferred) || await this.writer.pick();
        if (!selected || this.writing) {
            return;
        }
        this.writing = selected.name;
        this.update();
        try {
            const message = await this.writer.write(repository.root, files, selected);
            if (message) {
                this.message = message;
            }
        } finally {
            this.writing = undefined;
            this.update();
        }
    }

    protected renderComposer(repository: GitRepository, entries: Entry[]): React.ReactNode {
        const selected = entries.filter(entry => this.included(entry.file));
        const suggestion = suggestMessage(selected.flatMap(entry => entry.origin?.task ?? []));
        const unreviewed = selected.filter(entry => entry.origin?.pending).length;
        const disabled = !!this.busy || !selected.length || !this.message.trim();
        return <div className="pw-git-composer">
            <div className="pw-git-box">
                <textarea aria-label="Commit mesajı" placeholder="Ne değişti? (Ctrl+Enter)" value={this.message}
                    rows={Math.min(6, Math.max(3, this.message.split('\n').length))}
                    onChange={event => { this.message = event.target.value; this.update(); }}
                    onKeyDown={event => {
                        if (event.ctrlKey && event.key === 'Enter') {
                            this.commit(repository, entries, false);
                        }
                    }} />
                <div className="pw-git-tools">
                    {this.writing
                        ? <React.Fragment>
                            <span role="status"><span className="codicon codicon-loading codicon-modifier-spin" aria-hidden="true" />{this.writing} yazıyor…</span>
                            <button className="pw-git-suggest" onClick={() => this.act(() => this.writer.cancel())}>İptal et</button>
                        </React.Fragment>
                        : <React.Fragment>
                            <span className="pw-git-split">
                                <button className="pw-git-suggest" disabled={!selected.length}
                                    title={this.writer.preferred ? `${this.writer.preferred.name} yazsın` : 'Ajan seç'}
                                    onClick={() => this.act(() => this.writeMessage(repository, selected.map(entry => entry.file), false))}>
                                    <span className="codicon codicon-sparkle" aria-hidden="true" />Ajanla yaz
                                </button>
                                <button className="pw-git-suggest" aria-label="Mesajı yazacak ajanı seç" title="Ajan seç" disabled={!selected.length}
                                    onClick={() => this.act(() => this.writeMessage(repository, selected.map(entry => entry.file), true))}>
                                    <span className="codicon codicon-chevron-down" aria-hidden="true" />
                                </button>
                            </span>
                            {suggestion && suggestion !== this.message && <button className="pw-git-suggest"
                                title={suggestion} onClick={() => { this.message = suggestion; this.update(); }}>Görevden doldur</button>}
                        </React.Fragment>}
                </div>
            </div>
            {unreviewed > 0 && <button className="pw-git-warning"
                onClick={() => this.act(() => this.review())}>
                <span className="codicon codicon-warning" aria-hidden="true" />{unreviewed} seçili dosya henüz incelenmedi
                <u>İncele</u>
            </button>}
            <div className="pw-git-actions">
                <button className="theia-button pw-git-commit" aria-label="Commit" disabled={disabled}
                    onClick={() => this.commit(repository, entries, false)}>
                    {this.busy === 'commit' ? 'Commit ediliyor…' : `Commit (${selected.length})`}
                </button>
                <button className="theia-button secondary" title="Commit edip gönder" disabled={disabled}
                    onClick={() => this.commit(repository, entries, true)}>Commit + gönder</button>
            </div>
        </div>;
    }

    protected renderGroup(repository: GitRepository, title: string, icon: string, entries: Entry[]): React.ReactNode {
        if (!entries.length) {
            return undefined;
        }
        const selected = entries.filter(entry => this.included(entry.file)).length;
        const sum = (key: 'added' | 'removed') => entries.reduce((total, entry) => total + (entry.file[key] ?? 0), 0);
        return <section className="pw-git-group" data-group={icon}>
            <header>
                <input type="checkbox" aria-label={`${title}: tümünü seç`} checked={selected === entries.length}
                    ref={box => { if (box) { box.indeterminate = selected > 0 && selected < entries.length; } }}
                    onChange={event => {
                        entries.forEach(entry => this.chosen.set(entry.file.path, event.target.checked && entry.file.state !== 'conflict'));
                        this.update();
                    }} />
                <span className={`codicon codicon-${icon}`} aria-hidden="true" />
                <h3>{title}</h3>
                <small>{selected}/{entries.length}</small>
                <span className="pw-git-count"><i>+{sum('added')}</i><i>−{sum('removed')}</i></span>
            </header>
            <ul className="pw-git-files">{entries.map(entry => this.renderFile(repository, entry))}</ul>
        </section>;
    }

    protected renderFile(repository: GitRepository, { file, origin }: Entry): React.ReactNode {
        const slash = file.path.lastIndexOf('/');
        const name = file.path.slice(slash + 1);
        const total = (file.added ?? 0) + (file.removed ?? 0);
        return <li key={file.path} data-state={file.state}>
            <input type="checkbox" aria-label={`${file.path} commit’e girsin`} checked={this.included(file)} disabled={file.state === 'conflict'}
                onChange={event => { this.chosen.set(file.path, event.target.checked); this.update(); }} />
            <button className="pw-git-file" title={`${file.path}: farkı göster`} onClick={() => this.act(() => this.diff(repository, file))}>
                <span className={`pw-icon pw-icon-${iconFor(name, false)}`} aria-hidden="true" />
                <span className="pw-git-name">
                    <span>{name}</span>
                    <small>{origin ? origin.task : file.path.slice(0, Math.max(slash, 0))}</small>
                </span>
                {total > 0 && <span className="pw-git-count"
                    title={`${file.added} satır eklendi, ${file.removed} satır silindi`}>
                    <i>+{file.added}</i><i>−{file.removed}</i>
                </span>}
            </button>
            {origin?.pending && <span className="pw-git-pending" title="Ajanın bu değişikliği henüz incelenmedi" aria-label="İncelenmedi" />}
            <button className="pw-git-discard" title="Değişikliği at" aria-label={`${file.path} değişikliğini at`} disabled={!!this.busy}
                onClick={() => this.discard(repository, file)}>
                <span className="codicon codicon-discard" aria-hidden="true" />
            </button>
            <em title={MARK[file.state].label} aria-label={MARK[file.state].label}>{MARK[file.state].mark}</em>
        </li>;
    }

    protected renderHistory(repository: GitRepository): React.ReactNode {
        const commits: GitCommit[] = this.model.commits;
        if (!commits.length) {
            return undefined;
        }
        // Uzak karşılığı olmayan dalda hiçbir commit gönderilmemiştir.
        const waiting = repository.upstream ? repository.ahead : commits.length;
        return <section className="pw-git-history" data-open={this.history}>
            <button className="pw-git-history-head" aria-expanded={this.history}
                onClick={() => { this.history = !this.history; this.update(); }}>
                <span className={`codicon codicon-chevron-${this.history ? 'down' : 'right'}`} aria-hidden="true" />Geçmiş
            </button>
            {this.history && <ol>{commits.map((commit, index) => <li key={commit.hash} data-waiting={index < waiting || undefined}
                title={`${commit.hash} · ${commit.author}${index < waiting ? ' · henüz gönderilmedi' : ''}`}>
                <i aria-hidden="true" />
                <span>{commit.subject}</span>
                <time>{ago(commit.at)}</time>
            </li>)}</ol>}
        </section>;
    }

    protected async act(run: () => Promise<unknown>): Promise<void> {
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    }

    protected async work(kind: Work, run: () => Promise<unknown>): Promise<void> {
        if (this.busy) {
            return;
        }
        this.busy = kind;
        this.update();
        await this.act(run);
        this.busy = undefined;
        await this.model.refresh();
        this.update();
    }

    /** Değişiklikler bölümünü açar. */
    protected async review(): Promise<void> {
        await this.shell.revealWidget(TasksWidget.ID);
    }

    protected async pickBranch(repository: GitRepository): Promise<void> {
        const branches = await this.git.branches(repository.root);
        const items = [NEW_BRANCH, ...branches].map(label => ({ label, description: label === repository.branch ? 'açık dal' : undefined }));
        const picked = await this.quickInput.showQuickPick(items, { placeholder: 'Geçilecek dalı seç' });
        if (!picked || picked.label === repository.branch) {
            return;
        }
        const create = picked.label === NEW_BRANCH;
        const branch = create ? await ask({
            tone: 'info', icon: 'git-branch', title: 'Yeni dal', placeholder: 'ör. ozellik/indirim', ok: 'Oluştur', okIcon: 'add',
            validate: input => !!input.trim(),
        }) : picked.label;
        if (branch) {
            await this.work('switch', () => this.git.switch(repository.root, branch.trim(), create));
        }
    }

    protected uri(repository: GitRepository, path: string): URI {
        return new URI(FileUri.create(repository.root).toString()).resolve(path);
    }

    /** Dosyanın şimdiki hali geri dönüşüm kutusuna gider; sonra son commit'teki hali yazılır. */
    protected async discard(repository: GitRepository, file: GitFile): Promise<void> {
        const confirmed = await confirm({
            tone: 'danger', icon: 'discard', title: 'Değişiklik atılsın mı?', lead: 'Dosya son commit’teki haline döner.',
            facts: [{ icon: 'trash', title: 'Şimdiki hali geri dönüşüm kutusuna taşınır' }], files: [file.path],
            cancel: 'Dosyam kalsın', ok: 'Değişikliği at', okIcon: 'discard',
        });
        if (confirmed) {
            await this.work('discard', async () => {
                const target = this.uri(repository, file.path);
                if (await this.files.exists(target)) {
                    await this.files.delete(target, { useTrash: true });
                }
                await this.git.restore(repository.root, [file]);
            });
        }
    }

    /** Son commit'teki hali ile şu anki dosyayı karşılaştırır. */
    protected async diff(repository: GitRepository, file: GitFile): Promise<void> {
        const left = this.virtual(encodeURI(file.from ?? file.path), await this.git.original(repository.root, file.from ?? file.path));
        const right = file.state === 'deleted'
            ? this.virtual(`silindi/${encodeURI(file.path)}`, '') : this.uri(repository, file.path);
        await open(this.opener, DiffUris.encode(left, right, `${file.path.split('/').pop()} (son commit ↔ şimdi)`));
    }

    protected virtual(path: string, text: string): URI {
        const uri = new URI(`patchway-head:/${path}`);
        if (this.originals.has(uri.toString())) {
            this.memory.update(uri, text);
        } else {
            this.memory.add(uri, text);
            this.originals.add(uri.toString());
        }
        return uri;
    }

    protected async commit(repository: GitRepository, entries: Entry[], send: boolean): Promise<void> {
        const message = this.message.trim();
        const selected = entries.filter(entry => this.included(entry.file)).map(entry => entry.file);
        if (this.busy || !message || !selected.length) {
            return;
        }
        let committed = false;
        await this.work('commit', async () => {
            await this.git.commit(repository.root, selected, message);
            committed = true;
            this.message = '';
            this.chosen.clear();
        });
        if (committed && send) {
            await this.push((this.model.repository ?? repository) as GitRepository);
        }
    }

    protected async push(repository: GitRepository): Promise<void> {
        if (!repository.remote) {
            this.messages.info('Önce panelden bir uzak depo bağla.');
            return;
        }
        const confirmed = await confirm({
            tone: 'info', icon: 'cloud-upload', title: 'Gönderilsin mi?',
            lead: `${repository.branch} dalı${repository.ahead ? ` (${repository.ahead} commit)` : ''} gönderilecek.`,
            facts: [{ icon: 'repo', title: displayRemote(repository.remote!), text: 'Gönderilen commit’leri başkaları görebilir.' }],
            ok: 'Gönder', okIcon: 'cloud-upload',
        });
        if (confirmed) {
            await this.work('push', async () => {
                await this.git.push(repository.root);
                this.messages.info('Gönderildi.');
            });
        }
    }
}
