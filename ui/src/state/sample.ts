// Arayüz denemesi için örnek veri. Gerçek dosya, ajan veya test yoktur.
import { MAIN_TASK_ID, type TasksState } from './tasks';
import type { TreeNode } from './tree';

export const initialTasks: TasksState = {
  openTaskId: MAIN_TASK_ID,
  testAfter: null,
  hunks: [
    { id: 1, title: 'adet hesaba katılıyor', decision: 'keep', fixesTest: true },
    { id: 2, title: 'kuruş yuvarlaması', decision: null, fixesTest: false },
  ],
  tasks: [
    {
      id: MAIN_TASK_ID, title: 'cart testi kırılıyor, düzelt', time: '19:42', status: 'review',
      steps: [{ verb: 'Okudu', file: 'cart.test.ts' }, { verb: 'Düzenledi', file: 'cart.ts' }],
      files: [{ name: 'cart.ts', added: 2, removed: 2 }],
    },
    {
      id: 2, title: 'sepet satırına adet düğmeleri ekle', time: '19:18', status: 'kept',
      steps: [{ verb: 'Düzenledi', file: 'CartRow.tsx' }],
      files: [{ name: 'CartRow.tsx', added: 24, removed: 3 }], note: 'Test: 7 geçti, 1 başarısız',
    },
    {
      id: 1, title: 'fiyatları TL olarak biçimlendir', time: '18:55', status: 'undone',
      steps: [{ verb: 'Düzenledi', file: 'format.ts' }],
      files: [{ name: 'format.ts', added: 6, removed: 2 }],
    },
  ],
};

export const TEST_NAMES = [
  'boş sepet sıfır döner', 'tek ürün toplanır', 'adet toplama katılır', 'vergi eklenir',
  'ürün silinir', 'adet artırılır', 'adet azaltılır', 'fiyat biçimlenir',
];
export const FAILING_TEST = 2;

export const CHANGED_FILE_ID = 'src/lib/cart.ts';

const file = (id: string): TreeNode => ({ id, name: id.split('/').at(-1)! });
const folder = (id: string, children: TreeNode[]): TreeNode => ({ ...file(id), children });

export const initialTree: TreeNode = {
  id: 'root', name: 'sepet-uygulamasi', children: [
    folder('src', [
      folder('src/components', [file('src/components/Cart.tsx'), file('src/components/CartRow.tsx')]),
      folder('src/lib', [file(CHANGED_FILE_ID), file('src/lib/cart.test.ts'), file('src/lib/format.ts')]),
      file('src/App.tsx'),
      file('src/main.tsx'),
    ]),
    folder('public', [file('public/favicon.svg')]),
    file('package.json'),
    file('tsconfig.json'),
    file('vite.config.ts'),
  ],
};
export const initiallyExpanded = ['root', 'src', 'src/components', 'src/lib'];
