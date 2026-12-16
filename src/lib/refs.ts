import type { NodeRec } from './types';
import { fileKind, isExternalRef, relativeRef, resolveRef, splitRef } from './path';
import { isUnder, mapPath } from './fsops';

/**
 * Reference rewriting after rename/move. Each recognized reference is parsed with a
 * targeted pattern (HTML attributes, CSS url()/@import, static JS import specifiers),
 * resolved against the file's OLD location and re-expressed relative to its NEW location.
 * Only references whose resolved target changed are rewritten.
 */

interface Ctx {
  oldFile: string;
  newFile: string;
  pairs: [string, string][];
  count: number;
}

function rewriteOne(ref: string, ctx: Ctx): string {
  const trimmed = ref.trim();
  if (!trimmed || isExternalRef(trimmed)) return ref;
  const { pathPart, suffix } = splitRef(trimmed);
  if (!pathPart) return ref;
  const oldTarget = resolveRef(ctx.oldFile, trimmed);
  if (oldTarget === null) return ref;
  const newTarget = mapPath(oldTarget, ctx.pairs);
  if (resolveRef(ctx.newFile, trimmed) === newTarget) return ref;
  const rel = pathPart.startsWith('/') ? '/' + newTarget.split('/').map(encodeURIComponent).join('/') : relativeRef(ctx.newFile, newTarget);
  ctx.count++;
  return rel + suffix;
}

function rewriteCss(css: string, ctx: Ctx): string {
  let out = css.replace(/url\(\s*(['"]?)([^'")\s]+)\1\s*\)/g, (m, q: string, val: string) => {
    const r = rewriteOne(val, ctx);
    return r === val ? m : `url(${q}${r}${q})`;
  });
  out = out.replace(/(@import\s+)(['"])([^'"]+)\2/g, (m, pre: string, q: string, val: string) => {
    const r = rewriteOne(val, ctx);
    return r === val ? m : `${pre}${q}${r}${q}`;
  });
  return out;
}

function rewriteJs(js: string, ctx: Ctx): string {
  return js.replace(/(\b(?:from|import)\s*\(?\s*)(['"])(\.{1,2}\/[^'"\n]+)\2/g, (m, pre: string, q: string, val: string) => {
    const r = rewriteOne(val, ctx);
    return r === val ? m : `${pre}${q}${r}${q}`;
  });
}

function rewriteHtml(html: string, ctx: Ctx): string {
  let out = html.replace(/(\s(?:href|src|poster|data|action)\s*=\s*)(["'])([^"']*)\2/gi, (m, pre: string, q: string, val: string) => {
    const r = rewriteOne(val, ctx);
    return r === val ? m : `${pre}${q}${r}${q}`;
  });
  out = out.replace(/(\ssrcset\s*=\s*)(["'])([^"']*)\2/gi, (m, pre: string, q: string, val: string) => {
    const next = val
      .split(',')
      .map((cand) => {
        const parts = cand.trim().split(/\s+/);
        if (!parts[0]) return cand;
        return [rewriteOne(parts[0], ctx), ...parts.slice(1)].join(' ');
      })
      .join(', ');
    return next === val ? m : `${pre}${q}${next}${q}`;
  });
  out = out.replace(/(\sstyle\s*=\s*)(["'])([^"']*)\2/gi, (m, pre: string, q: string, val: string) => {
    const r = rewriteCss(val, ctx);
    return r === val ? m : `${pre}${q}${r}${q}`;
  });
  out = out.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, a: string, b: string, c: string) => a + rewriteCss(b, ctx) + c);
  return out;
}

/** Old path of a node after the pairs were applied (inverse mapping). */
function oldPathOf(newPath: string, pairs: [string, string][]): string {
  for (const [from, to] of pairs) {
    if (isUnder(newPath, to)) return from + newPath.slice(to.length);
  }
  return newPath;
}

export interface RefUpdate {
  path: string;
  count: number;
  text: string;
}

export function planReferenceRewrite(nodes: NodeRec[], pairs: [string, string][]): { updates: RefUpdate[] } {
  if (pairs.length === 0) return { updates: [] };
  const updates: RefUpdate[] = [];
  for (const n of nodes) {
    if (n.type !== 'file' || n.text === undefined) continue;
    const kind = fileKind(n.path);
    const ctx: Ctx = { oldFile: oldPathOf(n.path, pairs), newFile: n.path, pairs, count: 0 };
    let text: string | null = null;
    if (kind === 'html' || kind === 'svg') text = rewriteHtml(n.text, ctx);
    else if (kind === 'css') text = rewriteCss(n.text, ctx);
    else if (kind === 'js') text = rewriteJs(n.text, ctx);
    if (text !== null && ctx.count > 0) updates.push({ path: n.path, count: ctx.count, text });
  }
  return { updates };
}

export function applyRefUpdates(nodes: NodeRec[], updates: RefUpdate[]): NodeRec[] {
  const map = new Map(updates.map((u) => [u.path, u]));
  return nodes.map((n) => {
    const u = map.get(n.path);
    return u ? { ...n, text: u.text, size: u.text.length, updatedAt: Date.now() } : n;
  });
}
