import type { LayoutNode, TabSession } from '../types';

export interface GroupState {
  id: string;
  tabs: TabSession[];
  activeTab: number;
  preview: { enabled: boolean; width: number };
}

export function newGroup(id: string): GroupState {
  return { id, tabs: [], activeTab: -1, preview: { enabled: false, width: 0.4 } };
}

export function allGroupIds(node: LayoutNode): string[] {
  if (node.type === 'leaf') return [node.groupId];
  return node.children.flatMap(allGroupIds);
}

export function containsGroup(node: LayoutNode, id: string): boolean {
  if (node.type === 'leaf') return node.groupId === id;
  return node.children.some((c) => containsGroup(c, id));
}

/** Split the leaf containing targetId into a row/column split with a new leaf. Returns the new node. */
export function splitLeaf(node: LayoutNode, targetId: string, dir: 'row' | 'column', newGroupId: string, before = false): LayoutNode {
  if (node.type === 'leaf') {
    if (node.groupId !== targetId) return node;
    const leaves = [node, { type: 'leaf', groupId: newGroupId } as LayoutNode];
    if (before) { leaves.reverse(); }
    return { type: 'split', dir, sizes: [0.5, 0.5], children: leaves };
  }
  return { ...node, children: node.children.map((c) => splitLeaf(c, targetId, dir, newGroupId, before)) };
}

/** Remove a leaf from the layout tree; returns null if tree becomes empty. */
export function removeLeaf(node: LayoutNode, groupId: string): LayoutNode | null {
  if (node.type === 'leaf') return node.groupId === groupId ? null : node;
  const children: LayoutNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((c, i) => {
    const next = removeLeaf(c, groupId);
    if (next === null) return;
    children.push(next);
    sizes.push(node.sizes[i] ?? 0);
  });
  if (children.length === 0) return null;
  if (children.length === 1) return children[0];
  // normalize sizes
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  return { ...node, children, sizes: sizes.map((s) => s / total) };
}

export function leafCount(node: LayoutNode): number {
  return node.type === 'leaf' ? 1 : node.children.reduce((a, c) => a + leafCount(c), 0);
}

/** Remove invalid groups from layout (leaf ids not in valid set). */
export function pruneLayout(node: LayoutNode, valid: Set<string>): LayoutNode | null {
  if (node.type === 'leaf') return valid.has(node.groupId) ? node : null;
  const children: LayoutNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((c, i) => {
    const next = pruneLayout(c, valid);
    if (next) { children.push(next); sizes.push(node.sizes[i] ?? 0.5); }
  });
  if (!children.length) return null;
  if (children.length === 1) return children[0];
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  return { ...node, children, sizes: sizes.map((s) => s / total) };
}

export function isValidLayout(node: unknown): node is LayoutNode {
  if (!node || typeof node !== 'object') return false;
  const n = node as any;
  if (n.type === 'leaf') return typeof n.groupId === 'string';
  if (n.type === 'split') {
    return (n.dir === 'row' || n.dir === 'column') && Array.isArray(n.children) && n.children.length >= 2 && Array.isArray(n.sizes) && n.children.every(isValidLayout);
  }
  return false;
}
