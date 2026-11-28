import { confirm } from './dialogs.js';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { Task, TaskStatus } from '../common/events.js';
import { Hunk } from '../common/hunks.js';
import { ForbiddenService } from './forbidden-service.js';
import { ForbiddenZone } from './forbidden-view.js';
import { RefereeService } from './referee-service.js';
import { Handoff } from './handoff.js';
import { Rewind } from '../common/rewind.js';
import { summarize, Summary } from '../common/summary.js';
import { agentOf } from '../common/scorecard.js';
import { resultsFor } from '../common/test-runs.js';
import { RewindDialog } from './rewind-dialog.js';
import { TaskSummary } from './summary-view.js';
import { TaskReferee } from './referee-view.js';
import { ManualTask } from './manual-task.js';
import { ReviewActions } from './review-actions.js';
import { Review, ReviewedFile, ReviewService } from './review-service.js';
import { SendToAgent } from './send-to-agent.js';
import { TasksService } from './tasks-service.js';
import { TestService } from './test-service.js';
import { TaskTests } from './test-view.js';
import { locale, tr } from '../common/i18n.js';
import { ShotService } from './shot-service.js';
import { ShotsView } from './shots-view.js';
import { formatTokens, totalUsage } from '../common/usage.js';

const LABEL: Record<TaskStatus, string> = {
    running: tr('Çalışıyor'), review: tr('İnceleme bekliyor'), interrupted: tr('Yarıda kaldı'),
};
const RESULT = { kept: tr('Tutuldu'), undone: tr('Geri alındı') };
const KIND = {
    added: { mark: 'E', label: tr('Eklendi') }, modified: { mark: 'D', label: tr('Değişti') }, deleted: { mark: 'S', label: tr('Silindi') },
};
/** Bölüm önizlemesinde her yönden en fazla bu kadar satır gösterilir. */
const PREVIEW = 8;

/** Proje ağacının altındaki "Değişiklikler" bölümü: yalnızca terminalde olmayanlar. */
@injectable()
export class TasksWidget extends ReactWidget {

    static readonly ID = 'patchway-tasks';

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(ReviewService) protected readonly review: ReviewService;
    @inject(ReviewActions) protected readonly actions: ReviewActions;
    @inject(TestService) protected readonly tests: TestService;
    @inject(ManualTask) protected readonly manual: ManualTask;
    @inject(SendToAgent) protected readonly agent: SendToAgent;
    @inject(ForbiddenService) protected readonly zone: ForbiddenService;
    @inject(RefereeService) protected readonly referee: RefereeService;
    @inject(Handoff) protected readonly handoff: Handoff;
    @inject(ShotService) protected readonly shots: ShotService;
    @inject(ShotsView) protected readonly shotsView: ShotsView;

    /** Görüntü çiftine göre hesaplanmış özetler; `null` hesaplanıyor. */
    protected readonly summaries = new Map<string, Summary | null>();
    /** Farkı açılan dosyalar: görüntü ve yol. */
    protected readonly seen = new Set<string>();
    /** Geri alınabilecek son dönüş. */
    protected rewound: Rewind | undefined;
    /** Özetinde bütün dosyaları açık görevler. */
    protected readonly expanded = new Set<string>();
    /** Görevi yapan ajanın adı: görüntü kimliği -> ad. */
    protected names: Record<string, string> = {};

    /** Kullanıcı seçim yapmadıysa en yeni görev açıktır. */
    protected chosen: string | undefined;
    /** Açık dosyaların bölümleri; `null` bölümlere ayrılamayan dosyadır. */
    protected readonly opened = new Map<string, Hunk[] | null>();

    @postConstruct()
    protected init(): void {
        this.id = TasksWidget.ID;
        this.title.label = tr('Değişiklikler');
        this.title.caption = tr('Ajanın değişiklikleri');
        this.title.iconClass = 'codicon codicon-diff';
        this.title.closable = false;
        this.addClass('patchway-tasks');
        this.node.tabIndex = 0;
        this.toDispose.push(this.tasks.onDidChange(() => {
            // Yasak bölge ve dosyalar değişmiş olabilir.
            this.update();
            this.loadRewind();
        }));
        this.toDispose.push(this.tests.onDidChange(() => this.update()));
        this.toDispose.push(this.shots.onDidChange(() => this.update()));
        this.toDispose.push(this.zone.onDidChange(() => {
            this.summaries.clear();
            this.update();
        }));
        this.toDispose.push(this.referee.onDidChange(() => this.update()));
        this.update();
    }

    protected override onActivateRequest(message: any): void {
        super.onActivateRequest(message);
        this.node.focus();
    }

    protected connect = async (): Promise<void> => {
        const update = this.tasks.state.kind === 'connected';
        const confirmed = await confirm({
            tone: 'info', icon: 'plug', title: update ? tr('Bağlantıyı güncelle') : tr('Claude Code’u bağla'), lead: tr('Bu projede üç dosya yazılacak.'),
            files: ['.claude/settings.local.json', '.patchway/hook.mjs', '.patchway/.gitignore'],
            facts: [
                { icon: 'note', title: tr('Görev kaydı tutulur'), text: tr('Görev metni, okunan ve düzenlenen dosya yolları, komutlar ve son yanıt: .patchway/events.jsonl') },
                { icon: 'save-all', title: tr('Dosya kopyaları saklanır'), text: tr('Her görevin başındaki ve sonundaki hâller .patchway klasöründe.') },
                { icon: 'tools', title: tr('Node.js gerekir') },
            ],
            note: tr('Bilgisayarında kalır'), ok: update ? tr('Güncelle') : tr('Bağla'), okIcon: 'plug',
        });
        if (!confirmed) {
            return;
        }
        try {
            await this.tasks.connect();
            this.messages.info(tr('Bağlandı. Açık bir claude oturumun varsa kapatıp yeniden başlat.'));
        } catch (error) {
            this.messages.error(tr('Bağlanamadı, ayar dosyası değiştirilmedi: {0}', error instanceof Error ? error.message : error));
        }
    };

    protected render(): React.ReactNode {
        const state = this.tasks.state;
        if (state.kind === 'loading') {
            return <p className="pw-empty">{tr('Yükleniyor…')}</p>;
        }
        if (state.kind === 'no-folder') {
            return <p className="pw-empty">{tr('Değişiklikleri görmek için bir klasör aç.')}</p>;
        }
        if (state.kind === 'disconnected') {
            return <div className="pw-empty">
                <p>{tr('Ajanın değiştirdiklerini incelemek ve geri alabilmek için Claude Code’u bağla; diğer ajanlarda görevi kendin başlat.')}</p>
                <div className="pw-start-actions">
                    <button className="theia-button" onClick={this.connect}>{tr('Claude Code’u bağla')}</button>
                    {this.renderManual()}
                </div>
                {this.renderZone()}
            </div>;
        }
        const open = this.chosen ?? state.tasks[0]?.id;
        return <React.Fragment>
            {state.outdated && <div className="pw-empty pw-outdated">
                <p>{tr('Bu projedeki bağlantı eski. Bazı değişiklikler görünmeyebilir.')}</p>
                <button className="theia-button" onClick={this.connect}>{tr('Bağlantıyı güncelle')}</button>
            </div>}
            <div className="pw-start">
                {this.renderManual()}
                {!state.claude && <button className="pw-link" onClick={this.connect}>{tr('Claude Code’u bağla')}</button>}
            </div>
            {this.renderZone()}
            {this.rewound && <div className="pw-rewound" role="status">
                <span>“{this.rewound.title}{tr('” öncesine dönüldü.')}</span>
                <button className="theia-button secondary" disabled={this.actions.busy} onClick={this.undoRewind}>{tr('Dönüşü geri al')}</button>
            </div>}
            {this.tasks.preparing && <p className="pw-empty" role="status">{tr('Dosyaların ilk kopyası hazırlanıyor…')}</p>}
            {state.tasks.length
                ? <ol className="pw-list">{state.tasks.map(task => this.renderTask(task, state.reviews[task.id], task.id === open))}</ol>
                : <p className="pw-empty">{tr('Henüz görev yok. Sağda bir ajan başlatıp görev ver.')}</p>}
        </React.Fragment>;
    }

    protected renderZone(): React.ReactNode {
        return <ForbiddenZone zone={this.zone} send={text => this.agent.text(text)} />;
    }

    /** Yasak bölgede değişen ve henüz karar verilmemiş dosyalar. */
    protected renderViolations(task: Task, review: Review): React.ReactNode {
        const root = this.tasks.root!;
        const broken = review.files.filter(file => !file.decision && this.zone.covers(file.path));
        return broken.length > 0 && <div className="pw-violation" role="alert">
            <b>{tr('Yasak bölgede')}{' '}{broken.length}{' '}{tr('dosya değişti')}</b>
            <button className="theia-button" disabled={this.actions.busy} onClick={() => this.actions.act(async () => {
                for (const file of broken) {
                    await this.review.revert(root, task, review, file, this.actions.ask(file.path));
                }
            })}>{tr('Yasaklıları geri al')}</button>
        </div>;
    }

    /** Hook'u olmayan ajanlar için görev sınırı düğmesi. */
    protected renderManual(): React.ReactNode {
        const running = !!this.tasks.manualTask;
        const busy = this.tasks.marking;
        return <button className={`theia-button pw-manual ${running ? '' : 'secondary'}`} disabled={busy} onClick={this.manual.toggle}>
            <span className={`codicon codicon-${running ? 'debug-stop' : 'record'}`} aria-hidden="true" />
            {busy ? tr('Kopya alınıyor…') : running ? tr('Görevi bitir') : tr('Görevi başlat')}
        </button>;
    }

    protected renderTask(task: Task, review: Review | undefined, open: boolean): React.ReactNode {
        const started = new Date(task.startedAt);
        const result = review?.result;
        const waiting = review?.files.some(file => !file.decision);
        return <li key={task.id} className="pw-task" data-status={result ?? task.status}>
            <button className="pw-summary" aria-expanded={open} title={task.title}
                onClick={() => { this.chosen = open ? '' : task.id; this.update(); }}>
                <span className={`codicon codicon-chevron-${open ? 'down' : 'right'}`} aria-hidden="true" />
                <b className="pw-title">{task.title}</b>
            </button>
            <span className="pw-meta">
                <em>{result ? RESULT[result] : LABEL[task.status]}</em>
                {!isNaN(started.getTime()) && <time>{started.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</time>}
            </span>
            {open && task.status !== 'running' && <p className="pw-task-meta">{this.meta(task)}</p>}
            {open && review && task.status !== 'running' && review.files.length > 0 && this.renderSummary(task, review)}
            {open && task.status !== 'running' && this.renderChanges(task, review)}
            {open && review && waiting && this.renderAll(task, review)}
            {open && review && task.status !== 'running' && <TaskReferee task={task} review={review} referee={this.referee} />}
            {open && task.status !== 'running' && <TaskTests task={task} tests={this.tests} revertedAt={this.lastRevert()} act={this.runTest}
                onSend={run => this.agent.failure(run, review?.files.map(file => file.path) ?? [])} />}
            {open && <div className="pw-referee"><button className="pw-link" title={tr('Görevi ve değişiklikleri başka bir ajana aktar')}
                onClick={() => this.handoff.run(task, review)}>{tr('Başka ajana devret')}</button>
                {review && review.files.length > 0 && task.status !== 'running' && <button className="pw-link" title={tr('Projeyi bu görev başlamadan önceki haline döndür')}
                    disabled={this.actions.busy} onClick={() => this.rewind(task)}>
                    <span className="codicon codicon-history" aria-hidden="true" />{' '}{tr('Bu görevden öncesine dön…')}</button>}
                {task.before && this.shots.available.has(task.before) && <button className="pw-link" onClick={() => this.shotsView.reveal(task.before)}>
                    <span className="codicon codicon-device-camera" aria-hidden="true" />{' '}{tr('Görsel fark')}</button>}
            </div>}
        </li>;
    }

    /** Görevi yapan ajan ve süresi. */
    protected meta(task: Task): string {
        const seconds = Math.round((Date.parse(task.endedAt ?? '') - Date.parse(task.startedAt)) / 1000);
        const duration = !(seconds >= 0) ? '' : seconds < 60 ? tr('{0} saniye sürdü', seconds) : tr('{0} dakika sürdü', Math.round(seconds / 60));
        const name = agentOf(task, this.names);
        const tokens = task.usage ? tr('{0} token', formatTokens(totalUsage(task.usage), locale())) : '';
        return [name === tr('Bilinmiyor') ? tr('Elle başlatıldı') : name, duration, tokens].filter(Boolean).join(' · ');
    }

    protected renderSummary(task: Task, review: Review): React.ReactNode {
        const key = `${task.before}/${task.after}`;
        const summary = this.summaries.get(key);
        if (summary === undefined) {
            this.summaries.set(key, null);
            this.computeSummary(key, review);
        }
        if (!summary) {
            return undefined;
        }
        const { before, after } = resultsFor(task, this.tests.runs);
        return <TaskSummary summary={summary} before={before?.status} after={after?.status}
            seen={path => this.seen.has(`${task.before}/${path}`)}
            expanded={this.expanded.has(key)} expand={() => {
                if (!this.expanded.delete(key)) {
                    this.expanded.add(key);
                }
                this.update();
            }}
            open={item => this.showFile(task, review.files.find(file => file.path === item.path)!)} />;
    }

    protected async computeSummary(key: string, review: Review): Promise<void> {
        try {
            const files = [];
            for (const file of review.files) {
                files.push(await this.review.contents(this.tasks.root!, file));
            }
            this.summaries.set(key, summarize(files, path => this.zone.covers(path)));
            this.update();
        } catch (error) {
            // Saklanan sürüm okunamıyorsa özet gösterilmez; dosya listesi yeterlidir.
            console.error('Görev özeti hesaplanamadı', error);
        }
    }

    protected showFile(task: Task, file: ReviewedFile): void {
        this.seen.add(`${task.before}/${file.path}`);
        this.update();
        this.actions.act(() => this.review.showDiff(this.tasks.root!, file));
    }

    protected async loadRewind(): Promise<void> {
        try {
            const root = this.tasks.root;
            this.rewound = root && await this.review.lastRewind(root);
            this.names = await this.tasks.names();
            this.update();
        } catch (error) {
            console.error('Dönüş kaydı okunamadı', error);
        }
    }

    rewind(target: Task): Promise<unknown> | void {
        return this.actions.act(async () => {
            const state = this.tasks.state;
            if (state.kind !== 'connected') {
                return;
            }
            const root = this.tasks.root!;
            const plan = await this.review.planRewind(root, state.tasks, state.reviews, target);
            if (!plan.items.length) {
                this.messages.info(tr('Proje bu görevin başındaki halinde; döndürülecek dosya yok.'));
                return;
            }
            const previous = state.tasks[state.tasks.findIndex(task => task.id === target.id) + 1];
            const chosen = await new RewindDialog(plan.items, plan.tasks, previous, await this.review.previews(root, plan.items)).open();
            if (!chosen?.length) {
                return;
            }
            await this.review.rewind(root, chosen, plan.tasks, state.reviews, target.title);
            await this.loadRewind();
            await this.tasks.refresh();
        });
    }

    protected undoRewind = (): Promise<unknown> | void => this.actions.act(async () => {
        const skipped = await this.review.undoRewind(this.tasks.root!);
        await this.loadRewind();
        await this.tasks.refresh();
        this.messages.info(skipped.length ? tr('Dönüş geri alındı. Sonradan değiştiği için dokunulmayanlar: {0}', skipped.join(', ')) : tr('Dönüş geri alındı.'));
    });

    protected renderAll(task: Task, review: Review): React.ReactNode {
        const root = this.tasks.root!;
        const waiting = review.files.filter(file => !file.decision);
        return <div className="pw-all">
            <button className="theia-button" disabled={this.actions.busy} onClick={() => this.actions.act(async () => {
                for (const file of waiting) {
                    await this.review.keep(root, task, file);
                }
            })}>{tr('Tümünü tut')}</button>
            <button className="theia-button secondary" disabled={this.actions.busy} onClick={() => this.actions.act(async () => {
                for (const file of waiting) {
                    await this.review.revert(root, task, review, file, this.actions.ask(file.path));
                }
            })}>{tr('Tümünü geri al')}</button>
        </div>;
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
                ? tr('Görev yarıda kaldı. Değişiklikler sonraki görev başlayınca listelenir.')
                : tr('Anlık görüntü yok veya artık saklanmıyor; bu görev geri alınamaz.')}</p>;
        }
        return <div className="pw-changes">
            <h4>{review.files.length ? tr('Değişen dosyalar ({0})', review.files.length) : tr('Dosya değişmedi')}</h4>
            {task.uncertain && <p className="pw-note">{tr('Görev yarıda kaldı; liste sonraki görevin başına kadarki her değişikliği içerir.')}</p>}
            {this.renderViolations(task, review)}
            <ul>{[...review.files].sort((a, b) => Number(this.zone.covers(b.path)) - Number(this.zone.covers(a.path)))
                .map(file => this.renderFile(task, review, file))}</ul>
            {review.skipped > 0 && <p className="pw-note">{review.skipped}{' '}{tr('büyük veya okunamayan dosya izlenmiyor.')}</p>}
        </div>;
    }

    protected renderFile(task: Task, review: Review, file: ReviewedFile): React.ReactNode {
        const root = this.tasks.root!;
        const key = `${task.before}/${file.path}`;
        const hunks = this.opened.get(key);
        const { busy } = this.actions;
        return <li key={file.path} data-kind={file.kind} data-decision={file.decision} data-forbidden={this.zone.covers(file.path) || undefined}>
            <div className="pw-row">
                {file.kind === 'modified'
                    ? <button className="pw-toggle" aria-expanded={hunks !== undefined} aria-label={tr('{0} bölümleri', file.path)}
                        title={tr('Bölümleri göster')} onClick={() => this.toggleHunks(key, file)}>
                        <span className={`codicon codicon-chevron-${hunks !== undefined ? 'down' : 'right'}`} aria-hidden="true" />
                    </button>
                    : <i className="pw-toggle" />}
                <span className="pw-kind" title={KIND[file.kind].label} aria-label={KIND[file.kind].label}>{KIND[file.kind].mark}</span>
                <button className="pw-file" title={tr('{0}: farkı göster', file.path)}
                    onClick={() => this.showFile(task, file)}>{file.path.split('/').pop()}</button>
                {this.zone.covers(file.path) && <span className="codicon codicon-lock pw-locked" title={tr('Yasak bölgede')} aria-label={tr('Yasak bölgede')} />}
                {file.decision
                    ? <em>{file.decision === 'kept' ? RESULT.kept : RESULT.undone}</em>
                    : <span className="pw-decide">
                        <button title={tr('Ajana not yaz')} aria-label={tr('Ajana not yaz')} onClick={() => this.agent.note(file.path)}>
                            <span className="codicon codicon-comment" aria-hidden="true" />
                        </button>
                        <button disabled={busy} title={tr('Tut')} aria-label={tr('Tut')}
                            onClick={() => this.actions.act(() => this.review.keep(root, task, file))}>
                            <span className="codicon codicon-check" aria-hidden="true" />
                        </button>
                        <button disabled={busy} title={tr('Geri al')} aria-label={tr('Geri al')}
                            onClick={() => this.actions.act(() => this.review.revert(root, task, review, file, this.actions.ask(file.path)))}>
                            <span className="codicon codicon-discard" aria-hidden="true" />
                        </button>
                    </span>}
            </div>
            {hunks === null && <p className="pw-note">{tr('Bu dosya bölümlere ayrılamıyor; kararı dosya için ver.')}</p>}
            {hunks && <ol className="pw-hunks">{hunks.map((hunk, i) => this.renderHunk(task, file, hunk, i))}</ol>}
        </li>;
    }

    protected renderHunk(task: Task, file: ReviewedFile, hunk: Hunk, index: number): React.ReactNode {
        const root = this.tasks.root!;
        const decision = file.hunks[index] ?? file.decision;
        const lines = (list: string[], sign: '+' | '−') => <React.Fragment>
            {list.slice(0, PREVIEW).map((line, i) => <code key={sign + i} data-sign={sign}>{sign} {line.replace(/\r?\n$/, '')}</code>)}
            {list.length > PREVIEW && <code>… {list.length - PREVIEW}{' '}{tr('satır daha')}</code>}
        </React.Fragment>;
        return <li key={index} data-decision={decision}>
            <div className="pw-row">
                <b>{tr('Satır')}{' '}{hunk.line}</b>
                {decision
                    ? <em>{decision === 'kept' ? RESULT.kept : RESULT.undone}</em>
                    : <span className="pw-decide">
                        <button title={tr('Ajana not yaz')} aria-label={tr('Ajana not yaz')}
                            onClick={() => this.agent.note(file.path, { from: hunk.line, to: hunk.line + Math.max(hunk.added.length, 1) - 1 })}>
                            <span className="codicon codicon-comment" aria-hidden="true" />
                        </button>
                        <button disabled={this.actions.busy}
                            onClick={() => this.actions.act(() => this.review.keepHunk(root, task, file, index))}>{tr('Tut')}</button>
                        <button disabled={this.actions.busy} onClick={() => this.actions.act(() =>
                            this.review.revertHunk(root, task, file, index, this.actions.ask(file.path)))}>{tr('Geri al')}</button>
                    </span>}
            </div>
            <pre>{lines(hunk.removed, '−')}{lines(hunk.added, '+')}</pre>
        </li>;
    }

    protected toggleHunks(key: string, file: ReviewedFile): void {
        if (this.opened.delete(key)) {
            this.update();
            return;
        }
        this.actions.act(async () => {
            this.opened.set(key, await this.review.hunks(this.tasks.root!, file) ?? null);
        });
    }
}
