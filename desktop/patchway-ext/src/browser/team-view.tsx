import { Widget } from '@theia/core/lib/browser';
import { open, OpenerService } from '@theia/core/lib/browser/opener-service';
import { DiffUris } from '@theia/core/lib/browser/diff-uris';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { MessageService } from '@theia/core/lib/common/message-service';
import { FileUri } from '@theia/core/lib/common/file-uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { Maintenance } from '../common/protocol.js';
import { scorecard } from '../common/scorecard.js';
import { Target } from './agent-panel.js';
import { Contender, DuelModel } from './duel-model.js';
import { ForbiddenService } from './forbidden-service.js';
import { Headless } from './headless.js';
import { Selected } from './message-writer.js';
import { RelayModel } from './relay-model.js';
import { SettingsView } from './settings-view.js';
import { targets } from './targets.js';
import { TasksService } from './tasks-service.js';
import { tr } from '../common/i18n.js';
import { closeOtherSheets } from './sheet.js';
import { UsagePanel } from './usage-view.js';

export type TeamTab = 'duel' | 'relay' | 'score';
const TABS: { id: TeamTab; title: string; icon: string; note: string }[] = [
    { id: 'duel', title: tr('Düello'), icon: 'git-compare', note: tr('Aynı görevi iki ajan ayrı klasörlerde yapar; kazananı sen seçersin.') },
    { id: 'relay', title: tr('Ekip'), icon: 'organization', note: tr('Biri planlar, biri yapar, biri inceler. Her adımı sen başlatırsın.') },
    { id: 'score', title: tr('Karne'), icon: 'graph', note: tr('Bu projedeki görevlerin ajana göre özeti.') },
];
const STATUS = { passed: tr('Geçti'), failed: tr('Başarısız'), cancelled: tr('İptal edildi'), 'not-run': tr('Çalıştırılamadı'), unknown: tr('Belirsiz') };
const CUSTOM = 'custom';

/** Birden çok ajanla çalışma ekranı: düello, ekip ve karne. */
@injectable()
export class TeamView extends ReactWidget {

    static readonly ID = 'patchway-team';

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(DuelModel) protected readonly duel: DuelModel;
    @inject(RelayModel) protected readonly relay: RelayModel;
    @inject(Headless) protected readonly headless: Headless;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(ForbiddenService) protected readonly zone: ForbiddenService;
    @inject(SettingsView) protected readonly settings: SettingsView;
    @inject(OpenerService) protected readonly opener: OpenerService;
    @inject(MessageService) protected readonly messages: MessageService;

    protected tab: TeamTab = 'duel';
    protected workers: Target[] = [];
    protected thinkers: Selected[] = [];
    protected names: Record<string, string> = {};
    protected duelTask = '';
    protected scoreTab: 'score' | 'usage' = 'score';
    protected picks = [0, 1];

    @postConstruct()
    protected init(): void {
        this.id = TeamView.ID;
        this.addClass('pw-team');
        this.node.setAttribute('role', 'dialog');
        this.node.setAttribute('aria-label', tr('Birlikte çalış'));
        for (const source of [this.tasks, this.duel, this.relay, this.relay.referee, this.duel.tests]) {
            this.toDispose.push(source.onDidChange(() => this.update()));
        }
        this.node.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                this.close();
            }
        });
    }

    async reveal(tab: TeamTab): Promise<void> {
        closeOtherSheets(this);
        this.tab = tab;
        if (!this.isAttached) {
            Widget.attach(this, document.body);
            this.setShell(true);
        }
        this.update();
        // Seçili bölüm çizildikten sonra odaklanır.
        window.setTimeout(() => this.node.querySelector<HTMLElement>('nav [aria-current="true"]')?.focus(), 50);
        try {
            this.workers = await targets(this.maintenance);
            this.thinkers = await this.headless.agents();
            this.names = await this.tasks.names();
        } catch (error) {
            console.error('Ajanlar taranamadı', error);
        }
        this.update();
    }

    override close(): void {
        if (this.isAttached) {
            this.setShell(false);
            Widget.detach(this);
        }
    }

    protected setShell(covered: boolean): void {
        document.body.classList.toggle('pw-configuring', covered);
        const shell = document.getElementById('theia-app-shell');
        if (shell) {
            shell.inert = covered;
        }
    }

    protected render(): React.ReactNode {
        const current = TABS.find(tab => tab.id === this.tab)!;
        return <div className="pw-team-sheet">
            <nav aria-label={tr('Bölümler')}>{TABS.map(tab => <button key={tab.id} aria-current={tab.id === this.tab}
                onClick={() => { this.tab = tab.id; this.update(); }}>
                <span className={`codicon codicon-${tab.icon}`} aria-hidden="true" />{tab.title}
            </button>)}</nav>
            <div className="pw-team-body">
                <header>
                    <div><h1>{current.title}</h1><p>{current.note}</p></div>
                    <button className="pw-icon-button" title={tr('Kapat (Esc)')} aria-label={tr('Kapat')} onClick={() => this.close()}>
                        <span className="codicon codicon-close" aria-hidden="true" />
                    </button>
                </header>
                <div className="pw-team-scroll">
                    {!this.tasks.root ? <p className="pw-note">{tr('Önce bir proje klasörü aç.')}</p>
                        : this.tab === 'duel' ? this.renderDuel() : this.tab === 'relay' ? this.renderRelay() : this.renderScore()}
                </div>
            </div>
        </div>;
    }

    // ---- Karne ----

    protected renderScore(): React.ReactNode {
        const state = this.tasks.state;
        const rows = scorecard({
            tasks: state.kind === 'connected' ? state.tasks : [], reviews: state.kind === 'connected' ? state.reviews : {},
            runs: this.duel.tests.runs, names: this.names, covers: path => this.zone.covers(path), wins: this.duel.wins,
        });
        if (!rows.length) {
            return <p className="pw-note">{tr('Henüz görev yok.')}</p>;
        }
        const columns = [tr('Ajan'), tr('Görev'), tr('Dosya'), tr('Tutulan'), tr('Geri alınan'), tr('Test geçti'), tr('Test kaldı'), tr('Yasak'), tr('Ort. süre'), tr('Düello')];
        const tabs = <span className="pw-segment">{([['score', tr('Karne')], ['usage', tr('Kullanım')]] as const).map(([id, name]) =>
            <button key={id} aria-pressed={this.scoreTab === id} onClick={() => { this.scoreTab = id; this.update(); }}>{name}</button>)}</span>;
        if (this.scoreTab === 'usage') {
            return <React.Fragment>{tabs}<UsagePanel tasks={state.kind === 'connected' ? state.tasks : []} /></React.Fragment>;
        }
        return <React.Fragment>
            {tabs}
            <table className="pw-score">
                <thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
                <tbody>{rows.map(row => <tr key={row.name}>
                    <th>{row.name}</th><td>{row.tasks}</td><td>{row.files}</td><td>{row.kept}</td><td>{row.reverted}</td>
                    <td>{row.passed}</td><td>{row.failed}</td><td>{row.violations}</td><td>{row.minutes}{' '}{tr('dk')}</td><td>{row.wins}</td>
                </tr>)}</tbody>
            </table>
            <p className="pw-note">{tr('Az görevle sayılar yanıltıcıdır. Yalnızca saklanan son görevler sayılır; elle başlatılan görevde ajan adı, o sırada açık olan sekmeden alınır.')}</p>
        </React.Fragment>;
    }

    // ---- Düello ----

    protected renderDuel(): React.ReactNode {
        const state = this.duel.state;
        if (!state) {
            const ready = this.duelTask.trim() && this.workers.length > 0 && !this.duel.busy;
            return <div className="pw-form">
                <label>{tr('Görev')}
                    <textarea rows={4} value={this.duelTask} placeholder={tr('İki ajana da aynı metin yazılır')}
                        onChange={event => { this.duelTask = event.target.value; this.update(); }} />
                </label>
                {[0, 1].map(i => <label key={i}>{i ? tr('İkinci ajan') : tr('Birinci ajan')}
                    {this.workerSelect(Math.min(this.picks[i], this.workers.length - 1), index => { this.picks[i] = index; this.update(); })}
                </label>)}
                <p className="pw-note">{tr('Proje bir Git deposu olmalı. Her ajan son commit’ten açılan ayrı bir klasörde çalışır; kurulu paketler (ör. node_modules) o klasörlerde bulunmaz. Enter’a her terminalde sen basarsın.')}</p>
                <div><button className="theia-button" disabled={!ready} onClick={() => {
                    const chosen = this.picks.map(i => this.workers[Math.min(i, this.workers.length - 1)]);
                    this.close();
                    this.duel.start(this.duelTask.trim(), chosen);
                }}>{tr('Düelloyu başlat')}</button></div>
            </div>;
        }
        return <React.Fragment>
            <p className="pw-quote">{state.task}</p>
            <div className="pw-zone-actions">
                <button className="theia-button" disabled={this.duel.busy} onClick={() => this.duel.refresh()}>{tr('Sonuçları yenile')}</button>
                <button className="theia-button secondary" disabled={this.duel.busy} onClick={() => this.duel.finish()}>{tr('Düelloyu bitir')}</button>
            </div>
            <div className="pw-duel">{state.contenders.map((contender, i) => this.renderContender(contender, i))}</div>
        </React.Fragment>;
    }

    protected renderContender(contender: Contender, index: number): React.ReactNode {
        const { files, test, target } = contender;
        const sum = (key: 'added' | 'removed') => files?.reduce((total, file) => total + (file[key] ?? 0), 0) ?? 0;
        return <section key={contender.folder} aria-label={`${target.name} ${index ? 'B' : 'A'}`}>
            <h3>{target.name} <small>{index ? 'B' : 'A'}</small></h3>
            <p className="pw-note">{!files ? tr('Henüz bakılmadı.') : files.length ? tr('{0} dosya, +{1} −{2}', files.length, sum('added'), sum('removed')) : tr('Değişiklik yok.')}</p>
            <ul>{files?.map(file => <li key={file.path}>
                <button title={tr('{0}: ana projeyle farkı göster', file.path)} onClick={() => this.diff(contender, file.path)}>{file.path}</button>
                <small>+{file.added ?? '?'} −{file.removed ?? '?'}</small>
            </li>)}</ul>
            {this.duel.tests.command && <p className="pw-duel-test">
                <button className="theia-button secondary" disabled={test === 'running'} onClick={() => this.duel.test(contender)}>
                    {test === 'running' ? tr('Test çalışıyor…') : tr('Testi çalıştır')}
                </button>
                {test && test !== 'running' && <b data-status={test.status}>{STATUS[test.status]}{test.passed !== undefined && (' ' + tr('· {0} geçti, {1} başarısız', test.passed, test.failed ?? 0))}</b>}
            </p>}
            <div className="pw-zone-actions">
                <button className="theia-button secondary" onClick={() => { this.close(); this.duel.terminal(contender); }}>{tr('Terminale git')}</button>
                <button className="theia-button" disabled={!files?.length || this.duel.busy}
                    onClick={async () => { if (await this.duel.apply(contender)) { this.close(); } }}>{tr('Bunu uygula')}</button>
            </div>
        </section>;
    }

    protected async diff(contender: Contender, path: string): Promise<void> {
        const left = this.tasks.root!.resolve(path);
        const right = FileUri.create(contender.folder).resolve(path);
        this.close();
        try {
            await open(this.opener, DiffUris.encode(left, right, `${left.path.base} (proje ↔ ${contender.target.name})`));
        } catch (error) {
            this.messages.error(tr('Fark açılamadı (dosya bir tarafta yok olabilir): {0}', error instanceof Error ? error.message : error));
        }
    }

    protected workerSelect(index: number, change: (index: number) => void): React.ReactNode {
        return <select className="theia-select" value={Math.max(index, 0)} onChange={event => change(Number(event.target.value))}>
            {this.workers.map((worker, i) => <option key={worker.name} value={i}>{worker.name}</option>)}
        </select>;
    }

    // ---- Ekip ----

    protected renderRelay(): React.ReactNode {
        const state = this.relay.state;
        const builder = this.workers.findIndex(worker => worker.name === state.builder?.name);
        if (this.workers.length && builder < 0) {
            // Varsayılan yapıcı listedeki ilk hedeftir.
            queueMicrotask(() => this.relay.set({ builder: this.workers[0] }));
        }
        const task = this.relay.built;
        const record = task && this.relay.referee.records[task.before!];
        const inspecting = !!task && this.relay.referee.running?.task === task.before;
        return <div className="pw-form">
            <label>{tr('Görev')}
                <textarea rows={3} value={state.task} placeholder={tr('Ekip ne yapsın?')} onChange={event => this.relay.set({ task: event.target.value })} />
            </label>
            <div className="pw-roles">
                {this.thinkerSelect(tr('Planlayan'), state.planner, planner => this.relay.set({ planner }))}
                <label>{tr('Yapan')}{this.workerSelect(builder, index => this.relay.set({ builder: this.workers[index] }))}</label>
                {this.thinkerSelect(tr('İnceleyen'), state.reviewer, reviewer => this.relay.set({ reviewer }))}
            </div>
            <ol className="pw-steps">
                <li><b>{tr('1. Plan')}</b>
                    {this.relay.planning
                        ? <div className="pw-zone-actions"><span role="status">{tr('Plan yazılıyor…')}</span><button className="theia-button secondary" onClick={() => this.relay.cancel()}>{tr('İptal et')}</button></div>
                        : <div><button className="theia-button" disabled={!state.task.trim() || !state.planner} onClick={() => this.relay.plan()}>{state.plan ? tr('Planı yeniden yazdır') : tr('Planı yazdır')}</button></div>}
                    {state.plan !== undefined && <textarea rows={8} aria-label={tr('Plan')} value={state.plan} onChange={event => this.relay.set({ plan: event.target.value })} />}
                </li>
                <li><b>{tr('2. Uygulama')}</b>
                    <div><button className="theia-button" disabled={!state.plan?.trim() || !state.builder}
                        onClick={async () => { if (await this.relay.build()) { this.close(); } }}>{tr('Yapıcıya ver')}</button></div>
                    {state.handed && <p className="pw-note">{tr('İstek terminale yazılır; Enter’a sen bas. Ajan bitince “Görevi bitir”e basıp buraya dön.')}</p>}
                </li>
                <li><b>{tr('3. İnceleme')}</b>
                    <div><button className="theia-button" disabled={!state.handed || !state.reviewer || inspecting} onClick={() => this.relay.inspect()}>
                        {inspecting ? tr('İnceleniyor…') : tr('İncelemeye gönder')}</button></div>
                    {record && <ul className="pw-relay-findings">{record.findings.length
                        ? record.findings.map((finding, i) => <li key={i}><b>{finding.file}:{finding.line}</b> {finding.note}</li>)
                        : <li>{tr('Sorun bulunmadı.')}</li>}</ul>}
                    {record && record.findings.length > 0 && <div><button className="theia-button" onClick={() => {
                        this.close();
                        this.relay.referee.sendAll(task!);
                    }}>{tr('Bulguları yapıcıya gönder')}</button></div>}
                </li>
            </ol>
            <div><button className="theia-button secondary" onClick={() => this.relay.reset()}>{tr('Yeni ekip görevi')}</button></div>
        </div>;
    }

    /** Arka planda çalışan rol: kurulu ajan veya özel komut. */
    protected thinkerSelect(label: string, value: Selected | undefined, change: (value: Selected | undefined) => void): React.ReactNode {
        const known = this.thinkers.findIndex(thinker => thinker.name === value?.name && 'agent' in value.choice);
        const custom = value && 'command' in value.choice ? value.choice.command : undefined;
        return <label>{label}
            <select className="theia-select" value={custom !== undefined ? CUSTOM : known < 0 ? '' : known}
                onChange={event => change(event.target.value === CUSTOM ? { choice: { command: '' }, name: 'komut' }
                    : event.target.value === '' ? undefined : this.thinkers[Number(event.target.value)])}>
                <option value="">{tr('Seç…')}</option>
                {this.thinkers.map((thinker, i) => <option key={thinker.name} value={i}>{thinker.name}</option>)}
                <option value={CUSTOM}>{tr('Özel komut…')}</option>
            </select>
            {custom !== undefined && <input className="theia-input" aria-label={tr('{0} komutu', label)} placeholder={tr('isteği standart girdiden okuyan komut')}
                value={custom} onChange={event => change({ choice: { command: event.target.value }, name: event.target.value.trim().split(' ')[0] || 'komut' })} />}
        </label>;
    }
}
