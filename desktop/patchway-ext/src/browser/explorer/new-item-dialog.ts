import { AbstractDialog, DialogError } from '@theia/core/lib/browser';
import { KINDS, NewItem, NewKind, planNewItem } from '../../common/new-item.js';
import { iconFor } from '../../common/file-icons.js';
import { tr } from '../../common/i18n.js';

/**
 * "Yeni" penceresi: tek alan, tür listesi ve oluşacak yolun canlı önizlemesi.
 * Ok tuşlarıyla tür seçilir; seçilmezse tür addan anlaşılır.
 */
export class NewItemDialog extends AbstractDialog<NewItem> {

    protected readonly input = document.createElement('input');
    protected readonly preview = document.createElement('div');
    protected readonly options: HTMLButtonElement[];
    protected chosen: NewKind | undefined;

    constructor(protected readonly folder: string, protected readonly exists: (path: string) => Promise<boolean>) {
        super({ title: tr('Yeni') });
        this.addClass('pw-new');
        this.input.className = 'theia-input pw-new-input';
        this.input.placeholder = tr('ad, klasör/ad.ts veya klasör/');
        this.input.setAttribute('aria-label', tr('Ad'));
        this.input.spellcheck = false;

        const list = document.createElement('div');
        list.className = 'pw-new-kinds';
        list.setAttribute('role', 'radiogroup');
        list.setAttribute('aria-label', tr('Tür'));
        this.options = KINDS.map(({ kind, label, hint, sample }) => {
            const option = document.createElement('button');
            option.type = 'button';
            option.tabIndex = -1;
            option.setAttribute('role', 'radio');
            option.dataset.kind = kind;
            const icon = document.createElement('i');
            icon.className = `pw-icon pw-icon-${iconFor(sample, kind === 'folder')}`;
            const name = document.createElement('b');
            name.textContent = label;
            const note = document.createElement('span');
            note.textContent = hint;
            option.append(icon, name, note);
            option.addEventListener('click', () => this.choose(kind));
            list.appendChild(option);
            return option;
        });

        this.preview.className = 'pw-new-preview';
        this.contentNode.append(this.input, list, this.preview);
        this.appendCloseButton(tr('Vazgeç'));
        this.appendAcceptButton(tr('Oluştur'));
        this.paint();
    }

    protected override onAfterAttach(message: any): void {
        super.onAfterAttach(message);
        this.addUpdateListener(this.input, 'input');
        this.input.addEventListener('keydown', event => {
            const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
            if (step) {
                event.preventDefault();
                const at = KINDS.findIndex(k => k.kind === this.current());
                this.choose(KINDS[(at + step + KINDS.length) % KINDS.length].kind);
            }
        });
    }

    protected override onActivateRequest(message: any): void {
        super.onActivateRequest(message);
        this.input.focus();
    }

    protected choose(kind: NewKind): void {
        this.chosen = kind;
        this.input.focus();
        this.update();
    }

    protected current(): NewKind {
        const plan = planNewItem(this.input.value, this.chosen);
        return this.chosen ?? ('error' in plan ? 'file' : plan.kind);
    }

    protected paint(): void {
        const current = this.current();
        this.options.forEach(option => option.setAttribute('aria-checked', String(option.dataset.kind === current)));
        const plan = planNewItem(this.input.value, this.chosen);
        const base = this.folder ? `${this.folder}/` : '';
        this.preview.textContent = 'error' in plan ? `${base}…` : `${base}${plan.path}${plan.kind === 'folder' ? '/' : ''}`;
    }

    override async update(): Promise<void> {
        // Üst sınıf kurucusu, alanlar hazır olmadan da çağırır.
        if (!this.input) {
            return;
        }
        this.paint();
        await super.update();
    }

    get value(): NewItem {
        const plan = planNewItem(this.input.value, this.chosen);
        // `isValid` geçerli olmayan adla kabulü engeller.
        return 'error' in plan ? { kind: 'file', path: '', content: '' } : plan;
    }

    protected override async isValid(value: NewItem): Promise<DialogError> {
        const plan = planNewItem(this.input.value, this.chosen);
        if ('error' in plan) {
            return this.input.value ? plan.error : false;
        }
        return await this.exists(value.path) ? tr('Bu yolda aynı adda bir öğe var.') : '';
    }
}
