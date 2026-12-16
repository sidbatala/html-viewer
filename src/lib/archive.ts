import type JSZip from 'jszip';
import type { NodeRec } from './types';
import { cleanPath, extname, mimeFor, validateName } from './path';
import { missingParents } from './fsops';

export const MAX_IMPORT_ENTRIES = 5000;
export const MAX_IMPORT_BYTES = 250 * 1024 * 1024;
export const MAX_IMPORT_DEPTH = 32;

const TEXT_EXT = new Set([
  'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'json', 'svg', 'xml', 'md', 'markdown', 'txt', 'csv',
  'webmanifest', 'yml', 'yaml', 'toml', 'env', 'gitignore', 'editorconfig', 'map', 'ts', 'tsx', 'jsx', 'scss', 'less', 'sass',
]);
const BINARY_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp', 'woff', 'woff2', 'ttf', 'otf', 'eot',
  'mp3', 'wav', 'ogg', 'm4a', 'mp4', 'webm', 'pdf', 'zip',
]);

/** Converts raw bytes to a node: text for editable text formats, Blob for everything else. */
export function bytesToNode(path: string, bytes: Uint8Array): NodeRec {
  const ext = extname(path);
  let isText: boolean;
  if (TEXT_EXT.has(ext)) isText = true;
  else if (BINARY_EXT.has(ext)) isText = false;
  else {
    const sample = bytes.subarray(0, 8000);
    isText = !sample.includes(0);
  }
  const updatedAt = Date.now();
  if (isText) {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return { path, type: 'file', text, size: bytes.byteLength, updatedAt };
    } catch {
      /* fall through to binary */
    }
  }
  return { path, type: 'file', blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeFor(path) }), size: bytes.byteLength, updatedAt };
}

export async function fileToNode(file: File, path: string): Promise<NodeRec> {
  return bytesToNode(path, new Uint8Array(await file.arrayBuffer()));
}

/** Validates each segment of a relative path; returns an error message or null. */
export function validateImportPath(path: string): string | null {
  if (!path || path.split('/').length > MAX_IMPORT_DEPTH) return 'Path is empty or too deep.';
  for (const seg of path.split('/')) {
    const err = validateName(seg);
    if (err) return err;
  }
  return null;
}

/** Creates a ZIP blob. `nameFor` maps a project path to its archive path (or null to skip). */
export async function createZip(nodes: NodeRec[], nameFor: (p: string) => string | null = (p) => p): Promise<Blob> {
  const {default: JSZip} = await import('jszip');
  const zip = new JSZip();
  for (const n of nodes) {
    const name = nameFor(n.path);
    if (!name) continue;
    if (n.type === 'folder') {
      zip.folder(name);
      continue;
    }
    if (n.text !== undefined) zip.file(name, n.text);
    else if (n.blob) zip.file(name, n.blob, { binary: true });
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: 'application/zip' });
}

export interface ImportResult {
  name: string;
  nodes: NodeRec[];
  entry: string;
  skipped: string[];
}

/** Reads a ZIP archive with path-traversal, entry-count and size protections. */
export async function importZip(file: File): Promise<ImportResult> {
  let zip: JSZip;
  try {
    const {default: Zip} = await import('jszip');
    zip = await Zip.loadAsync(file);
  } catch {
    throw new Error('The archive is malformed or could not be read.');
  }
  const entries = Object.values(zip.files);
  if (entries.length > MAX_IMPORT_ENTRIES) throw new Error(`The archive has too many entries (limit ${MAX_IMPORT_ENTRIES}).`);

  const skipped: string[] = [];
  const records: NodeRec[] = [];
  let total = 0;
  for (const e of entries) {
    const raw = e.name.replace(/\\/g, '/');
    if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw) || raw.split('/').includes('..')) {
      skipped.push(`${raw} (unsafe path blocked)`);
      continue;
    }
    if (raw.startsWith('__MACOSX/') || raw.endsWith('.DS_Store')) continue;
    const path = cleanPath(raw);
    if (!path) continue;
    const err = validateImportPath(path);
    if (err) {
      skipped.push(`${raw} (${err})`);
      continue;
    }
    if (e.dir) {
      records.push({ path, type: 'folder', size: 0, updatedAt: Date.now() });
      continue;
    }
    const data = await e.async('uint8array');
    total += data.byteLength;
    if (total > MAX_IMPORT_BYTES) throw new Error('The archive exceeds the extraction size limit.');
    records.push(bytesToNode(path, data));
  }

  // Strip a single wrapping folder (common when zipping a folder on macOS/Windows).
  let nodes = records;
  const tops = new Set(records.map((r) => r.path.split('/')[0]));
  let name = file.name.replace(/\.zip$/i, '') || 'Imported project';
  if (tops.size === 1) {
    const top = [...tops][0];
    if (!records.some((r) => r.path === top && r.type === 'file')) {
      name = top;
      nodes = records
        .filter((r) => r.path !== top)
        .map((r) => ({ ...r, path: r.path.slice(top.length + 1) }));
    }
  }
  nodes = nodes.filter((r) => r.path !== '');

  // Ensure parent folders exist.
  const parents: NodeRec[] = [];
  for (const n of nodes) parents.push(...missingParents([...nodes, ...parents], n.path));
  nodes = [...nodes, ...parents];

  const htmlFiles = nodes.filter((n) => n.type === 'file' && extname(n.path) === 'html' || n.type === 'file' && extname(n.path) === 'htm');
  const entry = htmlFiles.find((n) => n.path === 'index.html')?.path ?? htmlFiles.sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0]?.path ?? '';
  return { name, nodes, entry, skipped };
}

export function sanitizeFilename(n: string): string {
  return n.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').trim() || 'download';
}

export function slugify(n: string): string {
  return n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
}

export function nodeBlob(n: NodeRec): Blob {
  if (n.text !== undefined) return new Blob([n.text], { type: mimeFor(n.path) });
  return n.blob ?? new Blob([]);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
