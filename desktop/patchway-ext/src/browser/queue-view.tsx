import { ApplicationShell } from '@theia/core/lib/browser';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { currentItem, QueueItem, QueueProblem, QueueStatus } from '../common/queue.js';
import { Maintenance } from '../common/protocol.js';
import { tr } from '../common/i18n.js';
import { Target } from './agent-panel.js';
import { QueueService } from './queue-service.js';
import { Sheet } from './sheet.js';
import { agentPanel, targets } from './targets.js';
import { TasksService } from './tasks-service.js';

const STATUS: Record<QueueStatus, [string, string]> = {
    waiting: ['', tr('Sırada')], ready: ['warn', tr('Enter bekliyor')], running: ['', tr('Çalışıyor')], testing: ['', tr('Test ediliyor')],
    check: ['warn', tr('Kararını bekliyor')], failed: ['bad', tr('Durdu')], done: ['ok', tr('Bitti')],
};
const PROBLEMS: Record<QueueProblem, string> = {
    tests: tr('Testler geçmedi.'), forbidden: tr('Yasak bölgedeki dosya değişti.'), interrupted: tr('Görev yarıda kaldı.'), error: tr('Görev başlatılamadı veya izlenemedi.'),
};

/** Sıraya konan görevler ve kuyruğun durumu. */
@injectable()
export class QueueView extends Sheet {

    static readonly ID = 'patchway-queue';

    @inject(QueueService) protected readonly queue: QueueService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;

    protected agents: Target[] = [];
    protected agent = 0;
    protected draft = '';

    @postConstruct()
    protected init(): void {
        this.setUp(QueueView.ID, tr('Görev kuyruğu'));
        for (const source of [this.queue, this.queue.tests, this.tasks]) {
            this.toDispose.push(source.onDidChange(() => this.update()));
        }
    }

    async reveal(): Promise<void> {
        this.present();
        await this.queue.load();
        this.agents = (await targets(this.maintenance)).filter(target => target.command);
        this.update();
    }

    protected add(): void {
        const target = this.agents[Math.min(this.agent, this.agents.length - 1)];
        if (this.draft.trim() && target?.command) {
            this.queue.add(this.draft, { command: target.command, name: target.name, logo: target.logo });
            this.draft = '';
            this.update();
        }
    }

    protected button(label: string, run: () => void, className = 'theia-button secondary'): React.ReactNode {
        return <button className={className} onClick={run}>{label}</button>;
    }

    protected renderBanner(item: QueueItem): React.ReactNode {
        const skip = this.button(tr('Görevi sil'), () => this.queue.remove(item.id));
        if (item.status === 'ready') {
            return <div className="pw-queue-banner">
                <div><b>{tr('Görev terminale yazıldı')}</b><small>{tr('Göndermek için {0} terminalinde Enter’a bas.', item.agent.name)}</small></div>
                {this.button(tr('Terminale git'), async () => { this.close(); await agentPanel(this.shell); }, 'pw-go-button')}{skip}
            </div>;
        }
        if (item.status === 'failed') {
            return <div className="pw-queue-banner" data-tone="bad" role="alert">
                <div><b>{tr('Kuyruk durdu')}</b><small>{PROBLEMS[item.problem ?? 'error']}</small></div>
                {item.problem === 'tests' && this.button(tr('Hatayı ajana gönder'), () => this.queue.retry(item.id), 'pw-go-button')}
                {this.button(tr('Yine de sürdür'), () => this.queue.accept(item.id))}{skip}
            </div>;
        }
        if (item.status === 'check') {
            return <div className="pw-queue-banner">
                <div><b>{tr('Görev bitti; geçti mi?')}</b><small>{tr('Test sonucu olmadığı için karar senin.')}</small></div>
                {this.button(tr('Geçti, sürdür'), () => this.queue.accept(item.id), 'pw-go-button')}{skip}
            </div>;
        }
        if (item.status === 'running') {
            const manual = this.tasks.manualTask?.id === item.taskId;
            return <div className="pw-queue-banner">
                <div><b>{tr('{0} çalışıyor', item.agent.name)}</b><small>{manual ? tr('Ajan işini bitirince “Görevi bitir”e bas.') : tr('Bitince test çalıştırılır.')}</small></div>
                {manual && this.button(tr('Görevi bitir'), () => this.tasks.mark('stop'), 'pw-go-button')}{skip}
            </div>;
        }
        return undefined;
    }

    protected render(): React.ReactNode {
        const { items, auto } = this.queue.queue;
        const current = currentItem(items);
        const waiting = items.some(item => item.status === 'waiting');
        const actions = <React.Fragment>
            {items.some(item => item.status === 'done') && this.button(tr('Bitenleri temizle'), () => this.queue.clearDone())}
            <button className="pw-go-button" disabled={!this.queue.active && !waiting} onClick={() => this.queue.active ? this.queue.pause() : this.queue.start()}>
                <span className={`codicon codicon-${this.queue.active ? 'debug-pause' : 'play'}`} aria-hidden="true" />
                {this.queue.active ? tr('Duraklat') : tr('Kuyruğu başlat')}
            </button>
        </React.Fragment>;
        const note = this.queue.tests.command ? tr('Test: {0}', this.queue.tests.command) : tr('Test bağlı değil; her görevden sonra kararı sen verirsin.');
        return this.frame(tr('Görev kuyruğu'), note, actions, !this.tasks.root ? <p className="pw-note">{tr('Önce bir proje klasörü aç.')}</p> : <React.Fragment>
            <div className="pw-queue">
                {current && this.renderBanner(current)}
                {!items.length && <div className="pw-shots-empty">
                    <span className="codicon codicon-list-ordered" aria-hidden="true" />
                    <b>{tr('Kuyruk boş')}</b><p>{tr('Aşağıya bir görev yaz ve ajanı seç.')}</p>
                </div>}
                <ol>{items.map((item, i) => <li key={item.id} data-status={item.status}>
                    <i aria-hidden="true">{item.status === 'done' ? <span className="codicon codicon-check" /> : i + 1}</i>
                    <div><b>{item.text}</b><small>{item.agent.name}<em data-tone={STATUS[item.status][0]}>{STATUS[item.status][1]}</em></small></div>
                    {item.status === 'waiting' && ([[-1, 'arrow-up', tr('Yukarı taşı')], [1, 'arrow-down', tr('Aşağı taşı')]] as const).map(([step, icon, label]) =>
                        <button key={icon} className="pw-icon-button" title={label} aria-label={label} onClick={() => this.queue.move(item.id, step)}>
                            <span className={`codicon codicon-${icon}`} aria-hidden="true" />
                        </button>)}
                    {(item.status === 'waiting' || item.status === 'done') && <button className="pw-icon-button" title={tr('Görevi sil')} aria-label={tr('Görevi sil')}
                        onClick={() => this.queue.remove(item.id)}><span className="codicon codicon-trash" aria-hidden="true" /></button>}
                </li>)}</ol>
            </div>
            <footer className="pw-queue-add">
                <form onSubmit={event => { event.preventDefault(); this.add(); }}>
                    <input aria-label={tr('Yeni görev')} placeholder={tr('Yeni görev yaz…')} value={this.draft}
                        onChange={event => { this.draft = event.target.value; this.update(); }} />
                    <select className="theia-select" aria-label={tr('Ajan')} value={this.agent} onChange={event => { this.agent = Number(event.target.value); this.update(); }}>
                        {this.agents.map((target, i) => <option key={target.name} value={i}>{target.name}</option>)}
                    </select>
                    <button type="submit" className="pw-go-button" disabled={!this.draft.trim() || !this.agents.length}>{tr('Sıraya ekle')}</button>
                </form>
                <label>
                    <button type="button" className="pw-switch" role="switch" aria-checked={auto} aria-label={tr('Sıradakini kendiliğinden gönder')}
                        onClick={() => this.queue.setAuto(!auto)} />
                    <span>{tr('Sıradakini kendiliğinden gönder')}</span>
                    {auto ? <em>{tr('Ajan sen bakmadan çalışır ve aboneliğini harcar.')}</em> : <small>{tr('Kapalı: Enter’a her görevde sen basarsın.')}</small>}
                </label>
            </footer>
        </React.Fragment>);
    }
}
