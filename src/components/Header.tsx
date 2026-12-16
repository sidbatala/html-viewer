import { useEffect, useRef, useState, type MouseEvent, type ChangeEvent } from 'react';
import {
  ChevronDown,
  Check,
  CircleAlert,
  Download,
  EllipsisVertical,
  FolderUp,
  Loader,
  Maximize,
  Moon,
  Play,
  Settings, Mail,
  HardDrive,
  Sun,
  Upload,
  FilePlus,
  FileArchive,
  Files,
  Keyboard,
  CircleHelp,
  Command,
  PanelLeft,
  Plus,
  Copy,
  Pencil,
  Trash2,
  Briefcase,
  Code2,
  Eye,
  LayoutGrid,
  Columns2,
  Rows2,
  Minimize2,
  Layers,
} from 'lucide-react';
import { getState, setState, useStore, type MenuItem } from '../store';
import * as A from '../actions';
import { BrandName } from './Logo';
import type { LayoutId } from '../lib/types';
import { formatBytes } from '../lib/path';

const LAYOUTS: { id: LayoutId; label: string }[] = [
  { id: 'split', label: 'Split view' },
  { id: 'reverse', label: 'Reverse split' },
  { id: 'horizontal', label: 'Horizontal split' },
  { id: 'editor', label: 'Editor only' },
  { id: 'preview', label: 'Preview only' },
  { id: 'multi', label: 'Multi-device preview' },
  { id: 'zen', label: 'Zen mode' },
];

function anchorMenu(e: MouseEvent<HTMLElement>, label: string, items: MenuItem[]) {
  const r = e.currentTarget.getBoundingClientRect();
  A.openMenu(Math.min(r.left, window.innerWidth - 220), r.bottom + 6, label, items);
}

export function saveLabel(status: string, storageRatio: number): { text: string; state: string } {
  if (status === 'saving') return { text: 'Saving…', state: 'saving' };
  if (status === 'unsaved') return { text: 'Unsaved changes', state: 'unsaved' };
  if (status === 'failed') return { text: 'Save failed', state: 'failed' };
  if (status === 'quota') return { text: 'Storage nearly full', state: 'quota' };
  if (storageRatio > 0.9) return { text: 'Storage nearly full', state: 'quota' };
  return { text: 'Saved locally', state: 'saved' };
}

export function Header() {
  const name = useStore((s) => s.project?.name ?? '');
  const saveStatus = useStore((s) => s.saveStatus);
  const storage = useStore((s) => s.storage);
  const sidebarOpen = useStore((s) => s.prefs.sidebarOpen);
  const layout = useStore((s) => s.prefs.layout);
  const autoRun = useStore((s) => s.settings.autoRun);
  const theme = useStore((s) => s.resolvedTheme);
  const projects = useStore((s) => s.projects);
  const currentId = useStore((s) => s.project?.id ?? '');

  const [draft, setDraft] = useState(name);
  const zipRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  useEffect(() => setDraft(name), [name]);
  useEffect(() => {
    folderRef.current?.setAttribute('webkitdirectory', '');
  }, []);

  const ratio = storage && storage.quota ? storage.usage / storage.quota : 0;
  const status = saveLabel(saveStatus, ratio);
  const usageText = storage ? `${formatBytes(storage.usage)} of ${formatBytes(storage.quota)} used` : '';

  const commitName = () => {
    const clean = draft.trim();
    if (clean && clean !== name) A.renameProject(clean);
    else setDraft(name);
  };

  const onFilePick = (e: ChangeEvent<HTMLInputElement>, kind: 'zip' | 'files' | 'folder') => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    if (kind === 'zip') void A.importZipAsProject(files[0]);
    else if (kind === 'files') {
      const zips = files.filter((f) => /\.zip$/i.test(f.name));
      if (zips.length && files.length === 1) void A.importZipAsProject(zips[0]);
      else void A.uploadFiles(files, '');
    } else A.importFolderFiles(files);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => A.toast('error', 'Fullscreen is blocked by the browser.'));
  };

  const projectItems: MenuItem[] = [
    ...projects.slice(0, 12).map((p) => ({
      id: `p-${p.id}`,
      label: p.name,
      checked: p.id === currentId,
      run: () => void A.switchProject(p.id),
    })),
    { id: 'sep1', label: '', separator: true },
    { id: 'new', label: 'New project…', icon: Plus, run: () => A.openModal({ name: 'newProject' }) },
    { id: 'import', label: 'Import ZIP as project…', icon: FileArchive, run: () => zipRef.current?.click() },
    { id: 'manage', label: 'Manage projects', icon: Briefcase, run: () => A.openPanel('projects') },
    { id: 'sep2', label: '', separator: true },
    { id: 'dup', label: 'Duplicate project', icon: Copy, run: () => void A.duplicateProject(currentId) },
    { id: 'rename', label: 'Rename project', icon: Pencil, run: () => document.querySelector<HTMLInputElement>('.project-name')?.focus() },
    { id: 'delete', label: 'Delete project', icon: Trash2, danger: true, run: () => A.deleteProject(currentId) },
  ];

  const downloadItems: MenuItem[] = [
    { id: 'zip', label: 'Project as ZIP', icon: Download, run: () => void A.downloadProjectZip() },
    { id: 'backup', label: 'Export backup (ZIP)', icon: HardDrive, run: () => void A.exportProjectZip() },
    { id: 'sep1', label: '', separator: true },
    { id: 'file', label: 'Current file', run: () => void A.downloadCurrentFile() },
    { id: 'html', label: 'Current HTML page', run: () => void A.downloadCurrentFile() },
    { id: 'css', label: 'All CSS files (ZIP)', run: () => void A.downloadByKind(['css'], 'css') },
    { id: 'js', label: 'All JavaScript files (ZIP)', run: () => void A.downloadByKind(['js'], 'js') },
    { id: 'assets', label: 'All assets (ZIP)', run: () => void A.downloadByKind(['image', 'svg', 'font', 'audio', 'video', 'binary'], 'assets') },
    { id: 'sep2', label: '', separator: true },
    { id: 'standalone', label: 'Standalone HTML…', run: () => void A.exportStandalone() },
    { id: 'minified', label: 'Minified project (ZIP)', run: () => void A.exportMinified() },
    { id: 'copy', label: 'Copy current file contents', icon: Copy, run: () => copyCurrent() },
  ];

  const copyCurrent = () => {
    const s = getState();
    const p = s.project;
    const path = p?.workspace.activeFile;
    const node = p?.nodes.find((n) => n.path === path);
    if (node?.text !== undefined) void A.copyText(node.text, 'File contents copied');
    else A.toast('info', 'Open a text file to copy its contents.');
  };

  const moreItems: MenuItem[] = [
    { id: 'palette', label: 'Command palette', icon: Command, shortcut: 'Ctrl+Shift+P', run: () => A.openPalette('commands') },
    { id: 'quick', label: 'Quick open file', shortcut: 'Ctrl+P', run: () => A.openPalette('files') },
    { id: 'templates', label: 'Starter templates', icon: LayoutGrid, run: () => A.openPanel('templates') },
    { id: 'libraries', label: 'External libraries', icon: Layers, run: () => A.openPanel('libraries') },
    { id: 'console', label: 'Toggle console', shortcut: 'Ctrl+J', run: () => A.toggleConsole() },
    { id: 'shortcuts', label: 'Keyboard shortcuts', icon: Keyboard, shortcut: '?', run: () => A.openModal({ name: 'shortcuts' }) },
    { id: 'help', label: 'Help & FAQ', icon: CircleHelp, run: () => A.openModal({ name: 'help' }) },
    { id: 'sep', label: '', separator: true },
    { id: 'autorun', label: autoRun ? 'Disable Auto Run' : 'Enable Auto Run', checked: autoRun, run: () => A.setSettings({ autoRun: !autoRun }) },
    { id: 'feedback', label: 'Send feedback', icon: Mail, run: () => { window.location.href = 'mailto:sidbatala@gmail.com?subject=HTML%20Viewer%20feedback'; } },
  ];

  return (
    <header className="hdr">
      <div className="hdr-left">
        <button
          type="button"
          className="icon-btn"
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-pressed={sidebarOpen}
          title="Toggle sidebar (Ctrl+B)"
          onClick={() => A.toggleSidebar()}
        >
          <PanelLeft size={18} />
        </button>
        <div className={`brand${sidebarOpen ? ' is-moved' : ''}`} inert={sidebarOpen}>
          <BrandName />
        </div>
        <span className="sep-v hide-sm-md" aria-hidden="true" />
        <input
          className="project-name"
          aria-label="Project name"
          title="Rename project"
          value={draft}
          maxLength={80}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setDraft(name);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <button
          type="button"
          className="dd-trigger project-menu-btn"
          aria-haspopup="menu"
          title="Projects"
          aria-label="Project menu"
          onClick={(e) => anchorMenu(e, 'Projects', projectItems)}
        >
          <ChevronDown size={14} />
        </button>
        <span className="save-indicator hide-xs" role="status" aria-live="polite" data-state={status.state} title={usageText || status.text}>
          {status.state === 'saving' ? (
            <Loader size={13} className="spin" />
          ) : status.state === 'saved' ? (
            <Check size={13} />
          ) : status.state === 'failed' || status.state === 'quota' ? (
            <CircleAlert size={13} />
          ) : (
            <span className="save-dot" />
          )}
          <span className="save-text">{status.text}</span>
        </span>
      </div>

      <div className="hdr-center hide-sm-md">
        <label className="sr-only" htmlFor="layout-select">
          Workspace layout
        </label>
        <select
          id="layout-select"
          className="select compact"
          value={layout}
          title="Workspace layout"
          onChange={(e) => A.setLayout(e.target.value as LayoutId)}
          style={{ width: 150 }}
        >
          {LAYOUTS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </div>

      <div className="hdr-right">
        <button type="button" className="run-btn" title="Run preview (Ctrl+Enter)" aria-label="Run preview" onClick={() => A.runPreview(true)}>
          <Play size={13} fill="currentColor" strokeWidth={1.5} />
          <span className="label-text">Run</span>
        </button>
        <button
          type="button"
          className="toggle-chip hide-md"
          role="switch"
          aria-checked={autoRun}
          title="Automatically refresh the preview after edits"
          onClick={() => A.setSettings({ autoRun: !autoRun })}
        >
          <span className="switch-track" aria-hidden="true" />
          Auto Run
        </button>
        <button
          type="button"
          className="icon-btn hide-md"
          title="Import files, folders or ZIP archives"
          aria-label="Import"
          onClick={(e) =>
            anchorMenu(e, 'Import', [
              { id: 'zip', label: 'Import ZIP archive…', icon: FileArchive, run: () => zipRef.current?.click() },
              { id: 'files', label: 'Import files…', icon: FilePlus, run: () => filesRef.current?.click() },
              { id: 'folder', label: 'Import folder…', icon: FolderUp, run: () => folderRef.current?.click() },
            ])
          }
        >
          <Upload size={17} />
        </button>
        <button
          type="button"
          className="dd-trigger hide-md"
          aria-haspopup="menu"
          aria-label="Download"
          title="Download and export"
          onClick={(e) => anchorMenu(e, 'Download', downloadItems)}
        >
          <Download size={16} />
          <span className="hide-lg">Download</span>
          <ChevronDown size={13} />
        </button>
        <button
          type="button"
          className="theme-toggle"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          onClick={() => A.toggleTheme()}
        >
          <Sun size={17} className="icon-sun" />
          <Moon size={17} className="icon-moon" />
        </button>
        <button type="button" className="icon-btn desktop-settings" aria-label="Settings" title="Settings" onClick={() => A.openModal({ name: 'settings' })}>
          <Settings size={17} />
        </button>
        <button type="button" className="icon-btn hide-sm-md" aria-label="Toggle fullscreen" title="Fullscreen (F11 in most browsers)" onClick={toggleFullscreen}>
          <Maximize size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="More options"
          aria-haspopup="menu"
          title="More options"
          onClick={(e) => {
            const compact = window.matchMedia('(max-width: 1024px)').matches;
            anchorMenu(e, 'More', compact ? [
              {id:'downloadZip',label:'Download project ZIP',icon:Download,run:()=>void A.downloadProjectZip()},
              {id:'uploadZip',label:'Import ZIP',icon:FileArchive,run:()=>zipRef.current?.click()},
              {id:'uploadFiles',label:'Import files',icon:FilePlus,run:()=>filesRef.current?.click()},
              {id:'divider',label:'',separator:true}, ...moreItems
            ] : moreItems.filter(item=>item.id!=='autorun'));
          }}
        >
          <EllipsisVertical size={17} />
        </button>
      </div>

      <input ref={zipRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => onFilePick(e, 'zip')} />
      <input ref={filesRef} type="file" multiple hidden onChange={(e) => onFilePick(e, 'files')} />
      <input ref={folderRef} type="file" multiple hidden onChange={(e) => onFilePick(e, 'folder')} />
    </header>
  );
}

/** Icons used by the layout menu label in narrow screens. */
export const LayoutIcons = { Code2, Eye, Columns2, Rows2, Minimize2, Monitor: Maximize, Files, Settings };

export function setLayoutAndFocus(layout: LayoutId) {
  A.setLayout(layout);
  setState({});
}
