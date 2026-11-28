import * as React from '@theia/core/shared/react';
import { Category, Item, Summary } from '../common/summary.js';
import { TestStatus } from '../common/test-runs.js';
import { tr } from '../common/i18n.js';

const GROUPS: [Category, string][] = [['code', tr('Kod')], ['test', tr('Test')], ['config', tr('Ayar')]];
const TEST: Record<TestStatus, [string, string, string]> = {
    passed: [tr('Test geçti'), 'ok', 'pass'], failed: [tr('Test kaldı'), 'high', 'error'], cancelled: [tr('Test iptal'), 'mid', 'circle-slash'],
    'not-run': [tr('Test çalışmadı'), 'mid', 'warning'], unknown: [tr('Test belirsiz'), 'mid', 'question'],
};
/** Listede en fazla bu kadar riskli dosya öne çıkarılır. */
const TOP = 4;

export interface SummaryProps {
    summary: Summary;
    before?: TestStatus;
    after?: TestStatus;
    seen: (path: string) => boolean;
    open: (item: Item) => void;
    /** Öne çıkmayan dosyalar da listede. */
    expanded: boolean;
    expand: () => void;
}

function Meter({ added, removed }: Item): React.ReactElement {
    const green = Math.round(added / (added + removed || 1) * 5);
    return <span className="pw-meter" aria-hidden="true">{[0, 1, 2, 3, 4].map(i =>
        <i key={i} data-side={added + removed === 0 ? undefined : i < green ? 'added' : 'removed'} />)}</span>;
}

/** Görev kartının başındaki özet: ne kadarına bakıldığı, önce bakılacaklar ve sıradaki dosya. */
export function TaskSummary({ summary, before, after, seen, open, expanded, expand }: SummaryProps): React.ReactElement {
    const { items } = summary;
    const total = summary.added + summary.removed;
    const looked = items.filter(item => seen(item.path)).length;
    const risky = items.filter(item => item.level !== 'low').slice(0, TOP);
    const front = risky.length ? risky : items.slice(0, 2);
    const rest = items.filter(item => !front.includes(item));
    const next = items.find(item => !seen(item.path));
    const left = risky.filter(item => !seen(item.path)).length;
    const headline = left ? tr('Önce {0} dosyaya dikkat', left) : !next ? tr('Hepsine baktın') : risky.length ? tr('Riskli dosyalar tamam') : tr('Buradan başla');
    const row = (item: Item) => <li key={item.path}>
        <button data-level={item.level} data-seen={seen(item.path) || undefined} data-next={item === next || undefined}
            title={tr('{0}: farkı göster', item.path)} onClick={() => open(item)}>
            <i className={`codicon codicon-${seen(item.path) ? 'check' : item.icon}`} aria-hidden="true" />
            <b>{item.path.split('/').pop()}</b>
            <span className="pw-stat"><b>+{item.added}</b><s>−{item.removed}</s></span>
            <small>{item.reason}</small>
            <Meter {...item} />
        </button>
    </li>;
    return <section className="pw-sum" aria-label={tr('Görev özeti')}>
        <div className="pw-sum-hero">
            <div className="pw-ring" role="progressbar" aria-label={tr('Bakılan dosyalar')} aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={looked}
                style={{ background: `conic-gradient(#12bfae ${looked / (items.length || 1) * 100}%, var(--pw-line) 0)` }}>
                <span>{looked}/{items.length}<small>{tr('bakıldı')}</small></span>
            </div>
            <div>
                <h5>{headline}</h5>
                <p>
                    <span className="pw-chip" data-tone={after ? TEST[after][1] : 'none'}
                        title={before ? tr('Görevden önce: {0}', TEST[before][0]) : tr('Görevden önce test çalıştırılmadı')}>
                        <i className={`codicon codicon-${after ? TEST[after][2] : 'beaker'}`} aria-hidden="true" />{after ? TEST[after][0] : tr('Test yok')}
                    </span>
                    <span className="pw-stat"><b>+{summary.added}</b><s>−{summary.removed}</s></span>
                </p>
            </div>
        </div>
        <ul>{front.map(row)}</ul>
        {rest.length > 0 && <button className="pw-sum-rest" aria-expanded={expanded} onClick={expand}>
            <i className={`codicon codicon-chevron-${expanded ? 'down' : 'right'}`} aria-hidden="true" />
            {rest.some(item => item.level !== 'low') ? tr('{0} dosya daha', rest.length) : tr('{0} dosyada öne çıkan bir risk yok', rest.length)}
        </button>}
        {expanded && rest.length > 0 && <ul>{rest.map(row)}</ul>}
        {summary.untested && <p className="pw-sum-warn"><i className="codicon codicon-info" aria-hidden="true" />{tr('Kod değişti ama hiçbir test dosyası değişmedi.')}</p>}
        {total > 0 && <div className="pw-sum-mix">
            <div aria-hidden="true">{GROUPS.filter(([key]) => summary.groups[key]).map(([key]) => <i key={key} data-group={key} style={{ flexGrow: summary.groups[key] }} />)}</div>
            <p>{GROUPS.filter(([key]) => summary.groups[key]).map(([key, label]) =>
                <span key={key} data-group={key}>{label} %{Math.max(1, Math.round(summary.groups[key] / total * 100))}</span>)}</p>
        </div>}
        <button className="pw-sum-next" disabled={!next} onClick={() => next && open(next)}>
            <span>{next ? `${looked ? tr('Sıradaki') : tr('İncelemeye başla')}: ${next.path.split('/').pop()}` : tr('İnceleme tamam')}</span>
            <i className={`codicon codicon-${next ? 'arrow-right' : 'check'}`} aria-hidden="true" />
        </button>
    </section>;
}
