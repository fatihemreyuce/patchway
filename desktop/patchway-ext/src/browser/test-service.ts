import { SingleTextInputDialog, StorageService } from '@theia/core/lib/browser';
import { Emitter } from '@theia/core/lib/common/event';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { EditorManager } from '@theia/editor/lib/browser';
import { Saveable } from '@theia/core/lib/browser/saveable';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { TestRunner } from '../common/protocol.js';
import { classify, parseRuns, stripColors, suggestCommand, TestRun } from '../common/test-runs.js';

/** Panelde saklanan en eski çalıştırma sayısı sınırı ve her birinin çıktı uzunluğu. */
const KEEP_RUNS = 40;
const KEEP_OUTPUT = 4000;

/** Projenin test komutunu yönetir, çalıştırır ve sonuçları `.patchway/tests.jsonl` içinde tutar. */
@injectable()
export class TestService {

    @inject(TestRunner) protected readonly runner: TestRunner;
    @inject(FileService) protected readonly files: FileService;
    @inject(StorageService) protected readonly storage: StorageService;
    @inject(EditorManager) protected readonly editors: EditorManager;

    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;

    command = '';
    runs: TestRun[] = [];
    /** Süren çalıştırmanın kimliği. */
    running: string | undefined;
    protected root: URI | undefined;

    /** Bir proje yüklendi; komut tanımlanıp çalıştırılabilir. */
    get ready(): boolean {
        return !!this.root;
    }

    async load(root: URI): Promise<void> {
        this.root = root;
        // Komut projeden değil kullanıcının kendi kayıtlarından okunur; indirilen bir proje komut dayatamaz.
        this.command = await this.storage.getData<string>(this.key(root), '') ?? '';
        const log = root.resolve('.patchway/tests.jsonl');
        this.runs = await this.files.exists(log) ? parseRuns((await this.files.read(log)).value) : [];
        this.changed.fire();
    }

    /** Komutu kullanıcıya sorup kaydeder. @returns komut kaydedildiyse `true` */
    async configure(): Promise<boolean> {
        const root = this.root!;
        const manifest = root.resolve('package.json');
        const suggestion = this.command
            || suggestCommand(await this.files.exists(manifest) ? (await this.files.read(manifest)).value : undefined);
        const command = (await new SingleTextInputDialog({
            title: 'Test komutu (proje klasöründe çalıştırılır)',
            initialValue: suggestion,
            confirmButtonLabel: 'Kaydet',
            validate: value => value.trim() ? '' : 'Bir komut yaz.',
        }).open())?.trim();
        if (!command) {
            return false;
        }
        this.command = command;
        await this.storage.setData(this.key(root), command);
        this.changed.fire();
        return true;
    }

    /** Ayar ekranından yazılan komut; boşsa komut kaldırılır. */
    async save(command: string): Promise<void> {
        if (this.root) {
            this.command = command;
            await this.storage.setData(this.key(this.root), command || undefined);
            this.changed.fire();
        }
    }

    async run(): Promise<TestRun | undefined> {
        if (this.running || !this.command && !await this.configure()) {
            return undefined;
        }
        if (this.editors.all.some(widget => Saveable.isDirty(widget))) {
            throw new Error('Kaydedilmemiş dosyalar var. Testin güncel kodu denemesi için önce kaydet.');
        }
        const root = this.root!;
        const command = this.command;
        const id = crypto.randomUUID();
        const startedAt = new Date().toISOString();
        this.running = id;
        this.changed.fire();
        try {
            const result = await this.runner.run(root.path.fsPath(), command, id);
            const run: TestRun = {
                ...classify(result), command, startedAt, finishedAt: new Date().toISOString(),
                output: stripColors(result.error ?? result.output).slice(-KEEP_OUTPUT),
            };
            this.runs = [...this.runs, run].slice(-KEEP_RUNS);
            await this.files.write(root.resolve('.patchway/tests.jsonl'), this.runs.map(r => JSON.stringify(r) + '\n').join(''));
            return run;
        } finally {
            this.running = undefined;
            this.changed.fire();
        }
    }

    async cancel(): Promise<void> {
        if (this.running) {
            await this.runner.cancel(this.running);
        }
    }

    protected key(root: URI): string {
        return `patchway.testCommand:${root.toString()}`;
    }
}
