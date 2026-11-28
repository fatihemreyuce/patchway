import * as React from '@theia/core/shared/react';
import { forbiddenPrompt } from '../common/forbidden.js';
import { ForbiddenService } from './forbidden-service.js';
import { tr } from '../common/i18n.js';

/** Değişiklikler bölümündeki yasak bölge listesi. */
export function ForbiddenZone({ zone, send }: { zone: ForbiddenService; send: (text: string) => void }): React.ReactElement | null {
    if (!zone.rules.length && !zone.suggestions.length) {
        return null;
    }
    return <details className="pw-zone">
        <summary><span className="codicon codicon-lock" aria-hidden="true" />{tr('Yasak bölge')}
            <small>{zone.rules.length || tr('boş')}</small></summary>
        {zone.rules.length > 0 && <ul>{zone.rules.map(rule => <li key={rule}>
            <code title={rule}>{rule}</code>
            <button title={tr('Yasak bölgeden çıkar')} aria-label={tr('{0} kuralını çıkar', rule)} onClick={() => zone.remove(rule)}>
                <span className="codicon codicon-close" aria-hidden="true" />
            </button>
        </li>)}</ul>}
        {zone.suggestions.length > 0 && <p className="pw-note">{tr('Önerilen:')}{' '}{zone.suggestions.join(', ')}</p>}
        <div className="pw-zone-actions">
            {zone.suggestions.length > 0 && <button className="theia-button secondary" onClick={() => zone.add(zone.suggestions)}>{tr('Önerilenleri ekle')}</button>}
            {zone.rules.length > 0 && <button className="theia-button secondary" onClick={() => send(forbiddenPrompt(zone.rules))}>{tr('Ajana bildir')}</button>}
        </div>
        <p className="pw-note">{tr('Dosya ağacında sağ tıklayarak da ekleyebilirsin. Patchway yazmayı engellemez; değişirse uyarır.')}</p>
    </details>;
}
