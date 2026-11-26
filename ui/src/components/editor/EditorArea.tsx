import { Check, ChevronRight, Undo2 } from 'lucide-react';
import { Tabs, ToggleGroup } from 'radix-ui';
import { useApp } from '../../state/app';
import type { Decision } from '../../state/tasks';
import { FileIcon } from '../explorer/FileIcon';
import { Code } from './Code';

interface Line { old?: number; new?: number; kind?: 'add' | 'del'; text: string; marks?: string[] }

const same = (n: number, text: string): Line => ({ old: n, new: n, text });
const HUNKS: Record<number, Line[]> = {
  1: [
    same(3, 'export function total(items: Item[], tax = 0.2) {'),
    { old: 4, kind: 'del', text: '  const sum = items.reduce((s, i) => s + i.price, 0);' },
    { new: 4, kind: 'add', text: '  const sum = items.reduce((s, i) => s + i.price * i.qty, 0);', marks: [' * i.qty'] },
    same(5, '  return round(sum * (1 + tax));'),
    same(6, '}'),
  ],
  2: [
    { old: 8, kind: 'del', text: 'const round = (n: number) => Math.round(n);' },
    { new: 8, kind: 'add', text: 'const round = (n: number) => Math.round(n * 100) / 100;', marks: [' * 100', ' / 100'] },
  ],
};
const TEST_FILE = [
  "import { total } from './cart';",
  '',
  "test('adet toplama katılır', () => {",
  '  expect(total([{ price: 10, qty: 3 }])).toBe(36);',
  '});',
];

function Row({ line }: { line: Line }) {
  return (
    <div className="line" data-kind={line.kind}>
      <span className="no">{line.old}</span>
      <span className="no">{line.new}</span>
      <span className="sign">{line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ''}</span>
      <Code text={line.text} marks={line.marks} />
    </div>
  );
}

function Hunk({ id }: { id: number }) {
  const { tasks, dispatch } = useApp();
  const hunk = tasks.hunks.find(h => h.id === id)!;
  return (
    <section className="hunk" data-decision={hunk.decision ?? 'pending'}>
      <div className="hunk-bar">
        <strong>Bölüm {hunk.id}</strong>{hunk.title}
        <ToggleGroup.Root type="single" className="segment" value={hunk.decision ?? ''} aria-label={`Bölüm ${hunk.id} kararı`}
          onValueChange={value => value && dispatch({ type: 'decide', hunkId: id, decision: value as Decision })}>
          <ToggleGroup.Item value="keep" data-choice="keep"><Check size={13} />Tut</ToggleGroup.Item>
          <ToggleGroup.Item value="undo" data-choice="undo"><Undo2 size={13} />Geri al</ToggleGroup.Item>
        </ToggleGroup.Root>
      </div>
      {HUNKS[id].map((line, i) => <Row key={i} line={line} />)}
    </section>
  );
}

function Crumbs({ file }: { file: string }) {
  return <div className="crumbs">src<ChevronRight size={12} />lib<ChevronRight size={12} />{file}</div>;
}

export function EditorArea() {
  return (
    <Tabs.Root defaultValue="diff" className="editor">
      <Tabs.List className="editor-tabs" aria-label="Açık dosyalar">
        <Tabs.Trigger value="diff"><FileIcon name="cart.ts" />cart.ts (değişiklikler)</Tabs.Trigger>
        <Tabs.Trigger value="test"><FileIcon name="cart.test.ts" />cart.test.ts</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="diff" className="editor-page">
        <Crumbs file="cart.ts" />
        <div className="code">
          <Row line={same(1, "import type { Item } from '../types';")} />
          <Row line={same(2, '')} />
          <Hunk id={1} />
          <Row line={same(7, '')} />
          <Hunk id={2} />
        </div>
      </Tabs.Content>
      <Tabs.Content value="test" className="editor-page">
        <Crumbs file="cart.test.ts" />
        <div className="code">{TEST_FILE.map((text, i) => <Row key={i} line={same(i + 1, text)} />)}</div>
      </Tabs.Content>
    </Tabs.Root>
  );
}
