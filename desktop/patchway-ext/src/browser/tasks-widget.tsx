import { ConfirmDialog } from '@theia/core/lib/browser';
import { Markdown } from '@theia/core/lib/browser/markdown-rendering/markdown';
import { MarkdownRenderer } from '@theia/core/lib/browser/markdown-rendering/markdown-renderer';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { Step, Task, TaskStatus, withoutImages } from '../common/events.js';
import { TasksService } from './tasks-service.js';

const LABEL: Record<TaskStatus, string> = {
    running: 'Çalışıyor', review: 'İnceleme bekliyor', interrupted: 'Yarıda kaldı',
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

    protected readonly expanded = new Set<string>();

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
                'dosyasında bu bilgisayarda saklanır. Node.js gerekir.',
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
            {state.outdated && <div className="pw-empty pw-outdated">
                <p>Bu projedeki bağlantı eski. Bazı adımlar görünmeyebilir.</p>
                <button className="theia-button" onClick={this.connect}>Bağlantıyı güncelle</button>
            </div>}
            {state.tasks.length
                ? <ol className="pw-list">{state.tasks.map(task => this.renderTask(task))}</ol>
                : <p className="pw-empty">Bağlı. Terminalde <code>claude</code> yazıp bir görev ver.</p>}
        </React.Fragment>;
    }

    protected renderTask(task: Task): React.ReactNode {
        const started = new Date(task.startedAt);
        return <li key={task.id} className="pw-task" data-status={task.status}>
            <i className="pw-node" aria-hidden="true" />
            <b className="pw-title" title={task.title}>{task.title}</b>
            <span className="pw-meta">
                <em>{LABEL[task.status]}</em>
                {!isNaN(started.getTime()) && <time>{started.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</time>}
            </span>
            {task.steps.length > 0 && <ul className="pw-steps">
                {task.steps.map((step, index) => <li key={index} title={step.detail ?? step.target}>
                    <span className={`codicon codicon-${STEP[step.verb].icon}`} aria-hidden="true" />
                    {STEP[step.verb].label}
                    <code>{step.verb === 'run' ? step.target : step.target.split(/[\\/]/).pop()}</code>
                </li>)}
            </ul>}
            {task.reply && this.renderReply(task.id, task.reply)}
        </li>;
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
