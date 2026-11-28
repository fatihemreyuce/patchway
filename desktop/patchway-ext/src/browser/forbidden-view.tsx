import * as React from '@theia/core/shared/react';
import { forbiddenPrompt } from '../common/forbidden.js';
import { ForbiddenService } from './forbidden-service.js';

/** Değişiklikler bölümündeki yasak bölge listesi. */
export function ForbiddenZone({ zone, send }: { zone: ForbiddenService; send: (text: string) => void }): React.ReactElement | null {
    if (!zone.rules.length && !zone.suggestions.length) {
        return null;
    }
    return <details className="pw-zone">
        <summary><span className="codicon codicon-lock" aria-hidden="true" />Yasak bölge
            <small>{zone.rules.length || 'boş'}</small></summary>
        {zone.rules.length > 0 && <ul>{zone.rules.map(rule => <li key={rule}>
            <code title={rule}>{rule}</code>
            <button title="Yasak bölgeden çıkar" aria-label={`${rule} kuralını çıkar`} onClick={() => zone.remove(rule)}>
                <span className="codicon codicon-close" aria-hidden="true" />
            </button>
        </li>)}</ul>}
        {zone.suggestions.length > 0 && <p className="pw-note">Önerilen: {zone.suggestions.join(', ')}</p>}
        <div className="pw-zone-actions">
            {zone.suggestions.length > 0 && <button className="theia-button secondary" onClick={() => zone.add(zone.suggestions)}>Önerilenleri ekle</button>}
            {zone.rules.length > 0 && <button className="theia-button secondary" onClick={() => send(forbiddenPrompt(zone.rules))}>Ajana bildir</button>}
        </div>
        <p className="pw-note">Dosya ağacında sağ tıklayarak da ekleyebilirsin. Patchway yazmayı engellemez; değişirse uyarır.</p>
    </details>;
}
