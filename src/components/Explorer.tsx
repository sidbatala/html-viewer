import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import {
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  EllipsisVertical,
  ExternalLink,
  FilePlus,
  Eye,
  FolderPlus,
  FolderUp,
  Home,
  Info,
  Minimize2,
  Pencil,
  RefreshCw,
  Scissors,
  Trash2,
  Upload,
  Undo2,
  Search,
  FolderOpen,
  Expand,
  Star,
  RotateCcw,
  Check,
} from 'lucide-react';
import { getState, NONE, setState, useStore, type MenuItem } from '../store';
import * as A from '../actions';
import { buildRows, GROUPS, findNode, isUnder, type Group } from '../lib/fsops';
import { basename, dirname, fileKind, formatBytes, isEditableKind, mimeFor, validateRelativePath } from '../lib/path';
import { FileIcon } from './FileIcon';
import { joinPath } from '../lib/fsops';
import { nodeBlob } from '../lib/archive';
import type { SortKey } from '../lib/types';

const GROUP_LABELS: Record<Group, string> = {
  all: 'All types',
  html: 'HTML',
  css: 'CSS',
  js: 'JavaScript',
  media: 'Media & fonts',
  data: 'Data',
  other: 'Other',
};

const DRAG_TYPE = 'application/x-hv-paths';
const UPLOAD_EVENT = 'hv:upload';

/** Requests a file picker for the given folder (used by context menus). */
export function requestUpload(dest: string) {
  window.dispatchEvent(new CustomEvent(UPLOAD_EVENT, { detail: dest }));
}

function fmtDate(t: number) {
  return new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function Explorer() {
  const nodes = useStore((s) => s.project?.nodes);
  const collapsed = useStore((s) => s.explorer.collapsed);
  const sort = useStore((s) => s.explorer.sort);
  const query = useStore((s) => s.explorer.query);
  const group = useStore((s) => s.explorer.group);
  const selected = useStore((s) => s.explorer.selected);
  const clipboard = useStore((s) => s.explorer.clipboard);
  const activeFile = useStore((s) => s.project?.workspace.activeFile ?? null);
  const entry = useStore((s) => s.project?.entry ?? '');
  const trash = useStore((s) => s.project?.trash ?? NONE);
  const projectName = useStore((s) => s.project?.name ?? '');

  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [focusPath, setFocusPath] = useState<string | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const pressTimer = useRef<number | undefined>(undefined);
  const uploadDest = useRef('');
  const uploadRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(
    () => (nodes ? buildRows(nodes, { collapsed, sort, query, group }) : []),
    [nodes, collapsed, sort, query, group],
  );
  const visiblePaths = useMemo(() => rows.map((r) => r.path), [rows]);

  useEffect(() => {
    folderRef.current?.setAttribute('webkitdirectory', '');
  }, []);

  useEffect(() => {
    const onUpload = (e: Event) => {
      uploadDest.current = (e as CustomEvent<string>).detail ?? '';
      uploadRef.current?.click();
    };
    window.addEventListener(UPLOAD_EVENT, onUpload);
    return () => window.removeEventListener(UPLOAD_EVENT, onUpload);
  }, []);

  const selectedFolder = () => {
    const first = selected[0];
    const node = first && nodes ? findNode(nodes, first) : undefined;
    if (!node) return '';
    return node.type === 'folder' ? node.path : dirname(node.path);
  };

  const cutPaths = new Set(clipboard?.mode === 'cut' ? clipboard.paths : []);

  const openRow = (path: string) => {
    const node = nodes && findNode(nodes, path);
    if (!node) return;
    if (node.type === 'folder') A.toggleFolder(path);
    else A.openFile(path);
  };

  const onRowClick = (e: MouseEvent, path: string) => {
    if (e.shiftKey) A.selectPath(path, 'range', visiblePaths);
    else if (e.ctrlKey || e.metaKey) A.selectPath(path, 'toggle');
    else {
      A.selectPath(path, 'replace');
      const node = nodes && findNode(nodes, path);
      if (node?.type === 'folder') A.toggleFolder(path);
      else A.openFile(path);
    }
  };

  const showPreview = () => {
    const s = getState();
    if (s.prefs.layout === 'editor' || s.prefs.layout === 'zen') A.setLayout('split');
    A.openPanel('explorer');
  };

  const itemsFor = (path: string | null): MenuItem[] => {
    const s = getState();
    const paths = s.explorer.selected.length && (!path || s.explorer.selected.includes(path)) ? s.explorer.selected : path ? [path] : [];
    const node = path && s.project ? findNode(s.project.nodes, path) : undefined;
    const multi = paths.length > 1;
    if (!path || !node) {
      return [
        { id: 'nf', label: 'New file', icon: FilePlus, run: () => A.promptNewFile('') },
        { id: 'nd', label: 'New folder', icon: FolderPlus, run: () => A.promptNewFolder('') },
        { id: 'up', label: 'Upload files here', icon: Upload, run: () => requestUpload('') },
        { id: 'paste', label: 'Paste', icon: ClipboardPaste, disabled: !s.explorer.clipboard, run: () => A.pasteInto('') },
      ];
    }
    if (node.type === 'folder') {
      const collapsedNow = !!s.explorer.collapsed[path];
      return [
        { id: 'nf', label: 'New file', icon: FilePlus, run: () => A.promptNewFile(path) },
        { id: 'nd', label: 'New folder', icon: FolderPlus, run: () => A.promptNewFolder(path) },
        { id: 'up', label: 'Upload here', icon: Upload, run: () => requestUpload(path) },
        { id: 'sep1', label: '', separator: true },
        { id: 'ren', label: 'Rename', icon: Pencil, shortcut: 'F2', run: () => A.promptRename(path) },
        { id: 'dup', label: 'Duplicate', icon: Copy, run: () => A.duplicatePaths([path]) },
        { id: 'toggle', label: collapsedNow ? 'Expand' : 'Collapse', icon: collapsedNow ? Expand : Minimize2, run: () => A.toggleFolder(path) },
        { id: 'sep2', label: '', separator: true },
        { id: 'cut', label: 'Cut', icon: Scissors, shortcut: 'Ctrl+X', run: () => A.setClipboard('cut', paths) },
        { id: 'copy', label: 'Copy', icon: Copy, shortcut: 'Ctrl+C', run: () => A.setClipboard('copy', paths) },
        { id: 'paste', label: 'Paste', icon: ClipboardPaste, shortcut: 'Ctrl+V', disabled: !s.explorer.clipboard, run: () => A.pasteInto(path) },
        { id: 'sep3', label: '', separator: true },
        { id: 'dl', label: 'Download folder (ZIP)', icon: Download, run: () => void A.downloadPaths(paths) },
        { id: 'cp', label: 'Copy relative path', icon: Copy, run: () => void A.copyText(path, 'Path copied') },
        { id: 'del', label: multi ? `Delete ${paths.length} items` : 'Delete folder', icon: Trash2, shortcut: 'Del', danger: true, run: () => A.promptDelete(paths) },
      ];
    }
    const isHtml = fileKind(path) === 'html';
    return [
      { id: 'open', label: 'Open', icon: FolderOpen, run: () => A.openFile(path) },
      { id: 'split', label: 'Open in split editor', icon: Eye, run: () => { A.openFile(path); showPreview(); } },
      ...(isHtml
        ? [
            { id: 'prev', label: 'Open in preview', icon: ExternalLink, run: () => { A.navigatePreview(path); showPreview(); } },
            { id: 'home', label: entry === path ? 'Homepage (current)' : 'Set as homepage', icon: Home, disabled: entry === path, run: () => A.setEntry(path) },
          ]
        : []),
      { id: 'sep1', label: '', separator: true },
      { id: 'ren', label: 'Rename', icon: Pencil, shortcut: 'F2', run: () => A.promptRename(path) },
      { id: 'dup', label: 'Duplicate', icon: Copy, run: () => A.duplicatePaths(paths) },
      { id: 'cut', label: 'Cut', icon: Scissors, shortcut: 'Ctrl+X', run: () => A.setClipboard('cut', paths) },
      { id: 'copy', label: 'Copy', icon: Copy, shortcut: 'Ctrl+C', run: () => A.setClipboard('copy', paths) },
      { id: 'move', label: 'Move to folder…', icon: FolderUp, run: () => moveDialog(paths) },
      { id: 'sep2', label: '', separator: true },
      { id: 'cp', label: 'Copy relative path', icon: Copy, run: () => void A.copyText(path, 'Path copied') },
      { id: 'cpp', label: 'Copy project path', icon: Copy, run: () => void A.copyText(A.projectPathOf(path), 'Project path copied') },
      { id: 'dl', label: multi ? 'Download selected (ZIP)' : 'Download', icon: Download, run: () => void A.downloadPaths(paths) },
      { id: 'info', label: 'File information', icon: Info, run: () => info(path) },
      { id: 'sep3', label: '', separator: true },
      { id: 'del', label: multi ? `Delete ${paths.length} items` : 'Delete', icon: Trash2, shortcut: 'Del', danger: true, run: () => A.promptDelete(paths) },
    ];
  };

  const info = (path: string) => {
    const node = nodes && findNode(nodes, path);
    if (!node) return;
    const lines = [
      `Path: ${path}`,
      `Type: ${node.type === 'folder' ? 'Folder' : mimeFor(path)}`,
      `Size: ${formatBytes(node.size)}`,
      `Modified: ${fmtDate(node.updatedAt)}`,
    ];
    if (node.type === 'file' && node.text === undefined && node.blob) lines.push(`Stored as: binary (${node.blob.type || 'unknown MIME type'})`);
    A.openDialog({
      title: basename(path),
      description: lines.join('\n'),
      actions: [{ id: 'ok', label: 'Close', tone: 'primary' }],
      onAction: () => undefined,
    });
  };

  const moveDialog = (paths: string[]) => {
    A.openDialog({
      title: 'Move to folder',
      description: 'Enter a folder path. Leave it empty to move items to the project root.',
      input: { label: 'Destination folder', value: '', placeholder: 'assets/images' },
      actions: [
        { id: 'move', label: 'Move', tone: 'primary' },
        { id: 'cancel', label: 'Cancel' },
      ],
      validate: (v) => {
        const t = v.trim().replace(/\/+$/, '');
        if (!t) return null;
        const err = validateRelativePath(t);
        if (err) return err;
        const n = getState().project?.nodes.find((x) => x.path === t);
        return n?.type === 'folder' ? null : 'That folder does not exist. Create it first.';
      },
      onAction: (_id, v) => A.transferNodes(paths, v.trim().replace(/\/+$/, ''), 'move'),
    });
  };

  const onContextMenu = (e: MouseEvent, path: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    if (path && !getState().explorer.selected.includes(path)) A.selectPath(path, 'replace');
    A.openMenu(e.clientX, e.clientY, path ? basename(path) : 'Project', itemsFor(path));
  };

  const onTouchStart = (e: React.TouchEvent, path: string | null) => {
    const t = e.touches[0];
    window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      if (path && !getState().explorer.selected.includes(path)) A.selectPath(path, 'replace');
      A.openMenu(t.clientX, t.clientY, path ? basename(path) : 'Project', itemsFor(path));
    }, 520);
  };
  const cancelPress = () => window.clearTimeout(pressTimer.current);

  const onMoreClick = (e: MouseEvent, path: string) => {
    e.stopPropagation();
    if (!getState().explorer.selected.includes(path)) A.selectPath(path, 'replace');
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    A.openMenu(r.right - 200, r.bottom + 4, basename(path), itemsFor(path));
  };

  const onDragStart = (e: DragEvent, path: string) => {
    const paths = getState().explorer.selected.includes(path) ? getState().explorer.selected : [path];
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(paths));
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  const dropDest = (path: string) => {
    const node = nodes && findNode(nodes, path);
    if (!node) return '';
    return node.type === 'folder' ? node.path : dirname(node.path);
  };

  const onDragOver = (e: DragEvent, dest: string) => {
    const types = Array.from(e.dataTransfer.types);
    if (types.includes(DRAG_TYPE) || types.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = types.includes('Files') ? 'copy' : 'move';
      setDropTarget(dest);
    }
  };

  const onDrop = (e: DragEvent, dest: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    if (raw) {
      try {
        const paths = JSON.parse(raw) as string[];
        A.transferNodes(paths, dest, 'move');
      } catch {
        A.toast('error', 'Could not read the dragged items.');
      }
      return;
    }
    const files = Array.from(e.dataTransfer.files);
    if (files.length) void A.uploadFiles(files, dest);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const s = getState();
    const current = focusPath ?? s.explorer.selected[0] ?? visiblePaths[0];
    const idx = current ? visiblePaths.indexOf(current) : -1;
    const focusAt = (i: number) => {
      const p = visiblePaths[Math.max(0, Math.min(visiblePaths.length - 1, i))];
      if (!p) return;
      setFocusPath(p);
      if (e.shiftKey) A.selectPath(p, 'range', visiblePaths);
      else A.selectPath(p, 'replace');
      requestAnimationFrame(() => {
        treeRef.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(p)}"]`)?.focus();
      });
    };
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusAt(idx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusAt(idx <= 0 ? 0 : idx - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusAt(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusAt(visiblePaths.length - 1);
    } else if (e.key === 'ArrowRight' && current) {
      e.preventDefault();
      const row = rows.find((r) => r.path === current);
      if (row?.type === 'folder' && !row.expanded) A.toggleFolder(current);
      else focusAt(idx + 1);
    } else if (e.key === 'ArrowLeft' && current) {
      e.preventDefault();
      const row = rows.find((r) => r.path === current);
      if (row?.type === 'folder' && row.expanded) A.toggleFolder(current);
      else {
        const parent = dirname(current);
        if (parent) focusAt(visiblePaths.indexOf(parent));
      }
    } else if ((e.key === 'Enter' || e.key === ' ') && current) {
      e.preventDefault();
      openRow(current);
    } else if (e.key === 'F2' && s.explorer.selected[0]) {
      e.preventDefault();
      A.promptRename(s.explorer.selected[0]);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && s.explorer.selected.length) {
      e.preventDefault();
      A.promptDelete(s.explorer.selected);
    } else if (mod && e.key.toLowerCase() === 'c' && s.explorer.selected.length) {
      e.preventDefault();
      A.setClipboard('copy', s.explorer.selected);
    } else if (mod && e.key.toLowerCase() === 'x' && s.explorer.selected.length) {
      e.preventDefault();
      A.setClipboard('cut', s.explorer.selected);
    } else if (mod && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      A.pasteInto(selectedFolder());
    } else if (mod && e.key.toLowerCase() === 'd' && s.explorer.selected.length) {
      e.preventDefault();
      A.duplicatePaths(s.explorer.selected);
    }
  };

  const setSort = (v: SortKey) => A.setExplorer({ sort: v });

  const toolbarMenu: MenuItem[] = [
    { id: 'sh', label: 'Sort by name', checked: sort === 'name', run: () => setSort('name') },
    { id: 'st', label: 'Sort by file type', checked: sort === 'type', run: () => setSort('type') },
    { id: 'sm', label: 'Sort by modified date', checked: sort === 'modified', run: () => setSort('modified') },
    { id: 'sep1', label: '', separator: true },
    { id: 'exp', label: 'Expand all folders', icon: Expand, run: () => A.expandAll() },
    { id: 'col', label: 'Collapse all folders', icon: Minimize2, run: () => A.collapseAll() },
    { id: 'sep2', label: '', separator: true },
    { id: 'cpp', label: 'Copy project path', icon: Copy, run: () => void A.copyText(projectName, 'Project path copied') },
    { id: 'dlp', label: 'Download project (ZIP)', icon: Download, run: () => void A.downloadProjectZip() },
    { id: 'empty', label: 'Empty Trash', icon: Trash2, danger: true, disabled: !trash.length, run: () => A.emptyTrash() },
  ];

  const totalFiles = nodes ? nodes.filter((n) => n.type === 'file').length : 0;
  const rootDrop = (e: DragEvent) => onDragOver(e, '');

  return (
    <div className="stack" style={{ height: '100%', minHeight: 0, gap: 0 }}>
      <div className="sidebar-tools" role="toolbar" aria-label="Explorer actions">
        <button type="button" className="icon-btn sm" title="New file (Alt+N)" aria-label="New file" onClick={() => A.promptNewFile(selectedFolder())}>
          <FilePlus size={16} />
        </button>
        <button type="button" className="icon-btn sm" title="New folder (Alt+Shift+N)" aria-label="New folder" onClick={() => A.promptNewFolder(selectedFolder())}>
          <FolderPlus size={16} />
        </button>
        <button type="button" className="icon-btn sm" title="Upload files" aria-label="Upload files" onClick={() => requestUpload(selectedFolder())}>
          <Upload size={16} />
        </button>
        <button type="button" className="icon-btn sm" title="Import folder" aria-label="Import folder" onClick={() => folderRef.current?.click()}>
          <FolderUp size={16} />
        </button>
        <button
          type="button"
          className="icon-btn sm"
          title="Refresh explorer"
          aria-label="Refresh explorer"
          onClick={() => {
            A.runPreview(false);
            A.toast('info', 'Explorer refreshed');
          }}
        >
          <RefreshCw size={15} />
        </button>
        <button type="button" className="icon-btn sm" title="Collapse all folders" aria-label="Collapse all folders" onClick={() => A.collapseAll()}>
          <Minimize2 size={15} />
        </button>
        <span className="grow" />
        <button
          type="button"
          className="icon-btn sm"
          aria-haspopup="menu"
          title="More explorer options"
          aria-label="More explorer options"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            A.openMenu(r.right - 220, r.bottom + 4, 'Explorer', toolbarMenu);
          }}
        >
          <EllipsisVertical size={16} />
        </button>
      </div>

      <div className="sidebar-filter">
        <div className="search-wrap">
          <Search size={14} />
          <input
            className="input search"
            aria-label="Filter files by name"
            placeholder="Filter files"
            value={query}
            onChange={(e) => A.setExplorer({ query: e.target.value })}
            style={{ height: 28 }}
          />
        </div>
        <select
          className="select compact"
          aria-label="Filter by file type"
          value={group}
          onChange={(e) => A.setExplorer({ group: e.target.value })}
          style={{ width: 96 }}
          title="Filter by file type"
        >
          {GROUPS.map((g) => (
            <option key={g} value={g}>
              {GROUP_LABELS[g]}
            </option>
          ))}
        </select>
      </div>

      <div
        className={`sidebar-body${dropTarget === '' ? ' is-drop-root' : ''}`}
        onDragOver={rootDrop}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDropTarget(null);
        }}
        onDrop={(e) => onDrop(e, '')}
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest('.tree-row')) return;
          onContextMenu(e, null);
        }}
        onTouchStart={(e) => {
          if (!(e.target as HTMLElement).closest('.tree-row')) onTouchStart(e, null);
        }}
        onTouchEnd={cancelPress}
        onTouchMove={cancelPress}
      >
        <div
          ref={treeRef}
          className="tree"
          role="tree"
          aria-label={`Files in ${projectName}`}
          aria-multiselectable="true"
          tabIndex={0}
          onKeyDown={onKey}
          onFocus={() => {
            if (!focusPath && visiblePaths[0]) setFocusPath(getState().explorer.selected[0] ?? visiblePaths[0]);
          }}
        >
          {rows.length === 0 && (
            <div className="tree-empty">
              {totalFiles === 0 ? 'This project has no files yet. Use the buttons above or drop files here.' : 'No files match the current filter.'}
            </div>
          )}
          {rows.map((row) => {
            const isSel = selected.includes(row.path);
            const isOpen = row.type === 'file' && row.path === activeFile;
            const isDrop = dropTarget === row.path;
            const cls = ['tree-row', isSel && 'is-selected', isOpen && 'is-open-file', isDrop && 'is-drop', cutPaths.has(row.path) && 'is-cut']
              .filter(Boolean)
              .join(' ');
            return (
              <div
                key={row.path}
                role="treeitem"
                tabIndex={focusPath === row.path || (!focusPath && row.path === visiblePaths[0]) ? 0 : -1}
                aria-level={row.depth + 1}
                aria-selected={isSel}
                aria-expanded={row.type === 'folder' ? row.expanded : undefined}
                data-path={row.path}
                className={cls}
                style={{ paddingLeft: 6 + row.depth * 14 }}
                draggable
                title={row.path}
                onClick={(e) => onRowClick(e, row.path)}
                onDoubleClick={() => row.type === 'file' && A.openFile(row.path)}
                onFocus={() => setFocusPath(row.path)}
                onContextMenu={(e) => onContextMenu(e, row.path)}
                onTouchStart={(e) => onTouchStart(e, row.path)}
                onTouchEnd={cancelPress}
                onTouchMove={cancelPress}
                onDragStart={(e) => onDragStart(e, row.path)}
                onDragEnd={() => setDropTarget(null)}
                onDragOver={(e) => {
                  e.stopPropagation();
                  onDragOver(e, dropDest(row.path));
                }}
                onDrop={(e) => onDrop(e, dropDest(row.path))}
              >
                <span className={`tree-chev${row.type === 'folder' && row.expanded ? ' is-open' : ''}${row.hasChildren || row.type === 'folder' ? '' : ' is-leaf'}`} aria-hidden="true">
                  <ChevronRight size={13} />
                </span>
                <FileIcon kind={row.kind} open={row.type === 'folder' && row.expanded} />
                <span className="tree-name">{row.name}</span>
                {row.path === entry && row.type === 'file' && (
                  <span className="tree-tag" title="Homepage">
                    <Star size={9} style={{ verticalAlign: '-1px' }} /> home
                  </span>
                )}
                <button
                  type="button"
                  className="tree-more"
                  tabIndex={-1}
                  aria-label={`More actions for ${row.name}`}
                  title="More actions"
                  onClick={(e) => onMoreClick(e, row.path)}
                >
                  <EllipsisVertical size={14} />
                </button>
              </div>
            );
          })}
        </div>

        <div className="trash-section">
          <button
            type="button"
            className="dd-trigger is-muted"
            style={{ width: '100%', justifyContent: 'space-between', height: 28, fontSize: 12 }}
            aria-expanded={trashOpen}
            onClick={() => setTrashOpen((v) => !v)}
          >
            <span className="row">
              <ChevronRight size={13} style={{ transform: trashOpen ? 'rotate(90deg)' : 'none', transition: 'transform 200ms' }} />
              Trash
            </span>
            <span className="count-pill">{trash.length}</span>
          </button>
          {trashOpen && (
            <div>
              {trash.length === 0 && <div className="tree-empty" style={{ padding: '8px 12px' }}>Deleted files appear here.</div>}
              {trash.map((t) => (
                <div className="trash-row" key={t.id}>
                  <FileIcon kind={t.isFolder ? 'folder' : fileKind(t.originalPath)} size={13} />
                  <span title={t.originalPath}>{t.originalPath}</span>
                  <button type="button" className="icon-btn xs" aria-label={`Restore ${t.originalPath}`} title="Restore" onClick={() => A.restoreTrash(t.id)}>
                    <RotateCcw size={13} />
                  </button>
                </div>
              ))}
              {trash.length > 0 && (
                <button type="button" className="btn btn-sm btn-danger btn-ghost" style={{ margin: '6px 8px', width: 'calc(100% - 16px)' }} onClick={() => A.emptyTrash()}>
                  <Trash2 size={13} /> Empty Trash
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <input
        ref={uploadRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) void A.uploadFiles(files, uploadDest.current);
        }}
      />
      <input
        ref={folderRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) A.importFolderFiles(files);
        }}
      />
    </div>
  );
}

// Re-exported helpers used by other panels to keep imports tidy.
export { isEditableKind, nodeBlob, isUnder, joinPath, Undo2, Check, ExternalLink };
export const EXPLORER_NOTE = 'Use drag and drop to move files. Ctrl or Cmd selects several items; Shift selects a range.';
export { setState };
