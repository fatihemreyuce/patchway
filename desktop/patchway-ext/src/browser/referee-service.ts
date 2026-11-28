import { Emitter } from '@theia/core/lib/common/event';
import URI from '@theia/core/lib/common/uri';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { EditorManager } from '@theia/editor/lib/browser';
import { ProblemManager } from '@theia/markers/lib/browser/problem/problem-manager';
import { Task } from '../common/events.js';
import { sensitive } from '../common/git.js';
import {
    buildReviewPrompt, Finding, findingsReport, parseFindings, parseRecords, REFEREE_FILE, REFEREE_REPORT, RefereeRecord,
} from '../common/referee.js';
import { Headless } from './headless.js';
import { Selected } from './message-writer.js';
import { Review, ReviewService } from './review-service.js';
import { SendToAgent } from './send-to-agent.js';
import { TasksService } from './tasks-service.js';
import { answerIn, tr } from '../common/i18n.js';

const OWNER = 'patchway-hakem';

/** Görev farkını bağımsız bir ajana inceletir ve bulguları satırlara iğneler. */
@injectable()
export class RefereeService {

    @inject(Headless) protected readonly headless: Headless;
    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(ReviewService) protected readonly review: ReviewService;
    @inject(FileService) protected readonly files: FileService;
    @inject(ProblemManager) protected readonly problems: ProblemManager;
    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(SendToAgent) protected readonly agent: SendToAgent;
    @inject(MessageService) protected readonly messages: MessageService;

    records: Record<string, RefereeRecord> = {};
    /** İncelemesi süren görev ve iptal kimliği. */
    running: { task: string; id: string; name: string } | undefined;

    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;
    protected loaded = false;

    @postConstruct()
    protected init(): void {
        this.tasks.onDidChange(() => {
            if (!this.loaded && this.tasks.root) {
                this.loaded = true;
                this.load();
            }
        });
    }

    protected async load(): Promise<void> {
        const file = this.tasks.root!.resolve(REFEREE_FILE);
        try {
            this.records = parseRecords(await this.files.exists(file) ? (await this.files.read(file)).value : undefined);
            this.pin();
        } catch (error) {
            console.error('Hakem kayıtları okunamadı', error);
        }
        this.changed.fire();
    }

    /** Ajan seçtirir, izin alır ve görevin farkını inceletir. */
    async inspect(task: Task, review: Review, chosen?: Selected): Promise<void> {
        const root = this.tasks.root;
        const shared = review.files.filter(file => !sensitive(file.path));
        if (!root || this.running) {
            return;
        }
        if (!shared.length) {
            this.messages.info(tr('İncelenecek dosya yok; gizli bilgi taşıyabilecek dosyalar gönderilmez.'));
            return;
        }
        const selected = chosen ?? await this.headless.pick(tr('Görevi hangi ajan incelesin?'));
        if (!selected || !await this.headless.consent(selected, 'hakem', tr('görev metni ve kod farkı'), shared.map(file => file.path))) {
            return;
        }
        const id = `hakem-${Date.now()}`;
        this.running = { task: task.before!, id, name: selected.name };
        this.changed.fire();
        try {
            const patches: string[] = [];
            for (const file of shared) {
                patches.push(await this.review.patch(root, file));
            }
            const output = await this.headless.ask(buildReviewPrompt(task.title, patches) + answerIn(), selected, id);
            const findings = parseFindings(output, shared.map(file => file.path));
            if (!findings) {
                throw new Error(tr('Yanıt anlaşılamadı: {0}', output.slice(0, 200) || tr('boş')));
            }
            this.records[task.before!] = { name: selected.name, at: new Date().toISOString(), findings };
            await this.save();
        } catch (error) {
            this.messages.error(tr('Hakem inceleyemedi: {0}', error instanceof Error ? error.message : error));
        } finally {
            this.running = undefined;
            this.changed.fire();
        }
    }

    async cancel(): Promise<void> {
        if (this.running) {
            await this.headless.cancel(this.running.id);
        }
    }

    async clear(task: Task): Promise<void> {
        delete this.records[task.before!];
        await this.save();
        this.changed.fire();
    }

    async open(finding: Finding): Promise<void> {
        const position = { line: finding.line - 1, character: 0 };
        await this.editors.open(this.tasks.root!.resolve(finding.file), { mode: 'activate', selection: { start: position, end: position } });
    }

    send(finding: Finding): Promise<void> {
        return this.agent.text(this.agent.reference(finding.file, { from: finding.line, to: finding.line }, finding.note));
    }

    async sendAll(task: Task): Promise<void> {
        const record = this.records[task.before!];
        if (record) {
            await this.files.write(this.tasks.root!.resolve(REFEREE_REPORT), findingsReport(record.name, record.findings));
            await this.agent.text((tr('@{0} dosyasındaki inceleme bulgularını değerlendir ve düzelt.', REFEREE_REPORT) + ' '));
        }
    }

    protected async save(): Promise<void> {
        await this.files.write(this.tasks.root!.resolve(REFEREE_FILE), JSON.stringify(this.records, undefined, 2) + '\n');
        this.pin();
    }

    /** Bulgular editörde satır işareti ve Sorunlar panelinde madde olur. */
    protected pin(): void {
        const root = this.tasks.root!;
        for (const uri of this.problems.getUris()) {
            this.problems.setMarkers(new URI(uri), OWNER, []);
        }
        const byFile = new Map<string, { name: string; finding: Finding }[]>();
        for (const record of Object.values(this.records)) {
            for (const finding of record.findings) {
                byFile.set(finding.file, [...byFile.get(finding.file) ?? [], { name: record.name, finding }]);
            }
        }
        for (const [path, list] of byFile) {
            this.problems.setMarkers(root.resolve(path), OWNER, list.map(({ name, finding }) => ({
                range: { start: { line: finding.line - 1, character: 0 }, end: { line: finding.line - 1, character: 1000 } },
                severity: finding.level === 'sorun' ? 2 : 3,
                source: tr('Hakem ({0})', name),
                message: finding.note,
            })));
        }
    }
}
