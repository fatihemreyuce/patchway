import { ApplicationShell, Message, WidgetManager } from '@theia/core/lib/browser';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { Command, CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { MenuContribution, MenuModelRegistry } from '@theia/core/lib/common/menu';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { Device, localUrl, Note, parsePick, parsePreview, Pick, previewPrompt, PreviewState, previewReport, REPORT, suggestUrl, WIDTHS } from '../common/preview.js';
import { CANCEL, markers, PICK } from '../common/preview-page.js';
import { SendToAgent } from './send-to-agent.js';
import { addProblem, errorsPrompt, errorsReport, ERRORS_REPORT, FAILED_REQUESTS, fromConsole, fromRequests, Problem, problemKey } from '../common/preview-errors.js';
import { ProblemDrawer } from './preview-errors.js';
import { tr } from '../common/i18n.js';

export const OPEN_PREVIEW: Command = { id: 'patchway.preview.open', category: 'Patchway', label: tr('Canlı önizleme') };
const DEVICES: [Device, string, string][] = [['desktop', 'device-desktop', tr('Masaüstü')], ['tablet', 'layout-sidebar-left', tr('Tablet')], ['phone', 'device-mobile', tr('Telefon')]];
/** Electron'un sayfa gömme öğesinden kullanılan parçalar. */
interface Webview extends HTMLElement {
    loadURL(url: string): Promise<void>;
    reload(): void;
    executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
    setZoomFactor(factor: number): void;
}

/** Yerel web projesini gösterir; işaretlenen öğeler ajana istek olarak gider. */
@injectable()
export class PreviewWidget extends ReactWidget {

    static readonly ID = 'patchway-preview';

    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(FileService) protected readonly files: FileService;
    @inject(SendToAgent) protected readonly agent: SendToAgent;
    @inject(MessageService) protected readonly messages: MessageService;

    protected saved: PreviewState = parsePreview(null);
    protected address = '';
    protected error = '';
    protected picking = false;
    /** Seçilmiş, isteği henüz yazılmamış öğe. */
    protected draft: Pick | undefined;
    protected text = '';
    protected view: Webview | undefined;
    protected ready = false;
    protected readonly stage = document.createElement('div');
    protected readonly observer = new ResizeObserver(() => this.resizeView());
    /** Sayfa açıldığından beri görülen konsol hataları ve başarısız istekler. */
    protected logged: Problem[] = [];
    protected requests: Problem[] = [];
    /** Bundan önce başlayan istekler temizlenmiş sayılır (sayfanın saati, ms). */
    protected cleared = 0;
    protected readonly picked = new Map<string, boolean>();

    @postConstruct()
    protected init(): void {
        this.id = PreviewWidget.ID;
        this.title.label = tr('Önizleme');
        this.title.caption = tr('Canlı önizleme');
        this.title.iconClass = 'codicon codicon-open-preview';
        this.title.closable = true;
        this.addClass('pw-preview');
        this.node.tabIndex = 0;
        this.stage.className = 'pw-preview-stage';
        this.observer.observe(this.stage);
        this.toDispose.push({ dispose: () => this.observer.disconnect() });
        const timer = window.setInterval(() => this.checkRequests(), 1500);
        this.toDispose.push({ dispose: () => window.clearInterval(timer) });
        this.loading = this.load();
    }

    protected loading: Promise<void>;

    /** Verilen adresi açar; kayıtlı adresin yüklenmesi bitmeden yazılmaz. */
    async go(url: string): Promise<void> {
        await this.loading;
        this.address = url;
        this.open(url);
    }

    protected async checkRequests(): Promise<void> {
        if (!this.view || !this.ready || !this.isVisible) {
            return;
        }
        const found = await this.view.executeJavaScript(FAILED_REQUESTS).then(value => fromRequests(value, this.cleared), () => this.requests);
        if (JSON.stringify(found) !== JSON.stringify(this.requests)) {
            this.requests = found;
            this.update();
        }
    }

    protected forgetProblems(): void {
        this.logged = [];
        this.requests = [];
        this.cleared = 0;
        this.picked.clear();
    }

    protected async clearProblems(): Promise<void> {
        this.forgetProblems();
        this.cleared = Number(await this.view?.executeJavaScript('performance.now()').catch(() => 0)) || 0;
        this.update();
    }

    protected async sendProblems(problems: Problem[]): Promise<void> {
        const root = this.workspace.tryGetRoots()[0]?.resource;
        if (!root || !this.saved.url) {
            return;
        }
        try {
            const ignore = root.resolve('.patchway/.gitignore');
            if (!await this.files.exists(ignore)) {
                await this.files.write(ignore, '*\n');
            }
            await this.files.write(root.resolve(ERRORS_REPORT), errorsReport(this.saved.url, problems));
            await this.agent.text(errorsPrompt(problems.length));
        } catch (error) {
            this.messages.error(tr('Hatalar gönderilemedi: {0}', error instanceof Error ? error.message : error));
        }
    }

    protected get key(): string {
        return `patchway.preview:${this.workspace.tryGetRoots()[0]?.resource}`;
    }

    protected async load(): Promise<void> {
        await this.workspace.ready;
        this.saved = parsePreview(window.localStorage.getItem(this.key));
        const manifest = this.workspace.tryGetRoots()[0]?.resource.resolve('package.json');
        const suggested = manifest && await this.files.exists(manifest) ? suggestUrl((await this.files.read(manifest)).value) : undefined;
        this.address = this.saved.url ?? suggested ?? 'http://localhost:5173/';
        this.update();
        if (this.saved.url) {
            this.open(this.saved.url);
        }
    }

    protected save(change: Partial<PreviewState>): void {
        this.saved = { ...this.saved, ...change };
        window.localStorage.setItem(this.key, JSON.stringify(this.saved));
        this.update();
    }

    protected open(input: string): void {
        const url = localUrl(input);
        if (!url) {
            this.error = tr('Yalnızca bu bilgisayardaki adresler açılır, ör. localhost:5173');
            this.update();
            return;
        }
        this.error = '';
        this.address = url;
        this.save({ url });
        if (this.view && this.ready) {
            this.view.loadURL(url).catch(() => undefined);
            return;
        }
        this.view?.remove();
        this.ready = false;
        const view = document.createElement('webview') as unknown as Webview;
        view.setAttribute('partition', 'persist:patchway-onizleme');
        view.setAttribute('src', url);
        view.addEventListener('dom-ready', () => {
            this.ready = true;
            this.resizeView();
            this.mark();
        });
        this.forgetProblems();
        view.addEventListener('console-message', event => {
            const problem = fromConsole(event);
            if (problem) {
                this.logged = addProblem(this.logged, problem);
                this.update();
            }
        });
        view.addEventListener('did-start-loading', () => {
            this.forgetProblems();
            this.error = '';
            this.picking = false;
            this.update();
        });
        view.addEventListener('did-fail-load', (event: any) => {
            // -3: yükleme yenisi için kesildi.
            if (event.isMainFrame && event.errorCode !== -3) {
                this.error = tr('Sayfa açılamadı. Geliştirme sunucun çalışıyor mu? (ör. terminalde npm run dev)');
                this.update();
            }
        });
        view.addEventListener('did-navigate-in-page', () => this.mark());
        this.view = view;
        this.stage.appendChild(view);
        this.resizeView();
        this.update();
    }

    /** Sayfa seçilen genişliği görür; alan darsa küçültülerek sığdırılır. */
    protected resizeView(): void {
        if (!this.view || !this.stage.clientWidth) {
            return;
        }
        const virtual = WIDTHS[this.saved.device];
        const width = Math.min(virtual, this.stage.clientWidth - 24);
        this.view.style.width = `${width}px`;
        if (this.ready) {
            this.view.setZoomFactor(Math.max(.25, width / virtual));
        }
    }

    protected device(device: Device): void {
        this.save({ device });
        this.resizeView();
        window.setTimeout(() => this.mark(), 300);
    }

    protected mark(): void {
        if (this.view && this.ready) {
            this.view.executeJavaScript(markers(this.saved.notes.map(note => note.selector))).catch(() => undefined);
        }
    }

    protected async pick(): Promise<void> {
        const view = this.view;
        if (!view || !this.ready) {
            return;
        }
        if (this.picking) {
            await view.executeJavaScript(CANCEL).catch(() => undefined);
            return;
        }
        this.picking = true;
        this.draft = undefined;
        this.update();
        try {
            view.focus();
            const picked = parsePick(await view.executeJavaScript(PICK, true));
            if (picked) {
                this.draft = picked;
                this.text = '';
            }
        } catch (error) {
            console.error('Öğe seçilemedi', error);
        }
        this.picking = false;
        this.update();
        if (this.draft) {
            window.setTimeout(() => this.node.querySelector<HTMLTextAreaElement>('textarea')?.focus(), 80);
        }
    }

    protected add(): void {
        if (this.draft && this.text.trim()) {
            this.save({ notes: [...this.saved.notes, { ...this.draft, note: this.text.trim() }] });
            this.draft = undefined;
            this.update();
            this.mark();
        }
    }

    protected remove(note: Note): void {
        this.save({ notes: this.saved.notes.filter(other => other !== note) });
        this.mark();
    }

    protected async send(): Promise<void> {
        const root = this.workspace.tryGetRoots()[0]?.resource;
        const { notes, url, device } = this.saved;
        if (!root || !url || !notes.length) {
            return;
        }
        try {
            const ignore = root.resolve('.patchway/.gitignore');
            if (!await this.files.exists(ignore)) {
                await this.files.write(ignore, '*\n');
            }
            await this.files.write(root.resolve(REPORT), previewReport(url, WIDTHS[device], notes));
            await this.agent.text(previewPrompt(notes.length));
        } catch (error) {
            this.messages.error(tr('İstekler gönderilemedi: {0}', error instanceof Error ? error.message : error));
        }
    }

    protected override onActivateRequest(message: Message): void {
        super.onActivateRequest(message);
        this.node.focus();
    }

    protected override onAfterShow(message: Message): void {
        super.onAfterShow(message);
        window.requestAnimationFrame(() => this.resizeView());
    }

    protected host = (node: HTMLDivElement | null): void => {
        if (node && this.stage.parentElement !== node) {
            node.appendChild(this.stage);
        }
    };

    protected render(): React.ReactNode {
        const { notes, device, url } = this.saved;
        return <div className="pw-preview-root">
            <form className="pw-preview-bar" onSubmit={event => { event.preventDefault(); this.open(this.address); }}>
                <button type="button" title={tr('Yenile')} aria-label={tr('Yenile')} disabled={!this.view} onClick={() => this.ready ? this.view!.reload() : this.open(this.address)}>
                    <span className="codicon codicon-refresh" aria-hidden="true" />
                </button>
                <input aria-label={tr('Adres')} spellCheck={false} value={this.address} placeholder="localhost:5173"
                    onChange={event => { this.address = event.target.value; this.update(); }} />
                <button type="submit">{tr('Aç')}</button>
                <span className="pw-preview-devices" role="group" aria-label={tr('Ekran boyu')}>
                    {DEVICES.map(([id, icon, label]) => <button type="button" key={id} aria-pressed={device === id} aria-label={label} title={tr('{0} ({1} px)', label, WIDTHS[id])}
                        onClick={() => this.device(id)}><span className={`codicon codicon-${icon}`} aria-hidden="true" /></button>)}
                </span>
                <button type="button" className="pw-preview-mark" aria-pressed={this.picking} disabled={!this.view} onClick={() => this.pick()}>
                    <span className="codicon codicon-target" aria-hidden="true" />{this.picking ? tr('Vazgeç') : tr('İşaretle')}
                </button>
            </form>
            <div className="pw-preview-main">
                <div className="pw-preview-view">
                    {this.error && <p className="pw-preview-error" role="alert"><span className="codicon codicon-warning" aria-hidden="true" />{this.error}</p>}
                    {!url && !this.error && <div className="pw-preview-empty">
                        <span className="codicon codicon-open-preview" aria-hidden="true" />
                        <p>{tr('Geliştirme sunucunu başlat (ör.')}{' '}<code>{tr('npm run dev')}</code>{tr('), sonra adresi yazıp')}{' '}<b>{tr('Aç')}</b>{tr('’a bas.')}</p>
                    </div>}
                    {this.picking && <p className="pw-preview-hint" role="status">{tr('Sayfada değiştirmek istediğin öğeye tıkla. Esc ile vazgeç.')}</p>}
                    <div className="pw-preview-host" ref={this.host} />
                    {this.view && !this.error && <ProblemDrawer problems={[...this.logged, ...this.requests]} picked={this.picked}
                        pick={(problem, on) => { this.picked.set(problemKey(problem), on); this.update(); }}
                        send={problems => this.sendProblems(problems)} clear={() => this.clearProblems()} />}
                </div>
                <aside aria-label={tr('İşaretlerin')}>
                    <h3>{tr('İşaretlerin')}</h3>
                    <div className="pw-preview-list">
                        {this.draft && <div className="pw-preview-draft">
                            <b>{this.draft.name}</b>
                            <code title={this.draft.selector}>{this.draft.component ? `<${this.draft.component}> ` : ''}{this.draft.selector}</code>
                            <textarea rows={3} aria-label={tr('İstek')} placeholder={tr('ör. bu düğme tıklanabilir görünsün')} value={this.text}
                                onChange={event => { this.text = event.target.value; this.update(); }}
                                onKeyDown={event => {
                                    if (event.key === 'Enter' && !event.shiftKey) {
                                        event.preventDefault();
                                        this.add();
                                    }
                                }} />
                            <div>
                                <button className="theia-button" disabled={!this.text.trim()} onClick={() => this.add()}>{tr('Ekle')}</button>
                                <button className="theia-button secondary" onClick={() => { this.draft = undefined; this.update(); }}>{tr('Vazgeç')}</button>
                            </div>
                        </div>}
                        {notes.length > 0 ? <ol>{notes.map((note, i) => <li key={i}>
                            <i aria-hidden="true">{i + 1}</i>
                            <div><b>{note.note}</b><small title={note.selector}>{note.name}{note.component ? ` · ${note.component}` : ''}</small></div>
                            <button title={tr('İşareti sil')} aria-label={tr('{0}. işareti sil', i + 1)} onClick={() => this.remove(note)}>
                                <span className="codicon codicon-close" aria-hidden="true" />
                            </button>
                        </li>)}</ol> : !this.draft && <p className="pw-note">{tr('Henüz işaret yok. “İşaretle”ye basıp beğenmediğin yere tıkla.')}</p>}
                    </div>
                    <button className="pw-preview-send" disabled={!notes.length} onClick={() => this.send()}>
                        <span className="codicon codicon-sparkle" aria-hidden="true" />{tr('Ajana gönder')}
                    </button>
                    {notes.length > 0 && <button className="pw-preview-clear" onClick={() => { this.save({ notes: [] }); this.mark(); }}>{tr('İşaretleri temizle')}</button>}
                </aside>
            </div>
        </div>;
    }
}

/** Önizlemeyi orta alanda açar; web projesinde dock'ta düğmesi çıkar. */
@injectable()
export class PreviewCommands implements CommandContribution, MenuContribution {

    @inject(WidgetManager) protected readonly widgets: WidgetManager;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand(OPEN_PREVIEW, {
            execute: async (url?: unknown) => {
                const widget = await this.widgets.getOrCreateWidget<PreviewWidget>(PreviewWidget.ID);
                if (!widget.isAttached) {
                    await this.shell.addWidget(widget, { area: 'main' });
                }
                await this.shell.activateWidget(widget.id);
                // Menüden çağrıldığında bağımsız değer adres değildir.
                if (typeof url === 'string') {
                    await widget.go(url);
                }
            },
            isEnabled: () => !!this.workspace.workspace,
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(['menubar', '6_debug', '0_patchway'], { commandId: OPEN_PREVIEW.id, order: '2' });
    }
}
