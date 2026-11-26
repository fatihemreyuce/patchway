import { Check, Eye, History, Pencil, Play, Undo2 } from 'lucide-react';
import { Collapsible } from 'radix-ui';
import { useApp } from '../../state/app';
import { MAIN_TASK_ID, type Task, type TaskStatus } from '../../state/tasks';
import { TestStrip } from './TestStrip';

const LABEL: Record<TaskStatus, string> = {
  running: 'Çalışıyor', review: 'İnceleme bekliyor', kept: 'Tutuldu', undone: 'Geri alındı',
};
const DECISION = { keep: 'Tutulacak', undo: 'Geri alınacak', pending: 'Karar bekliyor' };

function Details({ task }: { task: Task }) {
  const { tasks, dispatch, runTests } = useApp();
  const main = task.id === MAIN_TASK_ID;
  const hasNewer = tasks.tasks.some(t => t.id > task.id && t.status !== 'undone');
  return (
    <div className="task-body">
      <ul className="steps">
        {task.steps.map((step, i) => (
          <li key={i}>
            {step.verb === 'Okudu' ? <Eye size={13} /> : <Pencil size={13} />}
            {step.verb}<code>{step.file}</code>
          </li>
        ))}
      </ul>
      {task.files.map(file => (
        <div className="change" key={file.name}>
          {file.name}
          <span><span className="plus">+{file.added}</span> <span className="minus">−{file.removed}</span></span>
        </div>
      ))}
      {main ? (
        <>
          <ul className="hunk-list">
            {tasks.hunks.map(h => (
              <li key={h.id}>Bölüm {h.id}<span data-decision={h.decision ?? 'pending'}>{DECISION[h.decision ?? 'pending']}</span></li>
            ))}
          </ul>
          <TestStrip label="Önce" result="fail" />
          <TestStrip label="Sonra" result={tasks.testAfter} />
        </>
      ) : task.note && <p className="note">{task.note}</p>}
      {task.simulated && <p className="note">Örnek görev: diff'i gösterilmiyor.</p>}
      <div className="task-actions">
        {main && task.status !== 'undone' && (
          <button type="button" className="button primary" onClick={runTests}><Play size={14} />Testi tekrar çalıştır</button>
        )}
        {!main && task.status === 'review' && (
          <div className="pair">
            <button type="button" className="button primary"
              onClick={() => dispatch({ type: 'setStatus', taskId: task.id, status: 'kept' })}><Check size={14} />Tut</button>
            <button type="button" className="button quiet"
              onClick={() => dispatch({ type: 'setStatus', taskId: task.id, status: 'undone' })}><Undo2 size={14} />Geri al</button>
          </div>
        )}
        {(task.status === 'review' || task.status === 'kept') && (
          <button type="button" className="button quiet" onClick={() => dispatch({ type: 'revertFrom', taskId: task.id })}>
            <History size={14} />Bu görevden öncesine dön
          </button>
        )}
        {task.status !== 'undone' && task.status !== 'running' && hasNewer && <p className="note">Sonraki görevler de geri alınır.</p>}
      </div>
    </div>
  );
}

export function TaskItem({ task }: { task: Task }) {
  const { tasks, dispatch } = useApp();
  const open = tasks.openTaskId === task.id;
  return (
    <Collapsible.Root asChild open={open} onOpenChange={next => dispatch({ type: 'open', taskId: next ? task.id : null })}>
      <li className="task" data-status={task.status}>
        <i className="node" aria-hidden="true" />
        <Collapsible.Trigger className="task-summary">
          <b>{task.title}</b>
          <span><em>{LABEL[task.status]}</em><time>{task.time}</time></span>
        </Collapsible.Trigger>
        <Collapsible.Content><Details task={task} /></Collapsible.Content>
      </li>
    </Collapsible.Root>
  );
}
