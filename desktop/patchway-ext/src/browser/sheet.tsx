import { Widget } from '@theia/core/lib/browser';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { injectable } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { tr } from '../common/i18n.js';

/** Üst çubukla dock arasını kaplayan ekranlar; aynı anda yalnızca biri açık kalır. */
const SHEETS = new Set<Widget>();

export function closeOtherSheets(current: Widget): void {
    SHEETS.add(current);
    for (const sheet of SHEETS) {
        if (sheet !== current && sheet.isAttached) {
            sheet.close();
        }
    }
}

/** Arkadaki ekran açıkken tıklanamaz ve odak alamaz. */
export function coverShell(covered: boolean): void {
    document.body.classList.toggle('pw-configuring', covered);
    const shell = document.getElementById('theia-app-shell');
    if (shell) {
        shell.inert = covered;
    }
}

@injectable()
export abstract class Sheet extends ReactWidget {

    protected setUp(id: string, label: string): void {
        this.id = id;
        this.addClass('pw-sheet');
        this.node.setAttribute('role', 'dialog');
        this.node.setAttribute('aria-label', label);
        this.node.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                this.close();
            }
        });
    }

    protected present(): void {
        closeOtherSheets(this);
        if (!this.isAttached) {
            Widget.attach(this, document.body);
            coverShell(true);
        }
        this.update();
        // İçerik çizildikten sonra odaklanır; Escape böylece hemen çalışır.
        window.setTimeout(() => this.node.querySelector<HTMLElement>('[data-focus]')?.focus(), 50);
    }

    override close(): void {
        if (this.isAttached) {
            coverShell(false);
            Widget.detach(this);
        }
    }

    protected frame(title: string, note: string, actions: React.ReactNode, body: React.ReactNode): React.ReactNode {
        return <div className="pw-sheet-card">
            <header>
                <div><h1>{title}</h1><p>{note}</p></div>
                {actions}
                <button className="pw-icon-button" data-focus title={tr('Kapat (Esc)')} aria-label={tr('Kapat')} onClick={() => this.close()}>
                    <span className="codicon codicon-close" aria-hidden="true" />
                </button>
            </header>
            {body}
        </div>;
    }
}
