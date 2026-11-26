import { ChevronDown, ChevronRight, ChevronsDownUp, LocateFixed, Pencil, Plus, SendHorizontal, Trash2, type LucideIcon } from 'lucide-react';
import { ContextMenu } from 'radix-ui';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useApp } from '../../state/app';
import { CHANGED_FILE_ID, initiallyExpanded } from '../../state/sample';
import { relativePath, visibleRows, type TreeNode } from '../../state/tree';
import { Hint } from '../shell/Hint';
import { FileIcon } from './FileIcon';

const MARK = { pending: 'Karar bekliyor', kept: 'Tutuldu', new: 'Yeni' } as const;

function ToolButton({ label, Icon, onClick }: { label: string; Icon: LucideIcon; onClick: () => void }) {
  return (
    <Hint label={label}>
      <button type="button" aria-label={label} onClick={onClick}><Icon size={16} /></button>
    </Hint>
  );
}

export function ProjectPanel() {
  const app = useApp();
  const { tree, expanded, selectedId, tasks } = app;
  const list = useRef<HTMLDivElement>(null);
  const rows = visibleRows(tree, expanded);
  const main = tasks.hunks.every(h => h.decision === 'undo') ? null
    : tasks.hunks.every(h => h.decision) ? 'kept' : 'pending';

  // Seçim klavyeyle taşındığında odak da onu izlesin.
  useEffect(() => {
    if (list.current?.contains(document.activeElement)) {
      list.current.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    }
  }, [selectedId, tree]);

  const toggle = (node: TreeNode) => app.setExpanded(set => {
    const next = new Set(set);
    if (!next.delete(node.id)) next.add(node.id);
    return next;
  });

  const onKey = (event: KeyboardEvent, node: TreeNode, index: number) => {
    const move = (to: number) => rows[to] && app.setSelectedId(rows[to].node.id);
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'ArrowRight' && node.children && !expanded.has(node.id)) toggle(node);
    else if (event.key === 'ArrowLeft' && node.children && expanded.has(node.id)) toggle(node);
    else if (event.key === 'F2' || (event.shiftKey && event.key === 'F6')) app.setNodeDialog({ mode: 'rename', nodeId: node.id });
    else if (event.key === 'Delete') app.setNodeDialog({ mode: 'delete', nodeId: node.id });
    else return;
    event.preventDefault();
  };

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.altKey && event.key === 'Insert') {
        event.preventDefault();
        app.setNodeDialog({ mode: 'new', nodeId: selectedId });
      }
    };
    addEventListener('keydown', onKeyDown);
    return () => removeEventListener('keydown', onKeyDown);
  }, [selectedId, app.setNodeDialog]);

  return (
    <aside className="project" aria-label="Proje">
      <div className="project-head">
        <h2>Proje</h2>
        <ToolButton label="Yeni (Alt+Insert)" Icon={Plus} onClick={() => app.setNodeDialog({ mode: 'new', nodeId: selectedId })} />
        <ToolButton label="Açık dosyayı göster" Icon={LocateFixed} onClick={() => {
          app.setExpanded(set => new Set([...set, ...initiallyExpanded]));
          app.setSelectedId(CHANGED_FILE_ID);
        }} />
        <ToolButton label="Tümünü daralt" Icon={ChevronsDownUp} onClick={() => {
          app.setExpanded(new Set(['root']));
          app.setSelectedId('root');
        }} />
      </div>
      <div className="tree" role="tree" aria-label="Dosya ağacı" ref={list}>
        {rows.map(({ node, depth }, index) => {
          const open = expanded.has(node.id);
          const mark = node.id === CHANGED_FILE_ID ? main : node.added ? 'new' : null;
          const Chevron = open ? ChevronDown : ChevronRight;
          return (
            <ContextMenu.Root key={node.id}>
              <ContextMenu.Trigger asChild>
                <button type="button" role="treeitem" className="tree-row"
                  data-mark={mark ?? undefined} data-test={node.name.includes('.test.') || undefined}
                  aria-level={depth + 1} aria-expanded={node.children ? open : undefined}
                  aria-selected={node.id === selectedId} tabIndex={node.id === selectedId ? 0 : -1}
                  onClick={() => { app.setSelectedId(node.id); if (node.children) toggle(node); }}
                  onContextMenu={() => app.setSelectedId(node.id)}
                  onKeyDown={event => onKey(event, node, index)}>
                  {Array.from({ length: depth }, (_, i) => <span key={i} className="guide" />)}
                  <span className="chevron">{node.children && <Chevron size={13} />}</span>
                  <FileIcon name={node.name} folder={!!node.children} open={open} />
                  <span>{node.name}</span>
                  {node.id === 'root' && <small>C:\projeler\sepet</small>}
                  {mark && <i className="mark" title={MARK[mark]} aria-label={MARK[mark]} />}
                </button>
              </ContextMenu.Trigger>
              <ContextMenu.Portal>
                <ContextMenu.Content className="menu-pop" onCloseAutoFocus={e => e.preventDefault()}>
                  <ContextMenu.Item className="menu-item" onSelect={() => app.setNodeDialog({ mode: 'new', nodeId: node.id })}>
                    <Plus size={14} />Yeni…<kbd>Alt+Insert</kbd>
                  </ContextMenu.Item>
                  {node.id !== 'root' && (
                    <>
                      <ContextMenu.Item className="menu-item" onSelect={() => app.setNodeDialog({ mode: 'rename', nodeId: node.id })}>
                        <Pencil size={14} />Yeniden adlandır<kbd>Shift+F6</kbd>
                      </ContextMenu.Item>
                      <ContextMenu.Item className="menu-item" onSelect={() => app.setNodeDialog({ mode: 'delete', nodeId: node.id })}>
                        <Trash2 size={14} />Sil<kbd>Delete</kbd>
                      </ContextMenu.Item>
                    </>
                  )}
                  <ContextMenu.Separator className="menu-line" />
                  <ContextMenu.Item className="menu-item" onSelect={() => app.showAgent(`@${relativePath(tree, node.id)} `)}>
                    <SendHorizontal size={14} />Ajana gönder
                  </ContextMenu.Item>
                </ContextMenu.Content>
              </ContextMenu.Portal>
            </ContextMenu.Root>
          );
        })}
      </div>
    </aside>
  );
}
