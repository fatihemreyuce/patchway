import * as React from '@theia/core/shared/react';
import { Task } from '../common/events.js';
import { formatTokens, Usage, usageSummary } from '../common/usage.js';
import { locale, tr } from '../common/i18n.js';

const PARTS: [keyof Usage, string][] = [['input', tr('Girdi')], ['output', tr('Çıktı')], ['cache', tr('Önbellekten okunan')]];

/** Karne ekranının kullanım sekmesi. */
export function UsagePanel({ tasks }: { tasks: Task[] }): React.ReactElement {
    const [open, setOpen] = React.useState<string>();
    const summary = usageSummary(tasks, new Date());
    const number = (count: number) => formatTokens(count, locale());
    if (!summary.rows.length) {
        return <p className="pw-note">{tr('Henüz token sayısı yok. Claude Code bağlantısıyla bitirilen görevlerde burada görünür; diğer ajanların kullanımı okunamaz.')}</p>;
    }
    const tiles: [string, number, string][] = [
        [tr('Bugün'), summary.today.total, tr('token · {0} görev', summary.today.tasks)],
        [tr('Son 7 gün'), summary.week.total, tr('token · {0} görev', summary.week.tasks)],
        [tr('Görev başına ortanca'), summary.median, 'token'],
    ];
    return <div className="pw-usage">
        <div className="pw-usage-tiles">{tiles.map(([title, value, note]) => <div key={title}>
            <small>{title}</small><b>{number(value)}</b><small>{note}</small>
        </div>)}</div>
        <p className="pw-usage-legend">{PARTS.map(([id, name]) => <span key={id}><i data-part={id} aria-hidden="true" />{name}</span>)}</p>
        <ul>{summary.rows.map(({ task, usage, total }) => <li key={task.id}>
            <button aria-expanded={open === task.id} onClick={() => setOpen(open === task.id ? undefined : task.id)}>
                <span title={task.title}>{task.title}</span>
                <span className="pw-usage-bar" style={{ width: `${total / summary.largest * 100}%` }} aria-hidden="true">
                    {PARTS.map(([id]) => usage[id] > 0 && <i key={id} data-part={id} style={{ flexGrow: usage[id] }} />)}
                </span>
                <span>{number(total)}</span>
            </button>
            {open === task.id && <p>
                {PARTS.map(([id, name]) => <span key={id}>{name} <b>{usage[id].toLocaleString(locale())}</b></span>)}
                <span>{new Date(task.startedAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</span>
            </p>}
        </li>)}</ul>
        <small className="pw-usage-note">{tr('Sayılar Claude Code’un oturum kaydından okunur; para karşılığı gösterilmez.')}</small>
    </div>;
}
