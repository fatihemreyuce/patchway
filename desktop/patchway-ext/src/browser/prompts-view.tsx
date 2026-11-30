import { ApplicationShell } from '@theia/core/lib/browser';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { EditorManager } from '@theia/editor/lib/browser';
import { Maintenance } from '../common/protocol.js';
import { fields, fill, isFileField, missing, parts, Prompt, PromptScope } from '../common/prompts.js';
import { queueLine } from '../common/queue.js';
import { tr } from '../common/i18n.js';
import { Target } from './agent-panel.js';
import { confirm } from './dialogs.js';
import { PromptStore } from './prompt-store.js';
import { QueueService } from './queue-service.js';
import { Sheet } from './sheet.js';
import { agentPanel, targets } from './targets.js';
import { TasksService } from './tasks-service.js';

type Filter = PromptScope | 'all';
interface Draft { id?: string; name: string; text: string; scope: PromptScope }

/** Kayıtlı istemler: seç, alanları doldur, ajan terminaline yaz ya da kuyruğa ekle. */
@injectable()
export class PromptsView extends Sheet {

    static readonly ID = 'patchway-prompts';

    @inject(PromptStore) protected readonly store: PromptStore;
    @inject(QueueService) protected readonly queue: QueueService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(MessageService) protected readonly messages: MessageService;

    protected query = '';
    protected filter: Filter = 'all';
    protected selected: string | undefined;
    protected draft: Draft | undefined;
    protected values: Record<string, string> = {};
    protected agents: Target[] = [];
    protected agent = 0;

    @postConstruct()
    protected init(): void {
        this.setUp(PromptsView.ID, tr('İstem kütüphanesi'));
        this.toDispose.push(this.store.onDidChange(() => this.update()));
    }

    async reveal(): Promise<void> {
        this.draft = undefined;
        this.present();
        await this.store.load();
        this.agents = (await targets(this.maintenance)).filter(target => target.command);
        this.update();
    }

    protected shown(): Prompt[] {
        const query = this.query.trim().toLocaleLowerCase();
        return this.store.all.filter(prompt => (this.filter === 'all' || prompt.scope === this.filter)
            && (!query || `${prompt.name}\n${prompt.text}`.toLocaleLowerCase().includes(query)));
    }

    protected current(list: Prompt[]): Prompt | undefined {
        return list.find(prompt => prompt.id === this.selected) ?? list[0];
    }

    /** Açık dosyalar ve son görevde değişenler; dosya alanı için düğme olur. */
    protected files(): string[] {
        const root = this.tasks.root;
        const state = this.tasks.state;
        const changed = state.kind === 'connected' ? Object.values(state.reviews).at(0)?.files.map(file => file.path) ?? [] : [];
        const open = this.editors.all.flatMap(widget => {
            const path = widget.editor.uri.scheme === 'file' ? root?.relative(widget.editor.uri)?.toString() : undefined;
            return path ? [path] : [];
        });
        return [...new Set([...open, ...changed])].slice(0, 4);
    }

    protected async send(prompt: Prompt, queued: boolean): Promise<void> {
        const target = this.agents[Math.min(this.agent, this.agents.length - 1)];
        if (!target?.command) {
            return;
        }
        // Satır sonu Enter sayıldığı için tek satır yazılır.
        const line = queueLine(fill(prompt.text, this.values));
        try {
            if (queued) {
                await this.queue.load();
                this.queue.add(line, { command: target.command, name: target.name, logo: target.logo });
                this.messages.info(tr('Kuyruğa eklendi: {0}', prompt.name));
            }
            this.store.used(prompt.id);
            if (!queued) {
                this.close();
                await (await agentPanel(this.shell)).deliver(target, line);
            }
        } catch (error) {
            this.messages.error(tr('İstem gönderilemedi: {0}', error instanceof Error ? error.message : String(error)));
        }
    }

    protected edit(prompt?: Prompt, copy = false): void {
        this.draft = prompt ? { id: copy ? undefined : prompt.id, name: prompt.name, text: prompt.text, scope: prompt.scope }
            : { name: '', text: '', scope: this.filter === 'project' ? 'project' : 'mine' };
        this.update();
        window.setTimeout(() => this.node.querySelector<HTMLInputElement>('#pw-prompt-name')?.focus(), 30);
    }

    protected async save(): Promise<void> {
        const draft = this.draft;
        if (!draft?.name.trim() || !draft.text.trim()) {
            return;
        }
        try {
            this.selected = await this.store.save(draft);
            this.draft = undefined;
            this.filter = 'all';
            this.query = '';
        } catch (error) {
            this.messages.error(tr('İstem kaydedilemedi: {0}', error instanceof Error ? error.message : String(error)));
        }
        this.update();
    }

    protected async remove(prompt: Prompt): Promise<void> {
        const ok = await confirm({ tone: 'danger', icon: 'trash', title: tr('“{0}” silinsin mi?', prompt.name), ok: tr('Sil'), cancel: tr('Vazgeç') });
        if (ok) {
            await this.store.remove(prompt.id);
        }
        // Onay penceresi odağı alır; Escape yeniden bu ekranda çalışsın.
        window.setTimeout(() => this.node.querySelector<HTMLElement>('[data-focus]')?.focus(), 50);
    }

    protected chip(label: React.ReactNode, active: boolean, run: () => void, key: string): React.ReactNode {
        return <button key={key} className="pw-chip" aria-pressed={active} onClick={run}>{label}</button>;
    }

    protected renderForm(draft: Draft): React.ReactNode {
        const set = (change: Partial<Draft>) => { this.draft = { ...draft, ...change }; this.update(); };
        return <form className="pw-prompt-detail" onSubmit={event => { event.preventDefault(); this.save(); }}>
            <h2>{draft.id ? tr('İstemi düzenle') : tr('Yeni istem')}</h2>
            <label htmlFor="pw-prompt-name">{tr('Ad')}</label>
            <input id="pw-prompt-name" value={draft.name} onChange={event => set({ name: event.target.value })} />
            <label htmlFor="pw-prompt-text">{tr('İstem metni')}</label>
            <textarea id="pw-prompt-text" rows={7} value={draft.text} onChange={event => set({ text: event.target.value })} />
            <small>{tr('Süslü parantez içindeki sözcükler doldurulacak alan olur: {0}', '{dosya}')}</small>
            <div className="pw-prompt-row" role="radiogroup" aria-label={tr('Kimler görsün')}>
                {([['mine', tr('Yalnızca ben')], ['project', tr('Proje (ekiple paylaşılır)')]] as const).map(([scope, label]) =>
                    <button key={scope} type="button" role="radio" className="pw-chip" aria-checked={draft.scope === scope} onClick={() => set({ scope })}>{label}</button>)}
            </div>
            <div className="pw-prompt-send">
                <span />
                <button type="button" className="theia-button secondary" onClick={() => { this.draft = undefined; this.update(); }}>{tr('Vazgeç')}</button>
                <button type="submit" className="pw-go-button" disabled={!draft.name.trim() || !draft.text.trim()}>{tr('Kaydet')}</button>
            </div>
        </form>;
    }

    protected renderDetail(prompt: Prompt): React.ReactNode {
        const names = fields(prompt.text);
        const empty = missing(prompt.text, this.values);
        const files = this.files();
        const set = (field: string, value: string) => { this.values = { ...this.values, [field]: value }; this.update(); };
        const ready = !empty.length && !!this.agents.length;
        return <div className="pw-prompt-detail">
            <div className="pw-prompt-title">
                <h2>{prompt.name}</h2>
                <em>{prompt.scope === 'project' ? tr('Proje') : tr('Benim')}</em>
                <button className="pw-icon-button" title={tr('Düzenle')} aria-label={tr('Düzenle')} onClick={() => this.edit(prompt)}><span className="codicon codicon-edit" aria-hidden="true" /></button>
                <button className="pw-icon-button" title={tr('Kopyala')} aria-label={tr('Kopyala')} onClick={() => this.edit(prompt, true)}><span className="codicon codicon-copy" aria-hidden="true" /></button>
                <button className="pw-icon-button" title={tr('Sil')} aria-label={tr('Sil')} onClick={() => this.remove(prompt)}><span className="codicon codicon-trash" aria-hidden="true" /></button>
            </div>
            <div className="pw-prompt-paper" aria-live="polite">{parts(prompt.text).map((part, i) => part.field
                ? <mark key={i} data-full={!!this.values[part.field]?.trim()}>{this.values[part.field]?.trim() || part.field}</mark>
                : <React.Fragment key={i}>{part.text}</React.Fragment>)}</div>
            {names.map(field => <div className="pw-prompt-field" key={field}>
                <label htmlFor={`pw-field-${field}`}>{field}</label>
                <input id={`pw-field-${field}`} value={this.values[field] ?? ''} onChange={event => set(field, event.target.value)} />
                {isFileField(field) && !!files.length && <div className="pw-prompt-row">{files.map(file => this.chip(file, this.values[field] === file, () => set(field, file), file))}</div>}
            </div>)}
            <div className="pw-prompt-send">
                <span>
                    <b>{tr('Ajan')}</b>
                    {this.agents.map((target, i) => this.chip(<React.Fragment>{target.logo && <i className={`pw-logo pw-logo-${target.logo}`} aria-hidden="true" />}{target.name}</React.Fragment>,
                        i === Math.min(this.agent, this.agents.length - 1), () => { this.agent = i; this.update(); }, target.name))}
                    {!this.agents.length && <small>{tr('Kurulu ajan bulunamadı.')}</small>}
                </span>
                <button className="theia-button secondary" disabled={!ready || !this.tasks.root} onClick={() => this.send(prompt, true)}>{tr('Kuyruğa ekle')}</button>
                <button className="pw-go-button" disabled={!ready} onClick={() => this.send(prompt, false)}>
                    <span className="codicon codicon-send" aria-hidden="true" />{tr('Terminale yaz')}
                </button>
            </div>
            <small className="pw-prompt-hint">{empty.length ? tr('Doldurulmayı bekleyen: {0}', empty.join(', ')) : tr('Metin terminale yazılır; Enter’a sen basarsın.')}</small>
        </div>;
    }

    protected render(): React.ReactNode {
        const list = this.shown();
        const current = this.current(list);
        const actions = <button className="pw-go-button" onClick={() => this.edit()}><span className="codicon codicon-add" aria-hidden="true" />{tr('Yeni istem')}</button>;
        return this.frame(tr('İstem kütüphanesi'), tr('Sık verdiğin görevleri bir kez yaz, hep kullan.'), actions, <div className="pw-prompts">
            <div className="pw-prompt-list">
                <input type="search" aria-label={tr('İstem ara')} placeholder={tr('İstem ara…')} value={this.query}
                    onChange={event => { this.query = event.target.value; this.update(); }} />
                <div className="pw-prompt-row">{([['all', tr('Tümü')], ['project', tr('Proje')], ['mine', tr('Benim')]] as const).map(([id, label]) =>
                    this.chip(label, this.filter === id, () => { this.filter = id; this.update(); }, id))}</div>
                <ul>{list.map(prompt => <li key={prompt.id}>
                    <button aria-current={!this.draft && prompt.id === current?.id} onClick={() => { this.selected = prompt.id; this.draft = undefined; this.update(); }}>
                        <span className={`codicon codicon-${prompt.scope === 'project' ? 'repo' : 'account'}`} aria-hidden="true" />
                        <span><b>{prompt.name}</b><small>{queueLine(prompt.text)}</small></span>
                        {this.store.uses(prompt.id) > 0 && <em title={tr('Kullanım sayısı')}>{this.store.uses(prompt.id)}×</em>}
                    </button>
                </li>)}</ul>
                {!list.length && <p className="pw-note">{this.query ? tr('Eşleşen istem yok.') : tr('Burada henüz istem yok.')}</p>}
                {this.tasks.root && <p className="pw-prompt-file">{tr('Proje istemleri ekiple paylaşılır:')} <code>patchway.prompts.json</code></p>}
            </div>
            {this.draft ? this.renderForm(this.draft) : current ? this.renderDetail(current) : <div className="pw-prompt-detail" />}
        </div>);
    }

    override close(): void {
        this.draft = undefined;
        super.close();
    }
}
