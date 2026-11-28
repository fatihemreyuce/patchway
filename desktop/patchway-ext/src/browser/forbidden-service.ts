import { Emitter } from '@theia/core/lib/common/event';
import { MessageService } from '@theia/core/lib/common/message-service';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { FORBIDDEN_FILE, forbiddenBy, parseRules, suggestRules } from '../common/forbidden.js';
import { tr } from '../common/i18n.js';

/** Projenin yasak bölge kuralları; bu bilgisayarda `.patchway` içinde durur. */
@injectable()
export class ForbiddenService {

    @inject(FileService) protected readonly files: FileService;
    @inject(WorkspaceService) protected readonly workspace: WorkspaceService;
    @inject(MessageService) protected readonly messages: MessageService;

    rules: string[] = [];
    suggestions: string[] = [];
    root: URI | undefined;
    /** Süren görev varken yasak dosya değişirse uyarılır; görev takibini `TasksService` bildirir. */
    running: string | undefined;

    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;
    protected readonly warned = new Set<string>();
    protected saving: Promise<unknown> = Promise.resolve();

    @postConstruct()
    protected init(): void {
        this.start();
    }

    protected async start(): Promise<void> {
        const [root] = await this.workspace.roots;
        this.root = root?.resource;
        if (!this.root) {
            return;
        }
        let reload: number | undefined;
        this.files.onDidFilesChange(event => {
            // Kurallar veya proje kökündeki dosyalar (öneriler) değişti.
            if (event.contains(this.root!.resolve(FORBIDDEN_FILE))
                || event.changes.some(change => change.resource.parent.toString() === this.root!.toString())) {
                window.clearTimeout(reload);
                reload = window.setTimeout(() => this.load(), 500);
            }
            // İzlenmeyen .env gibi dosyalarda tek tespit yolu budur.
            for (const change of event.changes) {
                const path = this.root!.relative(change.resource)?.toString();
                const key = `${this.running}/${path}`;
                if (this.running && path && forbiddenBy(this.rules, path) && !this.warned.has(key)) {
                    this.warned.add(key);
                    this.messages.warn(tr('Yasak bölge: görev sürerken {0} değişti.', path));
                }
            }
        });
        await this.load();
    }

    protected async load(): Promise<void> {
        const root = this.root!;
        try {
            const file = root.resolve(FORBIDDEN_FILE);
            this.rules = parseRules(await this.files.exists(file) ? (await this.files.read(file)).value : undefined);
            const names = (await this.files.resolve(root)).children?.map(child => child.resource.path.base + (child.isDirectory ? '/' : '')) ?? [];
            this.suggestions = suggestRules(names, this.rules);
        } catch (error) {
            console.error('Yasak bölge okunamadı', error);
        }
        this.changed.fire();
    }

    covers(path: string): boolean {
        return !!forbiddenBy(this.rules, path);
    }

    /** Dosya adresinin kural biçimi; proje dışıysa tanımsız. */
    ruleFor(uri: URI, folder: boolean): string | undefined {
        const path = this.root?.relative(uri)?.toString();
        return path ? path + (folder ? '/' : '') : undefined;
    }

    add(rules: string[]): Promise<void> {
        return this.save(current => [...current, ...rules]);
    }

    remove(rule: string): Promise<void> {
        return this.save(current => current.filter(other => other !== rule));
    }

    protected save(update: (rules: string[]) => string[]): Promise<void> {
        const run = this.saving.catch(() => undefined).then(async () => {
            const root = this.root;
            if (!root) {
                return;
            }
            const ignore = root.resolve('.patchway/.gitignore');
            if (!await this.files.exists(ignore)) {
                await this.files.write(ignore, '*\n');
            }
            const next = parseRules(JSON.stringify(update(this.rules)));
            await this.files.write(root.resolve(FORBIDDEN_FILE), JSON.stringify(next, undefined, 2) + '\n');
            await this.load();
        });
        this.saving = run;
        return run;
    }
}
