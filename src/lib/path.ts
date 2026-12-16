/** Project-relative path utilities. All project paths use "/" and have no leading slash. */

export type FileKind =
  | 'folder'
  | 'html'
  | 'css'
  | 'js'
  | 'json'
  | 'svg'
  | 'image'
  | 'font'
  | 'audio'
  | 'video'
  | 'markdown'
  | 'config'
  | 'text'
  | 'binary';

/** Collapses ".", empty segments and resolves ".." without escaping the root. */
export function cleanPath(input: string): string {
  const parts: string[] = [];
  for (const seg of input.replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      parts.pop();
      continue;
    }
    parts.push(seg);
  }
  return parts.join('/');
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
}

export function basename(p: string): string {
  const i = p.lastIndexOf('/');
  return i < 0 ? p : p.slice(i + 1);
}

/** Lower-case extension without the dot. */
export function extname(p: string): string {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i <= 0 ? '' : b.slice(i + 1).toLowerCase();
}

export function splitRef(ref: string): { pathPart: string; suffix: string } {
  const m = ref.search(/[?#]/);
  return m < 0 ? { pathPart: ref, suffix: '' } : { pathPart: ref.slice(0, m), suffix: ref.slice(m) };
}

/** True for absolute URLs, data:, blob:, protocol-relative and pure fragment references. */
export function isExternalRef(ref: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref.trim());
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Resolves a reference found inside `fromFile` to a project path (query/hash removed). */
export function resolveRef(fromFile: string, ref: string): string | null {
  const trimmed = ref.trim();
  if (!trimmed || isExternalRef(trimmed)) return null;
  const { pathPart } = splitRef(trimmed);
  if (!pathPart) return null;
  const decoded = safeDecode(pathPart);
  const dir = dirname(fromFile);
  const combined = decoded.startsWith('/') ? decoded : dir ? `${dir}/${decoded}` : decoded;
  return cleanPath(combined);
}

const encodeSeg = (s: string) => (s === '..' || s === '.' ? s : encodeURIComponent(s));

/** Relative URL from the folder of `fromFile` to the file `toPath`. */
export function relativeRef(fromFile: string, toPath: string): string {
  const fromDir = dirname(fromFile);
  const from = fromDir ? fromDir.split('/') : [];
  const to = toPath.split('/');
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  const parts = [...Array(from.length - i).fill('..'), ...to.slice(i)];
  return parts.map(encodeSeg).join('/');
}

/** Validates a single file or folder name. Returns an error message or null. */
export function validateName(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'Name cannot be empty.';
  if (name === '.' || name === '..') return 'This name is reserved.';
  if (/[\\/:*?"<>|\x00-\x1f]/.test(name)) return 'Use no \\ / : * ? " < > | characters in names.';
  if (name.endsWith('.') || name.endsWith(' ')) return 'Names cannot end with a dot or space.';
  if (name.length > 200) return 'This name is too long.';
  return null;
}

/** Validates user input that may contain nested folders, e.g. "css/main.css". */
export function validateRelativePath(raw: string): string | null {
  if (raw.includes('\\')) return 'Use forward slashes (/) to separate folders.';
  const v = raw.trim().replace(/\/+$/, '');
  if (!v) return 'Name cannot be empty.';
  if (v.startsWith('/')) return 'Enter a path relative to the current folder.';
  for (const seg of v.split('/')) {
    if (!seg) return 'Folder names cannot be empty.';
    const err = validateName(seg);
    if (err) return err;
  }
  return null;
}

const KIND_MAP: Record<string, FileKind> = {
  html: 'html',
  htm: 'html',
  css: 'css',
  js: 'js',
  mjs: 'js',
  cjs: 'js',
  json: 'json',
  svg: 'svg',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  avif: 'image',
  ico: 'image',
  bmp: 'image',
  woff: 'font',
  woff2: 'font',
  ttf: 'font',
  otf: 'font',
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  mp4: 'video',
  webm: 'video',
  md: 'markdown',
  markdown: 'markdown',
  txt: 'text',
  csv: 'text',
  xml: 'text',
  webmanifest: 'config',
  yml: 'config',
  yaml: 'config',
  toml: 'config',
  env: 'config',
  pdf: 'binary',
  zip: 'binary',
};

export function fileKind(p: string): FileKind {
  if (basename(p).startsWith('.')) return 'config';
  return KIND_MAP[extname(p)] ?? 'text';
}

const MIME: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  xml: 'application/xml',
  zip: 'application/zip',
};

export function mimeFor(p: string): string {
  return MIME[extname(p)] ?? 'application/octet-stream';
}

export function isEditableKind(kind: FileKind): boolean {
  return ['html', 'css', 'js', 'json', 'svg', 'markdown', 'text', 'config'].includes(kind);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
