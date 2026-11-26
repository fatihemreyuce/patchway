export type Decision = 'keep' | 'undo';
export type TaskStatus = 'running' | 'review' | 'kept' | 'undone';
export type TestResult = 'pass' | 'fail';

export interface Step { verb: 'Okudu' | 'Düzenledi'; file: string }
export interface FileChange { name: string; added: number; removed: number }
export interface Task {
  id: number;
  title: string;
  time: string;
  status: TaskStatus;
  steps: Step[];
  files: FileChange[];
  note?: string;
  /** Taslakta bu görevin diff'i yoktur. */
  simulated?: boolean;
}
export interface Hunk { id: number; title: string; decision: Decision | null; fixesTest: boolean }

export interface TasksState {
  tasks: Task[];
  /** Ana görevin diff bölümleri. */
  hunks: Hunk[];
  testAfter: TestResult | null;
  openTaskId: number | null;
}

export type TasksAction =
  | { type: 'open'; taskId: number | null }
  | { type: 'decide'; hunkId: number; decision: Decision }
  | { type: 'runTests' }
  | { type: 'setStatus'; taskId: number; status: 'kept' | 'undone' }
  | { type: 'revertFrom'; taskId: number }
  | { type: 'start'; title: string; time: string }
  | { type: 'step'; taskId: number; step: Step }
  | { type: 'finish'; taskId: number; file: FileChange };

export const MAIN_TASK_ID = 3;

function mainStatus(hunks: Hunk[]): TaskStatus {
  if (hunks.some(h => h.decision === null)) return 'review';
  return hunks.some(h => h.decision === 'keep') ? 'kept' : 'undone';
}

function updateTask(state: TasksState, taskId: number, change: (task: Task) => Task): TasksState {
  return { ...state, tasks: state.tasks.map(t => (t.id === taskId ? change(t) : t)) };
}

export function tasksReducer(state: TasksState, action: TasksAction): TasksState {
  switch (action.type) {
    case 'open':
      return { ...state, openTaskId: action.taskId };
    case 'decide': {
      const hunks = state.hunks.map(h => (h.id === action.hunkId ? { ...h, decision: action.decision } : h));
      const next = updateTask(state, MAIN_TASK_ID, t => ({ ...t, status: mainStatus(hunks) }));
      return { ...next, hunks, testAfter: null, openTaskId: MAIN_TASK_ID };
    }
    case 'runTests': {
      const missingFix = state.hunks.some(h => h.fixesTest && h.decision === 'undo');
      return { ...state, testAfter: missingFix ? 'fail' : 'pass', openTaskId: MAIN_TASK_ID };
    }
    case 'setStatus':
      return updateTask(state, action.taskId, t => ({ ...t, status: action.status }));
    case 'revertFrom': {
      const tasks = state.tasks.map(t => (t.id >= action.taskId ? { ...t, status: 'undone' as const } : t));
      if (action.taskId > MAIN_TASK_ID) return { ...state, tasks };
      const hunks = state.hunks.map(h => ({ ...h, decision: 'undo' as const }));
      return { ...state, tasks, hunks, testAfter: null };
    }
    case 'start': {
      const title = action.title.trim();
      if (!title || state.tasks.some(t => t.status === 'running')) return state;
      const id = Math.max(0, ...state.tasks.map(t => t.id)) + 1;
      const task: Task = { id, title, time: action.time, status: 'running', steps: [], files: [], simulated: true };
      return { ...state, tasks: [task, ...state.tasks], openTaskId: id };
    }
    case 'step':
      return updateTask(state, action.taskId, t =>
        t.status === 'running' ? { ...t, steps: [...t.steps, action.step] } : t);
    case 'finish':
      return updateTask(state, action.taskId, t =>
        t.status === 'running' ? { ...t, status: 'review', files: [action.file] } : t);
  }
}
