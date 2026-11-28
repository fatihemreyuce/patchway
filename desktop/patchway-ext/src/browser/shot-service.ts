import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { BinaryBuffer } from '@theia/core/lib/common/buffer';
import { Emitter } from '@theia/core/lib/common/event';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { Task } from '../common/events.js';
import { parsePreview } from '../common/preview.js';
import {
    KEPT_TASKS, parseRecord, parseShotConfig, Shot, ShotConfig, shotKey, shotName, ShotRecord, SHOTS_CONFIG, SHOTS_FOLDER, SHOT_SIZES, Size,
} from '../common/shots.js';
import { TasksService } from './tasks-service.js';

/** Bu süreden eski görev sınırında sayfa artık o anı göstermez. */
const FRESH = 60 * 1000;
const LOAD = 15000;
/** Yüklemeden sonra çizimin oturması beklenir. */
const SETTLE = 900;

/** Görev başında ve sonunda sayfa görüntülerini alır. */
@injectable()
export class ShotService implements FrontendApplicationContribution {

    @inject(FileService) protected readonly files: FileService;
    @inject(TasksService) protected readonly tasks: TasksService;

    /** Görüntüsü olan görevlerin klasör adları. */
    readonly available = new Set<string>();
    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;
    protected queue: Promise<void> = Promise.resolve();
    protected readonly planned = new Set<string>();
    protected scanned = false;

    onStart(): void {
        this.tasks.onDidChange(() => this.follow());
        this.follow();
    }

    protected path(relative: string): URI {
        return this.tasks.root!.resolve(relative);
    }

    protected async text(relative: string): Promise<string | undefined> {
        const uri = this.path(relative);
        return await this.files.exists(uri) ? (await this.files.read(uri)).value : undefined;
    }

    async config(): Promise<ShotConfig> {
        const preview = parsePreview(window.localStorage.getItem(`patchway.preview:${this.tasks.root}`));
        return parseShotConfig(await this.text(SHOTS_CONFIG), preview.url);
    }

    async saveConfig(config: ShotConfig): Promise<void> {
        await this.files.write(this.path('.patchway/.gitignore'), '*\n');
        await this.files.write(this.path(SHOTS_CONFIG), JSON.stringify(config, undefined, 2) + '\n');
    }

    async record(key: string): Promise<ShotRecord | undefined> {
        return parseRecord(await this.text(`${SHOTS_FOLDER}/${key}/record.json`));
    }

    /** Görüntünün `img` öğesinde gösterilecek adresi. */
    async image(key: string, name: string): Promise<string> {
        const content = await this.files.readFile(this.path(`${SHOTS_FOLDER}/${key}/${name}`));
        return URL.createObjectURL(new Blob([content.value.buffer as BlobPart], { type: 'image/png' }));
    }

    protected async follow(): Promise<void> {
        const state = this.tasks.state;
        if (!this.tasks.root || state.kind !== 'connected') {
            return;
        }
        if (!this.scanned) {
            this.scanned = true;
            const folder = this.path(SHOTS_FOLDER);
            if (await this.files.exists(folder)) {
                (await this.files.resolve(folder)).children?.forEach(child => this.available.add(child.name));
                this.changed.fire();
            }
        }
        const task = state.tasks[0];
        const key = shotKey(task?.before);
        if (!task || !key) {
            return;
        }
        const recent = (at: string | undefined) => !!at && Date.now() - Date.parse(at) < FRESH;
        if (task.status === 'running' && recent(task.startedAt)) {
            this.plan(task, key, 'before');
        } else if (task.status === 'review' && recent(task.endedAt)) {
            this.plan(task, key, 'after');
        }
    }

    protected plan(task: Task, key: string, when: 'before' | 'after'): void {
        if (!this.planned.has(`${key}/${when}`)) {
            this.planned.add(`${key}/${when}`);
            this.queue = this.queue.then(() => this.capture(task, key, when))
                .catch(error => console.error('Sayfa görüntüsü alınamadı', error));
        }
    }

    protected async capture(task: Task, key: string, when: 'before' | 'after'): Promise<void> {
        const existing = await this.record(key);
        // Başlangıç görüntüsü olmayan görevde karşılaştırılacak bir şey yoktur.
        if (when === 'after' ? !existing : !!existing) {
            return;
        }
        const config = await this.config();
        const sizes: Size[] = config.phone ? ['desktop', 'phone'] : ['desktop'];
        const shots: Shot[] = existing?.shots ?? config.pages.filter(page => page.on)
            .flatMap(page => sizes.map(size => ({ url: page.url, size })));
        if (!shots.length) {
            return;
        }
        const folder = `${SHOTS_FOLDER}/${key}`;
        let taken = 0;
        for (const [i, shot] of shots.entries()) {
            const picture = await this.picture(shot.url, shot.size);
            if (picture) {
                shot[when] = shotName(when, i);
                await this.files.writeFile(this.path(`${folder}/${shot[when]}`), BinaryBuffer.wrap(picture));
                taken++;
            }
        }
        if (!taken) {
            return;
        }
        await this.files.write(this.path('.patchway/.gitignore'), '*\n');
        const record: ShotRecord = { title: task.title, takenAt: existing?.takenAt ?? new Date().toISOString(), shots };
        await this.files.write(this.path(`${folder}/record.json`), JSON.stringify(record, undefined, 2) + '\n');
        this.available.add(key);
        await this.prune();
        this.changed.fire();
    }

    protected async prune(): Promise<void> {
        const old = [...this.available].sort().slice(0, -KEPT_TASKS);
        for (const key of old) {
            this.available.delete(key);
            await this.files.delete(this.path(`${SHOTS_FOLDER}/${key}`), { recursive: true });
        }
    }

    /** Sayfayı görünmeyen bir gömülü pencerede açıp görüntüsünü alır; açılamazsa tanımsız. */
    protected async picture(url: string, size: Size): Promise<Uint8Array | undefined> {
        const [width, height] = SHOT_SIZES[size];
        const view = document.createElement('webview') as HTMLElement & {
            capturePage(): Promise<{ toDataURL(): string; isEmpty(): boolean }>;
        };
        view.setAttribute('partition', 'persist:patchway-onizleme');
        view.setAttribute('src', url);
        view.setAttribute('aria-hidden', 'true');
        view.tabIndex = -1;
        // Çizilebilmesi için pencerenin içinde, her şeyin arkasında durur.
        view.style.cssText = `position:fixed;left:0;top:0;z-index:-10;display:flex;width:${width}px;height:${height}px;pointer-events:none;background:#fff`;
        const loaded = new Promise<boolean>(done => {
            view.addEventListener('did-finish-load', () => done(true));
            view.addEventListener('did-fail-load', (event: any) => event.isMainFrame && event.errorCode !== -3 && done(false));
            window.setTimeout(() => done(false), LOAD);
        });
        document.body.appendChild(view);
        try {
            if (!await loaded) {
                return undefined;
            }
            await new Promise(done => window.setTimeout(done, SETTLE));
            const picture = await view.capturePage();
            if (picture.isEmpty()) {
                return undefined;
            }
            const encoded = atob(picture.toDataURL().split(',')[1]);
            return Uint8Array.from(encoded, letter => letter.charCodeAt(0));
        } finally {
            view.remove();
        }
    }
}
