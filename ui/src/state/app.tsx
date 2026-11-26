import { createContext, useContext, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { initialTasks, initialTree, initiallyExpanded, CHANGED_FILE_ID } from './sample';
import { tasksReducer, type TasksAction } from './tasks';
import type { TreeNode } from './tree';

export type BottomTab = 'agent' | 'powershell' | 'tests';
export interface LogLine { id: number; kind: 'prompt' | 'output'; text: string }
export interface NodeDialogState { mode: 'new' | 'rename' | 'delete'; nodeId: string }

function useAppState() {
  const [tasks, dispatch] = useReducer(tasksReducer, initialTasks);
  const latest = useRef(tasks);
  latest.current = tasks;

  const [welcome, setWelcome] = useState(location.hash === '');
  const [palette, setPalette] = useState(false);
  const [tab, setTab] = useState<BottomTab>(location.hash === '#testler' ? 'tests' : 'agent');
  const [draft, setDraft] = useState('');
  const [log, setLog] = useState<LogLine[]>([]);
  const terminalInput = useRef<HTMLInputElement>(null);

  const [tree, setTree] = useState<TreeNode>(initialTree);
  const [expanded, setExpanded] = useState(() => new Set(initiallyExpanded));
  const [selectedId, setSelectedId] = useState(CHANGED_FILE_ID);
  const [nodeDialog, setNodeDialog] = useState<NodeDialogState | null>(null);

  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const showAgent = (text?: string) => {
    if (text !== undefined) setDraft(text);
    setTab('agent');
    setTimeout(() => terminalInput.current?.focus());
  };

  const print = (kind: LogLine['kind'], text: string) =>
    setLog(lines => [...lines, { id: lines.length, kind, text }]);

  /** Terminaldeki ajana görev verilmesini taklit eder. */
  const submitTask = (title: string): boolean => {
    const time = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const action: TasksAction = { type: 'start', title, time };
    const next = tasksReducer(latest.current, action);
    if (next === latest.current) return false;
    latest.current = next;
    const task = next.tasks[0];
    dispatch(action);
    print('prompt', task.title);

    const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(() => {
      if (latest.current.tasks.find(t => t.id === task.id)?.status === 'running') run();
    }, ms));
    later(1000, () => {
      dispatch({ type: 'step', taskId: task.id, step: { verb: 'Okudu', file: 'format.ts' } });
      print('output', 'src/lib/format.ts okundu');
    });
    later(2400, () => {
      dispatch({ type: 'step', taskId: task.id, step: { verb: 'Düzenledi', file: 'format.ts' } });
      print('output', 'src/lib/format.ts düzenlendi');
    });
    later(3600, () => {
      dispatch({ type: 'finish', taskId: task.id, file: { name: 'format.ts', added: 1, removed: 1 } });
      print('output', 'Bitti (örnek).');
      toast('Ajan bitirdi', {
        description: task.title,
        action: { label: 'İncele', onClick: () => dispatch({ type: 'open', taskId: task.id }) },
      });
    });
    return true;
  };

  const runTests = () => {
    const result = tasksReducer(latest.current, { type: 'runTests' }).testAfter;
    dispatch({ type: 'runTests' });
    const options = { description: 'Örnek sonuç', action: { label: 'Testleri gör', onClick: () => setTab('tests') } };
    if (result === 'pass') toast.success('8 test geçti', options);
    else toast.error('1 test hâlâ başarısız', options);
  };

  return {
    tasks, dispatch, submitTask, runTests,
    welcome, setWelcome, palette, setPalette,
    tab, setTab, showAgent, draft, setDraft, log, terminalInput,
    tree, setTree, expanded, setExpanded, selectedId, setSelectedId, nodeDialog, setNodeDialog,
  };
}

const AppContext = createContext<ReturnType<typeof useAppState> | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  return <AppContext value={useAppState()}>{children}</AppContext>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp, AppProvider içinde kullanılmalı');
  return value;
}
