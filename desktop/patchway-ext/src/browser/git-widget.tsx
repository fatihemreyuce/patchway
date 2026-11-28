import { ApplicationShell, ConfirmDialog, open, OpenerService, QuickInputService, SingleTextInputDialog } from '@theia/core/lib/browser';
import { DiffUris } from '@theia/core/lib/browser/diff-uris';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { FileUri } from '@theia/core/lib/common/file-uri';
import { MessageService } from '@theia/core/lib/common/message-service';
import { InMemoryResources } from '@theia/core/lib/common/resource';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { iconFor } from '../common/file-icons.js';
import { AgentOrigin, agentOrigin, GitCommit, GitFile, GitState, sensitive, suggestMessage } from '../common/git.js';
import { Git, GitRepository } from '../common/protocol.js';
import { GitModel } from './git-model.js';
import { TasksService } from './tasks-service.js';
import { TasksWidget } from './tasks-widget.js';

const MARK: Record<GitState, { mark: string; label: string }> = {
    added: { mark: 'E', label: 'Eklendi' }, modified: { mark: 'D', label: 'Değişti' }, deleted: { mark: 'S', label: 'Silindi' },
    renamed: { mark: 'A', label: 'Adı değişti' }, untracked: { mark: 'Y', label: 'Yeni' }, conflict: { mark: '!', label: 'Çakışma' },
};
const NEW_BRANCH = 'Yeni dal oluştur…';

type Work = 'commit' | 'push' | 'pull' | 'switch' | 'discard';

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

    protected message = '';
    protected busy: Work | undefined;
    protected history = true;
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
            return <p className="pw-empty">Bu klasör bir Git deposu değil. Terminalde <code>git init</code> ile başlatabilirsin.</p>;
        }
        const entries = this.entries(repository);
        const agent = entries.filter(entry => entry.origin);
        const own = entries.filter(entry => !entry.origin);
        return <React.Fragment>
            {this.renderBranch(repository)}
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
            {(ahead > 0 || !upstream) && <button className="pw-git-sync" title="Gönder (push)" aria-label="Gönder (push)"
                disabled={!!this.busy} onClick={() => this.push(repository)}>
                {this.busy === 'push' ? 'Gönderiliyor…' : ahead > 0 ? `↑ ${ahead} Gönder` : 'Yayınla'}
            </button>}
            <button className="pw-git-icon" title="Yenile" aria-label="Yenile" onClick={() => this.model.refresh()}>
                <span className="codicon codicon-refresh" aria-hidden="true" />
            </button>
        </div>;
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
                {suggestion && suggestion !== this.message && <button className="pw-git-suggest"
                    title={suggestion} onClick={() => { this.message = suggestion; this.update(); }}>
                    <span className="codicon codicon-sparkle" aria-hidden="true" />Görevden doldur
                </button>}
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
        const branch = create ? await new SingleTextInputDialog({
            title: 'Yeni dal', placeholder: 'ör. ozellik/indirim', confirmButtonLabel: 'Oluştur', validate: input => !!input.trim(),
        }).open() : picked.label;
        if (branch) {
            await this.work('switch', () => this.git.switch(repository.root, branch.trim(), create));
        }
    }

    protected uri(repository: GitRepository, path: string): URI {
        return new URI(FileUri.create(repository.root).toString()).resolve(path);
    }

    /** Dosyanın şimdiki hali geri dönüşüm kutusuna gider; sonra son commit'teki hali yazılır. */
    protected async discard(repository: GitRepository, file: GitFile): Promise<void> {
        const confirmed = await new ConfirmDialog({
            title: 'Değişiklik atılsın mı?',
            msg: `${file.path} son commit’teki haline dönecek. Şimdiki hali geri dönüşüm kutusuna taşınır.`,
            ok: 'Değişikliği at',
            cancel: 'Vazgeç',
        }).open();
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
        const confirmed = await new ConfirmDialog({
            title: 'Gönderilsin mi?',
            msg: `${repository.branch} dalı uzak depoya gönderilecek${repository.ahead ? ` (${repository.ahead} commit)` : ''}. Gönderilen commit'leri başkaları görebilir.`,
            ok: 'Gönder',
            cancel: 'Vazgeç',
        }).open();
        if (confirmed) {
            await this.work('push', async () => {
                await this.git.push(repository.root);
                this.messages.info('Gönderildi.');
            });
        }
    }
}
