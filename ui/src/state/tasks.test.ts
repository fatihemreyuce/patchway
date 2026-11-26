import { describe, expect, it } from 'vitest';
import { initialTasks } from './sample';
import { MAIN_TASK_ID, tasksReducer, type TasksAction, type TasksState } from './tasks';

const apply = (...actions: TasksAction[]): TasksState => actions.reduce(tasksReducer, initialTasks);
const status = (state: TasksState, id: number) => state.tasks.find(t => t.id === id)!.status;

describe('bölüm kararları', () => {
  it('bütün bölümler karara bağlanmadan görev incelemede kalır', () => {
    const state = apply({ type: 'decide', hunkId: 1, decision: 'keep' });
    expect(status(state, MAIN_TASK_ID)).toBe('review');
  });

  it('en az bir bölüm tutulursa görev tutulmuş sayılır', () => {
    const state = apply(
      { type: 'decide', hunkId: 1, decision: 'keep' },
      { type: 'decide', hunkId: 2, decision: 'undo' },
    );
    expect(status(state, MAIN_TASK_ID)).toBe('kept');
  });

  it('bütün bölümler geri alınırsa görev geri alınmış sayılır', () => {
    const state = apply(
      { type: 'decide', hunkId: 1, decision: 'undo' },
      { type: 'decide', hunkId: 2, decision: 'undo' },
    );
    expect(status(state, MAIN_TASK_ID)).toBe('undone');
  });

  it('karar değişince eski test sonucu silinir', () => {
    const state = apply({ type: 'runTests' }, { type: 'decide', hunkId: 2, decision: 'keep' });
    expect(state.testAfter).toBeNull();
  });
});

describe('test tekrarı', () => {
  it('başlangıçta çalıştırılmamıştır', () => {
    expect(initialTasks.testAfter).toBeNull();
  });

  it('düzeltmeyi taşıyan bölüm duruyorsa geçer', () => {
    expect(apply({ type: 'runTests' }).testAfter).toBe('pass');
  });

  it('düzeltmeyi taşıyan bölüm geri alınmışsa başarısız olur', () => {
    const state = apply({ type: 'decide', hunkId: 1, decision: 'undo' }, { type: 'runTests' });
    expect(state.testAfter).toBe('fail');
  });
});

describe('görevden öncesine dönme', () => {
  it('seçilen görevi ve sonrakileri geri alır, öncekilere dokunmaz', () => {
    const state = apply({ type: 'revertFrom', taskId: 2 });
    expect(status(state, MAIN_TASK_ID)).toBe('undone');
    expect(status(state, 2)).toBe('undone');
    expect(state.hunks.every(h => h.decision === 'undo')).toBe(true);
    expect(status(state, 1)).toBe(status(initialTasks, 1));
  });
});

describe('yeni görev', () => {
  const start: TasksAction = { type: 'start', title: '  boş sepet uyarısı ekle ', time: '20:00' };

  it('en üste çalışıyor olarak eklenir ve açılır', () => {
    const state = apply(start);
    expect(state.tasks[0]).toMatchObject({ title: 'boş sepet uyarısı ekle', status: 'running' });
    expect(state.openTaskId).toBe(state.tasks[0].id);
  });

  it('boş başlıkla eklenmez', () => {
    expect(apply({ type: 'start', title: '   ', time: '20:00' })).toBe(initialTasks);
  });

  it('bir görev çalışırken ikincisi eklenmez', () => {
    expect(apply(start, start).tasks).toHaveLength(initialTasks.tasks.length + 1);
  });

  it('bitince incelemeye düşer ve değişen dosyayı taşır', () => {
    const id = apply(start).tasks[0].id;
    const state = apply(start, { type: 'finish', taskId: id, file: { name: 'format.ts', added: 1, removed: 1 } });
    expect(state.tasks[0]).toMatchObject({ status: 'review', files: [{ name: 'format.ts' }] });
  });

  it('geri alınmış görev geç gelen bitiş olayıyla canlanmaz', () => {
    const id = apply(start).tasks[0].id;
    const state = apply(
      start,
      { type: 'revertFrom', taskId: id },
      { type: 'finish', taskId: id, file: { name: 'format.ts', added: 1, removed: 1 } },
    );
    expect(status(state, id)).toBe('undone');
  });
});
