import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable } from '@theia/core/shared/inversify';
import { RevertDialog } from './revert-dialog.js';
import { Risk } from './review-service.js';
import { TasksService } from './tasks-service.js';
import { tr } from '../common/i18n.js';

const RISK: Record<Risk, string> = {
    'kept-hunks': tr('içinde tutmayı seçtiğin bölümler var. Dosyayı geri alırsan onlar da gider.'),
    'hunk-changed': tr('görevden sonra değişmiş. Yalnızca bu bölüm geri alınacak, diğer satırlar korunur.'),
    'changed-later': tr('görev bittikten sonra yeniden değişmiş. Geri alırsan bu sonraki değişiklikler de gider.'),
    'changed-during': tr('görev sürerken ajandan sonra bir kez daha yazılmış. Bu senin değişikliğin olabilir.'),
    uncertain: tr('için görevin sınırı net değil. Görevden olmayan değişiklikler de gidebilir.'),
};

/** Panelden ve editörden gelen karar işlemlerini sırayla yürütür. */
@injectable()
export class ReviewActions {

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(MessageService) protected readonly messages: MessageService;

    busy = false;

    ask = (path: string) => (risk: Risk): Promise<'revert' | 'diff' | undefined> =>
        new RevertDialog(tr('{0} {1} Şimdiki hali .patchway klasöründe yedeklenir.', path, RISK[risk])).open();

    /** Aynı anda tek işlem yürür; hata kullanıcıya gösterilir. */
    async act(run: () => Promise<unknown>): Promise<void> {
        if (this.busy) {
            return;
        }
        this.busy = true;
        this.tasks.notify();
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        } finally {
            this.busy = false;
            await this.tasks.refresh();
        }
    }
}
