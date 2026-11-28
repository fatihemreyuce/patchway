import { FrontendApplicationContribution } from '@theia/core/lib/browser';
import { Emitter } from '@theia/core/lib/common/event';
import { MessageService } from '@theia/core/lib/common/message-service';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import {
    BUILT_IN, Guard, GUARD_FILE, GUARD_FOLDER, GuardRequest, LogEntry, matchedPart, parseGuard, parseGuardLog, parseRequest, serializeGuard,
} from '../common/guard.js';
import { tr } from '../common/i18n.js';
import { GuardDialog } from './guard-dialog.js';
import { TasksService } from './tasks-service.js';

/** Uygulamanın açık olduğu bu aralıkla bildirilir; betik 90 saniyeye kadar gecikmeyi kabul eder. */
const HEARTBEAT = 5000;
const POLL = 700;

/** Bekçinin ayarı ve soru pencereleri. */
@injectable()
export class GuardService implements FrontendApplicationContribution {

    @inject(FileService) protected readonly files: FileService;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(MessageService) protected readonly messages: MessageService;

    guard: Guard = parseGuard(undefined);
    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;
    protected beat = 0;
    protected busy = false;
    /** Ayar dosyası bu oturumda güncel biçimde yazıldı. */
    protected ready = false;
    protected saving: Promise<unknown> = Promise.resolve();

    onStart(): void {
        window.setInterval(() => this.tick().catch(error => console.error('Komut bekçisi denetlenemedi', error)), POLL);
    }

    onStop(): void {
        if (this.connected) {
            this.files.delete(this.path(`${GUARD_FOLDER}/alive`)).catch(() => undefined);
        }
    }

    /** Bekçi yalnızca güncel Claude Code bağlantısı olan projede çalışır. */
    get connected(): boolean {
        const state = this.tasks.state;
        return state.kind === 'connected' && state.claude && !state.outdated;
    }

    protected path(relative: string): URI {
        return this.tasks.root!.resolve(relative);
    }

    protected async text(uri: URI): Promise<string | undefined> {
        return await this.files.exists(uri) ? (await this.files.read(uri)).value : undefined;
    }

    async load(): Promise<void> {
        if (this.tasks.root) {
            const saved = await this.text(this.path(GUARD_FILE));
            this.guard = parseGuard(saved);
            // İlk bağlantıda veya kural desenleri değiştiğinde dosya yenilenir.
            if (this.connected && saved !== serializeGuard(this.guard)) {
                await this.files.write(this.path(GUARD_FILE), serializeGuard(this.guard));
            }
        }
        this.changed.fire();
    }

    save(change: Partial<Guard>): Promise<void> {
        this.guard = { ...this.guard, ...change };
        this.changed.fire();
        const content = serializeGuard(this.guard);
        const run = this.saving.catch(() => undefined).then(async () => {
            await this.files.write(this.path('.patchway/.gitignore'), '*\n');
            await this.files.write(this.path(GUARD_FILE), content);
        });
        this.saving = run;
        return run.catch(error => {
            this.messages.error(tr('Bekçi ayarı kaydedilemedi: {0}', String(error)));
        });
    }

    async history(): Promise<LogEntry[]> {
        return this.tasks.root ? parseGuardLog(await this.text(this.path(`${GUARD_FOLDER}/log.jsonl`))) : [];
    }

    why(rule: string): string {
        return BUILT_IN.find(candidate => candidate.id === rule)?.why ?? tr('Senin kuralın: {0}', rule);
    }

    protected async tick(): Promise<void> {
        if (!this.connected) {
            this.ready = false;
            return;
        }
        if (!this.ready) {
            this.ready = true;
            await this.load();
        }
        if (Date.now() - this.beat > HEARTBEAT) {
            this.beat = Date.now();
            await this.files.write(this.path(`${GUARD_FOLDER}/alive`), '');
        }
        if (!this.busy) {
            const request = await this.next();
            if (request) {
                this.busy = true;
                this.question(request).finally(() => this.busy = false)
                    .catch(error => this.messages.error(tr('Bekçi kararı iletilemedi: {0}', String(error))));
            }
        }
    }

    protected async next(): Promise<GuardRequest | undefined> {
        const folder = this.path(`${GUARD_FOLDER}/requests`);
        if (!await this.files.exists(folder)) {
            return undefined;
        }
        const children = (await this.files.resolve(folder)).children ?? [];
        for (const child of [...children].sort((a, b) => a.name.localeCompare(b.name))) {
            if (child.name.endsWith('.json')) {
                const request = parseRequest(await this.text(child.resource) ?? '');
                if (request && request.until > Date.now() && !await this.files.exists(this.path(`${GUARD_FOLDER}/answers/${request.id}.json`))) {
                    return request;
                }
            }
        }
        return undefined;
    }

    protected async question(request: GuardRequest): Promise<void> {
        const file = this.path(`${GUARD_FOLDER}/requests/${request.id}.json`);
        if (!document.hasFocus()) {
            const notice = new Notification(tr('Claude Code onayını bekliyor'), { body: request.command.slice(0, 200) });
            notice.onclick = () => window.focus();
        }
        const dialog = new GuardDialog({
            command: request.command,
            marked: matchedPart(request.command, request.rule, this.guard.custom.map(rule => rule.text)),
            why: this.why(request.rule), folder: this.tasks.root!.path.base,
        });
        // Betik vazgeçtiyse (süre doldu veya ajan durduruldu) pencere kapanır.
        let gone = false;
        const watch = window.setInterval(async () => {
            if (!await this.files.exists(file) || Date.now() > request.until) {
                gone = true;
                dialog.close();
            }
        }, 1000);
        const decision = await dialog.open();
        window.clearInterval(watch);
        if (!gone) {
            await this.files.write(this.path(`${GUARD_FOLDER}/answers/${request.id}.json`),
                JSON.stringify({ decision: decision?.allow ? 'allow' : 'deny', note: decision?.note ?? '' }));
        }
    }
}
