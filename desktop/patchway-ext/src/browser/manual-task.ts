import { ConfirmDialog, SingleTextInputDialog } from '@theia/core/lib/browser';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable } from '@theia/core/shared/inversify';
import { TasksService } from './tasks-service.js';

/** Hook'u olmayan ajanlar için "Görevi başlat" ve "Görevi bitir". */
@injectable()
export class ManualTask {

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(MessageService) protected readonly messages: MessageService;

    toggle = async (): Promise<void> => {
        try {
            if (this.tasks.manualTask) {
                await this.tasks.mark('stop');
            } else if (await this.consent()) {
                const title = await new SingleTextInputDialog({
                    title: 'Görevi başlat', placeholder: 'Ne yaptıracaksın? (boş bırakabilirsin)',
                    confirmButtonLabel: 'Başlat',
                }).open();
                if (title !== undefined) {
                    await this.tasks.mark('start', title.trim());
                }
            }
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    };

    /** Projede ilk kez dosya kopyası tutulacaksa kullanıcıya söylenir. */
    protected async consent(): Promise<boolean> {
        if (this.tasks.state.kind !== 'disconnected') {
            return true;
        }
        return !!await new ConfirmDialog({
            title: 'Dosya kopyaları tutulacak',
            msg: 'Görevin başında ve sonunda proje dosyalarının kopyaları .patchway klasöründe, bu ' +
                'bilgisayarda saklanır. Görev sırasında senin yaptığın değişiklikler de listeye girer. Node.js gerekir.',
            ok: 'Devam et',
            cancel: 'Vazgeç',
        }).open();
    }
}
