import * as React from '@theia/core/shared/react';
import { resultsFor, TestRun } from '../common/test-runs.js';
import { Task } from '../common/events.js';
import { TestService } from './test-service.js';

const STATUS = {
    passed: 'Geçti', failed: 'Başarısız', cancelled: 'İptal edildi', 'not-run': 'Çalıştırılamadı', unknown: 'Belirsiz',
};
const clock = (value: string) => new Date(value).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

/** Tek bir sonucun rozeti; tıklanınca çıktısı açılır. */
export function TestResult({ run, label }: { run: TestRun | undefined; label: string }): React.ReactElement {
    if (!run) {
        return <div className="pw-result" data-status="not-run"><span>{label}</span><b>Çalıştırılmadı</b></div>;
    }
    const counts = run.passed === undefined ? '' : ` · ${run.passed} geçti${run.failed ? `, ${run.failed} başarısız` : ''}`;
    return <details className="pw-result" data-status={run.status}>
        <summary title={`${run.command} — ${clock(run.startedAt)}. Çıktıyı göster`}>
            <span>{label}</span><b>{STATUS[run.status]}</b><small>{counts}</small><time>{clock(run.startedAt)}</time>
        </summary>
        <pre>{run.output || 'Çıktı yok.'}</pre>
    </details>;
}

export function RunButton({ tests, act }: { tests: TestService; act: (run: () => Promise<unknown>) => void }): React.ReactElement {
    return tests.running
        ? <button className="theia-button secondary" onClick={() => tests.cancel()}>İptal et</button>
        : <button className="theia-button" onClick={() => act(() => tests.run())}>Testi çalıştır</button>;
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
            <p className="pw-note">Test bağlarsan bu görevin bir şeyi bozup bozmadığını görürsün.</p>
            <div><button className="theia-button secondary" onClick={() => act(() => tests.configure())}>Test bağla</button></div>
        </div> : null;
    }
    const { before, after } = resultsFor(task, tests.runs);
    const stale = after && revertedAt && Date.parse(revertedAt) > Date.parse(after.startedAt);
    const broken = latest && after?.status === 'failed' && !stale && !tests.running ? after : undefined;
    return <div className="pw-tests">
        <h4>Test</h4>
        <TestResult run={before} label="Önce" />
        <TestResult run={after} label="Sonra" />
        {before && after && before.command !== after.command && <p className="pw-note">İki sonuç farklı komutlarla alındı.</p>}
        {stale && <p className="pw-note">Bu sonuçtan sonra geri alma yapıldı; testi yeniden çalıştır.</p>}
        {broken && before?.status === 'passed' && <p className="pw-note pw-broke">Görevden önce geçiyordu, sonra başarısız oldu.</p>}
        {broken && <div><button className="theia-button" onClick={() => onSend(broken)}>Hatayı ajana gönder</button></div>}
        {latest && (!after || stale) && !tests.running && <div><RunButton tests={tests} act={act} /></div>}
    </div>;
}
