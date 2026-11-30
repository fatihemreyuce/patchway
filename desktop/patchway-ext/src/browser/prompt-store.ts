import { Emitter } from '@theia/core/lib/common/event';
import { inject, injectable } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { parsePrompts, Prompt, PROMPTS_FILE, PromptScope, serializePrompts, starters } from '../common/prompts.js';
import { tr } from '../common/i18n.js';
import { TasksService } from './tasks-service.js';

const MINE = 'patchway.prompts';
const USES = 'patchway.prompts.uses';

/** Proje istemleri kök klasördeki dosyada, kişisel olanlar ve kullanım sayıları bu bilgisayarda durur. */
@injectable()
export class PromptStore {

    @inject(FileService) protected readonly files: FileService;
    @inject(TasksService) protected readonly tasks: TasksService;

    protected project: Prompt[] = [];
    /** Proje dosyası okunamayacak kadar bozuksa üstüne yazılmaz. */
    protected broken = false;
    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;

    get all(): Prompt[] {
        return [...this.project, ...this.mine()];
    }

    protected mine(): Prompt[] {
        const saved = window.localStorage.getItem(MINE);
        return saved === null ? starters() : parsePrompts(saved, 'mine');
    }

    /** Dosya elle veya ekipçe değişebildiği için her açılışta yeniden okunur. */
    async load(): Promise<void> {
        const file = this.tasks.root?.resolve(PROMPTS_FILE);
        const content = file && await this.files.exists(file) ? (await this.files.read(file)).value : undefined;
        try {
            this.broken = content !== undefined && !Array.isArray(JSON.parse(content).prompts);
        } catch {
            this.broken = true;
        }
        this.project = parsePrompts(content, 'project');
        this.changed.fire();
    }

    uses(id: string): number {
        return this.counts()[id] ?? 0;
    }

    used(id: string): void {
        window.localStorage.setItem(USES, JSON.stringify({ ...this.counts(), [id]: this.uses(id) + 1 }));
        this.changed.fire();
    }

    protected counts(): Record<string, number> {
        try {
            return JSON.parse(window.localStorage.getItem(USES) ?? '{}') ?? {};
        } catch {
            return {};
        }
    }

    /** Yeni veya değişen istemi yazar ve kimliğini verir; kapsamı değişirse öbür yerden kaldırılır. */
    async save(draft: { id?: string; name: string; text: string; scope: PromptScope }): Promise<string> {
        const prompt: Prompt = { id: draft.id ?? crypto.randomUUID(), name: draft.name.trim(), text: draft.text.trim(), scope: draft.scope };
        await this.load();
        const into = (list: Prompt[]) => list.some(item => item.id === prompt.id)
            ? list.map(item => item.id === prompt.id ? prompt : item) : [...list, prompt];
        const without = (list: Prompt[]) => list.filter(item => item.id !== prompt.id);
        if (prompt.scope === 'project') {
            await this.writeProject(into(this.project));
            this.writeMine(without(this.mine()));
        } else {
            this.writeMine(into(this.mine()));
            if (this.project.some(item => item.id === prompt.id)) {
                await this.writeProject(without(this.project));
            }
        }
        this.changed.fire();
        return prompt.id;
    }

    async remove(id: string): Promise<void> {
        await this.load();
        if (this.project.some(item => item.id === id)) {
            await this.writeProject(this.project.filter(item => item.id !== id));
        } else {
            this.writeMine(this.mine().filter(item => item.id !== id));
        }
        this.changed.fire();
    }

    protected writeMine(prompts: Prompt[]): void {
        window.localStorage.setItem(MINE, serializePrompts(prompts));
    }

    protected async writeProject(prompts: Prompt[]): Promise<void> {
        const root = this.tasks.root;
        if (!root) {
            throw new Error(tr('Önce bir proje klasörü aç.'));
        }
        if (this.broken) {
            throw new Error(tr('{0} okunamıyor; üstüne yazmamak için önce dosyayı düzelt.', PROMPTS_FILE));
        }
        await this.files.write(root.resolve(PROMPTS_FILE), serializePrompts(prompts));
        this.project = prompts;
    }
}
