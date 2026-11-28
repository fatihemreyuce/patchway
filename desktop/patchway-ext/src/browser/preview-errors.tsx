import * as React from '@theia/core/shared/react';
import { Problem, problemKey } from '../common/preview-errors.js';
import { tr } from '../common/i18n.js';

const ICONS: Record<Problem['kind'], string> = { error: 'error', request: 'cloud', warning: 'warning' };

export interface ProblemDrawerProps {
    problems: Problem[];
    /** Kullanıcının varsayılandan farklı işaretledikleri; hata ve istek işaretli, uyarı işaretsiz başlar. */
    picked: Map<string, boolean>;
    pick: (problem: Problem, on: boolean) => void;
    send: (problems: Problem[]) => void;
    clear: () => void;
}

/** Önizlemenin altındaki hata listesi. */
export function ProblemDrawer({ problems, picked, pick, send, clear }: ProblemDrawerProps): React.ReactElement {
    const on = (problem: Problem) => picked.get(problemKey(problem)) ?? problem.kind !== 'warning';
    const chosen = problems.filter(on);
    const errors = problems.filter(problem => problem.kind !== 'warning').length;
    return <section className="pw-problems" aria-label={tr('Sayfa hataları')}>
        <header>
            {!problems.length && <span data-tone="ok"><span className="codicon codicon-pass" aria-hidden="true" />{tr('Sayfada hata yok')}</span>}
            {errors > 0 && <span data-tone="bad"><span className="codicon codicon-error" aria-hidden="true" />{tr('{0} hata', errors)}</span>}
            {problems.length > errors && <span data-tone="warn">{tr('{0} uyarı', problems.length - errors)}</span>}
            <i />
            {problems.length > 0 && <React.Fragment>
                <button type="button" onClick={clear}>{tr('Temizle')}</button>
                <button type="button" className="pw-problems-send" disabled={!chosen.length} onClick={() => send(chosen)}>
                    <span className="codicon codicon-sparkle" aria-hidden="true" />{tr('Hataları ajana gönder ({0})', chosen.length)}
                </button>
            </React.Fragment>}
        </header>
        {problems.length > 0 && <div className="pw-problems-list">{problems.map(problem =>
            <label key={problemKey(problem)}>
                <input type="checkbox" checked={on(problem)} onChange={event => pick(problem, event.target.checked)} />
                <span className={`codicon codicon-${ICONS[problem.kind]}`} data-kind={problem.kind} aria-hidden="true" />
                <span><code title={problem.text}>{problem.text}</code>
                    <small>{problem.where}{problem.count > 1 ? ` · ×${problem.count}` : ''}</small></span>
            </label>)}</div>}
    </section>;
}
