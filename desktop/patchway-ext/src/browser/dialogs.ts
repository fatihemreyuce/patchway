import { AbstractDialog, DialogError, DialogProps } from '@theia/core/lib/browser/dialogs';
import { Message } from '@theia/core/lib/browser/widgets';
import { tr } from '../common/i18n.js';

/** Pencerenin rengi: bilgi, dışarıya veri gönderme, uyarı, geri alınması zor işlem, soru. */
export type Tone = 'info' | 'privacy' | 'warn' | 'danger' | 'ok';
export interface Fact { icon: string; title: string; text?: string }
export interface Heading {
    tone: Tone;
    icon: string;
    title: string;
    lead?: string;
    /** Alt köşedeki güvence notu. */
    note?: string;
}
export interface ConfirmOptions extends Heading {
    ok: string;
    okIcon?: string;
    cancel?: string;
    facts?: Fact[];
    /** Etkilenen veya gönderilecek dosyalar. */
    files?: string[];
    /** Verilirse bu metinle işaretli bir seçim kutusu çıkar. */
    remember?: string;
}
export interface AskOptions extends Heading {
    ok: string;
    okIcon?: string;
    placeholder: string;
    initial?: string;
    /** Tıklanınca kutuya yazılan öneriler. */
    suggestions?: string[];
    /** `false` veya hata metni onayı kapatır; boş metin geçerlidir. */
    validate?: (value: string) => string | boolean | Promise<string | boolean>;
}
/** Listede en fazla bu kadar dosya adı yazılır. */
const FILES = 8;

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) {
        node.textContent = text;
    }
    return node;
}

export function icon(name: string): HTMLElement {
    const node = element('i', `codicon codicon-${name}`);
    node.setAttribute('aria-hidden', 'true');
    return node;
}

/** Ortak görünüm: renkli simge, başlık, kapatma düğmesi ve alt köşede not. */
export abstract class PatchwayDialog<T> extends AbstractDialog<T> {

    constructor(heading: Heading) {
        super({ title: heading.title } as DialogProps);
        this.addClass('pw-dialog');
        this.node.dataset.tone = heading.tone;
        const head = element('div', 'pw-dialog-head');
        const badge = element('span', 'pw-dialog-badge');
        badge.appendChild(icon(heading.icon));
        const text = element('div');
        text.appendChild(element('h2', '', heading.title));
        if (heading.lead) {
            text.appendChild(element('p', '', heading.lead));
        }
        const close = element('button', 'pw-dialog-x');
        close.type = 'button';
        close.setAttribute('aria-label', tr('Pencereyi kapat'));
        close.appendChild(icon('close'));
        close.addEventListener('click', () => this.close());
        head.append(badge, text, close);
        this.contentNode.appendChild(head);
        const note = element('small', 'pw-dialog-note');
        if (heading.note) {
            note.append(icon('shield'), heading.note);
        }
        this.controlPanel.appendChild(note);
    }

    protected buttons(ok: string, okIcon: string | undefined, cancel = tr('Vazgeç')): void {
        this.appendCloseButton(cancel);
        const accept = this.appendAcceptButton(ok);
        if (okIcon) {
            accept.prepend(icon(okIcon));
        }
    }

    /** Odaktaki başka bir düğmenin Enter'ı onay sayılmaz; o düğme kendi işini yapar. */
    protected override handleEnter(event: KeyboardEvent): boolean | void {
        if (event.target instanceof HTMLButtonElement && event.target !== this.acceptButton) {
            return false;
        }
        return super.handleEnter(event);
    }
}

class Confirm extends PatchwayDialog<{ remember: boolean }> {

    protected readonly checkbox = element('input');

    constructor(protected readonly options: ConfirmOptions) {
        super(options);
        const body = element('div', 'pw-dialog-body');
        if (options.facts?.length) {
            const list = element('ul', 'pw-dialog-facts');
            for (const fact of options.facts) {
                const item = element('li');
                const text = element('div');
                text.appendChild(element('b', '', fact.title));
                if (fact.text) {
                    text.appendChild(element('span', '', fact.text));
                }
                item.append(icon(fact.icon), text);
                list.appendChild(item);
            }
            body.appendChild(list);
        }
        if (options.files?.length) {
            const files = element('div', 'pw-dialog-files');
            files.append(...options.files.slice(0, FILES).map(file => element('code', '', file)));
            if (options.files.length > FILES) {
                files.appendChild(element('span', '', tr('ve {0} dosya daha', options.files.length - FILES)));
            }
            body.appendChild(files);
        }
        if (options.remember) {
            const label = element('label', 'pw-dialog-check');
            this.checkbox.type = 'checkbox';
            this.checkbox.checked = true;
            label.append(this.checkbox, options.remember);
            body.appendChild(label);
        }
        this.contentNode.appendChild(body);
        this.buttons(options.ok, options.okIcon, options.cancel);
    }

    get value(): { remember: boolean } {
        return { remember: this.checkbox.checked };
    }

    protected override onActivateRequest(message: Message): void {
        super.onActivateRequest(message);
        // Geri alınması zor işlemde odak güvenli seçenektedir.
        if (this.options.tone === 'danger') {
            this.closeButton?.focus();
        }
    }
}

class Ask extends PatchwayDialog<string> {

    protected readonly input = element('input', 'theia-input');

    constructor(protected readonly options: AskOptions) {
        super(options);
        const body = element('div', 'pw-dialog-body');
        const field = element('div', 'pw-dialog-field');
        this.input.type = 'text';
        this.input.value = options.initial ?? '';
        this.input.placeholder = options.placeholder;
        this.input.spellcheck = false;
        this.input.setAttribute('aria-label', options.title);
        field.append(icon('edit'), this.input);
        body.appendChild(field);
        if (options.suggestions?.length) {
            const chips = element('div', 'pw-dialog-chips');
            for (const suggestion of options.suggestions) {
                const chip = element('button', '', suggestion);
                chip.type = 'button';
                chip.addEventListener('click', () => {
                    this.input.value = suggestion;
                    this.input.focus();
                    this.update();
                });
                chips.appendChild(chip);
            }
            body.appendChild(chips);
        }
        this.contentNode.appendChild(body);
        this.buttons(options.ok, options.okIcon);
    }

    get value(): string {
        return this.input.value;
    }

    protected override isValid(value: string): DialogError | Promise<DialogError> {
        return this.options.validate?.(value) ?? '';
    }

    protected override onAfterAttach(message: Message): void {
        super.onAfterAttach(message);
        this.addUpdateListener(this.input, 'input');
    }

    protected override onActivateRequest(message: Message): void {
        super.onActivateRequest(message);
        this.input.focus();
        this.input.select();
    }
}

/** Onay penceresi; vazgeçilirse tanımsız, onaylanırsa seçim kutusunun durumu döner. */
export const consent = (options: ConfirmOptions): Promise<{ remember: boolean } | undefined> => new Confirm(options).open();

export const confirm = async (options: ConfirmOptions): Promise<boolean> => !!await consent(options);

/** Tek satırlık soru; vazgeçilirse tanımsız döner. */
export const ask = (options: AskOptions): Promise<string | undefined> => new Ask(options).open();
