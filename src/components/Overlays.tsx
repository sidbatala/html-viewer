import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { AlertTriangle, Check, CircleAlert, Info, X, Search, Clock, FilePlus, FolderPlus, FileText, Command as CommandIcon } from 'lucide-react';
import { getState, setState, useStore, type DialogConfig, type MenuItem } from '../store';
import * as A from '../actions';
import { DEVICES } from '../lib/devices';
import { fileKind } from '../lib/path';
import { FileIcon } from './FileIcon';

/* ------------------------------------------------------------------ */
/* Dialog                                                              */
/* ------------------------------------------------------------------ */

function useFocusRestore(open: boolean) {
  const prev = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open) {
      prev.current = document.activeElement as HTMLElement | null;
      return () => {
        requestAnimationFrame(() => prev.current?.focus?.());
      };
    }
    return undefined;
  }, [open]);
}

function trapTab(e: RKeyboardEvent<HTMLElement>, root: HTMLElement | null) {
  if (e.key !== 'Tab' || !root) return;
  const items = Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled]), input, select, textarea, [href], [tabindex]:not([tabindex="-1"])')).filter((el) => el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export function DialogHost() {
  const dialog = useStore((s) => s.dialog);
  useFocusRestore(!!dialog);
  if (!dialog) return null;
  return <DialogView key={dialog.title} cfg={dialog} />;
}

function DialogView({ cfg }: { cfg: DialogConfig }) {
  const [value, setValue] = useState(cfg.input?.value ?? '');
  const [error, setError] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const primary = cfg.actions.find((a) => a.tone === 'primary') ?? cfg.actions[0];
  const titleId = 'dlg-title';

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      } else modalRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }, 30);
    return () => window.clearTimeout(t);
  }, []);

  const run = (id: string) => {
    if (id === 'cancel') {
      A.closeDialog();
      return;
    }
    if (cfg.validate) {
      const err = cfg.validate(value);
      if (err) {
        setError(err);
        inputRef.current?.focus();
        return;
      }
    }
    A.closeDialog();
    cfg.onAction(id, value);
  };

  const onKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      A.closeDialog();
    }
    trapTab(e, modalRef.current);
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && A.closeDialog()}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={cfg.description ? 'dlg-desc' : undefined} ref={modalRef} onKeyDown={onKey}>
        <div className="modal-head">
          <h2 id={titleId}>{cfg.title}</h2>
          <button type="button" className="icon-btn sm" aria-label="Close" onClick={() => A.closeDialog()}>
            <X size={15} />
          </button>
        </div>
        <form
          className="modal-body"
          onSubmit={(e) => {
            e.preventDefault();
            run(primary.id);
          }}
        >
          {cfg.description && (
            <p id="dlg-desc" style={{ whiteSpace: 'pre-line' }}>
              {cfg.description}
            </p>
          )}
          {cfg.input && (
            <label className="field">
              <span className="field-label">{cfg.input.label}</span>
              <input
                ref={inputRef}
                className={`input${error ? ' is-invalid' : ''}`}
                value={value}
                placeholder={cfg.input.placeholder}
                aria-invalid={!!error}
                aria-describedby={error ? 'dlg-err' : undefined}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (error) setError(null);
                }}
                style={{ height: 36 }}
                autoComplete="off"
                spellCheck={false}
              />
              {error && (
                <span id="dlg-err" role="alert" className="modal-error">
                  <CircleAlert size={13} /> {error}
                </span>
              )}
            </label>
          )}
          {!cfg.input && <span className="sr-only" data-autofocus tabIndex={-1} />}
          <div className="modal-foot" style={{ padding: 0, border: 0, marginTop: 4 }}>
            {cfg.actions.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`btn ${a.tone === 'primary' ? 'btn-primary' : a.tone === 'danger' ? 'btn-solid btn-danger' : ''}`}
                onClick={() => run(a.id)}
              >
                {a.label}
              </button>
            ))}
          </div>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Context / dropdown menu                                             */
/* ------------------------------------------------------------------ */

export function MenuHost() {
  const menu = useStore((s) => s.menu);
  const [focus, setFocus] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const items = useMemo(() => (menu ? menu.items.filter((i) => !i.separator || true) : []), [menu]);
  const selectable = useMemo(() => items.map((it, i) => ({ it, i })).filter(({ it }) => !it.separator && !it.disabled), [items]);

  useEffect(() => {
    if (!menu) return;
    setFocus(-1);
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) A.closeMenu();
    };
    const onScroll = () => A.closeMenu();
    const onResize = () => A.closeMenu();
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [menu]);

  useEffect(() => {
    if (!menu || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const x = Math.max(8, Math.min(menu.x, window.innerWidth - r.width - 8));
    const y = Math.max(8, Math.min(menu.y, window.innerHeight - r.height - 8));
    setPos({ x, y });
    requestAnimationFrame(() => ref.current?.focus());
  }, [menu]);

  if (!menu) return null;

  const activate = (it: MenuItem) => {
    A.closeMenu();
    it.run?.();
  };

  const move = (dir: 1 | -1) => {
    if (!selectable.length) return;
    const cur = selectable.findIndex((s) => s.i === focus);
    const next = cur < 0 ? (dir === 1 ? 0 : selectable.length - 1) : (cur + dir + selectable.length) % selectable.length;
    setFocus(selectable[next].i);
    ref.current?.querySelector<HTMLElement>(`[data-idx="${selectable[next].i}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  const onKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      A.closeMenu();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setFocus(selectable[0]?.i ?? -1);
    } else if (e.key === 'End') {
      e.preventDefault();
      setFocus(selectable[selectable.length - 1]?.i ?? -1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const it = items[focus];
      if (it && !it.separator && !it.disabled) activate(it);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      A.closeMenu();
    }
  };

  return (
    <div
      ref={ref}
      className="menu"
      role="menu"
      aria-label={menu.label}
      tabIndex={-1}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos?.x ?? menu.x, top: pos?.y ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
    >
      {menu.label && <div className="menu-label">{menu.label}</div>}
      {items.map((it, i) => {
        if (it.separator) return <div key={it.id + i} className="menu-sep" role="separator" />;
        const Icon = it.icon;
        return (
          <button
            key={it.id + i}
            type="button"
            role={it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
            aria-checked={it.checked !== undefined ? it.checked : undefined}
            data-idx={i}
            className={`menu-item${it.danger ? ' is-danger' : ''}${focus === i ? ' is-focus' : ''}`}
            disabled={it.disabled}
            tabIndex={-1}
            onMouseEnter={() => setFocus(i)}
            onClick={() => activate(it)}
          >
            {it.checked !== undefined ? <Check size={14} style={{ opacity: it.checked ? 1 : 0 }} /> : Icon ? <Icon size={15} /> : <span style={{ width: 15 }} />}
            <span className="menu-text">{it.label}</span>
            {it.shortcut && <span className="menu-kbd">{it.shortcut}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

export function ToastHost() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => {
        const Icon = t.tone === 'success' ? Check : t.tone === 'error' ? CircleAlert : t.tone === 'warning' ? AlertTriangle : Info;
        return (
          <div key={t.id} className={`toast is-${t.tone}`} role={t.tone === 'error' ? 'alert' : undefined}>
            <Icon size={16} style={{ marginTop: 1, flex: 'none' }} />
            <span className="toast-text">{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  t.action?.run();
                  A.dismissToast(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="icon-btn xs" aria-label="Dismiss notification" onClick={() => A.dismissToast(t.id)}>
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Command palette                                                     */
/* ------------------------------------------------------------------ */

interface Cmd {
  id: string;
  label: string;
  group: string;
  hint?: string;
  run: () => void;
}

function fuzzy(query: string, text: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t.includes(q)) return 2 + (t.startsWith(q) ? 1 : 0);
  let qi = 0;
  let score = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) {
      score += 1;
      qi++;
    }
  }
  return qi === q.length ? score / (t.length + 1) : 0;
}

function buildCommands(): Cmd[] {
  const s = getState();
  const p = s.project;
  const active = p?.workspace.activeFile ?? null;
  const cmds: Cmd[] = [
    { id: 'nf', label: 'Create new file', group: 'File', hint: 'Alt+N', run: () => A.promptNewFile(active ? (active.includes('/') ? active.slice(0, active.lastIndexOf('/')) : '') : '') },
    { id: 'nd', label: 'Create new folder', group: 'File', hint: 'Alt+Shift+N', run: () => A.promptNewFolder('') },
    { id: 'rn', label: 'Rename current file', group: 'File', hint: 'F2', run: () => active && A.promptRename(active) },
    { id: 'dl', label: 'Delete current file', group: 'File', run: () => active && A.promptDelete([active]) },
    { id: 'dup', label: 'Duplicate current file', group: 'File', run: () => active && A.duplicatePaths([active]) },
    { id: 'undo', label: 'Undo last file operation', group: 'File', run: () => A.undoLast() },
    { id: 'reopen', label: 'Reopen closed tab', group: 'File', hint: 'Ctrl+Shift+T', run: () => A.reopenClosedTab() },
    { id: 'home', label: 'Set current file as homepage', group: 'File', run: () => active && A.setEntry(active) },
    { id: 'trash', label: 'Empty Trash', group: 'File', run: () => A.emptyTrash() },
    { id: 'fmt', label: 'Format code', group: 'Code', hint: 'Shift+Alt+F', run: () => window.dispatchEvent(new CustomEvent('hv:format')) },
    { id: 'run', label: 'Run project', group: 'Preview', hint: 'Ctrl+Enter', run: () => A.runPreview(true) },
    { id: 'refresh', label: 'Refresh preview', group: 'Preview', hint: 'F5', run: () => A.previewRefresh(false) },
    { id: 'hard', label: 'Hard refresh preview', group: 'Preview', run: () => A.previewRefresh(true) },
    { id: 'fs', label: 'Fullscreen preview', group: 'Preview', hint: 'Alt+Enter', run: () => document.getElementById('preview-pane')?.requestFullscreen?.() },
    { id: 'newtab', label: 'Open preview in new tab', group: 'Preview', run: () => A.openPreviewInNewTab() },
    { id: 'theme', label: 'Change theme (light / dark)', group: 'View', run: () => A.toggleTheme() },
    { id: 'sb', label: 'Toggle sidebar', group: 'View', hint: 'Ctrl+B', run: () => A.toggleSidebar() },
    { id: 'con', label: 'Toggle console', group: 'View', hint: 'Ctrl+J', run: () => A.toggleConsole() },
    { id: 'lay1', label: 'Layout: split view', group: 'View', run: () => A.setLayout('split') },
    { id: 'lay2', label: 'Layout: editor only', group: 'View', run: () => A.setLayout('editor') },
    { id: 'lay3', label: 'Layout: preview only', group: 'View', run: () => A.setLayout('preview') },
    { id: 'lay4', label: 'Layout: multi-device preview', group: 'View', run: () => A.setLayout('multi') },
    { id: 'lay5', label: 'Layout: zen mode', group: 'View', run: () => A.setLayout('zen') },
    { id: 'pjs', label: 'Switch project…', group: 'Project', run: () => A.openPanel('projects') },
    { id: 'npj', label: 'New project…', group: 'Project', run: () => A.openModal({ name: 'newProject' }) },
    { id: 'zip', label: 'Download ZIP', group: 'Export', run: () => void A.downloadProjectZip() },
    { id: 'html', label: 'Export standalone HTML', group: 'Export', run: () => void A.exportStandalone() },
    { id: 'min', label: 'Export minified project', group: 'Export', run: () => void A.exportMinified() },
    { id: 'st', label: 'Open settings', group: 'App', run: () => A.openModal({ name: 'settings' }) },
    { id: 'kb', label: 'Open keyboard shortcuts', group: 'App', hint: '?', run: () => A.openModal({ name: 'shortcuts' }) },
    { id: 'help', label: 'Open help and FAQ', group: 'App', run: () => A.openModal({ name: 'help' }) },
    { id: 'tpl', label: 'Browse starter templates', group: 'App', run: () => A.openPanel('templates') },
    { id: 'lib', label: 'Manage external libraries', group: 'App', run: () => A.openPanel('libraries') },
    { id: 'search', label: 'Search in project files', group: 'App', hint: 'Ctrl+Shift+F', run: () => A.setPrefs({ panel: 'search', sidebarOpen: true }) },
  ];
  for (const d of DEVICES.filter((x) => x.id !== 'fit')) {
    cmds.push({ id: `dev-${d.id}`, label: `Device: ${d.name}`, group: 'Device', run: () => A.setPrefs({ device: d.id, fit: true }) });
  }
  cmds.push({ id: 'dev-fit', label: 'Device: responsive (fit workspace)', group: 'Device', run: () => A.setPrefs({ device: 'fit' }) });
  return cmds;
}

export function CommandPalette({ mode }: { mode: 'commands' | 'files' }) {
  const nodes = useStore((s) => s.project?.nodes);
  const recent = useStore((s) => s.recentCommands);
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo(() => buildCommands(), []);
  const files = useMemo(() => (nodes ?? []).filter((n) => n.type === 'file').map((n) => n.path), [nodes]);

  const items = useMemo(() => {
    if (mode === 'files') {
      return files
        .map((path) => ({ id: path, label: path.split('/').pop() ?? path, sub: path, group: 'Files', kind: fileKind(path), score: fuzzy(query, path), run: () => A.openFile(path) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 80);
    }
    const scored = commands
      .map((c) => ({ ...c, score: fuzzy(query, `${c.group} ${c.label}`) }))
      .filter((c) => c.score > 0);
    if (!query) {
      const rec = recent.map((id) => commands.find((c) => c.id === id)).filter(Boolean) as Cmd[];
      const recentItems = rec.slice(0, 5).map((c) => ({ ...c, score: 1, group: 'Recently used' }));
      const rest = scored.filter((c) => !recent.includes(c.id));
      return [...recentItems, ...rest];
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, 60);
  }, [mode, query, files, commands, recent]);

  useEffect(() => {
    setSel(0);
  }, [query, mode]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const exec = (item: { id: string; run: () => void }) => {
    A.openPalette(null);
    if (mode === 'commands') setState((s) => ({ recentCommands: [item.id, ...s.recentCommands.filter((x) => x !== item.id)].slice(0, 6) }));
    setTimeout(() => item.run(), 0);
  };

  const onKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      A.openPalette(null);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((v) => Math.min(items.length - 1, v + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((v) => Math.max(0, v - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = items[sel];
      if (it) exec(it);
    }
  };

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  return (
    <div className="overlay palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && A.openPalette(null)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label={mode === 'files' ? 'Quick open file' : 'Command palette'} onKeyDown={onKey}>
        <div style={{ position: 'relative' }}>
          <Search size={16} style={{ position: 'absolute', left: 16, top: 16, color: 'var(--text-3)' }} aria-hidden="true" />
          <input
            ref={inputRef}
            className="palette-input"
            style={{ paddingLeft: 42 }}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[sel] ? `pal-${sel}` : undefined}
            aria-label={mode === 'files' ? 'Search files by name' : 'Search commands'}
            placeholder={mode === 'files' ? 'Type a file name…' : 'Type a command…'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {items.length === 0 && <div className="tree-empty">No matches. Try a different search.</div>}
          {items.map((it, i) => {
            const showGroup = i === 0 || items[i - 1].group !== it.group;
            const kind = 'kind' in it ? (it as { kind: string }).kind : null;
            return (
              <div key={`${it.group}-${it.id}`}>
                {showGroup && <div className="palette-group">{it.group}</div>}
                <button
                  type="button"
                  id={`pal-${i}`}
                  role="option"
                  aria-selected={i === sel}
                  data-i={i}
                  className="palette-item"
                  onMouseEnter={() => setSel(i)}
                  onClick={() => exec(it)}
                >
                  {kind ? <FileIcon kind={kind as never} size={15} /> : it.group === 'Recently used' ? <Clock size={15} /> : it.group === 'File' ? <FilePlus size={15} /> : it.group === 'Files' ? <FileText size={15} /> : it.group === 'Project' ? <FolderPlus size={15} /> : <CommandIcon size={15} />}
                  <span className="grow">{it.label}</span>
                  {'sub' in it && it.sub && <span className="sub">{it.sub}</span>}
                  {'hint' in it && (it as Cmd).hint && <span className="kbd">{(it as Cmd).hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
        <div className="palette-foot">
          <span><span className="kbd">↑↓</span> navigate</span>
          <span><span className="kbd">Enter</span> run</span>
          <span><span className="kbd">Esc</span> close</span>
        </div>
      </div>
    </div>
  );
}

export function PaletteHost() {
  const palette = useStore((s) => s.palette);
  if (!palette) return null;
  return <CommandPalette key={palette} mode={palette} />;
}
