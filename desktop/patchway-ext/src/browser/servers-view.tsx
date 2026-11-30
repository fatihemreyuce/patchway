import { CommandService } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { SERVER_REPORT, serverPrompt, serverReport, ServerSpec, ServerState } from '../common/servers.js';
import { locale, tr } from '../common/i18n.js';
import { confirm } from './dialogs.js';
import { SendToAgent } from './send-to-agent.js';
import { ServerModel } from './server-model.js';
import { Sheet } from './sheet.js';
import { TasksService } from './tasks-service.js';

const icon = (name: string) => <span className={`codicon codicon-${name}`} aria-hidden="true" />;
const label = (state: ServerState) => state.status === 'on' ? tr('Çalışıyor') : state.status === 'err' ? tr('Hata ile durdu') : tr('Kapalı');
const port = (state: ServerState) => state.url ? new URL(state.url).host : undefined;

/** Geliştirme sunucuları: solda komutlar, sağda seçilenin canlı çıktısı. */
@injectable()
export class ServersView extends Sheet {

    static readonly ID = 'patchway-servers';

    @inject(ServerModel) protected readonly model: ServerModel;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(SendToAgent) protected readonly agent: SendToAgent;
    @inject(FileService) protected readonly files: FileService;
    @inject(CommandService) protected readonly commands: CommandService;
    @inject(MessageService) protected readonly messages: MessageService;

    protected selected: string | undefined;
    protected errorsOnly = false;
    /** Yeni komut kutusu açıkken yazılan metin. */
    protected draft: string | undefined;
    /** Kullanıcı yukarı kaydırmadıysa çıktının sonu izlenir. */
    protected follow = true;

    @postConstruct()
    protected init(): void {
        this.setUp(ServersView.ID, tr('Sunucular'));
        this.toDispose.push(this.model.onDidChange(() => this.update()));
    }

    async reveal(): Promise<void> {
        this.present();
        this.follow = true;
        await this.act(async () => {
            await this.model.load();
            const running = this.model.specs.find(spec => this.model.state(spec.id).status !== 'off');
            await this.model.watch(this.current()?.id ?? running?.id, true);
        });
    }

    override close(): void {
        if (this.isAttached) {
            super.close();
            this.model.watch(this.model.watched, false).catch(error => console.error('Sunucu durumu okunamadı', error));
        }
    }

    protected async act(run: () => Promise<unknown>): Promise<void> {
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
        this.update();
    }

    protected current(): ServerSpec | undefined {
        return this.model.specs.find(spec => spec.id === this.selected) ?? this.model.specs[0];
    }

    protected select(id: string): void {
        this.selected = id;
        this.follow = true;
        this.act(() => this.model.watch(id, true));
    }

    protected start(spec: ServerSpec): void {
        this.selected = spec.id;
        this.follow = true;
        this.act(async () => {
            await this.model.start(spec);
            await this.model.watch(spec.id, true);
        });
    }

    protected add(): void {
        const command = this.draft?.trim();
        if (command) {
            this.draft = undefined;
            this.select(this.model.add(command));
        }
    }

    protected async remove(spec: ServerSpec): Promise<void> {
        const ok = await confirm({ tone: 'danger', icon: 'trash', title: tr('“{0}” silinsin mi?', spec.name), ok: tr('Sil'), cancel: tr('Vazgeç') });
        if (ok) {
            await this.act(() => this.model.remove(spec.id));
        }
        window.setTimeout(() => this.node.querySelector<HTMLElement>('[data-focus]')?.focus(), 50);
    }

    protected preview(url: string): void {
        this.close();
        this.commands.executeCommand('patchway.preview.open', url);
    }

    protected async sendError(spec: ServerSpec): Promise<void> {
        const root = this.tasks.root;
        if (!root) {
            return;
        }
        await this.act(async () => {
            const ignore = root.resolve('.patchway/.gitignore');
            if (!await this.files.exists(ignore)) {
                await this.files.write(ignore, '*\n');
            }
            await this.files.write(root.resolve(SERVER_REPORT), serverReport(spec, this.model.state(spec.id), this.model.log));
            this.close();
            await this.agent.text(serverPrompt(spec));
        });
    }

    protected renderCard(spec: ServerSpec): React.ReactNode {
        const state = this.model.state(spec.id);
        const on = state.status === 'on';
        const action = on ? tr('{0}: durdur', spec.name) : tr('{0}: başlat', spec.name);
        return <li key={spec.id} data-status={state.status} data-current={spec.id === this.current()?.id}>
            <button className="pw-server-pick" aria-current={spec.id === this.current()?.id} onClick={() => this.select(spec.id)}>
                <i aria-hidden="true">{icon(spec.custom ? 'terminal' : 'server-process')}</i>
                <span><b>{spec.name}</b><code>{spec.command}</code>
                    <small className="pw-server-status" data-status={state.status}>{label(state)}{on && port(state) ? ` · ${port(state)}` : ''}</small></span>
            </button>
            <button className="pw-server-power" data-on={on} title={action} aria-label={action}
                onClick={() => on ? this.act(() => this.model.stop(spec.id)) : this.start(spec)}>
                {icon(on ? 'debug-stop' : state.status === 'err' ? 'debug-restart' : 'play')}
            </button>
        </li>;
    }

    protected renderLog(state: ServerState): React.ReactNode {
        const lines = this.errorsOnly ? this.model.log.filter(line => line.error) : this.model.log;
        const time = (at: number) => new Date(at).toLocaleTimeString(locale());
        return <div className="pw-server-log" role="log" aria-label={tr('Çıktı')} tabIndex={0}
            ref={node => { if (node && this.follow) { node.scrollTop = node.scrollHeight; } }}
            onScroll={event => { const box = event.currentTarget; this.follow = box.scrollHeight - box.scrollTop - box.clientHeight < 40; }}>
            {lines.map((line, i) => <p key={i} data-error={!!line.error}><time>{time(line.at)}</time><span>{line.text}</span></p>)}
            {!lines.length && <p className="pw-note">{this.errorsOnly && this.model.log.length ? tr('Hata yok.')
                : state.status === 'on' ? tr('Çıktı bekleniyor…') : tr('Başlatınca çıktı burada akar.')}</p>}
        </div>;
    }

    protected renderMain(spec: ServerSpec): React.ReactNode {
        const state = this.model.state(spec.id);
        const on = state.status === 'on';
        const minutes = state.startedAt ? Math.floor((Date.now() - state.startedAt) / 60000) : 0;
        return <section className="pw-server-main">
            <header>
                <div><h2>{spec.name}</h2><code>{spec.command}</code></div>
                <small className="pw-server-status" data-status={state.status}>{label(state)}{on && minutes > 0 ? ` · ${tr('{0} dk', minutes)}` : ''}</small>
                <button className="pw-chip" aria-pressed={this.errorsOnly} onClick={() => { this.errorsOnly = !this.errorsOnly; this.follow = true; this.update(); }}>{tr('Yalnızca hatalar')}</button>
                {on && state.url && <button className="pw-go-button" onClick={() => this.preview(state.url!)}>{icon('open-preview')}{tr('Önizlemede aç')}</button>}
                {on ? <button className="theia-button secondary" onClick={() => this.act(async () => { await this.model.stop(spec.id); this.start(spec); })}>{tr('Yeniden başlat')}</button>
                    : <button className="pw-go-button" onClick={() => this.start(spec)}>{icon('play')}{tr('Başlat')}</button>}
                {spec.custom && <button className="pw-icon-button" title={tr('Sil')} aria-label={tr('Sil')} onClick={() => this.remove(spec)}>{icon('trash')}</button>}
            </header>
            {this.renderLog(state)}
            {state.status === 'err' && <div className="pw-server-callout" role="alert">
                <div><b>{tr('Durdu (kod {0})', state.exitCode ?? '?')}</b>{state.problem && <small>{state.problem}</small>}</div>
                <button className="pw-go-button" onClick={() => this.sendError(spec)}>{icon('sparkle')}{tr('Hatayı ajana gönder')}</button>
            </div>}
        </section>;
    }

    protected render(): React.ReactNode {
        const { specs } = this.model;
        const current = this.current();
        const count = (status: ServerState['status']) => specs.filter(spec => this.model.state(spec.id).status === status).length;
        const all = (run: boolean) => this.act(async () => {
            for (const spec of specs) {
                const status = this.model.state(spec.id).status;
                if (run && status !== 'on') {
                    await this.model.start(spec);
                } else if (!run && status === 'on') {
                    await this.model.stop(spec.id);
                }
            }
        });
        const actions = <React.Fragment>
            <button className="theia-button secondary" disabled={!specs.length || count('on') === specs.length} onClick={() => all(true)}>{tr('Hepsini başlat')}</button>
            <button className="theia-button secondary" disabled={!count('on')} onClick={() => all(false)}>{tr('Hepsini durdur')}</button>
        </React.Fragment>;
        const note = tr('{0} çalışıyor · {1} hatalı · {2} kapalı', count('on'), count('err'), count('off'));
        return this.frame(tr('Sunucular'), note, actions, !this.tasks.root ? <p className="pw-note">{tr('Önce bir proje klasörü aç.')}</p> : <div className="pw-servers">
            <aside>
                <ul>{specs.map(spec => this.renderCard(spec))}</ul>
                {!specs.length && <p className="pw-note">{tr('package.json içinde sunucu betiği bulunamadı. Kendi komutunu ekle.')}</p>}
                {this.draft === undefined
                    ? <button className="pw-quiet-button" onClick={() => { this.draft = ''; this.update(); window.setTimeout(() => this.node.querySelector<HTMLInputElement>('.pw-server-add input')?.focus(), 30); }}>{icon('add')} {tr('Komut ekle')}</button>
                    : <form className="pw-server-add" onSubmit={event => { event.preventDefault(); this.add(); }}>
                        <input aria-label={tr('Komut')} placeholder="python -m http.server 8000" value={this.draft} onChange={event => { this.draft = event.target.value; this.update(); }} />
                        <button type="submit" className="pw-go-button" disabled={!this.draft.trim()}>{tr('Ekle')}</button>
                        <button type="button" className="pw-quiet-button" onClick={() => { this.draft = undefined; this.update(); }}>{tr('Vazgeç')}</button>
                    </form>}
                <p className="pw-server-note">{tr('Hiçbiri kendiliğinden başlamaz; pencere kapanınca hepsi durur.')}</p>
            </aside>
            {current ? this.renderMain(current) : <section className="pw-server-main" />}
        </div>);
    }
}
