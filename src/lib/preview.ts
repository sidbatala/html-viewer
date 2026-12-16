import type { Issue, NodeRec, ResourceInfo } from './types';
import { basename, fileKind, mimeFor, resolveRef, splitRef } from './path';
import { findNode } from './fsops';

/**
 * Preview engine. Builds a single self-contained srcdoc document for an HTML entry page:
 *  - local stylesheets become <style> blocks (with @import and url() resolved recursively),
 *  - local classic scripts become inline <script> blocks in their original DOM order,
 *  - local images, media, fonts and icons become data: URLs,
 *  - local page links are routed through the host application (no top-level navigation).
 * The document runs in a sandboxed iframe without allow-same-origin.
 */

export interface BuildInput {
  nodes: NodeRec[];
  entry: string;
  page: string;
  mode: 'preview' | 'standalone';
  scroll?: { x: number; y: number } | null;
}

export interface BuildOutput {
  html: string;
  issues: Issue[];
  resources: ResourceInfo[];
  pages: string[];
  page: string;
  token: string;
}

const dataCache = new Map<string, string>();

export function clearAssetCache() {
  dataCache.clear();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function assetUrl(node: NodeRec): Promise<string> {
  const key = `${node.path}|${node.updatedAt}|${node.size}`;
  const hit = dataCache.get(key);
  if (hit) return hit;
  const mime = mimeFor(node.path);
  const blob = node.text !== undefined ? new Blob([node.text], { type: mime }) : new Blob([node.blob ?? ''], { type: mime });
  const url = await blobToDataUrl(blob);
  if (dataCache.size > 300) dataCache.clear();
  dataCache.set(key, url);
  return url;
}

class Ctx {
  files = new Map<string, NodeRec>();
  issues: Issue[] = [];
  resources: ResourceInfo[] = [];
  checked = new Set<string>();

  constructor(nodes: NodeRec[]) {
    for (const n of nodes) if (n.type === 'file') this.files.set(n.path, n);
  }

  missing(from: string, ref: string, target: string) {
    this.issues.push({ level: 'warning', file: from, message: `Missing file "${target}" (referenced by "${ref}").` });
    this.resources.push({ path: target, ref, from, status: 'missing' });
  }

  ok(from: string, ref: string, target: string) {
    this.resources.push({ path: target, ref, from, status: 'ok' });
  }

  external(from: string, ref: string) {
    this.resources.push({ path: ref, ref, from, status: 'external' });
  }

  /** Lightweight static checks that never execute user code. */
  check(path: string) {
    if (this.checked.has(path)) return;
    this.checked.add(path);
    const n = this.files.get(path);
    if (!n || n.text === undefined) return;
    const kind = fileKind(path);
    if (kind === 'json') {
      try {
        JSON.parse(n.text);
      } catch (e) {
        this.issues.push({ level: 'error', file: path, message: `Invalid JSON: ${(e as Error).message}` });
      }
    }
    if (kind === 'js' && !path.endsWith('.mjs') && !/^\s*(?:import|export)\s/m.test(n.text)) {
      try {
        new Function(n.text);
      } catch (e) {
        this.issues.push({ level: 'error', file: path, message: `Syntax error: ${(e as Error).message}` });
      }
    }
  }
}

function localRef(file: string, ref: string): { target: string; suffix: string } | null {
  const t = resolveRef(file, ref);
  if (t === null) return null;
  return { target: t, suffix: splitRef(ref.trim()).suffix };
}

async function replaceAsync(str: string, re: RegExp, fn: (m: RegExpMatchArray) => Promise<string>): Promise<string> {
  const parts: string[] = [];
  let last = 0;
  for (const m of str.matchAll(re)) {
    const idx = m.index ?? 0;
    parts.push(str.slice(last, idx));
    parts.push(await fn(m));
    last = idx + m[0].length;
  }
  parts.push(str.slice(last));
  return parts.join('');
}

/** Rewrites url(...) references in a CSS string (or inline style attribute) to data URLs. */
async function inlineUrls(css: string, file: string, ctx: Ctx): Promise<string> {
  return replaceAsync(css, /url\(\s*(['"]?)([^'")\s]+)\1\s*\)/g, async (m) => {
    const ref = m[2];
    const t = localRef(file, ref);
    if (!t) return m[0];
    const node = ctx.files.get(t.target);
    if (!node) {
      ctx.missing(file, ref, t.target);
      return m[0];
    }
    ctx.ok(file, ref, t.target);
    return `url("${await assetUrl(node)}")`;
  });
}

async function importCss(m: RegExpMatchArray, file: string, ctx: Ctx, depth: number, ref: string, rest: string): Promise<string> {
  const t = localRef(file, ref);
  if (!t) {
    ctx.external(file, ref);
    return m[0];
  }
  const node = ctx.files.get(t.target);
  if (!node || node.text === undefined) {
    ctx.missing(file, ref, t.target);
    return m[0];
  }
  if (depth > 5) return '/* @import depth limit reached */';
  ctx.ok(file, ref, t.target);
  const inner = await processCss(node.text, t.target, ctx, depth + 1);
  const media = (rest || '').trim();
  return media ? `@media ${media} {\n${inner}\n}` : inner;
}

async function processCss(css: string, file: string, ctx: Ctx, depth: number): Promise<string> {
  let out = await replaceAsync(css, /@import\s+(?:url\(\s*)?(['"])([^'"]+)\1\s*\)?([^;]*);/g, (m) =>
    importCss(m, file, ctx, depth, m[2], m[3]),
  );
  out = await replaceAsync(out, /@import\s+url\(\s*([^'")\s]+)\s*\)([^;]*);/g, (m) => importCss(m, file, ctx, depth, m[1], m[2]));
  return inlineUrls(out, file, ctx);
}

const RES_TARGETS: Array<[string, string]> = [
  ['img', 'src'],
  ['source', 'src'],
  ['video', 'src'],
  ['video', 'poster'],
  ['audio', 'src'],
  ['track', 'src'],
  ['embed', 'src'],
  ['iframe', 'src'],
  ['object', 'data'],
];

async function buildPage(file: string, ctx: Ctx, depth: number, runtime: string | null, mode: 'preview' | 'standalone'): Promise<string> {
  const src = ctx.files.get(file)?.text ?? '';
  const doc = new DOMParser().parseFromString(src, 'text/html');

  // 1. Inline <style> blocks (resolve @import and url()).
  for (const style of Array.from(doc.querySelectorAll('style'))) {
    style.textContent = await processCss(style.textContent ?? '', file, ctx, 0);
  }

  // 2. Stylesheets and other linked resources (icons, manifests, fonts).
  for (const link of Array.from(doc.querySelectorAll('link[href]'))) {
    const href = link.getAttribute('href') ?? '';
    const rels = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
    const t = localRef(file, href);
    if (!t) {
      ctx.external(file, href);
      continue;
    }
    const target = ctx.files.get(t.target);
    if (!target || target.text === undefined && target.blob === undefined) {
      ctx.missing(file, href, t.target);
      link.remove();
      continue;
    }
    if (rels.includes('stylesheet') && target.text !== undefined) {
      const style = doc.createElement('style');
      const media = link.getAttribute('media');
      if (media) style.setAttribute('media', media);
      style.setAttribute('data-hv-source', t.target);
      style.textContent = await processCss(target.text, t.target, ctx, 0);
      ctx.ok(file, href, t.target);
      link.replaceWith(style);
    } else {
      link.setAttribute('href', await assetUrl(target));
      ctx.ok(file, href, t.target);
    }
  }

  // 3. Classic and module scripts, inlined in document order.
  for (const s of Array.from(doc.querySelectorAll('script[src]'))) {
    const src2 = s.getAttribute('src') ?? '';
    const t = localRef(file, src2);
    if (!t) {
      ctx.external(file, src2);
      continue;
    }
    const target = ctx.files.get(t.target);
    if (!target || target.text === undefined) {
      ctx.missing(file, src2, t.target);
      s.remove();
      continue;
    }
    ctx.check(t.target);
    const isModule = (s.getAttribute('type') ?? '').toLowerCase() === 'module';
    if (isModule && /^\s*import\s[\s\S]*?from\s+['"]\.{0,2}\//m.test(target.text)) {
      ctx.issues.push({
        level: 'warning',
        file: t.target,
        message: 'Local ES module imports are not bundled in the preview. Use classic scripts or inline the modules.',
      });
    }
    const inline = doc.createElement('script');
    for (const a of Array.from(s.attributes)) {
      if (a.name !== 'src' && a.name !== 'defer' && a.name !== 'async') inline.setAttribute(a.name, a.value);
    }
    inline.setAttribute('data-hv-source', t.target);
    inline.textContent = target.text.replace(/<\/script/gi, '<\\/script');
    s.replaceWith(inline);
    ctx.ok(file, src2, t.target);
  }

  // 4. Media, frames and embedded documents.
  for (const [tag, attr] of RES_TARGETS) {
    for (const el of Array.from(doc.querySelectorAll(tag))) {
      if (!el.hasAttribute(attr)) continue;
      const ref = el.getAttribute(attr) ?? '';
      const t = localRef(file, ref);
      if (!t) {
        ctx.external(file, ref);
        continue;
      }
      const target = ctx.files.get(t.target);
      if (!target) {
        ctx.missing(file, ref, t.target);
        continue;
      }
      ctx.ok(file, ref, t.target);
      if (tag === 'iframe' && fileKind(t.target) === 'html' && depth < 2) {
        el.removeAttribute(attr);
        el.setAttribute('srcdoc', await buildPage(t.target, ctx, depth + 1, null, mode));
        continue;
      }
      el.setAttribute(attr, await assetUrl(target));
    }
  }

  // 5. Responsive image candidates.
  for (const el of Array.from(doc.querySelectorAll('[srcset]'))) {
    const out: string[] = [];
    for (const cand of (el.getAttribute('srcset') ?? '').split(',')) {
      const seg = cand.trim();
      if (!seg) continue;
      const [ref, ...desc] = seg.split(/\s+/);
      const t = localRef(file, ref);
      const target = t ? ctx.files.get(t.target) : undefined;
      if (t && target) {
        out.push([await assetUrl(target), ...desc].join(' '));
        ctx.ok(file, ref, t.target);
      } else {
        if (t) ctx.missing(file, ref, t.target);
        out.push(seg);
      }
    }
    el.setAttribute('srcset', out.join(', '));
  }

  // 6. Anchors: local pages navigate inside the preview; other files download as data.
  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    const href = a.getAttribute('href') ?? '';
    const t = localRef(file, href);
    if (!t) continue;
    const target = ctx.files.get(t.target);
    if (!target) {
      ctx.missing(file, href, t.target);
      a.setAttribute('data-hv-missing', '');
      continue;
    }
    if (fileKind(t.target) === 'html') {
      if (mode === 'preview') {
        a.setAttribute('data-hv-href', t.target + t.suffix);
        a.setAttribute('href', '#');
      }
      continue;
    }
    a.setAttribute('href', await assetUrl(target));
    a.setAttribute('download', basename(t.target));
  }

  // 7. Inline style attributes with url().
  for (const el of Array.from(doc.querySelectorAll('[style]'))) {
    const v = el.getAttribute('style') ?? '';
    if (/url\(/i.test(v)) el.setAttribute('style', await inlineUrls(v, file, ctx));
  }

  if (runtime) {
    const s = doc.createElement('script');
    s.textContent = runtime;
    doc.head.prepend(s);
  }

  const doctype = /^\s*<!doctype/i.test(src) ? '<!DOCTYPE html>\n' : '';
  return doctype + doc.documentElement.outerHTML;
}

/** Client-side runtime injected into the preview: console forwarding, error capture, link routing. */
const RUNTIME = `(function () {
  var C = __CONFIG__;
  var T = C.t;
  function send(d) {
    d.__hv = T;
    try { window.parent.postMessage(d, '*'); } catch (e) { }
  }
  function ser(v, depth, stack) {
    depth = depth || 0;
    stack = stack || [];
    if (v === null) return 'null';
    var t = typeof v;
    if (t === 'string') return depth ? JSON.stringify(v) : v;
    if (t === 'function') return '[Function ' + (v.name || 'anonymous') + ']';
    if (t !== 'object') return String(v);
    if (v instanceof Error) return String(v.stack || (v.name + ': ' + v.message));
    if (typeof Node !== 'undefined' && v instanceof Node) return '<' + String(v.nodeName || 'node').toLowerCase() + '>';
    if (stack.indexOf(v) !== -1) return '[Circular]';
    if (depth > 4) return Array.isArray(v) ? '[Array]' : '[Object]';
    stack.push(v);
    var out;
    try {
      if (Array.isArray(v)) {
        out = '[' + v.slice(0, 100).map(function (x) { return ser(x, depth + 1, stack); }).join(', ') + (v.length > 100 ? ', ...' : '') + ']';
      } else {
        var keys = Object.keys(v).slice(0, 60);
        var name = v.constructor && v.constructor.name && v.constructor.name !== 'Object' ? v.constructor.name + ' ' : '';
        out = name + '{' + keys.map(function (k) { return k + ': ' + ser(v[k], depth + 1, stack); }).join(', ') + '}';
      }
    } catch (e) { out = '[Unserializable]'; }
    stack.pop();
    return out;
  }
  function safe(v) { try { return ser(v, 0, []); } catch (e) { return '[Unserializable]'; } }
  var levels = ['log', 'info', 'warn', 'error', 'debug', 'table', 'dir', 'trace', 'clear'];
  var native = {};
  levels.forEach(function (m) {
    native[m] = console[m] ? console[m].bind(console) : function () {};
    console[m] = function () {
      var args = Array.prototype.slice.call(arguments);
      try { native[m].apply(null, args); } catch (e) { }
      if (m === 'clear') { send({ kind: 'clear' }); return; }
      if (m === 'table') { send({ kind: 'console', level: 'table', args: [safe(args[0])] }); return; }
      if (m === 'dir') { send({ kind: 'console', level: 'log', args: [safe(args[0])] }); return; }
      if (m === 'trace') { send({ kind: 'console', level: 'debug', args: ['Trace: ' + args.map(safe).join(' ')] }); return; }
      send({ kind: 'console', level: m, args: args.map(function (a) { return safe(a); }) });
    };
  });
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && t.tagName) {
      var src = t.src || t.href || t.currentSrc || '';
      send({ kind: 'console', level: 'error', args: ['Failed to load ' + String(t.tagName).toLowerCase() + ': ' + (src || '(unknown)')] });
      return;
    }
    var err = e.error;
    var text = err && err.stack ? String(err.stack).slice(0, 600) : (e.message || 'Unknown error');
    send({ kind: 'console', level: 'error', args: [text] });
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    send({ kind: 'console', level: 'error', args: ['Uncaught (in promise) ' + safe(e.reason)] });
  });
  document.addEventListener('click', function (e) {
    var el = e.target;
    var a = el && el.closest ? el.closest('a') : null;
    if (!a) return;
    var local = a.getAttribute('data-hv-href');
    if (local) { e.preventDefault(); send({ kind: 'nav', path: local }); return; }
    if (a.hasAttribute('data-hv-missing')) {
      e.preventDefault();
      send({ kind: 'console', level: 'warn', args: ['Broken local link: ' + (a.getAttribute('href') || '')] });
      return;
    }
    var href = a.getAttribute('href') || '';
    if (/^https?:/i.test(href) && !a.getAttribute('target')) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
  }, true);
  document.addEventListener('submit', function (e) {
    if (e.defaultPrevented) return;
    e.preventDefault();
    send({ kind: 'console', level: 'warn', args: ['Form submission was blocked in the preview. Handle it with JavaScript.'] });
  });
  var scrollTimer = null;
  window.addEventListener('scroll', function () {
    if (scrollTimer) return;
    scrollTimer = setTimeout(function () { scrollTimer = null; send({ kind: 'scroll', x: window.scrollX, y: window.scrollY }); }, 150);
  }, { passive: true });
  window.addEventListener('load', function () {
    if (C.s) { try { window.scrollTo(C.s.x, C.s.y); } catch (e) { } }
    send({ kind: 'ready', path: C.p });
  });
})();`;

function runtimeScript(token: string, page: string, scroll: { x: number; y: number } | null | undefined): string {
  const cfg = JSON.stringify({ t: token, p: page, s: scroll ?? null }).replace(/</g, '\\u003c');
  return RUNTIME.replace('__CONFIG__', () => cfg);
}

function makeToken(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function placeholderDoc(message: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:14px system-ui,sans-serif;color:#64748b;background:#f8fafc;text-align:center;padding:24px}</style></head><body><p>${message}</p></body></html>`;
}

export async function buildDocument(input: BuildInput): Promise<BuildOutput> {
  const ctx = new Ctx(input.nodes);
  const pages = input.nodes
    .filter((n) => n.type === 'file' && fileKind(n.path) === 'html')
    .map((n) => n.path)
    .sort();
  const token = makeToken();
  const requested = input.page && pages.includes(input.page) ? input.page : input.entry;

  for (const n of input.nodes) if (n.type === 'file') ctx.check(n.path);

  if (!requested || !findNode(input.nodes, requested)) {
    const msg = input.entry
      ? 'The homepage file is missing. Choose a new homepage in the explorer.'
      : 'No HTML entry point yet. Create an HTML file and choose "Set as homepage".';
    return { html: placeholderDoc(msg), issues: ctx.issues, resources: [], pages, page: '', token };
  }

  const runtime = input.mode === 'preview' ? runtimeScript(token, requested, input.scroll) : null;
  const html = await buildPage(requested, ctx, 0, runtime, input.mode);
  return { html, issues: ctx.issues, resources: ctx.resources, pages, page: requested, token };
}
