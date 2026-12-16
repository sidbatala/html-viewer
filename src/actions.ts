import { getState, setState, type DialogAction, type ModalState, type ToastTone } from './store';
import type { ConsoleMsg, ConsoleTab, Issue, NodeRec, Project, ProjectMeta, TrashItem, LayoutId, PanelId } from './lib/types';
import { ACTIVE_PROJECT_KEY, DEFAULT_SETTINGS, resolveTheme, saveSettings, savePrefs, type Prefs, type Settings } from './lib/settings';
import { dbDelete, dbGet, dbGetAll, dbPut, isQuotaError } from './lib/db';
import { TEMPLATES, LIBRARIES, templateNodes } from './lib/templates';
import {
  basename,
  cleanPath,
  dirname,
  fileKind,
  validateName,
  validateRelativePath,
  isEditableKind,
  isExternalRef,
} from './lib/path';
import {
  buildRows,
  defaultContent,
  executeTransfer,
  findNode,
  hasNode,
  isUnder,
  joinPath,
  makeFile,
  mapPath,
  mergeNodes,
  planTransfer,
  removeSubtree,
  retargetSubtree,
  topLevel,
  uniqueName,
  ancestorIsFile,
  groupOf,
  type TransferItem,
} from './lib/fsops';
import { applyRefUpdates, planReferenceRewrite } from './lib/refs';
import { buildDocument, clearAssetCache } from './lib/preview';
import { bytesToNode, createZip, downloadBlob, fileToNode, importZip, nodeBlob, slugify, validateImportPath } from './lib/archive';
import { minifySource } from './lib/format';

/* ------------------------------------------------------------------ */
/* Internal helpers                                                    */
/* ------------------------------------------------------------------ */

let saveTimer: number | undefined;
let previewTimer: number | undefined;
let dirtySeq = 0;
let previewSeq = 0;
let toastSeq = 0;
let consoleSeq = 0;
const scrollMemory: Record<string, { x: number; y: number }> = {};

const now = () => Date.now();
const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const cur = (): Project | null => getState().project;

export function toast(tone: ToastTone, text: string, action?: { label: string; run: () => void }) {
  const id = ++toastSeq;
  setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, tone, text, action }] }));
  window.setTimeout(() => dismissToast(id), action ? 7000 : tone === 'error' ? 6000 : 3800);
}

export function dismissToast(id: number) {
  setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

export function openDialog(cfg: import('./store').DialogConfig) {
  setState({ dialog: cfg });
}

export function closeDialog() {
  setState({ dialog: null });
}

export function openModal(modal: ModalState | null) {
  setState({ modal, menu: null });
}

export function openPalette(mode: 'commands' | 'files' | null) {
  setState({ palette: mode });
}

export function openMenu(x: number, y: number, label: string, items: import('./store').MenuItem[]) {
  setState({ menu: { x, y, label, items } });
}

export function closeMenu() {
  if (getState().menu) setState({ menu: null });
}

/** Persists layout preferences immediately. */
export function setPrefs(patch: Partial<Prefs>) {
  const prefs = { ...getState().prefs, ...patch };
  savePrefs(prefs);
  setState({ prefs });
}

export function setLayout(layout: LayoutId) {
  setPrefs({ layout, consoleOpen: getState().prefs.consoleOpen });
}

export function openPanel(panel: PanelId) {
  const { prefs } = getState();
  if (prefs.sidebarOpen && prefs.panel === panel) setPrefs({ sidebarOpen: false });
  else setPrefs({ panel, sidebarOpen: true });
}

export function toggleSidebar() {
  setPrefs({ sidebarOpen: !getState().prefs.sidebarOpen });
}

export function toggleConsole() {
  setPrefs({ consoleOpen: !getState().prefs.consoleOpen });
}

/* ------------------------------------------------------------------ */
/* Settings, theme and document-level effects                          */
/* ------------------------------------------------------------------ */

export function applyTheme() {
  const resolved = resolveTheme(getState().settings.theme);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
  if (getState().resolvedTheme !== resolved) setState({ resolvedTheme: resolved });
}

export function applyUiSettings() {
  const s = getState().settings;
  const root = document.documentElement;
  root.style.setProperty('--ui-font-size', `${s.uiFontSize}px`);
  root.classList.toggle('reduce-motion', s.reducedMotion);
  root.classList.toggle('compact', s.compact);
}

export function setSettings(patch: Partial<Settings>) {
  const settings = { ...getState().settings, ...patch };
  saveSettings(settings);
  setState({ settings });
  applyTheme();
  applyUiSettings();
}

export function toggleTheme() {
  const next = getState().resolvedTheme === 'dark' ? 'light' : 'dark';
  setSettings({ theme: next });
  toast('info', next === 'dark' ? 'Dark theme enabled' : 'Light theme enabled');
}

export function resetSettings() {
  setSettings({ ...DEFAULT_SETTINGS });
  toast('success', 'Settings reset to defaults');
}

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

export function metaOf(p: Project): ProjectMeta {
  return {
    id: p.id,
    name: p.name,
    updatedAt: p.updatedAt,
    entry: p.entry,
    fileCount: p.nodes.filter((n) => n.type === 'file').length,
    size: p.nodes.reduce((a, n) => a + n.size, 0),
  };
}

function upsertMeta(p: Project) {
  setState((s) => ({
    projects: [metaOf(p), ...s.projects.filter((m) => m.id !== p.id)].sort((a, b) => b.updatedAt - a.updatedAt),
  }));
}

export async function refreshStorage() {
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota) setState({ storage: { usage: est.usage ?? 0, quota: est.quota } });
  } catch {
    /* storage estimate is optional */
  }
}

export async function refreshProjects() {
  const all = await dbGetAll();
  setState({ projects: all.map(metaOf).sort((a, b) => b.updatedAt - a.updatedAt) });
}

function scheduleSave() {
  const { settings } = getState();
  setState({ saveStatus: 'unsaved' });
  window.clearTimeout(saveTimer);
  if (!settings.autoSave) return;
  saveTimer = window.setTimeout(() => void saveNow(), Math.max(200, settings.autoSaveDelay));
}

/** Writes the active project to IndexedDB. Returns false when the write failed. */
export async function saveNow(): Promise<boolean> {
  window.clearTimeout(saveTimer);
  const p = cur();
  if (!p) return true;
  const seq = dirtySeq;
  const previous = getState().saveStatus;
  setState({ saveStatus: 'saving' });
  try {
    await dbPut(p);
    localStorage.setItem(ACTIVE_PROJECT_KEY, p.id);
    if (seq === dirtySeq) setState({ saveStatus: 'saved', saveError: '' });
    upsertMeta(p);
    void refreshStorage();
    return true;
  } catch (e) {
    const quota = isQuotaError(e);
    setState({
      saveStatus: quota ? 'quota' : 'failed',
      saveError: quota ? 'Browser storage is full.' : (e as Error)?.message || 'Unknown storage error',
    });
    if (previous !== 'failed' && previous !== 'quota') {
      toast(
        'error',
        quota
          ? 'Browser storage is full. Download a backup and remove unused projects.'
          : 'Save failed. Keep this tab open and download a backup.',
      );
    }
    return false;
  }
}

/** Saves before any operation that would discard the current workspace. */
async function ensureSaved(): Promise<boolean> {
  if (getState().saveStatus === 'saved') return true;
  return saveNow();
}

/* ------------------------------------------------------------------ */
/* Project lifecycle                                                   */
/* ------------------------------------------------------------------ */

function normalize(p: Project): Project {
  const nodes = p.nodes ?? [];
  const exists = (path: string | null) => !!path && nodes.some((n) => n.type === 'file' && n.path === path);
  const openTabs = (p.workspace?.openTabs ?? []).filter(exists);
  const activeFile = exists(p.workspace?.activeFile ?? null) ? (p.workspace!.activeFile as string) : openTabs[0] ?? null;
  return {
    ...p,
    nodes,
    trash: p.trash ?? [],
    entry: exists(p.entry) ? p.entry : nodes.find((n) => n.type === 'file' && n.path.endsWith('.html'))?.path ?? '',
    workspace: {
      openTabs: activeFile && !openTabs.includes(activeFile) ? [...openTabs, activeFile] : openTabs,
      pinnedTabs: (p.workspace?.pinnedTabs ?? []).filter((x) => openTabs.includes(x)),
      closedTabs: (p.workspace?.closedTabs ?? []).filter(exists),
      activeFile,
      previewPage: p.workspace?.previewPage ?? p.entry,
    },
  };
}

export function buildProject(name: string, templateId: string): Project {
  const nodes = templateNodes(templateId);
  const entry = nodes.some((n) => n.path === 'index.html')
    ? 'index.html'
    : nodes.find((n) => n.type === 'file' && n.path.endsWith('.html'))?.path ?? '';
  const t = now();
  return normalize({
    id: newId(),
    name,
    createdAt: t,
    updatedAt: t,
    entry,
    nodes,
    trash: [],
    workspace: { openTabs: entry ? [entry] : [], pinnedTabs: [], closedTabs: [], activeFile: entry || null, previewPage: entry },
  });
}

function loadProject(p: Project) {
  const proj = normalize(p);
  localStorage.setItem(ACTIVE_PROJECT_KEY, proj.id);
  clearAssetCache();
  Object.keys(scrollMemory).forEach((k) => delete scrollMemory[k]);
  setState((s) => ({
    project: proj,
    saveStatus: 'saved',
    saveError: '',
    explorer: { ...s.explorer, selected: proj.workspace.activeFile ? [proj.workspace.activeFile] : [], anchor: proj.workspace.activeFile },
    preview: { ...s.preview, page: proj.workspace.previewPage || proj.entry, history: [], index: -1, error: null },
    undo: null,
  }));
  requestPreview(true);
}

let booted = false;

export async function bootApp() {
  if (booted) return;
  booted = true;
  applyTheme();
  applyUiSettings();
  window.setInterval(() => {
    if (getState().settings.theme === 'auto') applyTheme();
  }, 60_000);
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (getState().settings.theme === 'system') applyTheme();
  });
  window.addEventListener('beforeunload', (e) => {
    if (getState().saveStatus === 'unsaved' || getState().saveStatus === 'saving') {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  try {
    const all = await dbGetAll();
    const activeId = localStorage.getItem(ACTIVE_PROJECT_KEY);
    let proj = all.find((p) => p.id === activeId) ?? [...all].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!proj) {
      proj = buildProject(getState().settings.defaultProjectName || 'My Website', 'starter');
      await dbPut(proj);
      all.push(proj);
    }
    setState({ projects: all.map(metaOf).sort((a, b) => b.updatedAt - a.updatedAt), ready: true });
    loadProject(proj);
    void refreshStorage();
  } catch (e) {
    const proj = buildProject(getState().settings.defaultProjectName || 'My Website', 'starter');
    loadProject(proj);
    setState({ ready: true, saveStatus: 'failed', saveError: (e as Error)?.message ?? '' });
    toast('error', 'Local storage is unavailable. Your work will not survive a page reload.');
  }
  requestPreview(true);
}

export async function switchProject(id: string) {
  if (cur()?.id === id) return;
  if (!(await ensureSaved())) {
    toast('error', 'Could not save the current project, so it stayed open to protect your work.');
    return;
  }
  const rec = await dbGet(id);
  if (!rec) {
    toast('error', 'That project could not be found.');
    return;
  }
  loadProject(rec);
}

export async function createProject(name: string, templateId: string) {
  if (!(await ensureSaved())) {
    toast('error', 'Could not save the current project. Resolve the storage error first.');
    return;
  }
  const p = buildProject(name.trim() || 'Untitled project', templateId);
  try {
    await dbPut(p);
  } catch {
    toast('error', 'The new project could not be stored. Free up browser storage and try again.');
    return;
  }
  loadProject(p);
  upsertMeta(p);
  toast('success', `Created project "${p.name}"`);
}

export function renameProject(name: string) {
  const p = cur();
  const clean = name.trim();
  if (!p || !clean) return;
  mutate(() => ({ name: clean }), { preview: false });
}

export async function duplicateProject(id: string) {
  const src = id === cur()?.id ? cur() : await dbGet(id);
  if (!src) return;
  const copy: Project = { ...src, id: newId(), name: `${src.name} copy`, createdAt: now(), updatedAt: now() };
  try {
    await dbPut(copy);
    await refreshProjects();
    toast('success', `Duplicated as "${copy.name}"`);
  } catch {
    toast('error', 'The project could not be duplicated. Storage may be full.');
  }
}

export function deleteProject(id: string) {
  const meta = getState().projects.find((m) => m.id === id);
  openDialog({
    title: `Delete "${meta?.name ?? 'project'}"?`,
    description: 'This permanently removes the project, its files, assets and history from this browser. Download a backup first if you need it. Clearing browser data also removes projects.',
    actions: [
      { id: 'delete', label: 'Delete project', tone: 'danger' },
      { id: 'cancel', label: 'Cancel' },
    ],
    onAction: async (action) => {
      if (action !== 'delete') return;
      await dbDelete(id);
      if (cur()?.id === id) {
        const rest = (await dbGetAll()).sort((a, b) => b.updatedAt - a.updatedAt);
        if (rest[0]) loadProject(rest[0]);
        else {
          const fresh = buildProject(getState().settings.defaultProjectName || 'My Website', 'starter');
          await dbPut(fresh);
          loadProject(fresh);
        }
      }
      await refreshProjects();
      toast('success', 'Project deleted');
    },
  });
}

export async function exportProjectZip(id?: string) {
  const p = id && id !== cur()?.id ? await dbGet(id) : cur();
  if (!p) return;
  const blob = await createZip(p.nodes);
  downloadBlob(blob, `${slugify(p.name)}.zip`);
  toast('success', 'ZIP downloaded');
}

export async function importZipAsProject(file: File) {
  let result;
  try {
    result = await importZip(file);
  } catch (e) {
    toast('error', (e as Error).message);
    return;
  }
  if (!(await ensureSaved())) {
    toast('error', 'Could not save the current project. Import cancelled to protect your work.');
    return;
  }
  const p = buildProject(result.name, 'empty');
  p.nodes = result.nodes;
  p.entry = result.entry;
  p.workspace = normalize({ ...p, workspace: { ...p.workspace, openTabs: result.entry ? [result.entry] : [], activeFile: result.entry || null } }).workspace;
  try {
    await dbPut(p);
  } catch {
    toast('error', 'The imported project could not be stored. Free up browser storage and try again.');
    return;
  }
  loadProject(p);
  upsertMeta(p);
  const fileCount = result.nodes.filter((n) => n.type === 'file').length;
  if (result.skipped.length) toast('warning', `Imported ${fileCount} files. ${result.skipped.length} unsafe or invalid entries were skipped.`);
  else toast('success', `Imported ${fileCount} files as "${p.name}"`);
}

/* ------------------------------------------------------------------ */
/* Mutations and undo                                                  */
/* ------------------------------------------------------------------ */

function mutate(patch: (p: Project) => Partial<Project>, opts: { preview?: boolean; touch?: boolean } = {}) {
  const p = cur();
  if (!p) return;
  const next: Project = { ...p, ...patch(p) };
  if (opts.touch !== false) next.updatedAt = now();
  setState({ project: next });
  dirtySeq++;
  scheduleSave();
  if (opts.preview !== false) requestPreview();
}

/** Keeps tabs, pins, entry and selection consistent with the node list. */
function pruneWorkspace(p: Project, nodes: NodeRec[], pairs: [string, string][], entry: string): Partial<Project> {
  const exists = (path: string) => nodes.some((n) => n.type === 'file' && n.path === path);
  const remap = (path: string) => (pairs.length ? mapPath(path, pairs) : path);
  const ws = p.workspace;
  const openTabs = [...new Set(ws.openTabs.map(remap))].filter(exists);
  const activeRaw = ws.activeFile ? remap(ws.activeFile) : null;
  const activeFile = activeRaw && exists(activeRaw) ? activeRaw : openTabs[0] ?? null;
  return {
    nodes,
    entry: entry && nodes.some((n) => n.path === entry) ? entry : nodes.find((n) => n.type === 'file' && n.path.endsWith('.html'))?.path ?? '',
    workspace: {
      ...ws,
      openTabs,
      pinnedTabs: ws.pinnedTabs.map(remap).filter((x) => openTabs.includes(x)),
      closedTabs: ws.closedTabs.map(remap).filter(exists),
      activeFile,
      previewPage: ws.previewPage ? remap(ws.previewPage) : entry,
    },
  };
}

interface CommitOpts {
  pairs?: [string, string][];
  trash?: TrashItem[];
  noUndo?: boolean;
  label?: string;
  selected?: string[];
}

function commit(nodes: NodeRec[], label: string, opts: CommitOpts = {}) {
  const p = cur();
  if (!p) return;
  const pairs = opts.pairs ?? [];
  const entry = pairs.length ? mapPath(p.entry, pairs) : p.entry;
  if (!opts.noUndo) setState({ undo: { label, nodes: p.nodes, entry: p.entry } });
  const pruned = pruneWorkspace(p, nodes, pairs, entry);
  mutate(() => ({ ...pruned, ...(opts.trash ? { trash: opts.trash } : {}) }), { preview: true });
  const selection = opts.selected ?? getState().explorer.selected.map((s) => (pairs.length ? mapPath(s, pairs) : s)).filter((s) => hasNode(nodes, s));
  setState((s) => ({ explorer: { ...s.explorer, selected: selection, anchor: selection[0] ?? null } }));
}

export function undoLast() {
  const u = getState().undo;
  if (!u) return;
  const p = cur();
  if (!p) return;
  setState({ undo: null });
  mutate(() => pruneWorkspace(p, u.nodes, [], u.entry), { preview: true });
  toast('info', `Undid: ${u.label}`);
}

/** Move/rename commit. If references point at moved files, asks before rewriting them. */
function commitMove(nodes: NodeRec[], pairs: [string, string][], label: string) {
  const plan = planReferenceRewrite(nodes, pairs);
  const finish = (finalNodes: NodeRec[]) => {
    commit(finalNodes, label, { pairs });
    toast('success', label, { label: 'Undo', run: undoLast });
  };
  if (plan.updates.length === 0) {
    finish(nodes);
    return;
  }
  const refs = plan.updates.reduce((a, u) => a + u.count, 0);
  openDialog({
    title: 'Update references?',
    description: `${refs} reference${refs === 1 ? '' : 's'} in ${plan.updates.length} file${plan.updates.length === 1 ? '' : 's'} point to moved or renamed files. Update them automatically? You can undo the whole change from the notification.`,
    actions: [
      { id: 'update', label: 'Update references', tone: 'primary' },
      { id: 'only', label: 'Move without updating' },
      { id: 'cancel', label: 'Cancel' },
    ],
    onAction: (id) => {
      if (id === 'cancel') return;
      finish(id === 'update' ? applyRefUpdates(nodes, plan.updates) : nodes);
    },
  });
}

/* ------------------------------------------------------------------ */
/* File operations                                                     */
/* ------------------------------------------------------------------ */

function validateTarget(dir: string, raw: string, ignorePath?: string): string | null {
  const relErr = validateRelativePath(raw);
  if (relErr) return relErr;
  const p = cur();
  if (!p) return null;
  const target = joinPath(dir, cleanPath(raw));
  if (target !== ignorePath && hasNode(p.nodes, target)) return 'A file or folder with this name already exists.';
  if (ancestorIsFile(p.nodes, target)) return 'A parent path is a file. Choose a different folder name.';
  return null;
}

export function promptNewFile(dir = '') {
  openDialog({
    title: 'New file',
    description: dir ? `Create inside "${dir}". Use / to add nested folders.` : 'Create in the project root. Use / to add nested folders, for example css/theme.css.',
    input: { label: 'File name', value: '', placeholder: 'index.html' },
    actions: [
      { id: 'create', label: 'Create file', tone: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
    validate: (v) => validateTarget(dir, v),
    onAction: (_id, v) => createFileAt(dir, v),
  });
}

export function createFileAt(dir: string, raw: string) {
  const p = cur();
  if (!p) return;
  const path = joinPath(dir, cleanPath(raw));
  const node = makeFile(path, { text: defaultContent(path) });
  commit(mergeNodes(p.nodes, [node]), 'New file', { selected: [path] });
  openFile(path);
  toast('success', `File created: ${path}`);
}

export function promptNewFolder(dir = '') {
  openDialog({
    title: 'New folder',
    description: dir ? `Create inside "${dir}". Nested folders are allowed.` : 'Create in the project root. Nested folders are allowed, for example assets/images.',
    input: { label: 'Folder name', value: '', placeholder: 'assets/images' },
    actions: [
      { id: 'create', label: 'Create folder', tone: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
    validate: (v) => validateTarget(dir, v),
    onAction: (_id, v) => createFolderAt(dir, v),
  });
}

export function createFolderAt(dir: string, raw: string) {
  const p = cur();
  if (!p) return;
  const path = joinPath(dir, cleanPath(raw));
  const folder: NodeRec = { path, type: 'folder', size: 0, updatedAt: now() };
  commit(mergeNodes(p.nodes, [folder]), 'New folder', { selected: [path] });
  setState((s) => {
    const collapsed = { ...s.explorer.collapsed };
    delete collapsed[path];
    return { explorer: { ...s.explorer, collapsed } };
  });
  toast('success', `Folder created: ${path}`);
}

export function promptRename(path: string) {
  const p = cur();
  const node = p && findNode(p.nodes, path);
  if (!p || !node) return;
  const parent = dirname(path);
  openDialog({
    title: node.type === 'folder' ? 'Rename folder' : 'Rename file',
    input: { label: 'New name', value: basename(path) },
    actions: [
      { id: 'rename', label: 'Rename', tone: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
    validate: (v) => {
      const e = validateName(v);
      if (e) return e;
      const to = joinPath(parent, v.trim());
      if (to !== path && hasNode(p.nodes, to)) return 'A file or folder with this name already exists.';
      return null;
    },
    onAction: (_id, v) => renamePath(path, v.trim()),
  });
}

export function renamePath(path: string, newName: string) {
  const p = cur();
  if (!p) return;
  const to = joinPath(dirname(path), newName);
  if (to === path) return;
  const nodes = retargetSubtree(p.nodes, path, to);
  commitMove(nodes, [[path, to]], `Renamed to ${newName}`);
}

export function promptDelete(paths: string[]) {
  const tops = topLevel(paths);
  if (!tops.length) return;
  const label = tops.length === 1 ? `"${basename(tops[0])}"` : `${tops.length} items`;
  openDialog({
    title: `Move ${label} to Trash?`,
    description: 'Deleted items stay in the Trash until you empty it, so you can restore them.',
    actions: [
      { id: 'delete', label: 'Move to Trash', tone: 'danger' },
      { id: 'cancel', label: 'Cancel' },
    ],
    onAction: (id) => {
      if (id === 'delete') trashPaths(tops);
    },
  });
}

export function trashPaths(paths: string[]) {
  const p = cur();
  if (!p) return;
  let nodes = p.nodes;
  const items: TrashItem[] = [];
  for (const path of topLevel(paths)) {
    const node = findNode(nodes, path);
    if (!node) continue;
    items.push({
      id: newId(),
      originalPath: path,
      isFolder: node.type === 'folder',
      deletedAt: now(),
      nodes: nodes.filter((n) => isUnder(n.path, path)),
    });
    nodes = removeSubtree(nodes, path);
  }
  if (!items.length) return;
  commit(nodes, 'Moved to Trash', { trash: [...items, ...p.trash], noUndo: true, selected: [] });
  const ids = items.map((i) => i.id);
  toast('info', `${items.length} item${items.length === 1 ? '' : 's'} moved to Trash`, {
    label: 'Restore',
    run: () => ids.forEach((id) => restoreTrash(id)),
  });
}

export function restoreTrash(id: string) {
  const p = cur();
  const item = p?.trash.find((t) => t.id === id);
  if (!p || !item) return;
  let dir = dirname(item.originalPath);
  if (dir && !hasNode(p.nodes, dir)) dir = '';
  const name = uniqueName(p.nodes, dir, basename(item.originalPath), item.isFolder, 'paren');
  const to = joinPath(dir, name);
  const restored = retargetSubtree(item.nodes, item.originalPath, to);
  commit(mergeNodes(p.nodes, restored), 'Restored', {
    trash: p.trash.filter((t) => t.id !== id),
    noUndo: true,
    selected: [to],
  });
  toast('success', `Restored ${to}`);
}

export function emptyTrash() {
  const p = cur();
  if (!p || !p.trash.length) return;
  openDialog({
    title: 'Empty Trash?',
    description: `${p.trash.length} item${p.trash.length === 1 ? '' : 's'} will be permanently deleted. This cannot be undone.`,
    actions: [
      { id: 'empty', label: 'Empty Trash', tone: 'danger' },
      { id: 'cancel', label: 'Cancel' },
    ],
    onAction: (id) => {
      if (id !== 'empty') return;
      mutate(() => ({ trash: [] }), { preview: false });
      toast('success', 'Trash emptied');
    },
  });
}

export function duplicatePaths(paths: string[]) {
  const p = cur();
  if (!p) return;
  let nodes = p.nodes;
  const created: string[] = [];
  for (const path of topLevel(paths)) {
    const node = findNode(nodes, path);
    if (!node) continue;
    const dir = dirname(path);
    const name = uniqueName(nodes, dir, basename(path), node.type === 'folder', 'copy');
    const to = joinPath(dir, name);
    nodes = mergeNodes(nodes, retargetSubtree(nodes.filter((n) => isUnder(n.path, path)), path, to));
    created.push(to);
  }
  if (!created.length) return;
  commit(nodes, 'Duplicated', { selected: created });
  if (created.length === 1 && findNode(nodes, created[0])?.type === 'file') openFile(created[0]);
  toast('success', `Duplicated ${basename(topLevel(paths)[0] ?? '')}`);
}

export function setClipboard(mode: 'copy' | 'cut', paths: string[]) {
  const tops = topLevel(paths);
  if (!tops.length) return;
  setState((s) => ({ explorer: { ...s.explorer, clipboard: { mode, paths: tops } } }));
  toast('info', `${tops.length} item${tops.length === 1 ? '' : 's'} ${mode === 'cut' ? 'cut' : 'copied'}`);
}

export function pasteInto(dest: string) {
  const clip = getState().explorer.clipboard;
  if (!clip) {
    toast('info', 'Nothing to paste. Copy or cut an item first.');
    return;
  }
  transferNodes(clip.paths, dest, clip.mode === 'cut' ? 'move' : 'copy', () => {
    if (clip.mode === 'cut') setState((s) => ({ explorer: { ...s.explorer, clipboard: null } }));
  });
}

/** Moves or copies nodes into `dest`, asking how to resolve name conflicts. */
export function transferNodes(paths: string[], dest: string, mode: 'move' | 'copy', done?: () => void) {
  const p = cur();
  if (!p) return;
  const plan = planTransfer(p.nodes, paths, dest, mode);
  if (plan.error) {
    toast('error', plan.error);
    return;
  }
  if (!plan.items.length) return;
  const run = (policy: 'replace' | 'keep' | 'skip') => {
    const latest = cur();
    if (!latest) return;
    const res = executeTransfer(latest.nodes, plan.items as TransferItem[], mode, policy, dest);
    done?.();
    if (mode === 'move') {
      commitMove(res.nodes, res.pairs, `Moved ${res.pairs.length} item${res.pairs.length === 1 ? '' : 's'}`);
    } else {
      commit(res.nodes, 'Copied', { selected: res.created });
      toast('success', `Copied ${res.created.length} item${res.created.length === 1 ? '' : 's'}`);
    }
  };
  const conflicts = plan.items.filter((i) => i.conflict).length;
  if (!conflicts) {
    run('keep');
    return;
  }
  openConflictDialog(conflicts, run);
}

function openConflictDialog(count: number, run: (policy: 'replace' | 'keep' | 'skip') => void) {
  openDialog({
    title: 'Name conflict',
    description: `${count} item${count === 1 ? ' already exists' : 's already exist'} in the destination. Choose how to resolve this.`,
    actions: [
      { id: 'replace', label: 'Replace existing', tone: 'danger' },
      { id: 'keep', label: 'Keep both' },
      { id: 'skip', label: 'Skip duplicates' },
      { id: 'cancel', label: 'Cancel' },
    ],
    onAction: (id) => {
      if (id === 'cancel') return;
      run(id as 'replace' | 'keep' | 'skip');
    },
  });
}

/** Adds incoming nodes (uploads, folder imports) with conflict handling for existing files. */
export function addIncoming(incoming: NodeRec[], label: string) {
  const p = cur();
  if (!p || !incoming.length) return;
  const existingFiles = new Set(p.nodes.filter((n) => n.type === 'file').map((n) => n.path));
  const conflicts = incoming.filter((n) => n.type === 'file' && existingFiles.has(n.path));
  const apply = (policy: 'replace' | 'keep' | 'skip') => {
    const latest = cur();
    if (!latest) return;
    let nodes = latest.nodes;
    const conflictSet = new Set(conflicts.map((c) => c.path));
    const add: NodeRec[] = [];
    for (const n of incoming) {
      if (n.type === 'file' && conflictSet.has(n.path)) {
        if (policy === 'skip') continue;
        if (policy === 'keep') {
          const dir = dirname(n.path);
          const name = uniqueName(nodes.concat(add), dir, basename(n.path), false, 'paren');
          add.push({ ...n, path: joinPath(dir, name) });
          continue;
        }
      }
      add.push(n);
    }
    nodes = mergeNodes(nodes.filter((n) => !(policy === 'replace' && conflictSet.has(n.path) && n.type === 'file')), add.filter((n) => n.type === 'folder' ? !hasNode(nodes, n.path) : true));
    const fileCount = add.filter((n) => n.type === 'file').length;
    commit(nodes, label, { selected: add.filter((n) => n.type === 'file').slice(0, 1).map((n) => n.path) });
    toast('success', `${label}: ${fileCount} file${fileCount === 1 ? '' : 's'} added`, { label: 'Undo', run: undoLast });
  };
  if (!conflicts.length) apply('keep');
  else
    openConflictDialog(conflicts.length, (policy) => {
      apply(policy);
    });
}

/** Files from the OS (upload or drag and drop). `relPath` may include folders. */
export async function uploadFiles(files: File[], dest: string, relPath: (f: File) => string = (f) => f.name) {
  const incoming: NodeRec[] = [];
  let skipped = 0;
  for (const f of files) {
    const rel = cleanPath(relPath(f));
    const path = joinPath(dest, rel);
    const err = validateImportPath(path) ?? validateName(basename(path));
    if (err || !rel) {
      skipped++;
      continue;
    }
    try {
      incoming.push(await fileToNode(f, path));
    } catch {
      skipped++;
    }
  }
  const p = cur();
  if (p) {
    const withParents = mergeNodes([], incoming);
    const folders = withParents.filter((n) => n.type === 'folder' && !hasNode(p.nodes, n.path));
    addIncoming([...folders, ...incoming], 'Upload');
  }
  if (skipped) toast('warning', `${skipped} file${skipped === 1 ? ' was' : 's were'} skipped because the name or content was invalid.`);
}

export function importFolderFiles(files: File[]) {
  if (!files.length) return;
  const root = files[0].webkitRelativePath?.split('/')[0] ?? '';
  void uploadFiles(files, '', (f) => f.webkitRelativePath || f.name).then(() => {
    if (root) toast('info', `Folder "${root}" imported`);
  });
}

export function replaceAsset(path: string, file: File) {
  const p = cur();
  if (!p) return;
  void fileToNode(file, path).then((node) => {
    const latest = cur();
    if (!latest) return;
    commit(mergeNodes(latest.nodes, [node]), 'Asset replaced', { selected: [path] });
    toast('success', `Replaced ${basename(path)}`);
  });
}

export function setEntry(path: string) {
  const p = cur();
  const node = p && findNode(p.nodes, path);
  if (!p || !node || node.type !== 'file' || fileKind(path) !== 'html') {
    toast('error', 'Only HTML files can be the homepage.');
    return;
  }
  mutate(() => ({ entry: path }), { preview: false });
  navigatePreview(path);
  toast('success', `${path} is now the homepage`);
}

export function updateText(path: string, text: string) {
  const p = cur();
  if (!p) return;
  const node = p.nodes.find((n) => n.path === path);
  if (!node || node.text === text) return;
  const nodes = p.nodes.map((n) => (n.path === path ? { ...n, text, size: text.length, updatedAt: now() } : n));
  setState({ project: { ...p, nodes, updatedAt: now() } });
  dirtySeq++;
  scheduleSave();
  requestPreview();
}

/* ------------------------------------------------------------------ */
/* Tabs and selection                                                  */
/* ------------------------------------------------------------------ */

export function openFile(path: string) {
  const p = cur();
  const node = p && findNode(p.nodes, path);
  if (!p || !node || node.type !== 'file') return;
  if (window.matchMedia("(max-width: 767px)").matches) {
    if (getState().prefs.sidebarOpen) setPrefs({sidebarOpen:false});
    setState({mobileView:"editor"});
  }
  const ws = p.workspace;
  const openTabs = ws.openTabs.includes(path) ? ws.openTabs : [...ws.openTabs, path];
  mutate(() => ({ workspace: { ...ws, openTabs, activeFile: path, closedTabs: ws.closedTabs.filter((x) => x !== path) } }), {
    preview: false,
    touch: false,
  });
  setState((s) => ({ explorer: { ...s.explorer, selected: [path], anchor: path } }));
}

export function revealLine(path: string, line: number) {
  openFile(path);
  setState({ reveal: { path, line, token: now() } });
}

function setTabs(openTabs: string[], activeFile: string | null, closed: string[], pinned?: string[]) {
  const p = cur();
  if (!p) return;
  const ws = p.workspace;
  mutate(
    () => ({
      workspace: {
        ...ws,
        openTabs,
        activeFile,
        pinnedTabs: pinned ?? ws.pinnedTabs.filter((x) => openTabs.includes(x)),
        closedTabs: [...closed, ...ws.closedTabs.filter((x) => !closed.includes(x))].slice(0, 25),
      },
    }),
    { preview: false, touch: false },
  );
}

export function closeTab(path: string) {
  const p = cur();
  if (!p || !p.workspace.openTabs.includes(path)) return;
  const tabs = p.workspace.openTabs;
  const idx = tabs.indexOf(path);
  const next = tabs.filter((x) => x !== path);
  const active = p.workspace.activeFile === path ? next[Math.min(idx, next.length - 1)] ?? null : p.workspace.activeFile;
  setTabs(next, active, [path]);
}

export function closeOtherTabs(path: string) {
  const p = cur();
  if (!p) return;
  const others = p.workspace.openTabs.filter((x) => x !== path && !p.workspace.pinnedTabs.includes(x));
  setTabs(p.workspace.openTabs.filter((x) => !others.includes(x)), path, others);
}

export function closeTabsToRight(path: string) {
  const p = cur();
  if (!p) return;
  const i = p.workspace.openTabs.indexOf(path);
  const right = p.workspace.openTabs.slice(i + 1).filter((x) => !p.workspace.pinnedTabs.includes(x));
  setTabs(p.workspace.openTabs.filter((x) => !right.includes(x)), path, right);
}

export function closeAllTabs() {
  const p = cur();
  if (!p) return;
  const closing = p.workspace.openTabs.filter((x) => !p.workspace.pinnedTabs.includes(x));
  const keep = p.workspace.openTabs.filter((x) => p.workspace.pinnedTabs.includes(x));
  setTabs(keep, keep[0] ?? null, closing);
}

export function reopenClosedTab() {
  const p = cur();
  if (!p) return;
  const path = p.workspace.closedTabs.find((x) => findNode(p.nodes, x)?.type === 'file');
  if (!path) {
    toast('info', 'No recently closed tabs.');
    return;
  }
  openFile(path);
  mutate((pr) => ({ workspace: { ...pr.workspace, closedTabs: pr.workspace.closedTabs.filter((x) => x !== path) } }), { preview: false, touch: false });
}

export function togglePinTab(path: string) {
  const p = cur();
  if (!p) return;
  const pinned = p.workspace.pinnedTabs.includes(path)
    ? p.workspace.pinnedTabs.filter((x) => x !== path)
    : [...p.workspace.pinnedTabs, path];
  setTabs(p.workspace.openTabs, p.workspace.activeFile, [], pinned);
}

export function moveTab(path: string, toIndex: number) {
  const p = cur();
  if (!p) return;
  const tabs = p.workspace.openTabs.filter((x) => x !== path);
  const from = p.workspace.openTabs.indexOf(path);
  if (from < 0) return;
  tabs.splice(Math.max(0, Math.min(toIndex, tabs.length)), 0, path);
  setTabs(tabs, p.workspace.activeFile, []);
}

export function setExplorer(patch: Partial<import('./store').ExplorerState>) {
  setState((s) => ({ explorer: { ...s.explorer, ...patch } }));
}

export function toggleFolder(path: string) {
  setState((s) => {
    const collapsed = { ...s.explorer.collapsed };
    if (collapsed[path]) delete collapsed[path];
    else collapsed[path] = true;
    return { explorer: { ...s.explorer, collapsed } };
  });
}

export function collapseAll() {
  const p = cur();
  if (!p) return;
  const collapsed: Record<string, true> = {};
  for (const n of p.nodes) if (n.type === 'folder') collapsed[n.path] = true;
  setExplorer({ collapsed });
}

export function expandAll() {
  setExplorer({ collapsed: {} });
}

/** Selection with Ctrl/Cmd (toggle) and Shift (range over visible rows). */
export function selectPath(path: string, mode: 'replace' | 'toggle' | 'range', visiblePaths: string[] = []) {
  const { explorer } = getState();
  if (mode === 'toggle') {
    const has = explorer.selected.includes(path);
    setExplorer({
      selected: has ? explorer.selected.filter((x) => x !== path) : [...explorer.selected, path],
      anchor: path,
    });
  } else if (mode === 'range' && explorer.anchor) {
    const a = visiblePaths.indexOf(explorer.anchor);
    const b = visiblePaths.indexOf(path);
    if (a < 0 || b < 0) setExplorer({ selected: [path], anchor: path });
    else {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      setExplorer({ selected: visiblePaths.slice(lo, hi + 1) });
    }
  } else {
    setExplorer({ selected: [path], anchor: path });
  }
}

/* ------------------------------------------------------------------ */
/* Clipboard and downloads                                             */
/* ------------------------------------------------------------------ */

export async function copyText(text: string, message = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    toast('success', message);
  } catch {
    toast('error', 'The browser blocked clipboard access.');
  }
}

export function projectPathOf(path: string): string {
  const p = cur();
  return `${p?.name ?? 'project'}/${path}`;
}

function zipNamer(tops: string[]) {
  return (p: string) => {
    const top = tops.find((t) => isUnder(p, t));
    if (top === undefined) return null;
    const base = dirname(top);
    return base ? p.slice(base.length + 1) : p;
  };
}

export async function downloadPaths(paths: string[]) {
  const p = cur();
  if (!p) return;
  const tops = topLevel(paths).filter((x) => findNode(p.nodes, x));
  if (!tops.length) return;
  if (tops.length === 1) {
    const node = findNode(p.nodes, tops[0])!;
    if (node.type === 'file') {
      downloadBlob(nodeBlob(node), basename(tops[0]));
      toast('success', `Downloaded ${basename(tops[0])}`);
      return;
    }
  }
  const sub = p.nodes.filter((n) => tops.some((t) => isUnder(n.path, t)));
  const blob = await createZip(sub, zipNamer(tops));
  const name = tops.length === 1 ? `${basename(tops[0])}.zip` : `${slugify(p.name)}-selection.zip`;
  downloadBlob(blob, name);
  toast('success', `ZIP downloaded: ${name}`);
}

export async function downloadProjectZip() {
  const p = cur();
  if (!p) return;
  downloadBlob(await createZip(p.nodes), `${slugify(p.name)}.zip`);
  toast('success', 'Project ZIP downloaded');
}

export async function downloadByKind(kinds: string[], label: string) {
  const p = cur();
  if (!p) return;
  const files = p.nodes.filter((n) => n.type === 'file' && kinds.includes(fileKind(n.path)));
  if (!files.length) {
    toast('info', `No ${label} files in this project.`);
    return;
  }
  const blob = await createZip(files);
  downloadBlob(blob, `${slugify(p.name)}-${label}.zip`);
  toast('success', `${label.toUpperCase()} files downloaded`);
}

export async function downloadCurrentFile() {
  const p = cur();
  const path = p?.workspace.activeFile;
  if (!p || !path) {
    toast('info', 'Open a file first.');
    return;
  }
  await downloadPaths([path]);
}

export async function exportMinified() {
  const p = cur();
  if (!p) return;
  let failures = 0;
  const nodes = await Promise.all(
    p.nodes.map(async (n) => {
      if (n.type !== 'file' || n.text === undefined) return n;
      try {
        return { ...n, text: await minifySource(n.path, n.text) };
      } catch {
        failures++;
        return n;
      }
    }),
  );
  downloadBlob(await createZip(nodes), `${slugify(p.name)}.min.zip`);
  toast(failures ? 'warning' : 'success', failures ? `Minified ZIP downloaded. ${failures} file(s) could not be minified and were kept unchanged.` : 'Minified ZIP downloaded');
}

export async function exportStandalone() {
  const p = cur();
  if (!p) return;
  if (!p.entry) {
    toast('error', 'Set an HTML homepage before exporting.');
    return;
  }
  const out = await buildDocument({ nodes: p.nodes, entry: p.entry, page: p.entry, mode: 'standalone' });
  const external = out.resources.filter((r) => r.status === 'external');
  const missing = out.resources.filter((r) => r.status === 'missing');
  const notes = [
    external.length ? `${external.length} external reference(s) remain links to the internet (e.g. ${external.slice(0, 2).map((r) => r.ref).join(', ')}).` : '',
    missing.length ? `${missing.length} local file(s) are missing and cannot be embedded.` : '',
    'Other HTML pages are not included in a single-file export.',
  ].filter(Boolean);
  openDialog({
    title: 'Export standalone HTML',
    description: `Local CSS, JavaScript, images and fonts are embedded in one HTML file. ${notes.join(' ')}`,
    actions: [
      { id: 'export', label: 'Download HTML', tone: 'primary' },
      { id: 'cancel', label: 'Cancel' },
    ],
    onAction: (id) => {
      if (id !== 'export') return;
      downloadBlob(new Blob([out.html], { type: 'text/html' }), `${slugify(p.name)}.html`);
      toast('success', 'Standalone HTML downloaded');
    },
  });
}

/* ------------------------------------------------------------------ */
/* Preview                                                             */
/* ------------------------------------------------------------------ */

export function requestPreview(immediate = false) {
  if (immediate) {
    void runPreview(true);
    return;
  }
  if (!getState().settings.autoRun) return;
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(() => void runPreview(false), Math.max(150, getState().settings.autoRunDelay));
}

export async function runPreview(manual: boolean) {
  const p = cur();
  if (!p) return;
  window.clearTimeout(previewTimer);
  const seq = ++previewSeq;
  const st = getState();
  if (manual && st.settings.clearConsoleOnRun) clearConsole();
  setState((s) => ({ preview: { ...s.preview, loading: true, error: null } }));
  let page = getState().preview.page;
  if (!page || !p.nodes.some((n) => n.path === page && fileKind(n.path) === 'html')) page = p.entry;
  try {
    const out = await buildDocument({
      nodes: p.nodes,
      entry: p.entry,
      page,
      mode: 'preview',
      scroll: getState().settings.preserveScroll ? scrollMemory[page] ?? null : null,
    });
    if (seq !== previewSeq) return;
    const history = getState().preview.history;
    const hist = history.length ? history : out.page ? [out.page] : [];
    setState((s) => ({
      preview: {
        ...s.preview,
        build: out,
        page: out.page || page,
        history: hist,
        index: s.preview.index < 0 ? hist.length - 1 : s.preview.index,
        loading: false,
        error: null,
      },
      issues: out.issues,
      resources: out.resources,
    }));
    if (manual) {
      pushConsole('system', `Preview run · ${out.resources.length} resource references · ${out.issues.length} problem(s)`);
    }
  } catch (e) {
    if (seq !== previewSeq) return;
    setState((s) => ({ preview: { ...s.preview, loading: false, error: (e as Error)?.message ?? 'Preview failed' } }));
    pushConsole('system', `Preview failed: ${(e as Error)?.message ?? 'unknown error'}`);
  }
}

export function navigatePreview(path: string, push = true) {
  setState((s) => {
    let { history, index } = s.preview;
    if (!history.length) history = [s.preview.page || path];
    if (push) {
      history = [...history.slice(0, index + 1), path];
      index = history.length - 1;
    }
    return { preview: { ...s.preview, page: path, history, index } };
  });
  void runPreview(false);
}

export function previewBack() {
  const { history, index } = getState().preview;
  if (index <= 0) return;
  const i = index - 1;
  setState((s) => ({ preview: { ...s.preview, index: i, page: history[i] } }));
  void runPreview(false);
}

export function previewForward() {
  const { history, index } = getState().preview;
  if (index >= history.length - 1) return;
  const i = index + 1;
  setState((s) => ({ preview: { ...s.preview, index: i, page: history[i] } }));
  void runPreview(false);
}

export function previewHome() {
  const p = cur();
  if (p?.entry) navigatePreview(p.entry);
}

export function previewRefresh(hard: boolean) {
  if (hard) {
    clearAssetCache();
    Object.keys(scrollMemory).forEach((k) => delete scrollMemory[k]);
  }
  setState((s) => ({ preview: { ...s.preview, key: s.preview.key + 1 } }));
  void runPreview(true);
}

export function openPreviewInNewTab() {
  const p = cur();
  if (!p) return;
  void buildDocument({ nodes: p.nodes, entry: p.entry, page: getState().preview.page, mode: 'standalone' }).then((out) => {
    const url = URL.createObjectURL(new Blob([out.html], { type: 'text/html' }));
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
}

export function rememberScroll(page: string, x: number, y: number) {
  scrollMemory[page] = { x, y };
}

/* ------------------------------------------------------------------ */
/* Console                                                             */
/* ------------------------------------------------------------------ */

export function pushConsole(level: ConsoleMsg['level'], text: string) {
  const msg: ConsoleMsg = { id: ++consoleSeq, time: now(), level, text: text.slice(0, 5000) };
  setState((s) => {
    let messages = [...s.console.messages, msg];
    if (messages.length > 1000) messages = messages.slice(-1000);
    return {
      console: {
        ...s.console,
        messages,
        errors: s.console.errors + (level === 'error' ? 1 : 0),
        warnings: s.console.warnings + (level === 'warn' ? 1 : 0),
      },
    };
  });
}

export function clearConsole() {
  setState((s) => ({ console: { ...s.console, messages: [], errors: 0, warnings: 0 } }));
}

export function setConsole(patch: Partial<import('./store').ConsoleState>) {
  setState((s) => ({ console: { ...s.console, ...patch } }));
}

export function handlePreviewMessage(d: { kind: string; level?: string; args?: string[]; path?: string; x?: number; y?: number }) {
  switch (d.kind) {
    case 'console': {
      const level = (d.level === 'table' ? 'table' : d.level === 'warn' ? 'warn' : d.level === 'error' ? 'error' : d.level === 'info' ? 'info' : d.level === 'debug' ? 'debug' : 'log') as ConsoleMsg['level'];
      pushConsole(level, (d.args ?? []).join(' '));
      break;
    }
    case 'clear':
      clearConsole();
      break;
    case 'nav':
      if (d.path) {
        const [path, hash] = [d.path.split('#')[0], d.path.includes('#') ? '#' + d.path.split('#')[1] : ''];
        navigatePreview(path);
        if (hash) pushConsole('system', `Navigated to ${path}${hash}`);
      }
      break;
    case 'scroll': {
      const page = getState().preview.page;
      if (page && d.x !== undefined && d.y !== undefined) rememberScroll(page, d.x, d.y);
      break;
    }
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* Code utilities and project helpers                                  */
/* ------------------------------------------------------------------ */

/** Moves inline <style> or <script> blocks from the active HTML file into a new linked file. */
export function extractInline(kind: 'css' | 'js') {
  const p = cur();
  const path = p?.workspace.activeFile;
  const node = p && path ? findNode(p.nodes, path) : undefined;
  if (!p || !path || !node || node.text === undefined || fileKind(path) !== 'html') {
    toast('info', 'Open an HTML file to extract its inline code.');
    return;
  }
  const re = kind === 'css' ? /<style\b[^>]*>([\s\S]*?)<\/style>/gi : /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  const blocks: string[] = [];
  const stripped = node.text.replace(re, (_m, body: string) => {
    if (body.trim()) blocks.push(body.trim());
    return '';
  });
  if (!blocks.length) {
    toast('info', `No inline ${kind === 'css' ? 'style' : 'script'} blocks found.`);
    return;
  }
  const dir = dirname(path);
  const fileName = uniqueName(p.nodes, dir, kind === 'css' ? 'styles.css' : 'script.js', false);
  const newPath = joinPath(dir, fileName);
  const tag = kind === 'css' ? `<link rel="stylesheet" href="${fileName}">` : `<script src="${fileName}" defer></script>`;
  let html = stripped;
  if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `  ${tag}\n</head>`);
  else html = `${tag}\n${html}`;
  const updated: NodeRec = { ...node, text: html, size: html.length, updatedAt: now() };
  const created = makeFile(newPath, { text: blocks.join('\n\n') + '\n' });
  commit(mergeNodes(p.nodes.filter((n) => n.path !== path), [updated, created]), 'Extracted inline code', { selected: [newPath] });
  toast('success', `Moved inline ${kind === 'css' ? 'CSS' : 'JavaScript'} to ${newPath}`);
}

/** Adds or removes a library tag on the homepage. */
export function toggleLibrary(id: string) {
  const p = cur();
  const lib = LIBRARIES.find((l) => l.id === id);
  const entry = p?.entry ? findNode(p.nodes, p.entry) : undefined;
  if (!p || !lib || !entry || entry.text === undefined) {
    toast('error', 'Create an HTML homepage before adding libraries.');
    return;
  }
  let text = entry.text;
  const marker = `data-hv-lib="${id}"`;
  if (text.includes(marker)) {
    text = text.split('\n').filter((line) => !line.includes(marker)).join('\n');
    text = text.replace(/\s*<\/script>(?=\s*\n)/g, (m) => m);
    toast('info', `${lib.name} removed from ${p.entry}`);
  } else {
    const block = lib.tags.map((t) => `  ${t}`).join('\n');
    text = /<\/head>/i.test(text) ? text.replace(/<\/head>/i, `${block}\n</head>`) : `${block}\n${text}`;
    toast('success', `${lib.name} added to ${p.entry}`);
  }
  updateText(p.entry, text);
  requestPreview(true);
}

export function libraryEnabled(id: string): boolean {
  const p = cur();
  const entry = p?.entry ? findNode(p.nodes, p.entry) : undefined;
  return !!entry?.text?.includes(`data-hv-lib="${id}"`);
}

export function isExternalTemplate(id: string): boolean {
  return TEMPLATES.find((t) => t.id === id)?.external ?? false;
}

/** Storage used by the project and assets. */
export function projectStats() {
  const p = cur();
  if (!p) return { files: 0, folders: 0, size: 0, assets: 0 };
  return {
    files: p.nodes.filter((n) => n.type === 'file').length,
    folders: p.nodes.filter((n) => n.type === 'folder').length,
    size: p.nodes.reduce((a, n) => a + n.size, 0),
    assets: p.nodes.filter((n) => n.type === 'file' && !isEditableKind(fileKind(n.path))).length,
  };
}

/** Explorer rows for the current state (memoized by callers). */
export function explorerRows(): ReturnType<typeof buildRows> {
  const s = getState();
  if (!s.project) return [];
  return buildRows(s.project.nodes, { collapsed: s.explorer.collapsed, sort: s.explorer.sort, query: s.explorer.query, group: s.explorer.group });
}

export { groupOf, isExternalRef, DEFAULT_SETTINGS, type Issue, type DialogAction };

/** Replaces an asset's content from a File with the same path. */
export async function replaceFromFile(path: string, file: File) {
  replaceAsset(path, file);
}

/** Binary-aware node creation for drops of unknown content. */
export function nodeFromBytes(path: string, bytes: Uint8Array): NodeRec {
  return bytesToNode(path, bytes);
}

export { nodeBlob, toast as notify, isQuotaError, validateName, validateRelativePath, resolveTheme };
export type { Settings, Prefs, PanelId, LayoutId, ConsoleTab, ModalState };
export { importZip, saveSettings };
