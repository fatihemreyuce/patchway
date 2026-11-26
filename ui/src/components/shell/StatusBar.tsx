import { CircleCheck, CircleDashed, GitBranch } from 'lucide-react';
import { useApp } from '../../state/app';

export function StatusBar() {
  const { tasks, dispatch } = useApp();
  const waiting = tasks.tasks.filter(t => t.status === 'review');
  return (
    <footer className="statusbar">
      <button type="button" className={waiting.length ? 'wait' : 'wait done'}
        onClick={() => waiting[0] && dispatch({ type: 'open', taskId: waiting[0].id })}>
        {waiting.length ? <CircleDashed size={13} /> : <CircleCheck size={13} />}
        {waiting.length ? `${waiting.length} görev karar bekliyor` : 'Karar bekleyen görev yok'}
      </button>
      <span><GitBranch size={13} />main</span>
      <span>1 değişen dosya</span>
      <span className="end">Satır 4, sütun 52</span>
      <span>UTF-8</span>
      <span>CRLF</span>
      <span>TypeScript</span>
    </footer>
  );
}
