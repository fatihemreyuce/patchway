import { RulesChange } from '../common/project-rules.js';
import { tr } from '../common/i18n.js';
import { element, PatchwayDialog } from './dialogs.js';

export interface PreviewItem extends RulesChange {
    file: string;
    /** Bloğun içi Patchway dışında değiştirilmiş; yazmak o değişikliği siler. */
    edited: boolean;
}

class RulesPreview extends PatchwayDialog<boolean> {

    readonly value = true;

    constructor(items: PreviewItem[]) {
        super({
            tone: items.some(item => item.edited) ? 'warn' : 'info', icon: 'law',
            title: tr('{0} dosyaya yazılsın mı?', items.length),
            lead: tr('İşaretlerin dışındaki notların olduğu gibi kalır.'), note: tr('Geri alınabilir'),
        });
        const body = element('div', 'pw-dialog-body pw-rules-diff');
        for (const item of items) {
            body.appendChild(element('h3', '', item.file));
            if (item.edited) {
                body.appendChild(element('p', '', tr('Bu dosyada işaretlerin içi elle değiştirilmiş; yazarsan o değişiklik silinir.')));
            }
            const diff = element('div', 'pw-rules-lines');
            // Değişmeyen satırlar gürültü olmasın diye yalnızca eklenen ve silinenler yazılır.
            const same = new Set(item.removed.filter(line => item.added.includes(line)));
            for (const [side, lines] of [['removed', item.removed], ['added', item.added]] as const) {
                for (const line of lines.filter(candidate => !same.has(candidate))) {
                    const row = element('code', '', `${side === 'added' ? '+' : '−'} ${line}`);
                    row.dataset.side = side;
                    diff.appendChild(row);
                }
            }
            if (!diff.childElementCount) {
                diff.appendChild(element('code', '', tr('Yalnızca satırların yeri değişiyor.')));
            }
            body.appendChild(diff);
        }
        this.contentNode.appendChild(body);
        this.buttons(tr('Dosyalara yaz'), 'check');
    }
}

export const rulesPreview = async (items: PreviewItem[]): Promise<boolean> => !!await new RulesPreview(items).open();
