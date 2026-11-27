import { ConfirmDialog } from '@theia/core/lib/browser';
import { Markdown } from '@theia/core/lib/browser/markdown-rendering/markdown';
import { MarkdownRenderer } from '@theia/core/lib/browser/markdown-rendering/markdown-renderer';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { Step, Task, TaskStatus, withoutImages } from '../common/events.js';
import { RevertDialog } from './revert-dialog.js';
import { Review, ReviewedFile, ReviewService, Risk } from './review-service.js';
import { TasksService } from './tasks-service.js';
import { TestService } from './test-service.js';
import { TaskTests, TestBar } from './test-view.js';
import { Hunk } from '../common/hunks.js';

const LABEL: Record<TaskStatus, string> = {
    running: 'Çalışıyor', review: 'İnceleme bekliyor', interrupted: 'Yarıda kaldı',
};
const RESULT = { kept: 'Tutuldu', undone: 'Geri alındı' };
const KIND = {
    added: { mark: '+', label: 'Eklendi' }, modified: { mark: '•', label: 'Değişti' }, deleted: { mark: '−', label: 'Silindi' },
};
/** Bölüm önizlemesinde her yönden en fazla bu kadar satır gösterilir. */
const PREVIEW = 8;
const RISK: Record<Risk, string> = {
    'kept-hunks': 'içinde tutmayı seçtiğin bölümler var. Dosyayı geri alırsan onlar da gider.',
    'hunk-changed': 'görevden sonra değişmiş. Yalnızca bu bölüm geri alınacak, diğer satırlar korunur.',
    'changed-later': 'görev bittikten sonra yeniden değişmiş. Geri alırsan bu sonraki değişiklikler de gider.',
    'changed-during': 'görev sürerken ajandan sonra bir kez daha yazılmış. Bu senin değişikliğin olabilir.',
    uncertain: 'için görevin sınırı net değil. Görevden olmayan değişiklikler de gidebilir.',
};
const STEP: Record<Step['verb'], { label: string; icon: string }> = {
    mention: { label: 'Eklendi', icon: 'mention' },
    read: { label: 'Okudu', icon: 'eye' },
    edit: { label: 'Düzenledi', icon: 'edit' },
    run: { label: 'Çalıştırdı', icon: 'terminal' },
};
/** Bundan uzun yanıtlar kısaltılmış gösterilir. */
const LONG_REPLY = 220;

@injectable()
export class TasksWidget extends ReactWidget {

    static readonly ID = 'patchway-tasks';

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(MarkdownRenderer) protected readonly markdown: MarkdownRenderer;

    @inject(ReviewService) protected readonly review: ReviewService;

    @inject(TestService) protected readonly tests: TestService;

    protected readonly expanded = new Set<string>();
    protected busy = false;
    /** Açık dosyaların bölümleri; `null` bölümlere ayrılamayan dosyadır. */
    protected readonly opened = new Map<string, Hunk[] | null>();

    @postConstruct()
    protected init(): void {
        this.id = TasksWidget.ID;
        this.title.label = 'Görevler';
        this.title.caption = 'Patchway görevleri';
        this.title.iconClass = 'codicon codicon-git-commit';
        this.title.closable = true;
        this.addClass('patchway-tasks');
        this.node.tabIndex = 0;
        this.toDispose.push(this.tasks.onDidChange(() => this.update()));
        this.toDispose.push(this.tests.onDidChange(() => this.update()));
        this.update();
    }

    protected override onActivateRequest(message: any): void {
        super.onActivateRequest(message);
        this.node.focus();
    }

    protected connect = async (): Promise<void> => {
        const update = this.tasks.state.kind === 'connected';
        const confirmed = await new ConfirmDialog({
            title: update ? 'Bağlantıyı güncelle' : 'Claude Code’u bağla',
            msg: 'Bu projede üç dosya yazılacak: .claude/settings.local.json (hook ekleri), ' +
                '.patchway/hook.mjs ve .patchway/.gitignore. Yazdığın görevler, ajanın okuduğu ve ' +
                'düzenlediği dosya yolları, çalıştırdığı komutlar ve son yanıtı .patchway/events.jsonl ' +
                'dosyasında; her görevin başındaki ve sonundaki proje dosyalarının kopyaları da .patchway ' +
                'klasöründe bu bilgisayarda saklanır. Node.js gerekir.',
            ok: update ? 'Güncelle' : 'Bağla',
            cancel: 'Vazgeç',
        }).open();
        if (!confirmed) {
            return;
        }
        try {
            await this.tasks.connect();
            this.messages.info('Bağlandı. Açık bir claude oturumun varsa kapatıp yeniden başlat.');
        } catch (error) {
            this.messages.error(`Bağlanamadı, ayar dosyası değiştirilmedi: ${error instanceof Error ? error.message : error}`);
        }
    };

    protected render(): React.ReactNode {
        const state = this.tasks.state;
        if (state.kind === 'loading') {
            return <p className="pw-empty">Yükleniyor…</p>;
        }
        if (state.kind === 'no-folder') {
            return <p className="pw-empty">Görevleri görmek için bir klasör aç.</p>;
        }
        if (state.kind === 'disconnected') {
            return <div className="pw-empty">
                <p>Claude Code’a verdiğin görevleri burada görmek için bu projeyi bağla.</p>
                <button className="theia-button" onClick={this.connect}>Claude Code’u bağla</button>
            </div>;
        }
        return <React.Fragment>
            <TestBar tests={this.tests} act={this.runTest} />
            {state.outdated && <div className="pw-empty pw-outdated">
                <p>Bu projedeki bağlantı eski. Bazı adımlar görünmeyebilir.</p>
                <button className="theia-button" onClick={this.connect}>Bağlantıyı güncelle</button>
            </div>}
            {this.tasks.preparing && <p className="pw-empty" role="status">Dosyaların ilk kopyası hazırlanıyor…</p>}
            {state.tasks.length
                ? <ol className="pw-list">{state.tasks.map(task => this.renderTask(task, state.reviews[task.id]))}</ol>
                : <p className="pw-empty">Bağlı. Terminalde <code>claude</code> yazıp bir görev ver.</p>}
        </React.Fragment>;
    }

    protected renderTask(task: Task, review: Review | undefined): React.ReactNode {
        const started = new Date(task.startedAt);
        const result = review?.result;
        return <li key={task.id} className="pw-task" data-status={result ?? task.status}>
            <i className="pw-node" aria-hidden="true" />
            <b className="pw-title" title={task.title}>{task.title}</b>
            <span className="pw-meta">
                <em>{result ? RESULT[result] : LABEL[task.status]}</em>
                {!isNaN(started.getTime()) && <time>{started.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</time>}
            </span>
            {task.steps.length > 0 && <ul className="pw-steps">
                {task.steps.map((step, index) => <li key={index} title={step.detail ?? step.target}>
                    <span className={`codicon codicon-${STEP[step.verb].icon}`} aria-hidden="true" />
                    {STEP[step.verb].label}
                    <code>{step.verb === 'run' ? step.target : step.target.split(/[\\/]/).pop()}</code>
                </li>)}
            </ul>}
            {task.status !== 'running' && this.renderChanges(task, review)}
            {task.status !== 'running' && <TaskTests task={task} tests={this.tests} revertedAt={this.lastRevert()} act={this.runTest} />}
            {task.reply && this.renderReply(task.id, task.reply)}
        </li>;
    }

    /** Herhangi bir görevdeki geri alma, ondan önce alınmış test sonucunu eskitir. */
    protected lastRevert(): string | undefined {
        const state = this.tasks.state;
        return state.kind === 'connected'
            ? Object.values(state.reviews).flatMap(review => review.revertedAt ?? []).sort().at(-1) : undefined;
    }

    /** Test uzun sürebilir; inceleme düğmeleri bu sırada kilitlenmez. */
    protected runTest = async (run: () => Promise<unknown>): Promise<void> => {
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    };

    protected renderChanges(task: Task, review: Review | undefined): React.ReactNode {
        if (!review) {
            return <p className="pw-note">{task.status === 'interrupted' && task.before
                ? 'Görev yarıda kaldı. Değişiklikler sonraki görev başlayınca listelenir.'
                : 'Anlık görüntü yok veya artık saklanmıyor; bu görev geri alınamaz.'}</p>;
        }
        return <div className="pw-changes">
            <h4>{review.files.length ? `Değişen dosyalar (${review.files.length})` : 'Dosya değişmedi'}</h4>
            {task.uncertain && <p className="pw-note">Görev yarıda kaldı; liste sonraki görevin başına kadarki her değişikliği içerir.</p>}
            <ul>{review.files.map(file => this.renderFile(task, review, file))}</ul>
            {review.skipped > 0 && <p className="pw-note">{review.skipped} büyük veya okunamayan dosya izlenmiyor.</p>}
        </div>;
    }

    protected renderFile(task: Task, review: Review, file: ReviewedFile): React.ReactNode {
        const root = this.tasks.root!;
        const ask = (risk: Risk) => this.ask(file.path, risk);
        const key = `${task.before}/${file.path}`;
        const hunks = this.opened.get(key);
        return <li key={file.path} data-kind={file.kind} data-decision={file.decision}>
            <div className="pw-row">
            {file.kind === 'modified'
                ? <button className="pw-toggle" aria-expanded={hunks !== undefined} aria-label={`${file.path} bölümleri`}
                    title="Bölümleri göster" onClick={() => this.toggleHunks(key, file)}>
                    <span className={`codicon codicon-chevron-${hunks !== undefined ? 'down' : 'right'}`} aria-hidden="true" />
                </button>
                : <i className="pw-toggle" />}
            <span className="pw-kind" title={KIND[file.kind].label} aria-label={KIND[file.kind].label}>{KIND[file.kind].mark}</span>
            <button className="pw-file" title={`${file.path}: farkı göster`}
                onClick={() => this.act(() => this.review.showDiff(root, file))}>{file.path.split('/').pop()}</button>
            {file.decision
                ? <em>{file.decision === 'kept' ? RESULT.kept : RESULT.undone}</em>
                : <span className="pw-decide">
                    <button disabled={this.busy} onClick={() => this.act(() => this.review.keep(root, task, file))}>Tut</button>
                    <button disabled={this.busy}
                        onClick={() => this.act(() => this.review.revert(root, task, review, file, ask))}>Geri al</button>
                </span>}
            </div>
            {hunks === null && <p className="pw-note">Bu dosya bölümlere ayrılamıyor; kararı dosya için ver.</p>}
            {hunks && <ol className="pw-hunks">{hunks.map((hunk, i) => this.renderHunk(task, file, hunk, i))}</ol>}
        </li>;
    }

    protected renderHunk(task: Task, file: ReviewedFile, hunk: Hunk, index: number): React.ReactNode {
        const root = this.tasks.root!;
        const decision = file.hunks[index] ?? file.decision;
        const lines = (list: string[], sign: '+' | '−') => <React.Fragment>
            {list.slice(0, PREVIEW).map((line, i) => <code key={sign + i} data-sign={sign}>{sign} {line.replace(/\r?\n$/, '')}</code>)}
            {list.length > PREVIEW && <code>… {list.length - PREVIEW} satır daha</code>}
        </React.Fragment>;
        return <li key={index} data-decision={decision}>
            <div className="pw-row">
                <b>Satır {hunk.line}</b>
                {decision
                    ? <em>{decision === 'kept' ? RESULT.kept : RESULT.undone}</em>
                    : <span className="pw-decide">
                        <button disabled={this.busy} onClick={() => this.act(() => this.review.keepHunk(root, task, file, index))}>Tut</button>
                        <button disabled={this.busy} onClick={() => this.act(() =>
                            this.review.revertHunk(root, task, file, index, risk => this.ask(file.path, risk)))}>Geri al</button>
                    </span>}
            </div>
            <pre>{lines(hunk.removed, '−')}{lines(hunk.added, '+')}</pre>
        </li>;
    }

    protected ask(path: string, risk: Risk): Promise<'revert' | 'diff' | undefined> {
        return new RevertDialog(`${path} ${RISK[risk]} Şimdiki hali .patchway klasöründe yedeklenir.`).open();
    }

    protected toggleHunks(key: string, file: ReviewedFile): void {
        if (this.opened.delete(key)) {
            this.update();
            return;
        }
        this.act(async () => {
            this.opened.set(key, await this.review.hunks(this.tasks.root!, file) ?? null);
        });
    }

    /** Aynı anda tek işlem yürür; hata kullanıcıya gösterilir. */
    protected async act(run: () => Promise<void>): Promise<void> {
        if (this.busy) {
            return;
        }
        this.busy = true;
        this.update();
        try {
            await run();
            await this.tasks.refresh();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        } finally {
            this.busy = false;
            this.update();
        }
    }

    protected renderReply(id: string, reply: string): React.ReactNode {
        const long = reply.length > LONG_REPLY;
        const open = this.expanded.has(id);
        const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
            if (!this.expanded.delete(id)) {
                this.expanded.add(id);
            }
            // Kısaltınca yanıtın ortası değil başı görünsün.
            event.currentTarget.parentElement?.querySelector('.pw-markdown')?.scrollTo(0, 0);
            this.update();
        };
        return <div className="pw-reply" data-clamped={(long && !open) || undefined}>
            <Markdown markdown={withoutImages(reply)} markdownRenderer={this.markdown} className="pw-markdown" />
            {long && <button className="pw-more" aria-expanded={open} onClick={toggle}>
                {open ? 'Kısalt' : 'Tamamını göster'}
            </button>}
        </div>;
    }
}
