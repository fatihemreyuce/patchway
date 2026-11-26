import { ConfirmDialog } from '@theia/core/lib/browser';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { Task, TaskStatus } from '../common/events.js';
import { TasksService } from './tasks-service.js';

const LABEL: Record<TaskStatus, string> = {
    running: 'Çalışıyor', review: 'İnceleme bekliyor', interrupted: 'Yarıda kaldı',
};

@injectable()
export class TasksWidget extends ReactWidget {

    static readonly ID = 'patchway-tasks';

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(MessageService) protected readonly messages: MessageService;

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
        const confirmed = await new ConfirmDialog({
            title: 'Claude Code’u bağla',
            msg: 'Bu projede üç dosya yazılacak: .claude/settings.local.json (hook ekleri), ' +
                '.patchway/hook.mjs ve .patchway/.gitignore. Yazdığın görevler ve ajanın son yanıtı ' +
                '.patchway/events.jsonl dosyasında bu bilgisayarda saklanır. Node.js gerekir.',
            ok: 'Bağla',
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
        if (!state.tasks.length) {
            return <p className="pw-empty">Bağlı. Terminalde <code>claude</code> yazıp bir görev ver.</p>;
        }
        return <ol className="pw-list">{state.tasks.map(task => this.renderTask(task))}</ol>;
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
                {task.steps.map(step => <li key={step.verb + step.file} title={step.file}>
                    <span className={`codicon codicon-${step.verb === 'read' ? 'eye' : 'edit'}`} aria-hidden="true" />
                    {step.verb === 'read' ? 'Okudu' : 'Düzenledi'}
                    <code>{step.file.split(/[\\/]/).pop()}</code>
                </li>)}
            </ul>}
            {task.reply && <p className="pw-reply">{task.reply}</p>}
        </li>;
    }
}
