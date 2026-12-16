import type { NodeRec, NodeType, SortKey } from './types';
import { basename, dirname, fileKind, type FileKind } from './path';

/** Pure operations on the flat list of project nodes. Every function returns new arrays. */

export const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
export const isUnder = (p: string, parent: string) => parent === '' || p === parent || p.startsWith(parent + '/');
export const hasNode = (nodes: NodeRec[], p: string) => nodes.some((n) => n.path === p);
export const findNode = (nodes: NodeRec[], p: string) => nodes.find((n) => n.path === p);

export function makeFolder(path: string): NodeRec {
  return { path, type: 'folder', size: 0, updatedAt: Date.now() };
}

export function makeFile(path: string, data: { text?: string; blob?: Blob }): NodeRec {
  if (data.text !== undefined) return { path, type: 'file', text: data.text, size: data.text.length, updatedAt: Date.now() };
  return { path, type: 'file', blob: data.blob, size: data.blob?.size ?? 0, updatedAt: Date.now() };
}

/** Folder records for every missing ancestor directory of `path`. */
export function missingParents(nodes: NodeRec[], path: string): NodeRec[] {
  const out: NodeRec[] = [];
  const have = new Set(nodes.map((n) => n.path));
  const parts = path.split('/');
  let acc = '';
  for (let i = 0; i < parts.length - 1; i++) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    if (!have.has(acc)) {
      have.add(acc);
      out.push(makeFolder(acc));
    }
  }
  return out;
}

/** Adds `added` to `base`, replacing nodes with the same path and creating missing parent folders. */
export function mergeNodes(base: NodeRec[], added: NodeRec[]): NodeRec[] {
  const addedPaths = new Set(added.map((n) => n.path));
  const kept = base.filter((n) => !addedPaths.has(n.path));
  const all = [...kept, ...added];
  const parents: NodeRec[] = [];
  for (const n of added) parents.push(...missingParents([...all, ...parents], n.path));
  return [...all, ...parents];
}

export function splitExt(name: string): [string, string] {
  const i = name.lastIndexOf('.');
  return i > 0 ? [name.slice(0, i), name.slice(i)] : [name, ''];
}

/** Returns a name that does not exist in `dir`. "paren" → "x (2).html", "copy" → "x copy.html". */
export function uniqueName(nodes: NodeRec[], dir: string, name: string, isFolder: boolean, style: 'paren' | 'copy' = 'paren'): string {
  const exists = (n: string) => hasNode(nodes, joinPath(dir, n));
  if (!exists(name)) return name;
  const [base, ext] = isFolder ? [name, ''] : splitExt(name);
  if (style === 'copy') {
    const first = `${base} copy${ext}`;
    if (!exists(first)) return first;
    for (let i = 2; ; i++) {
      const c = `${base} copy ${i}${ext}`;
      if (!exists(c)) return c;
    }
  }
  for (let i = 2; ; i++) {
    const c = `${base} (${i})${ext}`;
    if (!exists(c)) return c;
  }
}

export const removeSubtree = (nodes: NodeRec[], p: string) => nodes.filter((n) => !isUnder(n.path, p));

export function retargetSubtree(nodes: NodeRec[], from: string, to: string): NodeRec[] {
  return nodes.map((n) => (isUnder(n.path, from) ? { ...n, path: to + n.path.slice(from.length) } : n));
}

/** Maps an old path through a list of [old, new] pairs (longest matching prefix wins). */
export function mapPath(p: string, pairs: [string, string][]): string {
  let best: [string, string] | null = null;
  for (const pr of pairs) {
    if (isUnder(p, pr[0]) && (!best || pr[0].length > best[0].length)) best = pr;
  }
  return best ? best[1] + p.slice(best[0].length) : p;
}

/** Top-most entries of a selection (children of selected folders are dropped). */
export function topLevel(paths: string[]): string[] {
  const unique = [...new Set(paths)];
  return unique.filter((p) => !unique.some((o) => o !== p && isUnder(p, o)));
}

/** True when some ancestor of `path` is a file (invalid folder structure). */
export function ancestorIsFile(nodes: NodeRec[], path: string): boolean {
  let d = dirname(path);
  while (d) {
    const n = findNode(nodes, d);
    if (n && n.type === 'file') return true;
    d = dirname(d);
  }
  return false;
}

export interface TransferItem {
  from: string;
  to: string;
  conflict: boolean;
  isFolder: boolean;
}

export function planTransfer(nodes: NodeRec[], sources: string[], destDir: string, mode: 'move' | 'copy'): { items: TransferItem[]; error?: string } {
  if (destDir && (!findNode(nodes, destDir) || findNode(nodes, destDir)?.type !== 'folder')) {
    return { items: [], error: 'The destination folder no longer exists.' };
  }
  const items: TransferItem[] = [];
  for (const src of topLevel(sources)) {
    const node = findNode(nodes, src);
    if (!node) continue;
    if (node.type === 'folder' && isUnder(destDir, src)) {
      return { items: [], error: 'A folder cannot be moved or copied into itself.' };
    }
    if (mode === 'move' && dirname(src) === destDir) continue;
    const to = joinPath(destDir, basename(src));
    items.push({ from: src, to, conflict: hasNode(nodes, to), isFolder: node.type === 'folder' });
  }
  return { items };
}

export function executeTransfer(
  nodes: NodeRec[],
  items: TransferItem[],
  mode: 'move' | 'copy',
  policy: 'replace' | 'keep' | 'skip',
  destDir: string,
): { nodes: NodeRec[]; pairs: [string, string][]; created: string[] } {
  let out = nodes;
  const pairs: [string, string][] = [];
  const created: string[] = [];
  for (const it of items) {
    let to = it.to;
    if (it.conflict) {
      if (policy === 'skip') continue;
      if (policy === 'replace') out = removeSubtree(out, to);
      else to = joinPath(destDir, uniqueName(out, destDir, basename(it.from), it.isFolder, mode === 'copy' ? 'copy' : 'paren'));
    }
    if (mode === 'move') {
      out = retargetSubtree(out, it.from, to);
      pairs.push([it.from, to]);
    } else {
      const copies = retargetSubtree(
        out.filter((n) => isUnder(n.path, it.from)),
        it.from,
        to,
      );
      out = mergeNodes(out, copies);
    }
    created.push(to);
  }
  return { nodes: out, pairs, created };
}

export function defaultContent(name: string): string {
  const ext = fileKind(name);
  if (ext === 'html') {
    return `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>${basename(name)}</title>\n</head>\n<body>\n\n</body>\n</html>\n`;
  }
  if (ext === 'css') return '/* Styles */\n\n';
  if (ext === 'js') return '// JavaScript\n\n';
  if (ext === 'json') return '{\n  \n}\n';
  if (ext === 'markdown') return `# ${basename(name)}\n`;
  return '';
}

export interface Row {
  path: string;
  name: string;
  depth: number;
  type: NodeType;
  kind: FileKind;
  hasChildren: boolean;
  expanded: boolean;
}

export const GROUPS = ['all', 'html', 'css', 'js', 'media', 'data', 'other'] as const;
export type Group = (typeof GROUPS)[number];

export function groupOf(path: string): Group {
  const k = fileKind(path);
  if (k === 'html') return 'html';
  if (k === 'css') return 'css';
  if (k === 'js') return 'js';
  if (k === 'image' || k === 'svg' || k === 'font' || k === 'audio' || k === 'video') return 'media';
  if (k === 'json') return 'data';
  return 'other';
}

function compareFor(sort: SortKey) {
  return (a: NodeRec, b: NodeRec) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    if (sort === 'type') {
      const ka = fileKind(a.path);
      const kb = fileKind(b.path);
      if (ka !== kb) return ka.localeCompare(kb);
    }
    if (sort === 'modified' && a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
    return basename(a.path).localeCompare(basename(b.path), undefined, { numeric: true, sensitivity: 'base' });
  };
}

/** Flattens the visible tree rows for the explorer, honoring collapse state, sorting and filters. */
export function buildRows(
  nodes: NodeRec[],
  opts: { collapsed: Record<string, true>; sort: SortKey; query: string; group: string },
): Row[] {
  const q = opts.query.trim().toLowerCase();
  const filtering = q !== '' || opts.group !== 'all';
  let visible: Set<string> | null = null;
  if (filtering) {
    visible = new Set();
    for (const n of nodes) {
      if (n.type !== 'file') continue;
      if (q && !basename(n.path).toLowerCase().includes(q)) continue;
      if (opts.group !== 'all' && groupOf(n.path) !== opts.group) continue;
      for (let p = n.path; p; p = dirname(p)) visible.add(p);
    }
  }
  const kids = new Map<string, NodeRec[]>();
  for (const n of nodes) {
    const d = dirname(n.path);
    const list = kids.get(d);
    if (list) list.push(n);
    else kids.set(d, [n]);
  }
  const cmp = compareFor(opts.sort);
  const rows: Row[] = [];
  const walk = (dir: string, depth: number) => {
    const list = (kids.get(dir) ?? []).filter((n) => !visible || visible.has(n.path)).sort(cmp);
    for (const n of list) {
      const isDir = n.type === 'folder';
      const expanded = isDir && (filtering || !opts.collapsed[n.path]);
      rows.push({
        path: n.path,
        name: basename(n.path),
        depth,
        type: n.type,
        kind: isDir ? 'folder' : fileKind(n.path),
        hasChildren: isDir && (kids.get(n.path)?.length ?? 0) > 0,
        expanded,
      });
      if (expanded) walk(n.path, depth + 1);
    }
  };
  walk('', 0);
  return rows;
}
