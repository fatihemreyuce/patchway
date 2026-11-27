import { AbstractDialog } from '@theia/core/lib/browser';

/** Kullanıcının değişikliği silinebilecekken sorar. Enter tuşu güvenli seçeneği (farkı göster) seçer. */
export class RevertDialog extends AbstractDialog<'revert' | 'diff'> {

    protected choice: 'revert' | 'diff' = 'diff';

    constructor(message: string) {
        super({ title: 'Geri almadan önce bak' });
        const text = document.createElement('p');
        text.textContent = message;
        text.style.maxWidth = '460px';
        this.contentNode.appendChild(text);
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
