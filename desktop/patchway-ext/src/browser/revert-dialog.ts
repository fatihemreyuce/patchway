import { PatchwayDialog } from './dialogs.js';
import { tr } from '../common/i18n.js';

/** Kullanıcının değişikliği silinebilecekken sorar. Enter tuşu güvenli seçeneği (farkı göster) seçer. */
export class RevertDialog extends PatchwayDialog<'revert' | 'diff'> {

    protected choice: 'revert' | 'diff' = 'diff';

    constructor(message: string) {
        super({ tone: 'warn', icon: 'warning', title: tr('Geri almadan önce bak'), lead: message });
        this.appendCloseButton(tr('Vazgeç'));
        this.choose(tr('Yine de geri al'), 'revert', false);
        this.choose(tr('Farkı göster'), 'diff', true);
    }

    get value(): 'revert' | 'diff' {
        return this.choice;
    }

    protected choose(label: string, choice: 'revert' | 'diff', primary: boolean): void {
        const button = this.appendButton(label, primary);
        button.addEventListener('click', () => {
            this.choice = choice;
            this.accept();
        });
    }
}
