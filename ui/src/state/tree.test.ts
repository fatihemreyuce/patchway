import { describe, expect, it } from 'vitest';
import { createNode, deleteNode, findPath, relativePath, renameNode, visibleRows, type TreeNode } from './tree';

const root: TreeNode = {
  id: 'root', name: 'proje', children: [
    { id: 'lib', name: 'lib', children: [{ id: 'cart', name: 'cart.ts' }] },
    { id: 'pkg', name: 'package.json' },
  ],
};
const names = (tree: TreeNode, id: string) => findPath(tree, id)!.at(-1)!.children!.map(c => c.name);

describe('öğe oluşturma', () => {
  it('TypeScript dosyasına uzantı ekler, klasörleri öne dizer', () => {
    const result = createNode(root, 'lib', 'tax', 'ts', 'n1');
    if ('error' in result) throw new Error(result.error);
    expect(names(result.root, 'lib')).toEqual(['cart.ts', 'tax.ts']);
    const folder = createNode(result.root, 'lib', 'utils', 'folder', 'n2');
    if ('error' in folder) throw new Error(folder.error);
    expect(names(folder.root, 'lib')[0]).toBe('utils');
  });

  it('kaynak ağacı değiştirmez', () => {
    createNode(root, 'lib', 'tax', 'ts', 'n1');
    expect(names(root, 'lib')).toEqual(['cart.ts']);
  });

  it.each(['', '  ', 'a/b', 'a:b', 'con', 'NUL.txt', 'isim.', '..'])('Windows için geçersiz adı reddeder: "%s"', name => {
    expect(createNode(root, 'lib', name, 'file', 'n1')).toHaveProperty('error');
  });

  it('aynı klasörde büyük/küçük harf farkıyla yinelenen adı reddeder', () => {
    expect(createNode(root, 'lib', 'Cart.TS', 'file', 'n1')).toHaveProperty('error');
  });
});

describe('yeniden adlandırma ve silme', () => {
  it('öğe kendi adının harf biçimini değiştirebilir', () => {
    const result = renameNode(root, 'cart', 'Cart.ts');
    if ('error' in result) throw new Error(result.error);
    expect(names(result.root, 'lib')).toEqual(['Cart.ts']);
  });

  it('kardeşin adını alamaz', () => {
    expect(renameNode(root, 'pkg', 'lib')).toHaveProperty('error');
  });

  it('öğeyi siler, proje kökünü silmez', () => {
    expect(findPath(deleteNode(root, 'cart'), 'cart')).toBeNull();
    expect(deleteNode(root, 'root')).toBe(root);
  });
});

describe('görünüm', () => {
  it('yalnızca açık klasörlerin içini listeler', () => {
    expect(visibleRows(root, new Set(['root'])).map(r => r.node.id)).toEqual(['root', 'lib', 'pkg']);
    expect(visibleRows(root, new Set(['root', 'lib'])).map(r => [r.node.id, r.depth]))
      .toEqual([['root', 0], ['lib', 1], ['cart', 2], ['pkg', 1]]);
  });

  it('köke göre yolu verir', () => {
    expect(relativePath(root, 'cart')).toBe('lib/cart.ts');
    expect(relativePath(root, 'root')).toBe('.');
  });
});
