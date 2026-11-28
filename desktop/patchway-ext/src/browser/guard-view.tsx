import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { BUILT_IN, GuardMode, LogEntry, Outcome } from '../common/guard.js';
import { locale, tr } from '../common/i18n.js';
import { GuardService } from './guard-service.js';
import { Sheet } from './sheet.js';
import { TasksService } from './tasks-service.js';

const MODES: [GuardMode, string][] = [['ask', tr('Sor')], ['block', tr('Engelle')], ['off', tr('Karışma')]];
const OUTCOMES: Record<Outcome, [string, string]> = {
    allowed: ['ok', tr('İzin verdin')], blocked: ['bad', tr('Engelledin')], rule: ['bad', tr('Kural engelledi')],
    timeout: ['warn', tr('Cevapsız, engellendi')], passed: ['warn', tr('Claude Code’a soruldu')],
};

/** Bekçi kuralları ve geçmişi. */
@injectable()
export class GuardView extends Sheet {

    static readonly ID = 'patchway-guard';

    @inject(GuardService) protected readonly guard: GuardService;
    @inject(TasksService) protected readonly tasks: TasksService;

    protected tab: 'rules' | 'log' = 'rules';
    protected log: LogEntry[] = [];
    protected draft = '';

    @postConstruct()
    protected init(): void {
        this.setUp(GuardView.ID, tr('Komut bekçisi'));
        this.toDispose.push(this.guard.onDidChange(() => this.update()));
        this.toDispose.push(this.tasks.onDidChange(() => this.update()));
    }

    async reveal(): Promise<void> {
        this.present();
        await this.guard.load();
        this.log = await this.guard.history();
        this.update();
    }

    protected add(): void {
        const text = this.draft.trim();
        if (text && !this.guard.guard.custom.some(rule => rule.text === text)) {
            this.draft = '';
            this.guard.save({ custom: [...this.guard.guard.custom, { text, mode: 'ask' }] });
        }
    }

    protected choice(label: string, mode: GuardMode, change: (mode: GuardMode) => void): React.ReactNode {
        return <span className="pw-segment" role="radiogroup" aria-label={label}>{MODES.map(([id, name]) =>
            <button key={id} role="radio" aria-checked={mode === id} onClick={() => change(id)}>{name}</button>)}</span>;
    }

    protected render(): React.ReactNode {
        const { guard } = this.guard;
        const actions = <React.Fragment>
            <span className="pw-segment">{([['rules', tr('Kurallar')], ['log', tr('Geçmiş')]] as const).map(([id, name]) =>
                <button key={id} aria-pressed={this.tab === id} onClick={() => { this.tab = id; if (id === 'log') { this.reveal(); } this.update(); }}>{name}</button>)}</span>
            <label className="pw-guard-power">{tr('Bekçi açık')}
                <button className="pw-switch" role="switch" aria-checked={guard.enabled} aria-label={tr('Bekçi açık')}
                    disabled={!this.tasks.root} onClick={() => this.guard.save({ enabled: !guard.enabled })} />
            </label>
        </React.Fragment>;
        return this.frame(tr('Komut bekçisi'), tr('Claude Code riskli bir işlem yapmadan önce Patchway’e sorar. Güvenlik duvarı değildir.'), actions,
            <div className="pw-guard">
                {!this.tasks.root ? <p className="pw-note">{tr('Önce bir proje klasörü aç.')}</p> : <React.Fragment>
                    {!this.guard.connected && <p className="pw-guard-off" role="status">
                        <span className="codicon codicon-warning" aria-hidden="true" />
                        {tr('Bekçinin çalışması için Değişiklikler panelinden Claude Code’u bağla veya bağlantıyı güncelle.')}
                    </p>}
                    {this.tab === 'rules' ? this.renderRules() : this.renderLog()}
                </React.Fragment>}
            </div>);
    }

    protected renderRules(): React.ReactNode {
        const { guard } = this.guard;
        return <React.Fragment>
            <ul>
                {BUILT_IN.map(rule => <li key={rule.id}>
                    <div><b>{rule.pattern ? <code>{rule.title}</code> : rule.title}</b><small>{rule.why}</small></div>
                    {this.choice(rule.title, guard.modes[rule.id], mode => this.guard.save({ modes: { ...guard.modes, [rule.id]: mode } }))}
                </li>)}
                {guard.custom.map(rule => <li key={`own:${rule.text}`}>
                    <div><b><code>{rule.text}</code></b><small>{tr('Komutta bu metin geçerse')}</small></div>
                    {this.choice(rule.text, rule.mode, mode => this.guard.save({ custom: guard.custom.map(other => other === rule ? { ...rule, mode } : other) }))}
                    <button className="pw-icon-button" title={tr('Kuralı sil')} aria-label={tr('Kuralı sil')}
                        onClick={() => this.guard.save({ custom: guard.custom.filter(other => other !== rule) })}>
                        <span className="codicon codicon-trash" aria-hidden="true" />
                    </button>
                </li>)}
            </ul>
            <form onSubmit={event => { event.preventDefault(); this.add(); }}>
                <input aria-label={tr('Kendi kuralın')} spellCheck={false} placeholder={tr('Kendi kuralın: komutta geçen metin, ör. terraform destroy')}
                    value={this.draft} onChange={event => { this.draft = event.target.value; this.update(); }} />
                <button type="submit" className="pw-go-button" disabled={!this.draft.trim()}>{tr('Ekle')}</button>
            </form>
        </React.Fragment>;
    }

    protected renderLog(): React.ReactNode {
        if (!this.log.length) {
            return <p className="pw-note">{tr('Henüz sorulan veya engellenen işlem yok.')}</p>;
        }
        return <ul>{this.log.map((entry, i) => <li key={i}>
            <div><b><code>{entry.command}</code></b><small>{new Date(entry.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
            <em data-tone={OUTCOMES[entry.outcome][0]}>{OUTCOMES[entry.outcome][1]}</em>
        </li>)}</ul>;
    }
}
