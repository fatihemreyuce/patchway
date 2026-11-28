import * as React from '@theia/core/shared/react';
import { resultsFor, TestRun } from '../common/test-runs.js';
import { Task } from '../common/events.js';
import { TestService } from './test-service.js';
import { locale, tr } from '../common/i18n.js';

const STATUS = {
    passed: tr('Geçti'), failed: tr('Başarısız'), cancelled: tr('İptal edildi'), 'not-run': tr('Çalıştırılamadı'), unknown: tr('Belirsiz'),
};
const clock = (value: string) => new Date(value).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

/** Tek bir sonucun rozeti; tıklanınca çıktısı açılır. */
export function TestResult({ run, label }: { run: TestRun | undefined; label: string }): React.ReactElement {
    if (!run) {
        return <div className="pw-result" data-status="not-run"><span>{label}</span><b>{tr('Çalıştırılmadı')}</b></div>;
    }
    const counts = run.passed === undefined ? '' : (' ' + tr('· {0} geçti{1}', run.passed, run.failed ? tr(', {0} başarısız', run.failed) : ''));
    return <details className="pw-result" data-status={run.status}>
        <summary title={tr('{0} — {1}. Çıktıyı göster', run.command, clock(run.startedAt))}>
            <span>{label}</span><b>{STATUS[run.status]}</b><small>{counts}</small><time>{clock(run.startedAt)}</time>
        </summary>
        <pre>{run.output || tr('Çıktı yok.')}</pre>
    </details>;
}

export function RunButton({ tests, act }: { tests: TestService; act: (run: () => Promise<unknown>) => void }): React.ReactElement {
    return tests.running
        ? <button className="theia-button secondary" onClick={() => tests.cancel()}>{tr('İptal et')}</button>
        : <button className="theia-button" onClick={() => act(() => tests.run())}>{tr('Testi çalıştır')}</button>;
}

/** Görev kartındaki önce ve sonra karşılaştırması. */
export function TaskTests({ task, tests, revertedAt, act, onSend }: {
    task: Task; tests: TestService; revertedAt: string | undefined; act: (run: () => Promise<unknown>) => void;
    /** Başarısız sonucu ajana gönderir. */
    onSend: (run: TestRun) => void;
}): React.ReactElement | null {
    const latest = !task.next && task.endedAt !== undefined;
    if (!tests.command && !tests.runs.length) {
        return latest && tests.suggestion ? <div className="pw-tests">
            <p className="pw-note">{tr('Test bağlarsan bu görevin bir şeyi bozup bozmadığını görürsün.')}</p>
            <div><button className="theia-button secondary" onClick={() => act(() => tests.configure())}>{tr('Test bağla')}</button></div>
        </div> : null;
    }
    const { before, after } = resultsFor(task, tests.runs);
    const stale = after && revertedAt && Date.parse(revertedAt) > Date.parse(after.startedAt);
    const broken = latest && after?.status === 'failed' && !stale && !tests.running ? after : undefined;
    return <div className="pw-tests">
        <h4>{tr('Test')}</h4>
        <TestResult run={before} label={tr('Önce')} />
        <TestResult run={after} label={tr('Sonra')} />
        {before && after && before.command !== after.command && <p className="pw-note">{tr('İki sonuç farklı komutlarla alındı.')}</p>}
        {stale && <p className="pw-note">{tr('Bu sonuçtan sonra geri alma yapıldı; testi yeniden çalıştır.')}</p>}
        {broken && before?.status === 'passed' && <p className="pw-note pw-broke">{tr('Görevden önce geçiyordu, sonra başarısız oldu.')}</p>}
        {broken && <div><button className="theia-button" onClick={() => onSend(broken)}>{tr('Hatayı ajana gönder')}</button></div>}
        {latest && (!after || stale) && !tests.running && <div><RunButton tests={tests} act={act} /></div>}
    </div>;
}
