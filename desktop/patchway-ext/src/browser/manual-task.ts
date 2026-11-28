import { ask, confirm } from './dialogs.js';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable } from '@theia/core/shared/inversify';
import { TasksService } from './tasks-service.js';
import { tr } from '../common/i18n.js';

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
                    tone: 'ok', icon: 'record', title: tr('Görevi başlat'), lead: tr('Ne yaptıracağını yaz; boş da bırakabilirsin.'),
                    placeholder: tr('ör. sepet toplamını düzelt'), ok: tr('Başlat'), okIcon: 'play',
                    suggestions: [tr('Kırılan testi düzelt'), tr('Bu dosyayı sadeleştir'), tr('Hata yakalamayı ekle')],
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
            tone: 'info', icon: 'save-all', title: tr('Dosya kopyaları tutulacak'), lead: tr('Değişiklikleri gösterip geri alabilmek için.'),
            facts: [
                { icon: 'history', title: tr('Görevin başında ve sonunda kopya alınır'), text: tr('.patchway klasöründe saklanır.') },
                { icon: 'person', title: tr('Senin değişikliklerin de listeye girer'), text: tr('Görev sürerken yaptıkların ajanınkilerden ayrılamaz.') },
                { icon: 'tools', title: tr('Node.js gerekir'), text: tr('Kopyayı alan betik onunla çalışır.') },
            ],
            note: tr('Bilgisayarından çıkmaz'), ok: tr('Devam et'), okIcon: 'arrow-right',
        });
    }
}
