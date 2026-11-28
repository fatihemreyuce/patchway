import { ask, confirm } from './dialogs.js';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable } from '@theia/core/shared/inversify';
import { TasksService } from './tasks-service.js';

/** Hook'u olmayan ajanlar için "Görevi başlat" ve "Görevi bitir". */
@injectable()
export class ManualTask {

    @inject(TasksService) protected readonly tasks: TasksService;
    @inject(MessageService) protected readonly messages: MessageService;

    /** Açık ajan sekmesinin adı; görev karnede ona yazılır. */
    currentAgent: () => string | undefined = () => undefined;

    /** Süren görev yoksa verilen adla başlatır. Kullanıcı dosya kopyasına izin vermezse `false`. */
    async begin(title: string, agent: string | undefined): Promise<boolean> {
        if (!this.tasks.manualTask) {
            if (!await this.consent()) {
                return false;
            }
            await this.tasks.mark('start', title);
        }
        await this.tasks.nameTask(agent);
        return true;
    }

    toggle = async (): Promise<void> => {
        try {
            if (this.tasks.manualTask) {
                await this.tasks.mark('stop');
            } else if (await this.consent()) {
                const title = await ask({
                    tone: 'ok', icon: 'record', title: 'Görevi başlat', lead: 'Ne yaptıracağını yaz; boş da bırakabilirsin.',
                    placeholder: 'ör. sepet toplamını düzelt', ok: 'Başlat', okIcon: 'play',
                    suggestions: ['Kırılan testi düzelt', 'Bu dosyayı sadeleştir', 'Hata yakalamayı ekle'],
                });
                if (title !== undefined) {
                    await this.tasks.mark('start', title.trim());
                    await this.tasks.nameTask(this.currentAgent());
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
        return confirm({
            tone: 'info', icon: 'save-all', title: 'Dosya kopyaları tutulacak', lead: 'Değişiklikleri gösterip geri alabilmek için.',
            facts: [
                { icon: 'history', title: 'Görevin başında ve sonunda kopya alınır', text: '.patchway klasöründe saklanır.' },
                { icon: 'person', title: 'Senin değişikliklerin de listeye girer', text: 'Görev sürerken yaptıkların ajanınkilerden ayrılamaz.' },
                { icon: 'tools', title: 'Node.js gerekir', text: 'Kopyayı alan betik onunla çalışır.' },
            ],
            note: 'Bilgisayarından çıkmaz', ok: 'Devam et', okIcon: 'arrow-right',
        });
    }
}
