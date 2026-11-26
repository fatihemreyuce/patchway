import { Dialog, RadioGroup } from 'radix-ui';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { useApp, type NodeDialogState } from '../../state/app';
import { createNode, deleteNode, findPath, renameNode, type NodeKind } from '../../state/tree';
import { FileIcon } from './FileIcon';

const KINDS: { kind: NodeKind; label: string; sample: string }[] = [
  { kind: 'file', label: 'Dosya', sample: 'a.txt' },
  { kind: 'ts', label: 'TypeScript dosyası', sample: 'a.ts' },
  { kind: 'react', label: 'React bileşeni', sample: 'a.tsx' },
  { kind: 'folder', label: 'Klasör', sample: '' },
];
const TITLE = { new: 'Yeni', rename: 'Yeniden adlandır', delete: 'Sil' };

function Form({ mode, nodeId }: NodeDialogState) {
  const app = useApp();
  const path = findPath(app.tree, nodeId) ?? [app.tree];
  const node = path.at(-1)!;
  const parent = mode === 'new' && node.children ? node : path.at(-2) ?? app.tree;
  const [name, setName] = useState(mode === 'rename' ? node.name : '');
  const [kind, setKind] = useState<NodeKind>('file');
  const [error, setError] = useState('');
  const close = () => app.setNodeDialog(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mode === 'delete') {
      app.setTree(deleteNode(app.tree, node.id));
      app.setSelectedId(parent.id);
      return close();
    }
    const result = mode === 'rename'
      ? renameNode(app.tree, node.id, name)
      : createNode(app.tree, parent.id, name, kind, crypto.randomUUID());
    if ('error' in result) return setError(result.error);
    app.setTree(result.root);
    app.setExpanded(set => new Set(set).add(parent.id));
    app.setSelectedId(result.id);
    close();
  };

  // Ad yazarken ok tuşlarıyla tür değiştirilir.
  const onKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step || mode !== 'new') return;
    event.preventDefault();
    const index = KINDS.findIndex(k => k.kind === kind);
    setKind(KINDS[(index + step + KINDS.length) % KINDS.length].kind);
  };

  return (
    <form onSubmit={submit}>
      <Dialog.Title className="dialog-title">{TITLE[mode]}</Dialog.Title>
      {mode === 'delete' ? (
        <>
          <p className="dialog-text">{node.name} geri dönüşüm kutusuna taşınsın mı?</p>
          <div className="dialog-actions">
            <button type="button" className="button quiet" onClick={close}>Vazgeç</button>
            <button type="submit" className="button primary">Sil</button>
          </div>
        </>
      ) : (
        <>
          <input className="field" value={name} placeholder="Ad" aria-label="Ad" autoFocus autoComplete="off"
            onChange={e => { setName(e.target.value); setError(''); }} onKeyDown={onKey} />
          {mode === 'new' && (
            <RadioGroup.Root className="kinds" value={kind} onValueChange={v => setKind(v as NodeKind)} aria-label="Tür">
              {KINDS.map(k => (
                <RadioGroup.Item key={k.kind} value={k.kind} className="kind">
                  <FileIcon name={k.sample} folder={k.kind === 'folder'} />{k.label}
                </RadioGroup.Item>
              ))}
            </RadioGroup.Root>
          )}
          {error && <p className="dialog-error" role="alert">{error}</p>}
          <button type="submit" hidden />
        </>
      )}
    </form>
  );
}

export function NodeDialog() {
  const { nodeDialog, setNodeDialog } = useApp();
  return (
    <Dialog.Root open={!!nodeDialog} onOpenChange={open => !open && setNodeDialog(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog small" aria-describedby={undefined}>
          {nodeDialog && <Form {...nodeDialog} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
