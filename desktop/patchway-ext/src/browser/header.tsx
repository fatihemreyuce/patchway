import { ContextMenuRenderer } from '@theia/core/lib/browser';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { CommandService } from '@theia/core/lib/common/command';
import { MAIN_MENU_BAR } from '@theia/core/lib/common/menu';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { PatchwayMenus } from './menus.js';
import { tr } from '../common/i18n.js';
import { PLATFORM } from '../common/platform.js';

/** Başlık çubuğu: menü, proje adı ve Git dalı, ortada dosya araması. */
@injectable()
export class Header extends ReactWidget {

    static readonly ID = 'patchway-header';

    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(FileService) protected readonly files: FileService;
    @inject(CommandService) protected readonly commands: CommandService;
    @inject(ContextMenuRenderer) protected readonly menus: ContextMenuRenderer;
    @inject(PatchwayMenus) protected readonly translations: PatchwayMenus;

    protected project: string | undefined;
    protected branch: string | undefined;

    @postConstruct()
    protected init(): void {
        this.id = Header.ID;
        const refresh = () => this.load();
        window.addEventListener('focus', refresh);
        this.toDispose.push({ dispose: () => window.removeEventListener('focus', refresh) });
        this.update();
        this.load();
    }

    /** Dal adı .git/HEAD dosyasından okunur; Git çalıştırılmaz. */
    protected async load(): Promise<void> {
        const [root] = await this.workspace.roots;
        this.project = root?.resource.path.base;
        this.branch = undefined;
        if (root) {
            try {
                const head = (await this.files.read(root.resource.resolve('.git/HEAD'))).value.trim();
                this.branch = head.startsWith('ref: refs/heads/') ? head.slice('ref: refs/heads/'.length) : head.slice(0, 7);
            } catch {
                // Git deposu olmayan projede dal gösterilmez.
            }
        }
        this.update();
    }

    protected openMenu = (event: React.MouseEvent<HTMLButtonElement>): void => {
        const box = event.currentTarget.getBoundingClientRect();
        // Başlık çubuğunun üstüne taşan menüyü Theia aşağı bir kez daha iter; çubuğun altından açılır.
        const bar = document.getElementById('theia-top-panel')?.clientHeight ?? 0;
        this.translations.apply();
        const access = this.menus.render({ menuPath: MAIN_MENU_BAR, anchor: { x: box.left, y: Math.max(box.bottom + 6, bar) }, context: event.currentTarget });
        // Ana menünün başlıklarına simge verilebilmesi için işaretlenir.
        (access as unknown as { menu?: { node: HTMLElement } }).menu?.node.classList.add('pw-main-menu');
    };

    protected render(): React.ReactNode {
        return <React.Fragment>
            <div className="pw-brand">
                <button className="pw-menu" title={tr('Menü')} aria-label={tr('Menü')} onClick={this.openMenu}>
                    <span className="codicon codicon-menu" aria-hidden="true" />
                </button>
                <div>
                    <b>{this.project ?? tr('Patchway')}</b>
                    {this.branch && <small><span className="codicon codicon-git-branch" aria-hidden="true" />{this.branch}</small>}
                </div>
            </div>
            <button className="pw-search" onClick={() => this.commands.executeCommand('file-search.openFile')}>
                <span className="codicon codicon-search" aria-hidden="true" />{tr('Dosya veya komut ara')}<kbd>{PLATFORM === 'mac' ? 'Cmd P' : tr('Ctrl P')}</kbd>
            </button>
        </React.Fragment>;
    }
}
