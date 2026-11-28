import * as React from '@theia/core/shared/react';
import { Task } from '../common/events.js';
import { RefereeService } from './referee-service.js';
import { Review } from './review-service.js';
import { tr } from '../common/i18n.js';

/** Görev kartındaki hakem bölümü. */
export function TaskReferee({ task, review, referee }: { task: Task; review: Review; referee: RefereeService }): React.ReactElement | null {
    if (!review.files.length) {
        return null;
    }
    if (referee.running?.task === task.before) {
        return <div className="pw-referee">
            <span role="status">{referee.running!.name}{' '}{tr('inceliyor…')}</span>
            <button className="theia-button secondary" onClick={() => referee.cancel()}>{tr('İptal et')}</button>
        </div>;
    }
    const record = referee.records[task.before!];
    if (!record) {
        return <div className="pw-referee">
            <button className="theia-button secondary" disabled={!!referee.running} onClick={() => referee.inspect(task, review)}>{tr('Hakeme incelet')}</button>
        </div>;
    }
    return <div className="pw-referee">
        <h4>{tr('Hakem:')}{' '}{record.name}</h4>
        {record.findings.length ? <ul>{record.findings.map((finding, i) => <li key={i} data-level={finding.level}>
            <button className="pw-finding" title={tr('Satıra git')} onClick={() => referee.open(finding)}>
                <b>{finding.file.split('/').pop()}:{finding.line}</b>
                <span>{finding.note}</span>
            </button>
            <button className="pw-finding-send" title={tr('Ajana gönder')} aria-label={tr('Bulguyu ajana gönder')} onClick={() => referee.send(finding)}>
                <span className="codicon codicon-sparkle" aria-hidden="true" />
            </button>
        </li>)}</ul> : <p className="pw-note">{tr('Sorun bulunmadı. Bu, kodun hatasız olduğu anlamına gelmez.')}</p>}
        <div className="pw-zone-actions">
            {record.findings.length > 0 && <button className="theia-button" onClick={() => referee.sendAll(task)}>{tr('Hepsini ajana gönder')}</button>}
            <button className="theia-button secondary" onClick={() => referee.inspect(task, review)} disabled={!!referee.running}>{tr('Yeniden incelet')}</button>
            <button className="theia-button secondary" onClick={() => referee.clear(task)}>{tr('Temizle')}</button>
        </div>
    </div>;
}
