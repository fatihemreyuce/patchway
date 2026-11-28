import { Dialog, DialogProps } from '@theia/core/lib/browser/dialogs';
import { ReactDialog } from '@theia/core/lib/browser/dialogs/react-dialog';
import * as React from '@theia/core/shared/react';
import { Task } from '../common/events.js';
import { Preview, RewindItem } from '../common/rewind.js';
import { locale, tr } from '../common/i18n.js';

const ACTION = {
    revert: { label: tr('Eski haline'), icon: 'discard', tone: 'info' }, restore: { label: tr('Geri gelecek'), icon: 'history', tone: 'ok' },
    delete: { label: tr('Silinecek'), icon: 'trash', tone: 'high' },
};
const clock = (value: string) => new Date(value).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
/** Geçmişte en fazla bu kadar geri alınacak görev yazılır. */
const SHOWN = 4;

/** Dönüşün neyi değiştireceğini gösterir; sonradan değişen dosyalar için karar ister. */
export class RewindDialog extends ReactDialog<RewindItem[]> {

    /** Sonradan değişmiş olup geri alınması istenen dosyalar; varsayılan olarak kullanıcınınki kalır. */
    protected readonly forced = new Set<string>();

    /** @param tasks hedef görevden en yeniye geri alınacak görevler */
    constructor(protected readonly items: RewindItem[], protected readonly tasks: Task[], protected readonly previous: Task | undefined,
        protected readonly previews: Record<string, Preview>) {
        super({ title: tr('Görevden öncesine dön') } as DialogProps);
        this.addClass('pw-rewind');
        this.appendCloseButton(tr('Vazgeç'));
        this.appendAcceptButton(Dialog.OK);
        this.label();
    }

    get value(): RewindItem[] {
        return this.items.filter(item => !item.ask || this.forced.has(item.path));
    }

    protected label(): void {
        const count = this.value.length;
        this.acceptButton!.textContent = count ? tr('{0} dosyayı geri döndür', count) : tr('Dönülecek dosya yok');
        this.acceptButton!.disabled = !count;
    }

    protected override isValid(value: RewindItem[]): string {
        return value.length ? '' : ' ';
    }

    protected choose(path: string, revert: boolean): void {
        if (revert) {
            this.forced.add(path);
        } else {
            this.forced.delete(path);
        }
        this.update();
        this.label();
    }

    protected render(): React.ReactNode {
        const undone = [...this.tasks].reverse();
        const hidden = undone.length - SHOWN;
        const counts = (Object.keys(ACTION) as RewindItem['action'][]).map(action =>
            ({ ...ACTION[action], count: this.items.filter(item => !item.ask && item.action === action).length }));
        const asked = this.items.filter(item => item.ask).length;
        return <div className="pw-rewind-body">
            <header>
                <i className="codicon codicon-history" aria-hidden="true" />
                <div><h2>{tr('Görevden öncesine dön')}</h2><p>{this.tasks.length}{' '}{tr('görevin değişiklikleri geri alınacak')}</p></div>
                <div className="pw-rewind-time"><b>{clock(this.tasks[0].startedAt)}</b><span>{tr('bu saatteki hâline')}</span></div>
            </header>
            <div className="pw-rewind-columns">
                <section className="pw-history">
                    <h3>{tr('Görev geçmişi')}</h3>
                    <ol>
                        {undone.slice(0, SHOWN).map(task => <li key={task.id} data-undo="true">
                            <b title={task.title}>{task.title}</b><small>{clock(task.startedAt)}{' '}{tr('· geri alınır')}</small>
                        </li>)}
                        {hidden > 0 && <li data-undo="true"><small>{tr('ve')}{' '}{hidden}{' '}{tr('görev daha')}</small></li>}
                        <li className="pw-cut">{tr('buraya dönülür')}</li>
                        {this.previous && <li><b title={this.previous.title}>{this.previous.title}</b><small>{clock(this.previous.startedAt)}{' '}{tr('· kalır')}</small></li>}
                    </ol>
                </section>
                <section className="pw-plan">
                    <h3>{tr('Dosyalara ne olacak?')}</h3>
                    <p className="pw-counts">
                        {counts.filter(entry => entry.count).map(entry => <span key={entry.label} className="pw-chip" data-tone={entry.tone}>{entry.count} {entry.label.toLocaleLowerCase(locale())}</span>)}
                        {asked > 0 && <span className="pw-chip" data-tone="mid">{asked}{' '}{tr('karar senin')}</span>}
                    </p>
                    <ul>{this.items.map(item => this.renderItem(item))}</ul>
                </section>
            </div>
            <p className="pw-rewind-note"><i className="codicon codicon-shield" aria-hidden="true" />
                <span>{tr('Şimdiki hâlin yedeği alınır, dönüşü geri alabilirsin. Git commit’leri, .env ve node_modules değişmez.')}</span></p>
        </div>;
    }

    protected renderItem(item: RewindItem): React.ReactNode {
        const action = ACTION[item.action];
        const view = this.previews[item.path];
        const revert = this.forced.has(item.path);
        return <li key={item.path} data-action={item.ask ? 'ask' : item.action} data-tone={item.ask ? 'mid' : action.tone}>
            <div className="pw-plan-row">
                <i className={`codicon codicon-${item.ask ? 'question' : action.icon}`} aria-hidden="true" />
                <code title={item.path}>{item.path}</code>
                {view && <span className="pw-stat"><b>+{view.added}</b><s>−{view.removed}</s></span>}
                <span className="pw-chip">{item.ask ? tr('Sonradan değişmiş') : action.label}</span>
            </div>
            {item.ask && <React.Fragment>
                {view && <div className="pw-plan-diff">
                    <small>{tr('Dönülecek hâl')}</small>{view.target.length ? view.target.map((line, i) => <code key={'t' + i} data-side="target">{line || ' '}</code>) : <code data-side="target">{tr('(dosya yok)')}</code>}
                    <small>{tr('Şimdiki hâl')}</small>{view.current.length ? view.current.map((line, i) => <code key={'c' + i} data-side="current">{line || ' '}</code>) : <code data-side="current">{tr('(dosya yok)')}</code>}
                </div>}
                <div className="pw-decide-row">
                    <span>{revert ? tr('Şimdiki hâl gider (yedeği kalır).') : tr('Dosya olduğu gibi kalır.')}</span>
                    <span className="pw-choice" role="radiogroup" aria-label={tr('{0} için karar', item.path)}>
                        {[false, true].map(value => <button key={String(value)} type="button" role="radio" aria-checked={revert === value}
                            onClick={() => this.choose(item.path, value)}>{value ? tr('Geri al') : tr('Benimki kalsın')}</button>)}
                    </span>
                </div>
            </React.Fragment>}
        </li>;
    }
}
