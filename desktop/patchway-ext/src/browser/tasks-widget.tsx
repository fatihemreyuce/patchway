import { ConfirmDialog } from '@theia/core/lib/browser';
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
import { TaskReferee } from './referee-view.js';
import { ManualTask } from './manual-task.js';
import { ReviewActions } from './review-actions.js';
import { Review, ReviewedFile, ReviewService } from './review-service.js';
import { SendToAgent } from './send-to-agent.js';
import { TasksService } from './tasks-service.js';
import { TestService } from './test-service.js';
import { TaskTests } from './test-view.js';

const LABEL: Record<TaskStatus, string> = {
    running: 'Çalışıyor', review: 'İnceleme bekliyor', interrupted: 'Yarıda kaldı',
};
const RESULT = { kept: 'Tutuldu', undone: 'Geri alındı' };
const KIND = {
    added: { mark: 'E', label: 'Eklendi' }, modified: { mark: 'D', label: 'Değişti' }, deleted: { mark: 'S', label: 'Silindi' },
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

    /** Kullanıcı seçim yapmadıysa en yeni görev açıktır. */
    protected chosen: string | undefined;
    /** Açık dosyaların bölümleri; `null` bölümlere ayrılamayan dosyadır. */
    protected readonly opened = new Map<string, Hunk[] | null>();

    @postConstruct()
    protected init(): void {
        this.id = TasksWidget.ID;
        this.title.label = 'Değişiklikler';
        this.title.caption = 'Ajanın değişiklikleri';
        this.title.iconClass = 'codicon codicon-diff';
        this.title.closable = false;
        this.addClass('patchway-tasks');
        this.node.tabIndex = 0;
        this.toDispose.push(this.tasks.onDidChange(() => this.update()));
        this.toDispose.push(this.tests.onDidChange(() => this.update()));
        this.toDispose.push(this.zone.onDidChange(() => this.update()));
        this.toDispose.push(this.referee.onDidChange(() => this.update()));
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
            return <p className="pw-empty">Değişiklikleri görmek için bir klasör aç.</p>;
        }
        if (state.kind === 'disconnected') {
            return <div className="pw-empty">
                <p>Ajanın değiştirdiklerini incelemek ve geri alabilmek için Claude Code’u bağla; diğer ajanlarda görevi kendin başlat.</p>
                <button className="theia-button" onClick={this.connect}>Claude Code’u bağla</button>
                {this.renderManual()}
                {this.renderZone()}
            </div>;
        }
        const open = this.chosen ?? state.tasks[0]?.id;
        return <React.Fragment>
            {state.outdated && <div className="pw-empty pw-outdated">
                <p>Bu projedeki bağlantı eski. Bazı değişiklikler görünmeyebilir.</p>
                <button className="theia-button" onClick={this.connect}>Bağlantıyı güncelle</button>
            </div>}
            <div className="pw-start">
                {this.renderManual()}
                {!state.claude && <button className="pw-link" onClick={this.connect}>Claude Code’u bağla</button>}
            </div>
            {this.renderZone()}
            {this.tasks.preparing && <p className="pw-empty" role="status">Dosyaların ilk kopyası hazırlanıyor…</p>}
            {state.tasks.length
                ? <ol className="pw-list">{state.tasks.map(task => this.renderTask(task, state.reviews[task.id], task.id === open))}</ol>
                : <p className="pw-empty">Henüz görev yok. Sağda bir ajan başlatıp görev ver.</p>}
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
            <b>Yasak bölgede {broken.length} dosya değişti</b>
            <button className="theia-button" disabled={this.actions.busy} onClick={() => this.actions.act(async () => {
                for (const file of broken) {
                    await this.review.revert(root, task, review, file, this.actions.ask(file.path));
                }
            })}>Yasaklıları geri al</button>
        </div>;
    }

    /** Hook'u olmayan ajanlar için görev sınırı düğmesi. */
    protected renderManual(): React.ReactNode {
        const running = !!this.tasks.manualTask;
        const busy = this.tasks.marking;
        return <button className={`theia-button pw-manual ${running ? '' : 'secondary'}`} disabled={busy} onClick={this.manual.toggle}>
            <span className={`codicon codicon-${running ? 'debug-stop' : 'record'}`} aria-hidden="true" />
            {busy ? 'Kopya alınıyor…' : running ? 'Görevi bitir' : 'Görevi başlat'}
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
                {!isNaN(started.getTime()) && <time>{started.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</time>}
            </span>
            {open && task.status !== 'running' && this.renderChanges(task, review)}
            {open && review && waiting && this.renderAll(task, review)}
            {open && review && task.status !== 'running' && <TaskReferee task={task} review={review} referee={this.referee} />}
            {open && task.status !== 'running' && <TaskTests task={task} tests={this.tests} revertedAt={this.lastRevert()} act={this.runTest}
                onSend={run => this.agent.failure(run, review?.files.map(file => file.path) ?? [])} />}
            {open && <div className="pw-referee"><button className="pw-link" title="Görevi ve değişiklikleri başka bir ajana aktar"
                onClick={() => this.handoff.run(task, review)}>Başka ajana devret</button></div>}
        </li>;
    }

    protected renderAll(task: Task, review: Review): React.ReactNode {
        const root = this.tasks.root!;
        const waiting = review.files.filter(file => !file.decision);
        return <div className="pw-all">
            <button className="theia-button" disabled={this.actions.busy} onClick={() => this.actions.act(async () => {
                for (const file of waiting) {
                    await this.review.keep(root, task, file);
                }
            })}>Tümünü tut</button>
            <button className="theia-button secondary" disabled={this.actions.busy} onClick={() => this.actions.act(async () => {
                for (const file of waiting) {
                    await this.review.revert(root, task, review, file, this.actions.ask(file.path));
                }
            })}>Tümünü geri al</button>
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
                ? 'Görev yarıda kaldı. Değişiklikler sonraki görev başlayınca listelenir.'
                : 'Anlık görüntü yok veya artık saklanmıyor; bu görev geri alınamaz.'}</p>;
        }
        return <div className="pw-changes">
            <h4>{review.files.length ? `Değişen dosyalar (${review.files.length})` : 'Dosya değişmedi'}</h4>
            {task.uncertain && <p className="pw-note">Görev yarıda kaldı; liste sonraki görevin başına kadarki her değişikliği içerir.</p>}
            {this.renderViolations(task, review)}
            <ul>{[...review.files].sort((a, b) => Number(this.zone.covers(b.path)) - Number(this.zone.covers(a.path)))
                .map(file => this.renderFile(task, review, file))}</ul>
            {review.skipped > 0 && <p className="pw-note">{review.skipped} büyük veya okunamayan dosya izlenmiyor.</p>}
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
                    ? <button className="pw-toggle" aria-expanded={hunks !== undefined} aria-label={`${file.path} bölümleri`}
                        title="Bölümleri göster" onClick={() => this.toggleHunks(key, file)}>
                        <span className={`codicon codicon-chevron-${hunks !== undefined ? 'down' : 'right'}`} aria-hidden="true" />
                    </button>
                    : <i className="pw-toggle" />}
                <span className="pw-kind" title={KIND[file.kind].label} aria-label={KIND[file.kind].label}>{KIND[file.kind].mark}</span>
                <button className="pw-file" title={`${file.path}: farkı göster`}
                    onClick={() => this.actions.act(() => this.review.showDiff(root, file))}>{file.path.split('/').pop()}</button>
                {this.zone.covers(file.path) && <span className="codicon codicon-lock pw-locked" title="Yasak bölgede" aria-label="Yasak bölgede" />}
                {file.decision
                    ? <em>{file.decision === 'kept' ? RESULT.kept : RESULT.undone}</em>
                    : <span className="pw-decide">
                        <button title="Ajana not yaz" aria-label="Ajana not yaz" onClick={() => this.agent.note(file.path)}>
                            <span className="codicon codicon-comment" aria-hidden="true" />
                        </button>
                        <button disabled={busy} title="Tut" aria-label="Tut"
                            onClick={() => this.actions.act(() => this.review.keep(root, task, file))}>
                            <span className="codicon codicon-check" aria-hidden="true" />
                        </button>
                        <button disabled={busy} title="Geri al" aria-label="Geri al"
                            onClick={() => this.actions.act(() => this.review.revert(root, task, review, file, this.actions.ask(file.path)))}>
                            <span className="codicon codicon-discard" aria-hidden="true" />
                        </button>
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
                        <button title="Ajana not yaz" aria-label="Ajana not yaz"
                            onClick={() => this.agent.note(file.path, { from: hunk.line, to: hunk.line + Math.max(hunk.added.length, 1) - 1 })}>
                            <span className="codicon codicon-comment" aria-hidden="true" />
                        </button>
                        <button disabled={this.actions.busy}
                            onClick={() => this.actions.act(() => this.review.keepHunk(root, task, file, index))}>Tut</button>
                        <button disabled={this.actions.busy} onClick={() => this.actions.act(() =>
                            this.review.revertHunk(root, task, file, index, this.actions.ask(file.path)))}>Geri al</button>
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
