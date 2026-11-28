import { Widget } from '@theia/core/lib/browser';
import { Message } from '@theia/core/lib/browser/widgets';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { tr } from '../common/i18n.js';
import { SettingsStore, readSettings } from './settings-store.js';
import { waitingLabel, WaitingService } from './waiting-service.js';

const age = (since: number): string => {
    const seconds = Math.max(0, Math.round((Date.now() - since) / 1000));
    return seconds < 60 ? tr('{0} sn', seconds) : tr('{0} dk', Math.floor(seconds / 60));
};

/** Üst çubuktan açılan bekleyenler listesi. */
@injectable()
export class WaitingView extends ReactWidget {

    static readonly ID = 'patchway-waiting';

    @inject(WaitingService) protected readonly waiting: WaitingService;
    @inject(SettingsStore) protected readonly settings: SettingsStore;

    protected timer: number | undefined;

    protected readonly outside = (event: PointerEvent): void => {
        const target = event.target as HTMLElement;
        // Açan düğme kendi tıklamasıyla kapatır.
        if (!this.node.contains(target) && !target.closest('.pw-waiting-button')) {
            this.close();
        }
    };

    protected readonly escape = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.close();
        }
    };

    @postConstruct()
    protected init(): void {
        this.id = WaitingView.ID;
        this.node.setAttribute('role', 'dialog');
        this.node.setAttribute('aria-label', tr('Bekleyenler'));
        this.node.tabIndex = -1;
        this.toDispose.push(this.waiting.onDidChange(() => this.update()));
        this.toDispose.push(this.settings.onDidChange(() => this.update()));
    }

    toggle(): void {
        if (this.isAttached) {
            this.close();
        } else {
            Widget.attach(this, document.body);
            this.update();
            this.node.focus();
        }
    }

    override close(): void {
        if (this.isAttached) {
            Widget.detach(this);
        }
    }

    protected override onAfterAttach(message: Message): void {
        super.onAfterAttach(message);
        document.addEventListener('pointerdown', this.outside, true);
        document.addEventListener('keydown', this.escape, true);
        this.timer = window.setInterval(() => this.update(), 1000);
    }

    protected override onBeforeDetach(message: Message): void {
        document.removeEventListener('pointerdown', this.outside, true);
        document.removeEventListener('keydown', this.escape, true);
        window.clearInterval(this.timer);
        super.onBeforeDetach(message);
    }

    protected toggleRow(label: string, on: boolean, change: (on: boolean) => void): React.ReactNode {
        return <div className="pw-waiting-option">
            <span>{label}</span>
            <button className="pw-switch" role="switch" aria-checked={on} aria-label={label} onClick={() => change(!on)}><i /></button>
        </div>;
    }

    protected render(): React.ReactNode {
        const { items } = this.waiting;
        const settings = readSettings();
        return <React.Fragment>
            <header><h2>{tr('Bekleyenler')}</h2><p>{items.length ? tr('Önce onay isteyenler, sonra cevap bekleyenler.') : tr('Seni bekleyen ajan yok.')}</p></header>
            <ul>{items.map(item => <li key={item.key}>
                <button onClick={() => { this.close(); item.go(); }}>
                    {item.logo ? <i className={`pw-logo pw-logo-${item.logo}`} aria-hidden="true" /> : <i className="codicon codicon-terminal" aria-hidden="true" />}
                    <div><b>{item.name} · {waitingLabel(item.kind)}</b><small>{item.detail}</small></div>
                    <small>{age(item.since)}</small>
                    <em data-kind={item.kind} aria-hidden="true" />
                </button>
            </li>)}</ul>
            {this.toggleRow(tr('Pencere arkadayken Windows bildirimi'), settings.notifyDesktop, notifyDesktop => this.settings.set({ notifyDesktop }))}
            {this.toggleRow(tr('Ses'), settings.notifySound, notifySound => this.settings.set({ notifySound }))}
        </React.Fragment>;
    }
}
