import { Message } from '@theia/core/lib/browser/widgets';
import { Saveable } from '@theia/core/lib/browser';
import { MessageService } from '@theia/core/lib/common/message-service';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { EditorManager } from '@theia/editor/lib/browser';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { applyRules, cleanRules, parseTargets, rulesChange, RULES_CONFIG, RULES_FILE, rulesStatus, RulesStatus, TARGETS } from '../common/project-rules.js';
import { tr } from '../common/i18n.js';
import { rulesPreview } from './rules-dialog.js';
import { Sheet } from './sheet.js';

const STATUS: Record<RulesStatus | 'off' | 'empty', string> = {
    off: tr('Kapalı'), empty: tr('Kural yok'), current: tr('Güncel'), change: tr('Değişecek'), edited: tr('Elle değiştirilmiş'), broken: tr('İşaretler bozuk'),
};

export interface Planned { file: string; before: string | undefined; after: string }

/** Proje kuralları ekranı: metin `.patchway/rules.md` içinde durur, ajan dosyaları ondan üretilir. */
@injectable()
export class RulesView extends Sheet {

    static readonly ID = 'patchway-rules';

    @inject(FileService) protected readonly files: FileService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(MessageService) protected readonly messages: MessageService;

    protected root: URI | undefined;
    protected text = '';
    protected selected: string[] = [];
    protected contents: Record<string, string | undefined> = {};
    protected loaded = false;
    protected saving: Promise<unknown> = Promise.resolve();
    protected pending: number | undefined;

    @postConstruct()
    protected init(): void {
        this.setUp(RulesView.ID, tr('Proje kuralları'));
        this.toDispose.push(this.files.onDidFilesChange(event => {
            if (this.isAttached && this.root && TARGETS.some(target => event.contains(this.root!.resolve(target.file)))) {
                this.readTargets().then(() => this.update());
            }
        }));
    }

    async reveal(): Promise<void> {
        this.present();
        const [root] = await this.workspace.roots;
        this.root = root?.resource;
        if (this.root) {
            try {
                this.text = await this.read(RULES_FILE) ?? '';
                this.selected = parseTargets(await this.read(RULES_CONFIG));
                await this.readTargets();
                this.loaded = true;
            } catch (error) {
                this.messages.error(tr('Proje kuralları okunamadı: {0}', String(error)));
            }
        }
        this.update();
    }

    override close(): void {
        this.flush();
        super.close();
    }

    protected override onBeforeDetach(message: Message): void {
        this.loaded = false;
        super.onBeforeDetach(message);
    }

    protected async read(path: string): Promise<string | undefined> {
        const file = this.root!.resolve(path);
        return await this.files.exists(file) ? (await this.files.read(file)).value : undefined;
    }

    protected async readTargets(): Promise<void> {
        for (const target of TARGETS) {
            this.contents[target.file] = await this.read(target.file);
        }
    }

    /** `.patchway` içindeki dosyalar Git'e girmez. */
    protected async keep(path: string, content: string): Promise<void> {
        const ignore = this.root!.resolve('.patchway/.gitignore');
        if (!await this.files.exists(ignore)) {
            await this.files.write(ignore, '*\n');
        }
        await this.files.write(this.root!.resolve(path), content);
    }

    protected queue(run: () => Promise<void>): void {
        this.saving = this.saving.then(run).catch(error => this.messages.error(tr('Proje kuralları kaydedilemedi: {0}', String(error))));
    }

    /** Bekleyen metin değişikliğini hemen yazar. */
    protected flush(): void {
        if (this.pending !== undefined) {
            window.clearTimeout(this.pending);
            this.pending = undefined;
            const text = this.text;
            this.queue(() => this.keep(RULES_FILE, text));
        }
    }

    protected edit(text: string): void {
        this.text = text;
        window.clearTimeout(this.pending);
        this.pending = window.setTimeout(() => this.flush(), 700);
        this.update();
    }

    protected toggle(file: string): void {
        this.selected = this.selected.includes(file) ? this.selected.filter(other => other !== file) : [...this.selected, file];
        const selected = JSON.stringify(this.selected);
        this.queue(() => this.keep(RULES_CONFIG, selected + '\n'));
        this.update();
    }

    protected planned(): Planned[] {
        return TARGETS.filter(target => this.selected.includes(target.file)).flatMap(({ file }) => {
            const before = this.contents[file];
            const after = applyRules(before, this.text);
            return after === undefined ? [] : [{ file, before, after }];
        });
    }

    protected async write(): Promise<void> {
        this.flush();
        await this.readTargets();
        const plan = this.planned();
        this.update();
        if (!plan.length) {
            return;
        }
        const confirmed = await rulesPreview(plan.map(item => ({
            file: item.file, edited: rulesStatus(item.before, this.text) === 'edited', ...rulesChange(item.before, this.text),
        })));
        if (!confirmed) {
            return;
        }
        const dirty = plan.filter(item => this.editors.all.some(widget =>
            Saveable.isDirty(widget) && widget.editor.uri.isEqual(this.root!.resolve(item.file))));
        if (dirty.length) {
            this.messages.warn(tr('{0} editörde kaydedilmemiş. Kaydet veya sekmeyi kapat.', dirty.map(item => item.file).join(', ')));
            return;
        }
        // Onay beklerken değişen dosyanın üzerine yazılmaz.
        await this.readTargets();
        const moved = plan.find(item => this.contents[item.file] !== item.before);
        if (moved) {
            this.messages.warn(tr('{0} bu arada değişti; hiçbir dosyaya dokunulmadı. Yeniden dene.', moved.file));
            this.update();
            return;
        }
        const done: Planned[] = [];
        try {
            for (const item of plan) {
                await this.files.write(this.root!.resolve(item.file), item.after);
                done.push(item);
            }
        } catch (error) {
            this.messages.error(tr('Kurallar yazılamadı: {0}', String(error)));
        }
        await this.readTargets();
        this.update();
        if (done.length) {
            const undo = tr('Geri al');
            this.messages.info(tr('Kurallar {0} dosyaya yazıldı. Açık ajan oturumları yeniden başlayınca okur.', done.length), undo)
                .then(action => action === undo ? this.undo(done) : undefined);
        }
    }

    protected async undo(done: Planned[]): Promise<void> {
        const kept: string[] = [];
        for (const item of done) {
            const file = this.root!.resolve(item.file);
            if (await this.read(item.file) !== item.after) {
                kept.push(item.file);
            } else if (item.before === undefined) {
                await this.files.delete(file);
            } else {
                await this.files.write(file, item.before);
            }
        }
        await this.readTargets();
        this.update();
        if (kept.length) {
            this.messages.warn(tr('Sonradan değiştiği için dokunulmadı: {0}', kept.join(', ')));
        }
    }

    protected render(): React.ReactNode {
        const plan = this.loaded ? this.planned() : [];
        const actions = <button className="pw-go-button" disabled={!plan.length} onClick={() => this.write()}>
            <span className="codicon codicon-diff" aria-hidden="true" />{tr('Değişiklikleri göster')}
        </button>;
        return this.frame(tr('Proje kuralları'), tr('Bir kez yaz; seçtiğin ajan dosyalarına buradan yazılır.'), actions,
            !this.root ? <p className="pw-note">{tr('Önce bir proje klasörü aç.')}</p> : <div className="pw-rules">
                <textarea aria-label={tr('Kural metni')} spellCheck={false} disabled={!this.loaded} value={this.text}
                    placeholder={tr('ör. Yeni kod için test yaz.')} onChange={event => this.edit(event.target.value)} />
                <aside>
                    <h2>{tr('Yazılacak dosyalar')}</h2>
                    <ul>{TARGETS.map(target => {
                        const on = this.selected.includes(target.file);
                        const found = on && this.loaded ? rulesStatus(this.contents[target.file], this.text) : 'off';
                        // Kural yazılmamışken "Güncel" yanıltır.
                        const status = found === 'current' && !cleanRules(this.text) ? 'empty' : found;
                        return <li key={target.file}>
                            <div><b>{target.file}</b><small>{target.agent}</small><em data-status={status}>{STATUS[status]}</em></div>
                            <button className="pw-switch" role="switch" aria-checked={on} aria-label={target.file}
                                disabled={!this.loaded} onClick={() => this.toggle(target.file)} />
                        </li>;
                    })}</ul>
                    <p className="pw-note">{tr('Yalnızca iki patchway:rules işaretinin arası yazılır; diğer notların kalır.')}</p>
                </aside>
            </div>);
    }
}
