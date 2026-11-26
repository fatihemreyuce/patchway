export interface TreeNode {
  id: string;
  name: string;
  /** Tanımlıysa öğe klasördür. */
  children?: TreeNode[];
  added?: boolean;
}
export type NodeKind = 'file' | 'ts' | 'react' | 'folder';
export type TreeResult = { root: TreeNode; id: string } | { error: string };

const EXTENSION: Record<NodeKind, string> = { file: '', ts: '.ts', react: '.tsx', folder: '' };
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function findPath(root: TreeNode, id: string): TreeNode[] | null {
  if (root.id === id) return [root];
  for (const child of root.children ?? []) {
    const found = findPath(child, id);
    if (found) return [root, ...found];
  }
  return null;
}

export function relativePath(root: TreeNode, id: string): string {
  return findPath(root, id)?.slice(1).map(n => n.name).join('/') || '.';
}

export function visibleRows(root: TreeNode, expanded: Set<string>, depth = 0): { node: TreeNode; depth: number }[] {
  const children = expanded.has(root.id) ? root.children ?? [] : [];
  return [{ node: root, depth }, ...children.flatMap(c => visibleRows(c, expanded, depth + 1))];
}

function nameError(name: string, siblings: TreeNode[], selfId?: string): string | null {
  if (!name) return 'Bir ad yaz.';
  if (/[\\/:*?"<>|]/.test(name)) return 'Adda \\ / : * ? " < > | kullanılamaz.';
  if (name.endsWith('.')) return 'Ad nokta ile bitemez.';
  if (RESERVED.test(name)) return 'Bu ad Windows tarafından ayrılmış.';
  const lower = name.toLowerCase();
  if (siblings.some(s => s.id !== selfId && s.name.toLowerCase() === lower)) return 'Bu klasörde aynı adda bir öğe var.';
  return null;
}

function replace(node: TreeNode, id: string, change: (n: TreeNode) => TreeNode): TreeNode {
  if (node.id === id) return change(node);
  return node.children ? { ...node, children: node.children.map(c => replace(c, id, change)) } : node;
}

const order = (a: TreeNode, b: TreeNode) => Number(!a.children) - Number(!b.children);

export function createNode(root: TreeNode, parentId: string, rawName: string, kind: NodeKind, id: string): TreeResult {
  const siblings = findPath(root, parentId)?.at(-1)?.children;
  if (!siblings) return { error: 'Hedef klasör bulunamadı.' };
  const typed = rawName.trim();
  const extension = EXTENSION[kind];
  const name = typed && !typed.toLowerCase().endsWith(extension) ? typed + extension : typed;
  const error = nameError(name, siblings);
  if (error) return { error };
  const node: TreeNode = { id, name, added: true, ...(kind === 'folder' ? { children: [] } : {}) };
  return { id, root: replace(root, parentId, p => ({ ...p, children: [...p.children!, node].sort(order) })) };
}

export function renameNode(root: TreeNode, id: string, rawName: string): TreeResult {
  const parent = findPath(root, id)?.at(-2);
  if (!parent) return { error: 'Proje kökü yeniden adlandırılamaz.' };
  const name = rawName.trim();
  const error = nameError(name, parent.children!, id);
  if (error) return { error };
  return { id, root: replace(root, id, n => ({ ...n, name })) };
}

export function deleteNode(root: TreeNode, id: string): TreeNode {
  const parent = findPath(root, id)?.at(-2);
  if (!parent) return root;
  return replace(root, parent.id, p => ({ ...p, children: p.children!.filter(c => c.id !== id) }));
}
