import { ApplicationShell, QuickInputService } from '@theia/core/lib/browser';
import { ask } from './dialogs.js';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable } from '@theia/core/shared/inversify';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { Task } from '../common/events.js';
import { HANDOFF_FILE, handoffReport } from '../common/handoff.js';
import { Maintenance } from '../common/protocol.js';
import { agentOf } from '../common/scorecard.js';
import { resultsFor } from '../common/test-runs.js';
import { Review } from './review-service.js';
import { agentPanel, targets } from './targets.js';
import { TasksService } from './tasks-service.js';
import { TestService } from './test-service.js';
import { tr } from '../common/i18n.js';

const STATUS = { passed: tr('Geçti'), failed: tr('Başarısız'), cancelled: tr('İptal edildi'), 'not-run': tr('Çalıştırılamadı'), unknown: tr('Belirsiz') };

/** Bir görevi başka bir ajana devreder. */
@injectable()
export class Handoff {

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(TestService) protected readonly tests: TestService;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(QuickInputService) protected readonly quickInput: QuickInputService;
    @inject(FileService) protected readonly files: FileService;
    @inject(ApplicationShell) protected readonly shell: ApplicationShell;
    @inject(MessageService) protected readonly messages: MessageService;

    async run(task: Task, review: Review | undefined): Promise<void> {
        try {
            const root = this.tasks.root!;
            const items = (await targets(this.maintenance)).map(target => ({ label: target.name, description: target.command, target }));
            const picked = await this.quickInput.showQuickPick(items, { placeholder: tr('İşi hangi ajana devredeyim?') });
            if (!picked) {
                return;
            }
            const note = await ask({
                tone: 'info', icon: 'arrow-swap', title: tr('Yeni ajana not'), lead: tr('Boş bırakabilirsin.'),
                placeholder: tr('ör. testler geçene kadar devam et'), ok: tr('Devret'), okIcon: 'arrow-right',
            });
            if (note === undefined) {
                return;
            }
            const ignore = root.resolve('.patchway/.gitignore');
            if (!await this.files.exists(ignore)) {
                await this.files.write(ignore, '*\n');
            }
            const result = resultsFor(task, this.tests.runs).after ?? this.tests.runs.at(-1);
            await this.files.write(root.resolve(HANDOFF_FILE), handoffReport({
                from: agentOf(task, await this.tasks.names()), title: task.title, reply: task.reply, note: note.trim(),
                files: review?.files ?? [], test: result && `${STATUS[result.status]} (${result.command})`,
            }));
            const panel = await agentPanel(this.shell);
            if (picked.target.logo !== 'claude' && !this.tasks.manualTask) {
                this.messages.info(tr('Yeni ajanın değişikliklerini izlemek için isteği göndermeden önce “Görevi başlat”a bas.'));
            }
            await panel.hand(picked.target, (tr('@{0} dosyasını oku ve işe kaldığı yerden devam et.', HANDOFF_FILE) + ' '));
        } catch (error) {
            this.messages.error(tr('Devredilemedi: {0}', error instanceof Error ? error.message : error));
        }
    }
}
