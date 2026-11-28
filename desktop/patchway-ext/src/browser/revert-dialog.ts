import { PatchwayDialog } from './dialogs.js';

/** Kullanıcının değişikliği silinebilecekken sorar. Enter tuşu güvenli seçeneği (farkı göster) seçer. */
export class RevertDialog extends PatchwayDialog<'revert' | 'diff'> {

    protected choice: 'revert' | 'diff' = 'diff';

    constructor(message: string) {
        super({ tone: 'warn', icon: 'warning', title: 'Geri almadan önce bak', lead: message });
        this.appendCloseButton('Vazgeç');
        this.choose('Yine de geri al', 'revert', false);
        this.choose('Farkı göster', 'diff', true);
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
