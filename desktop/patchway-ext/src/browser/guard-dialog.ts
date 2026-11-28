import { Message } from '@theia/core/lib/browser/widgets';
import { tr } from '../common/i18n.js';
import { element, icon, PatchwayDialog } from './dialogs.js';

export interface GuardQuestion {
    command: string;
    /** Komutta kurala uyan aralık. */
    marked: [number, number] | undefined;
    why: string;
    folder: string;
}

export interface GuardDecision { allow: boolean; note: string }

/** Enter ve kapatma engellemektir; izin vermek ayrı düğmeye tıklamayı ister. */
export class GuardDialog extends PatchwayDialog<GuardDecision> {

    protected allow = false;
    protected readonly note = element('input', 'theia-input');

    constructor(question: GuardQuestion) {
        super({
            tone: 'danger', icon: 'shield', title: tr('Claude Code riskli bir işlem yapmak istiyor'),
            lead: tr('Sen karar verene kadar işlem bekler.'), note: tr('Karar geçmişe yazılır'),
        });
        const body = element('div', 'pw-dialog-body');
        const command = element('div', 'pw-guard-command');
        const [from, to] = question.marked ?? [0, 0];
        command.append(question.command.slice(0, from), element('mark', '', question.command.slice(from, to)), question.command.slice(to));
        const facts = element('ul', 'pw-dialog-facts');
        for (const [name, title] of [['warning', question.why], ['folder', question.folder]]) {
            const item = element('li');
            item.append(icon(name), element('b', '', title));
            facts.appendChild(item);
        }
        const field = element('div', 'pw-dialog-field');
        this.note.type = 'text';
        this.note.placeholder = tr('Engellersen ajana söylenecek not (isteğe bağlı)');
        this.note.setAttribute('aria-label', this.note.placeholder);
        field.append(icon('edit'), this.note);
        body.append(command, facts, field);
        this.contentNode.appendChild(body);
        const allow = element('button', 'theia-button secondary', tr('Bu sefer izin ver'));
        allow.type = 'button';
        allow.addEventListener('click', () => {
            this.allow = true;
            this.accept();
        });
        this.controlPanel.appendChild(allow);
        this.appendAcceptButton(tr('Engelle')).prepend(icon('circle-slash'));
    }

    get value(): GuardDecision {
        return { allow: this.allow, note: this.note.value.trim() };
    }

    protected override onActivateRequest(message: Message): void {
        super.onActivateRequest(message);
        this.acceptButton?.focus();
    }
}
