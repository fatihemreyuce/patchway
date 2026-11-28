import { Emitter } from '@theia/core/lib/common/event';
import { FileUri } from '@theia/core/lib/common/file-uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { GitCommit } from '../common/git.js';
import { Git, GitRepository } from '../common/protocol.js';

/** Açık projenin Git durumu; panel ve dock aynı bilgiyi gösterir. */
@injectable()
export class GitModel {

    @inject(Git) protected readonly git: Git;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(FileService) protected readonly files: FileService;

    /** `null` proje bir Git deposu değildir; tanımsızsa henüz okunmamıştır. */
    repository: GitRepository | null | undefined;
    commits: GitCommit[] = [];
    /** Açık projenin depo köküne göre yolu; depo köküyse boş. */
    folder = '';

    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;
    protected timer: number | undefined;
    protected generation = 0;

    @postConstruct()
    protected init(): void {
        this.files.onDidFilesChange(() => this.later());
        window.addEventListener('focus', () => this.later());
        this.refresh();
    }

    /** Art arda gelen dosya olaylarında durum bir kez okunur. */
    protected later(): void {
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.refresh(), 700);
    }

    /** Açık projenin dosya yolu. */
    async projectPath(): Promise<string | undefined> {
        const [root] = await this.workspace.roots;
        return root?.resource.path.fsPath();
    }

    async refresh(): Promise<void> {
        const generation = ++this.generation;
        const [root] = await this.workspace.roots;
        let repository: GitRepository | null = null;
        let commits: GitCommit[] = [];
        let folder = '';
        try {
            repository = root ? await this.git.status(root.resource.path.fsPath()) ?? null : null;
            if (repository) {
                commits = await this.git.log(repository.root);
                folder = FileUri.create(repository.root).relative(root!.resource)?.toString() ?? '';
            }
        } catch (error) {
            console.error('Git durumu okunamadı', error);
        }
        // Geç biten eski okuma yenisinin üzerine yazmasın.
        if (generation === this.generation) {
            this.repository = repository;
            this.commits = commits;
            this.folder = folder;
            this.changed.fire();
        }
    }
}
