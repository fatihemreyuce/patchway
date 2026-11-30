import { ApplicationShell, Widget } from '@theia/core/lib/browser';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { CommandRegistry } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { layoutById, LayoutId, LAYOUTS, WorkLayout } from '../common/layouts.js';
import { tr } from '../common/i18n.js';
import { AgentPanel } from './agent-panel.js';
import { closeOtherSheets } from './sheet.js';

const KEY = 'patchway.layout.work';

/** Düzenin küçük şekli: solda editör, sağda ajanlar. */
const GLYPHS: Record<LayoutId, [number, number, number, number][]> = {
    one: [[0, 0, 16, 16], [18, 0, 6, 16]], files: [[0, 0, 11, 16], [13, 0, 11, 16]], beside: [[0, 0, 11, 16], [13, 0, 11, 16]],
    two: [[0, 0, 11, 16], [13, 0, 11, 7], [13, 9, 11, 7]], four: [[0, 0, 8, 16], [10, 0, 6, 7], [18, 0, 6, 7], [10, 9, 6, 7], [18, 9, 6, 7]],
};

/** Dock'un üstünde açılan düzen seçici. */
@injectable()
export class LayoutMenu extends ReactWidget {

    static readonly ID = 'patchway-layouts';

    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(CommandRegistry) protected readonly commands: CommandRegistry;
    @inject(MessageService) protected readonly messages: MessageService;

    @postConstruct()
    protected init(): void {
        this.id = LayoutMenu.ID;
        this.node.setAttribute('role', 'dialog');
        this.node.setAttribute('aria-label', tr('Düzen'));
        this.node.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                this.close();
            }
        });
        const outside = (event: Event) => {
            if (this.isAttached && !this.node.contains(event.target as Node)) {
                this.close();
            }
        };
        document.addEventListener('pointerdown', outside, true);
        this.toDispose.push({ dispose: () => document.removeEventListener('pointerdown', outside, true) });
    }

    get chosen(): LayoutId {
        return layoutById(window.localStorage.getItem(KEY)).id;
    }

    reveal(): void {
        if (this.isAttached) {
            this.close();
            return;
        }
        closeOtherSheets(this);
        Widget.attach(this, document.body);
        this.update();
        window.setTimeout(() => this.node.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(), 50);
    }

    override close(): void {
        if (this.isAttached) {
            Widget.detach(this);
        }
    }

    async apply(layout: WorkLayout): Promise<void> {
        this.close();
        try {
            window.localStorage.setItem(KEY, layout.id);
            const panel = this.shell.getWidgets('right').find((widget): widget is AgentPanel => widget instanceof AgentPanel);
            panel?.setSplit(layout.agents);
            if (!layout.panel) {
                await this.shell.collapsePanel('right');
            } else if (panel) {
                await this.shell.revealWidget(AgentPanel.ID);
                this.shell.resize(Math.round(Math.max(360, window.innerWidth * layout.panel)), 'right');
            }
            await this.arrangeEditors(layout.files);
            if (panel && panel.tabCount < layout.agents) {
                this.messages.info(tr('Yan yana görmek için ajan panelindeki + ile {0} ajan daha başlat.', layout.agents - panel.tabCount));
            }
        } catch (error) {
            this.messages.error(tr('Düzen uygulanamadı: {0}', error instanceof Error ? error.message : String(error)));
        }
    }

    /** İki dosya düzeninde ana alan ikiye ayrılır; diğerlerinde tek gruba toplanır. */
    protected async arrangeEditors(split: boolean): Promise<void> {
        const bars = () => this.shell.mainAreaTabBars.filter(bar => bar.titles.length);
        if (!split) {
            const [first, ...rest] = bars();
            const ref = first?.currentTitle?.owner;
            for (const widget of rest.flatMap(bar => bar.titles.map(title => title.owner))) {
                await this.shell.addWidget(widget, { area: 'main', mode: 'tab-after', ref });
            }
            if (ref && rest.length) {
                await this.shell.activateWidget(ref.id);
            }
            return;
        }
        if (bars().length > 1) {
            return;
        }
        const [bar] = bars();
        const current = bar?.currentTitle?.owner;
        const other = bar?.titles.map(title => title.owner).filter(widget => widget !== current).at(-1);
        if (current && other) {
            await this.shell.addWidget(other, { area: 'main', mode: 'split-right', ref: current });
            await this.shell.activateWidget(other.id);
        } else if (current && this.commands.getCommand('workbench.action.splitEditorRight')) {
            await this.shell.activateWidget(current.id);
            await this.commands.executeCommand('workbench.action.splitEditorRight');
        } else {
            this.messages.info(tr('Yan yana görmek için önce bir dosya aç.'));
        }
    }

    protected render(): React.ReactNode {
        return <React.Fragment>
            <div role="radiogroup" aria-label={tr('Düzen')}>
                {LAYOUTS.map(layout => <button key={layout.id} role="radio" aria-checked={this.chosen === layout.id} onClick={() => this.apply(layout)}>
                    <svg viewBox="0 0 24 16" aria-hidden="true">{GLYPHS[layout.id].map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx="1.5" />)}</svg>
                    <b>{layout.name}</b><small>{layout.note}</small>
                </button>)}
            </div>
            <p>{tr('Sekmeyi editörün kenarına sürükleyerek de bölebilirsin; aradaki çizgileri sürükleyip boyutlandır.')}</p>
        </React.Fragment>;
    }
}
