import { useApp } from '../../state/app';
import { TaskItem } from './TaskItem';

export function TasksPanel() {
  const { tasks } = useApp();
  const running = tasks.tasks.some(t => t.status === 'running');
  return (
    <aside className="tasks" aria-label="Görevler">
      <div className="tasks-head">
        <h2>Görevler</h2>
        <p aria-live="polite">{running ? 'Claude Code çalışıyor' : 'Claude Code görev bekliyor'}</p>
      </div>
      <ol>
        {tasks.tasks.map(task => <TaskItem key={task.id} task={task} />)}
      </ol>
    </aside>
  );
}
