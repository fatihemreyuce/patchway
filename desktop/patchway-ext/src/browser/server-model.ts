import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { Emitter } from '@theia/core/lib/common/event';
import { inject, injectable } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { Servers } from '../common/protocol.js';
import { LogLine, parseServers, runnerFor, ServerSpec, ServerState, suggestServers } from '../common/servers.js';
import { tr } from '../common/i18n.js';
import { TasksService } from './tasks-service.js';

/** Projenin komutları ve arka uçtaki durumları. Çalışan komut veya açık ekran varken yoklar. */
@injectable()
export class ServerModel implements FrontendApplicationContribution {

    @inject(Servers) protected readonly service: Servers;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(FileService) protected readonly files: FileService;

    specs: ServerSpec[] = [];
    states = new Map<string, ServerState>();
    log: LogLine[] = [];
    /** Çıktısı izlenen komut. */
    watched: string | undefined;
    protected watching = false;
    protected timer: number | undefined;
    protected shown = '';
    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;

    onStart(): void {
        this.tasks.onDidChange(() => this.specs.length || this.load().catch(error => console.error('Sunucu komutları okunamadı', error)));
    }

    /** Pencere kapanırken çalışanlar durdurulur; arka uç da bağlantı kopunca aynısını yapar. */
    onStop(): void {
        for (const state of this.states.values()) {
            if (state.status === 'on') {
                this.service.stop(state.id).catch(error => console.error('Sunucu durdurulamadı', error));
            }
        }
    }

    state(id: string): ServerState {
        return this.states.get(id) ?? { id, status: 'off' };
    }

    get running(): number {
        return [...this.states.values()].filter(state => state.status === 'on').length;
    }

    protected get key(): string {
        return `patchway.servers:${this.tasks.root}`;
    }

    async load(): Promise<void> {
        const root = this.tasks.root;
        if (!root) {
            return;
        }
        const manifest = root.resolve('package.json');
        let suggested: ServerSpec[] = [];
        if (await this.files.exists(manifest)) {
            const present = (await this.files.resolve(root)).children?.map(child => child.name) ?? [];
            suggested = suggestServers((await this.files.read(manifest)).value, runnerFor(present));
        }
        this.specs = [...suggested, ...parseServers(window.localStorage.getItem(this.key))];
        this.changed.fire();
    }

    add(command: string): string {
        const spec: ServerSpec = { id: `own:${crypto.randomUUID()}`, name: command.trim().split(/\s+/).slice(0, 3).join(' '), command: command.trim() };
        this.keep([...parseServers(window.localStorage.getItem(this.key)), spec]);
        return spec.id;
    }

    async remove(id: string): Promise<void> {
        await this.stop(id);
        this.keep(parseServers(window.localStorage.getItem(this.key)).filter(spec => spec.id !== id));
    }

    protected keep(own: ServerSpec[]): void {
        window.localStorage.setItem(this.key, JSON.stringify(own));
        this.specs = [...this.specs.filter(spec => !spec.id.startsWith('own:')), ...parseServers(JSON.stringify(own))];
        this.changed.fire();
    }

    async start(spec: ServerSpec): Promise<void> {
        const root = this.tasks.root;
        if (!root) {
            throw new Error(tr('Önce bir proje klasörü aç.'));
        }
        await this.service.start(root.path.fsPath(), spec.id, spec.command);
        await this.refresh();
    }

    async stop(id: string): Promise<void> {
        await this.service.stop(id);
        await this.refresh();
    }

    /** Ekran açıkken seçili komutun çıktısı da okunur. */
    async watch(id: string | undefined, open: boolean): Promise<void> {
        if (id !== this.watched) {
            this.log = [];
        }
        this.watched = id;
        this.watching = open;
        await this.refresh();
    }

    async refresh(): Promise<void> {
        window.clearTimeout(this.timer);
        const states = await this.service.states();
        const watched = this.watched;
        const log = this.watching && watched ? await this.service.log(watched) : this.log;
        if (watched === this.watched) {
            this.log = log;
        }
        this.states = new Map(states.map(state => [state.id, state]));
        const last = this.log.at(-1);
        const now = JSON.stringify([states, this.log.length, last?.at, last?.text, this.watched]);
        if (now !== this.shown) {
            this.shown = now;
            this.changed.fire();
        }
        window.clearTimeout(this.timer);
        if (this.watching || this.running) {
            this.timer = window.setTimeout(() => this.refresh().catch(error => console.error('Sunucu durumu okunamadı', error)), this.watching ? 700 : 2000);
        }
    }
}
