import { LabelProvider, Message } from '@theia/core/lib/browser';
import { ask } from './dialogs.js';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { CommandService } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { FileDialogService } from '@theia/filesystem/lib/browser';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { WorkspaceCommands } from '@theia/workspace/lib/browser/workspace-commands';
import { tr } from '../common/i18n.js';

/** Listede önce bu kadar proje gösterilir. */
const LIMIT = 5;
/** Windows klasör adında kullanılamayan karakterler. */
const FORBIDDEN = /[<>:"/\\|?*]/;

/** Açık klasör yokken orta alanda gösterilen ekran: klasör aç veya son projeye dön. */
@injectable()
export class WelcomeWidget extends ReactWidget {

    static readonly ID = 'patchway-welcome';

    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(LabelProvider) protected readonly labels: LabelProvider;
    @inject(CommandService) protected readonly commands: CommandService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(FileDialogService) protected readonly dialogs: FileDialogService;
    @inject(FileService) protected readonly files: FileService;

    /** Liste okunana kadar tanımsızdır. */
    protected recent: URI[] | undefined;
    protected all = false;

    @postConstruct()
    protected init(): void {
        this.id = WelcomeWidget.ID;
        this.title.label = tr('Başlangıç');
        this.title.caption = tr('Patchway başlangıç ekranı');
        this.title.iconClass = 'codicon codicon-home';
        this.title.closable = true;
        this.addClass('pw-welcome');
        this.node.tabIndex = 0;
        this.update();
        this.act(() => this.load());
    }

    protected override onActivateRequest(message: Message): void {
        super.onActivateRequest(message);
        this.node.focus();
    }

    protected override onAfterShow(message: Message): void {
        super.onAfterShow(message);
        this.chrome(false);
    }

    protected override onAfterAttach(message: Message): void {
        super.onAfterAttach(message);
        this.chrome(!this.isVisible);
    }

    protected override onAfterHide(message: Message): void {
        super.onAfterHide(message);
        this.chrome(true);
    }

    protected override onBeforeDetach(message: Message): void {
        this.chrome(true);
        super.onBeforeDetach(message);
    }

    /** Ekran görünürken yan çubuklar, durum çubuğu ve sekme satırı gizlenir. */
    protected chrome(visible: boolean): void {
        document.body.classList.toggle('pw-welcoming', !visible);
    }

    protected async load(): Promise<void> {
        this.recent = (await this.workspace.recentWorkspaces()).map(uri => new URI(uri));
        this.update();
    }

    /** Seçilen yerde yeni bir klasör oluşturup proje olarak açar. */
    protected async create(): Promise<void> {
        const parent = await this.dialogs.showOpenDialog({
            title: tr('Yeni projenin oluşturulacağı klasör'), openLabel: tr('Seç'), canSelectFiles: false, canSelectFolders: true,
        });
        if (!parent) {
            return;
        }
        const name = await ask({
            tone: 'info', icon: 'new-folder', title: tr('Yeni proje'), placeholder: tr('Proje adı'), ok: tr('Oluştur'), okIcon: 'add',
            validate: async input => {
                const value = input.trim();
                if (!value) {
                    return false;
                }
                if (FORBIDDEN.test(value) || value.endsWith('.')) {
                    return tr('Bu ad klasör adı olamaz.');
                }
                return await this.files.exists(parent.resolve(value)) ? tr('Bu adda bir klasör veya dosya var.') : true;
            },
        });
        if (name) {
            const folder = parent.resolve(name.trim());
            await this.files.createFolder(folder);
            this.workspace.open(folder, { preserveWindow: true });
        }
    }

    protected async act(run: () => Promise<unknown>): Promise<void> {
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    }

    protected render(): React.ReactNode {
        return <div className="pw-welcome-body">
            <header>
                <span className="pw-mark" aria-hidden="true" />
                <div>
                    <h1>{tr('Patchway')}</h1>
                    <p>{tr('Ajanın yazdığını gör, tut veya geri al.')}</p>
                </div>
            </header>
            <div className="pw-cards">
                {this.renderCard('folder-opened', tr('Klasör aç'), () => this.commands.executeCommand(WorkspaceCommands.OPEN_FOLDER.id))}
                {this.renderCard('new-folder', tr('Yeni proje'), () => this.create())}
            </div>
            {this.renderRecent()}
        </div>;
    }

    protected renderCard(icon: string, label: string, run: () => Promise<unknown>): React.ReactNode {
        return <button className="pw-card" onClick={() => this.act(run)}>
            <span className={`codicon codicon-${icon}`} aria-hidden="true" />
            {label}
        </button>;
    }

    protected renderRecent(): React.ReactNode {
        if (!this.recent) {
            return undefined;
        }
        const shown = this.all ? this.recent : this.recent.slice(0, LIMIT);
        return <section>
            <div className="pw-recent-head">
                <h2>{tr('Son projeler')}</h2>
                {this.recent.length > LIMIT && <button aria-expanded={this.all}
                    onClick={() => { this.all = !this.all; this.update(); }}>
                    {this.all ? tr('Daha az') : tr('Tümünü gör ({0})', this.recent.length)}
                </button>}
            </div>
            {shown.length
                ? <ul className="pw-recent">{shown.map(uri => this.renderProject(uri))}</ul>
                : <p className="pw-welcome-note">{tr('Henüz açılmış proje yok.')}</p>}
        </section>;
    }

    protected renderProject(uri: URI): React.ReactNode {
        const name = uri.path.base;
        const path = this.labels.getLongName(uri.parent);
        return <li key={uri.toString()}>
            <button className="pw-recent-open" title={this.labels.getLongName(uri)}
                onClick={() => this.workspace.open(uri, { preserveWindow: true })}>
                <b>{name}</b>
                <small><bdi>{path}</bdi></small>
            </button>
            <button className="pw-recent-remove" title={tr('Listeden kaldır')} aria-label={tr('{0} projesini listeden kaldır', name)}
                onClick={() => this.act(async () => {
                    await this.workspace.removeRecentWorkspace(uri.toString());
                    await this.load();
                })}>
                <span className="codicon codicon-close" aria-hidden="true" />
            </button>
        </li>;
    }
}
