import { StorageService } from '@theia/core/lib/browser';
import { ask } from './dialogs.js';
import { Emitter } from '@theia/core/lib/common/event';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { EditorManager } from '@theia/editor/lib/browser';
import { Saveable } from '@theia/core/lib/browser/saveable';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { TestRunner } from '../common/protocol.js';
import { classify, MANIFESTS, parseRuns, stripColors, suggestCommand, TestRun } from '../common/test-runs.js';
import { tr } from '../common/i18n.js';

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
    /** Komut bağlanmamış projede önerilen komut; boşsa projede test izi yoktur. */
    suggestion = '';
    /** Süren çalıştırmanın kimliği. */
    running: string | undefined;
    protected root: URI | undefined;

    @postConstruct()
    protected init(): void {
        let timer: number | undefined;
        this.files.onDidFilesChange(() => {
            if (this.root && !this.command) {
                window.clearTimeout(timer);
                timer = window.setTimeout(() => this.detect(), 800);
            }
        });
    }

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
        await this.detect();
        this.changed.fire();
    }

    /** Proje köküne bakıp test komutu önerir. */
    async detect(): Promise<void> {
        const root = this.root;
        if (!root) {
            return;
        }
        try {
            const files: Record<string, string> = {};
            for (const child of (await this.files.resolve(root)).children ?? []) {
                const name = child.resource.path.base;
                if (!child.isDirectory) {
                    files[name] = MANIFESTS.includes(name) ? (await this.files.read(child.resource)).value : '';
                }
            }
            const suggestion = suggestCommand(files);
            if (suggestion !== this.suggestion) {
                this.suggestion = suggestion;
                this.changed.fire();
            }
        } catch (error) {
            console.error('Test komutu önerilemedi', error);
        }
    }

    /** Komutu kullanıcıya sorup kaydeder. @returns komut kaydedildiyse `true` */
    async configure(): Promise<boolean> {
        const root = this.root!;
        await this.detect();
        const command = (await ask({
            tone: 'ok', icon: 'beaker', title: this.command ? tr('Test komutu') : tr('Test bağla'),
            lead: this.command ? tr('Proje klasöründe çalıştırılır.') : tr('Görevden önce ve sonra çalıştırıp ajanın bir şeyi bozup bozmadığını gör.'),
            initial: this.command || this.suggestion, placeholder: tr('ör. npm test, pytest, cargo test'),
            ok: this.command ? tr('Kaydet') : tr('Bağla'), okIcon: 'check',
            validate: value => value.trim() ? '' : tr('Bir komut yaz.'),
        }))?.trim();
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
            throw new Error(tr('Kaydedilmemiş dosyalar var. Testin güncel kodu denemesi için önce kaydet.'));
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
