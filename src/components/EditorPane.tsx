import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as RMouseEvent } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars, drawSelection, dropCursor, highlightActiveLine, rectangularSelection, crosshairCursor } from '@codemirror/view';
import { EditorState, Compartment, EditorSelection, Annotation, type Extension, type StateEffect } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo, indentMore, indentLess, copyLineDown, toggleComment } from '@codemirror/commands';
import { syntaxHighlighting, defaultHighlightStyle, indentOnInput, bracketMatching, foldGutter, foldKeymap, indentUnit } from '@codemirror/language';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  AlignLeft,
  Braces,
  ChevronRight,
  Copy,
  Eraser,
  FilePlus,
  FolderOpen,
  Indent,
  Outdent,
  Pin,
  PinOff,
  Redo2,
  Search,
  Sparkles,
  Undo2,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
  Zap,
  WrapText,
  Play,
  Keyboard,
  ArrowLeft,
  ArrowRight,
  Download,
  Image as ImageIcon,
  Music,
  Film,
  FileQuestion,
  Type as TypeIcon,
  ChevronsDown,
  Terminal,
} from 'lucide-react';
import { getState, NONE, setState, useStore, type MenuItem } from '../store';
import * as A from '../actions';
import { formatSource } from '../lib/format';
import { minifySource } from '../lib/format';
import { basename, dirname, fileKind, formatBytes, isEditableKind, mimeFor, type FileKind } from '../lib/path';
import { findNode } from '../lib/fsops';
import { nodeBlob } from '../lib/archive';
import { FileIcon } from './FileIcon';
import type { Settings } from '../lib/settings';

/* ------------------------------------------------------------------ */
/* CodeMirror configuration                                            */
/* ------------------------------------------------------------------ */

const External = Annotation.define<boolean>();

const themeC = new Compartment();
const sizeC = new Compartment();
const wrapC = new Compartment();
const tabC = new Compartment();
const numC = new Compartment();
const closeC = new Compartment();
const acC = new Compartment();
const langC = new Compartment();

function languageFor(path: string, s: Settings): Extension {
  switch (fileKind(path)) {
    case 'html':
      return html({ autoCloseTags: s.autoCloseTags, selfClosingTags: false });
    case 'svg':
      return html({ autoCloseTags: s.autoCloseTags });
    case 'css':
      return css();
    case 'js':
      return javascript();
    case 'json':
      return json();
    case 'markdown':
      return markdown();
    default:
      return [];
  }
}

function compartmentEffects(path: string, s: Settings, dark: boolean): StateEffect<unknown>[] {
  return [
    themeC.reconfigure(dark ? oneDark : syntaxHighlighting(defaultHighlightStyle, { fallback: true })),
    sizeC.reconfigure(
      EditorView.theme({
        '&': { fontSize: `${s.editorFontSize}px` },
        '.cm-content': { lineHeight: String(s.lineHeight) },
      }),
    ),
    wrapC.reconfigure(s.wordWrap ? EditorView.lineWrapping : []),
    tabC.reconfigure([EditorState.tabSize.of(s.tabSize), indentUnit.of(s.indentWithTabs ? '\t' : ' '.repeat(s.tabSize))]),
    numC.reconfigure(s.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
    closeC.reconfigure(s.autoCloseBrackets ? closeBrackets() : []),
    acC.reconfigure(s.codeSuggestions ? autocompletion() : []),
    langC.reconfigure(languageFor(path, s)),
  ];
}

function baseExtensions(path: string, s: Settings, dark: boolean, onDoc: (view: EditorView) => void): Extension {
  return [
    themeC.of(dark ? oneDark : syntaxHighlighting(defaultHighlightStyle, { fallback: true })),
    sizeC.of(EditorView.theme({ '&': { fontSize: `${s.editorFontSize}px` }, '.cm-content': { lineHeight: String(s.lineHeight) } })),
    wrapC.of(s.wordWrap ? EditorView.lineWrapping : []),
    tabC.of([EditorState.tabSize.of(s.tabSize), indentUnit.of(s.indentWithTabs ? '\t' : ' '.repeat(s.tabSize))]),
    numC.of(s.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
    closeC.of(s.autoCloseBrackets ? closeBrackets() : []),
    acC.of(s.codeSuggestions ? autocompletion() : []),
    langC.of(languageFor(path, s)),
    history(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    foldGutter(),
    highlightActiveLine(),
    highlightSpecialChars(),
    rectangularSelection(),
    crosshairCursor(),
    highlightSelectionMatches(),
    keymap.of([
      {
        key: 'Mod-s',
        preventDefault: true,
        run: () => {
          void saveFromEditor();
          return true;
        },
      },
      {
        key: 'Mod-Enter',
        preventDefault: true,
        run: () => {
          void A.runPreview(true);
          return true;
        },
      },
      {
        key: 'Shift-Alt-f',
        preventDefault: true,
        run: () => {
          void formatActive();
          return true;
        },
      },
    ]),
    keymap.of([
      indentWithTab,
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...completionKeymap,
    ]),
    EditorView.contentAttributes.of({ 'aria-label': 'Code editor', 'aria-multiline': 'true', spellcheck: 'false', autocapitalize: 'off' }),
    EditorView.updateListener.of((u) => {
      if (u.selectionSet || u.docChanged) {
        const sel = u.state.selection.main;
        const line = u.state.doc.lineAt(sel.head);
        const next = { line: line.number, col: sel.head - line.from + 1, sel: sel.empty ? 0 : sel.to - sel.from };
        const c = getState().cursor;
        if (c.line !== next.line || c.col !== next.col || c.sel !== next.sel) setState({ cursor: next });
      }
      if (u.docChanged && !u.transactions.some((t) => t.annotation(External))) onDoc(u.view);
    }),
  ];
}

/* ------------------------------------------------------------------ */
/* Shared editor helpers (module-level so keymaps can call them)      */
/* ------------------------------------------------------------------ */

let activeView: EditorView | null = null;
let activePathGlobal: string | null = null;

async function saveFromEditor() {
  const s = getState();
  if (s.settings.formatOnSave && activePathGlobal && activeView && isEditableKind(fileKind(activePathGlobal))) {
    await formatActive(true);
  }
  const ok = await A.saveNow();
  if (ok) A.toast('success', 'Project saved locally');
}

function replaceDocument(text: string) {
  const view = activeView;
  if (!view) return;
  const len = view.state.doc.length;
  if (view.state.doc.toString() === text) return;
  view.dispatch({ changes: { from: 0, to: len, insert: text }, selection: { anchor: Math.min(view.state.selection.main.head, text.length) } });
}

async function formatActive(quiet = false) {
  const view = activeView;
  const path = activePathGlobal;
  if (!view || !path) return;
  const s = getState().settings;
  try {
    const out = await formatSource(path, view.state.doc.toString(), { tabWidth: s.tabSize, useTabs: s.indentWithTabs });
    replaceDocument(out);
    if (!quiet) A.toast('success', 'Formatting completed');
  } catch (e) {
    A.toast('error', (e as Error).message);
  }
}

function insertText(text: string) {
  const view = activeView;
  if (!view) return;
  view.dispatch(view.state.replaceSelection(text));
  view.focus();
}

function moveCursor(delta: number) {
  const view = activeView;
  if (!view) return;
  const head = view.state.selection.main.head;
  const next = Math.max(0, Math.min(view.state.doc.length, head + delta));
  view.dispatch({ selection: EditorSelection.cursor(next), scrollIntoView: true });
  view.focus();
}

/* ------------------------------------------------------------------ */
/* Tabs                                                                */
/* ------------------------------------------------------------------ */

function TabsBar({ onOpenUtilities }: { onOpenUtilities: (e: RMouseEvent) => void }) {
  const openTabs = useStore((s) => s.project?.workspace.openTabs ?? NONE);
  const pinned = useStore((s) => s.project?.workspace.pinnedTabs ?? NONE);
  const active = useStore((s) => s.project?.workspace.activeFile ?? null);
  const entry = useStore((s) => s.project?.entry ?? '');
  const dirty = useStore((s) => s.saveStatus === 'unsaved' || s.saveStatus === 'saving');
  const barRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const dragging = useRef<string | null>(null);

  const ordered = useMemo(() => [...openTabs.filter((t) => pinned.includes(t)), ...openTabs.filter((t) => !pinned.includes(t))], [openTabs, pinned]);

  useEffect(() => {
    const el = barRef.current?.querySelector<HTMLElement>('.tab.is-active');
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [active]);

  const tabMenu = (e: RMouseEvent, path: string) => {
    e.preventDefault();
    const isPinned = pinned.includes(path);
    const items: MenuItem[] = [
      { id: 'close', label: 'Close', icon: X, shortcut: '', run: () => A.closeTab(path) },
      { id: 'others', label: 'Close others', run: () => A.closeOtherTabs(path) },
      { id: 'right', label: 'Close tabs to the right', run: () => A.closeTabsToRight(path) },
      { id: 'all', label: 'Close all', run: () => A.closeAllTabs() },
      { id: 'sep', label: '', separator: true },
      { id: 'pin', label: isPinned ? 'Unpin tab' : 'Pin tab', icon: isPinned ? PinOff : Pin, run: () => A.togglePinTab(path) },
      { id: 'reopen', label: 'Reopen closed tab', run: () => A.reopenClosedTab() },
      { id: 'cp', label: 'Copy path', icon: Copy, run: () => void A.copyText(path, 'Path copied') },
    ];
    A.openMenu(e.clientX, e.clientY, basename(path), items);
  };

  return (
    <div className="tabs-bar">
      <div className="tabs" role="tablist" aria-label="Open files" ref={barRef}>
        {ordered.map((path, i) => {
          const isActive = path === active;
          const isPinned = pinned.includes(path);
          const kind = fileKind(path);
          return (
            <div
              key={path}
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              title={path}
              draggable
              className={`tab${isActive ? ' is-active' : ''}${dragOver === i ? ' is-dragover' : ''}`}
              onClick={() => A.openFile(path)}
              onAuxClick={(e) => {
                if (e.button === 1) A.closeTab(path);
              }}
              onContextMenu={(e) => tabMenu(e, path)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  A.openFile(path);
                } else if (e.key === 'Delete' || (e.key === 'w' && (e.ctrlKey || e.metaKey))) {
                  e.preventDefault();
                  A.closeTab(path);
                }
              }}
              onDragStart={(e) => {
                dragging.current = path;
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', path);
              }}
              onDragOver={(e: DragEvent) => {
                if (dragging.current) {
                  e.preventDefault();
                  setDragOver(i);
                }
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(null);
                if (dragging.current) A.moveTab(dragging.current, i);
                dragging.current = null;
              }}
              onDragEnd={() => {
                dragging.current = null;
                setDragOver(null);
              }}
            >
              {isPinned && <Pin size={11} className="tab-pin" aria-label="Pinned" />}
              <FileIcon kind={kind} size={13} />
              <span className="tab-title">{basename(path)}</span>
              {path === entry && <span className="badge accent" style={{ padding: '0 4px', fontSize: 9 }} title="Homepage">home</span>}
              {isActive && dirty && <span className="tab-dirty" title="Saving changes" aria-label="Unsaved changes" />}
              <button
                type="button"
                className="tab-close"
                aria-label={`Close ${basename(path)}`}
                title="Close (Delete)"
                onClick={(e) => {
                  e.stopPropagation();
                  A.closeTab(path);
                }}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" className="icon-btn sm" style={{ alignSelf: 'center', marginRight: 4 }} aria-label="Editor utilities" title="Editor utilities" aria-haspopup="menu" onClick={onOpenUtilities}>
        <Wrench size={14} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Non-text file viewer                                                */
/* ------------------------------------------------------------------ */

function AssetViewer({ path }: { path: string }) {
  const node = useStore((s) => s.project?.nodes.find((n) => n.path === path));
  const kind: FileKind = fileKind(path);
  const url = useMemo(() => (node ? URL.createObjectURL(nodeBlob(node)) : ''), [node]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const fontId = useMemo(() => `hv-font-${Math.random().toString(36).slice(2, 8)}`, []);
  useEffect(() => {
    if (kind !== 'font' || !url) return;
    const face = new FontFace(fontId, `url(${url})`);
    let cancelled = false;
    face.load().then((f) => {
      if (!cancelled) document.fonts.add(f);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [kind, url, fontId]);
  if (!node) return null;
  const iconKind = kind === 'binary' ? 'binary' : kind;
  return (
    <div className="editor-empty" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 24, gap: 14, overflow: 'auto' }}>
      <div className="row" style={{ alignSelf: 'stretch', justifyContent: 'space-between' }}>
        <span className="muted" style={{ fontSize: 12 }}>{path}</span>
        <button type="button" className="btn btn-sm" onClick={() => void A.downloadPaths([path])}>
          <Download size={13} /> Download original
        </button>
      </div>
      {kind === 'image' && <img src={url} alt={basename(path)} style={{ maxWidth: '100%', maxHeight: '60vh', objectFit: 'contain', borderRadius: 8, background: 'repeating-conic-gradient(var(--hover) 0% 25%, transparent 0% 50%) 50% / 16px 16px' }} />}
      {kind === 'font' && <p style={{ fontFamily: `"${fontId}", system-ui`, fontSize: 28, margin: 0, textAlign: 'center' }}>The quick brown fox jumps over the lazy dog 0123456789</p>}
      {kind === 'audio' && <audio controls src={url} style={{ width: '100%', maxWidth: 480 }} />}
      {kind === 'video' && <video controls src={url} style={{ maxWidth: '100%', maxHeight: '60vh', borderRadius: 8 }} />}
      {!['image', 'font', 'audio', 'video'].includes(kind) && (
        <div className="empty-state">
          <div className="empty-icon">{kind === 'binary' ? <FileQuestion size={24} /> : <FileIcon kind={iconKind} size={24} />}</div>
          <h2>Binary file</h2>
          <p>Previews are not available for this type. The file is stored unchanged and included in ZIP exports.</p>
        </div>
      )}
      <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', fontSize: 12.5, margin: 0 }}>
        <dt className="muted">Size</dt>
        <dd style={{ margin: 0 }}>{formatBytes(node.size)}</dd>
        <dt className="muted">MIME type</dt>
        <dd style={{ margin: 0 }}>{mimeFor(path)}</dd>
        <dt className="muted">Modified</dt>
        <dd style={{ margin: 0 }}>{new Date(node.updatedAt).toLocaleString()}</dd>
      </dl>
      {kind === 'image' && <ImageDims url={url} />}
    </div>
  );
}

function ImageDims({ url }: { url: string }) {
  const [dims, setDims] = useState<string>('');
  useEffect(() => {
    const img = new Image();
    img.onload = () => setDims(`${img.naturalWidth} × ${img.naturalHeight} px`);
    img.src = url;
  }, [url]);
  return <span className="badge">{dims || 'Measuring…'}</span>;
}

/* ------------------------------------------------------------------ */
/* Editor pane                                                         */
/* ------------------------------------------------------------------ */

export function EditorPane() {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const statesRef = useRef(new Map<string, { state: EditorState; scroll: number }>());
  const prevPathRef = useRef<string | null>(null);
  const activePathRef = useRef<string | null>(null);

  const activePath = useStore((s) => s.project?.workspace.activeFile ?? null);
  const activeText = useStore((s) => {
    const p = s.project;
    const a = p?.workspace.activeFile;
    if (!p || !a) return null;
    return p.nodes.find((n) => n.path === a)?.text ?? null;
  });
  const activeNode = useStore((s) => {
    const p = s.project;
    const a = p?.workspace.activeFile;
    return a && p ? findNode(p.nodes, a) ?? null : null;
  });
  const editorFontSize = useStore((s) => s.settings.editorFontSize);
  const reveal = useStore((s) => s.reveal);
  const resolvedTheme = useStore((s) => s.resolvedTheme);
  const settingsVersion = useStore((s) => s.settings);
  const [utilities, setUtilities] = useState(false);
  const hasProject = useStore((s) => !!s.project);
  const editable = !!activeNode && activeNode.type === 'file' && activeNode.text !== undefined;
  const isMobile = useIsMobile();

  /* Mount CodeMirror once. */
  useEffect(() => {
    if (!hostRef.current) return;
    const s = getState().settings;
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: '',
        extensions: baseExtensions('', s, getState().resolvedTheme === 'dark', (v) => {
          const p = activePathRef.current;
          if (p) A.updateText(p, v.state.doc.toString());
        }),
      }),
    });
    viewRef.current = view;
    activeView = view;
    const ro = new ResizeObserver(() => view.requestMeasure());
    ro.observe(hostRef.current);
    const onFormat = () => void formatActive();
    window.addEventListener('hv:format', onFormat);
    return () => {
      window.removeEventListener('hv:format', onFormat);
      ro.disconnect();
      view.destroy();
      viewRef.current = null;
      activeView = null;
    };
  }, []);

  /* Swap documents when the active file changes, keeping undo history, selection and scroll. */
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const prev = prevPathRef.current;
    if (prev && prev !== activePath) statesRef.current.set(prev, { state: view.state, scroll: view.scrollDOM.scrollTop });
    prevPathRef.current = activePath;
    activePathRef.current = activePath;
    activePathGlobal = activePath;
    const open = getState().project?.workspace.openTabs ?? [];
    for (const k of [...statesRef.current.keys()]) if (!open.includes(k)) statesRef.current.delete(k);
    if (!activePath) return;
    const node = getState().project?.nodes.find((n) => n.path === activePath);
    if (!node || node.text === undefined) return;
    const s = getState().settings;
    const dark = getState().resolvedTheme === 'dark';
    const cached = statesRef.current.get(activePath);
    if (cached) {
      view.setState(cached.state);
      view.dispatch({ effects: compartmentEffects(activePath, s, dark) });
      requestAnimationFrame(() => view.scrollDOM.scrollTop = cached.scroll);
    } else {
      view.setState(
        EditorState.create({
          doc: node.text,
          extensions: baseExtensions(activePath, s, dark, (v) => {
            const p = activePathRef.current;
            if (p) A.updateText(p, v.state.doc.toString());
          }),
        }),
      );
    }
    const c = view.state.selection.main;
    const line = view.state.doc.lineAt(c.head);
    setState({ cursor: { line: line.number, col: c.head - line.from + 1, sel: c.empty ? 0 : c.to - c.from } });
  }, [activePath]);

  /* Keep the document in sync with the store when it changes outside the editor (e.g. reference updates). */
  useEffect(() => {
    const view = viewRef.current;
    if (!view || activeText === null || !activePath || activePathRef.current !== activePath) return;
    if (view.state.doc.toString() !== activeText) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: activeText }, annotations: External.of(true) });
    }
  }, [activeText, activePath]);

  /* Apply settings changes immediately. */
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activePathRef.current) return;
    view.dispatch({ effects: compartmentEffects(activePathRef.current, settingsVersion, resolvedTheme === 'dark') });
  }, [settingsVersion, resolvedTheme, editorFontSize]);

  /* Jump to a line (search results, problems). */
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !reveal || reveal.path !== activePathRef.current) return;
    const lineNo = Math.max(1, Math.min(reveal.line, view.state.doc.lines));
    const line = view.state.doc.line(lineNo);
    view.dispatch({ selection: EditorSelection.cursor(line.from), effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
    view.focus();
  }, [reveal]);

  const openUtilities = (e: RMouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const path = activePathRef.current;
    const kind = path ? fileKind(path) : '';
    const items: MenuItem[] = [
      { id: 'fmt', label: 'Format document', icon: Sparkles, shortcut: 'Shift+Alt+F', disabled: !['html', 'css', 'js', 'json', 'svg', 'markdown'].includes(kind), run: () => void formatActive() },
      { id: 'min', label: 'Minify code', icon: Zap, disabled: !['html', 'css', 'js'].includes(kind), run: () => void minifyActive() },
      { id: 'trail', label: 'Remove trailing whitespace', icon: Eraser, run: () => removeTrailing() },
      { id: 'tabs', label: 'Convert indentation to spaces', icon: AlignLeft, run: () => convertIndent(true) },
      { id: 'spaces', label: 'Convert indentation to tabs', icon: AlignLeft, run: () => convertIndent(false) },
      { id: 'sep1', label: '', separator: true },
      { id: 'dup', label: 'Duplicate line', icon: Copy, shortcut: 'Shift+Alt+↓', run: () => runCmd(copyLineDown) },
      { id: 'cmt', label: 'Toggle comment', shortcut: 'Ctrl+/', run: () => runCmd(toggleComment) },
      { id: 'ind', label: 'Indent', icon: Indent, run: () => runCmd(indentMore) },
      { id: 'out', label: 'Outdent', icon: Outdent, run: () => runCmd(indentLess) },
      { id: 'sep2', label: '', separator: true },
      { id: 'exth', label: 'Extract inline CSS to file', icon: Braces, disabled: kind !== 'html', run: () => A.extractInline('css') },
      { id: 'extj', label: 'Extract inline JavaScript to file', icon: Braces, disabled: kind !== 'html', run: () => A.extractInline('js') },
      { id: 'counts', label: 'Word, character and line counts', icon: TypeIcon, run: () => showCounts() },
      { id: 'copy', label: 'Copy complete code', icon: Copy, run: () => void A.copyText(activeView?.state.doc.toString() ?? '', 'Code copied') },
      { id: 'sep3', label: '', separator: true },
      { id: 'clear', label: 'Clear current file…', icon: Eraser, danger: true, run: () => clearFile() },
    ];
    A.openMenu(Math.min(r.left, window.innerWidth - 260), r.bottom + 4, 'Editor utilities', items);
    setUtilities(false);
  };

  const runCmd = (cmd: (v: EditorView) => boolean) => {
    if (activeView) {
      cmd(activeView);
      activeView.focus();
    }
  };

  const minifyActive = async () => {
    const view = activeView;
    const path = activePathRef.current;
    if (!view || !path) return;
    try {
      replaceDocument(await minifySource(path, view.state.doc.toString()));
      A.toast('success', 'Minified in the editor. Undo with Ctrl+Z.');
    } catch (e) {
      A.toast('error', `Could not minify: ${(e as Error).message}`);
    }
  };

  const removeTrailing = () => {
    if (!activeView) return;
    const text = activeView.state.doc.toString();
    const out = text.replace(/[ \t]+$/gm, '');
    replaceDocument(out);
    A.toast('success', out === text ? 'No trailing whitespace found' : 'Trailing whitespace removed');
  };

  const convertIndent = (toSpaces: boolean) => {
    if (!activeView) return;
    const n = getState().settings.tabSize;
    const text = activeView.state.doc.toString();
    const out = toSpaces
      ? text.replace(/^\t+/gm, (m) => ' '.repeat(m.length * n))
      : text.replace(/^((?: {2,})+)/gm, (m) => '\t'.repeat(Math.floor(m.length / n)) + ' '.repeat(m.length % n));
    replaceDocument(out);
    A.toast('success', toSpaces ? 'Indentation converted to spaces' : 'Indentation converted to tabs');
  };

  const showCounts = () => {
    const text = activeView?.state.doc.toString() ?? '';
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    A.toast('info', `${words} words · ${text.length} characters · ${text ? text.split('\n').length : 0} lines`);
  };

  const clearFile = () => {
    const path = activePathRef.current;
    if (!path) return;
    A.openDialog({
      title: `Clear ${basename(path)}?`,
      description: 'The file content will be replaced with an empty file. You can undo this with Ctrl+Z in the editor.',
      actions: [
        { id: 'clear', label: 'Clear file', tone: 'danger' },
        { id: 'cancel', label: 'Cancel' },
      ],
      onAction: (id) => {
        if (id === 'clear') replaceDocument('');
      },
    });
  };

  const adjustSize = (delta: number) => A.setSettings({ editorFontSize: Math.max(10, Math.min(28, getState().settings.editorFontSize + delta)) });

  const stopPointer = (e: React.PointerEvent) => e.preventDefault();

  const tabsEmpty = !hasProject || !activePath;

  return (
    <div className="stack" style={{ height: '100%', gap: 0, minHeight: 0, position: 'relative' }}>
      <TabsBar onOpenUtilities={openUtilities} />
      <div className="editor-toolbar" role="toolbar" aria-label="Editor toolbar">
        <button type="button" className="icon-btn sm" aria-label="Undo" title="Undo (Ctrl+Z)" onClick={() => runCmd(undo)}>
          <Undo2 size={15} />
        </button>
        <button type="button" className="icon-btn sm" aria-label="Redo" title="Redo (Ctrl+Y)" onClick={() => runCmd(redo)}>
          <Redo2 size={15} />
        </button>
        <button type="button" className="icon-btn sm" aria-label="Find and replace" title="Find and replace (Ctrl+F / Ctrl+H)" onClick={() => activeView && openSearchPanel(activeView)}>
          <Search size={15} />
        </button>
        <button type="button" className="icon-btn sm" aria-label="Format document" title="Format document (Shift+Alt+F)" onClick={() => void formatActive()} disabled={!editable}>
          <Sparkles size={15} />
        </button>
        <button type="button" className="icon-btn sm hide-xs" aria-label="Minify" title="Minify code in the editor" onClick={() => void minifyActive()} disabled={!editable}>
          <Zap size={15} />
        </button>
        <span className="grow" />
        <span className="editor-path" title={activePath ?? ''}>{activePath ? (dirname(activePath) ? `${dirname(activePath)}/` : '') : ''}</span>
        <button type="button" className="icon-btn sm hide-xs" aria-label="Zoom out editor" title="Smaller text" onClick={() => adjustSize(-1)}>
          <ZoomOut size={15} />
        </button>
        <button type="button" className="icon-btn sm hide-xs" aria-label="Zoom in editor" title="Larger text" onClick={() => adjustSize(1)}>
          <ZoomIn size={15} />
        </button>
        <button
          type="button"
          className="icon-btn sm hide-xs"
          aria-pressed={getState().settings.wordWrap}
          aria-label="Toggle word wrap"
          title="Word wrap"
          onClick={() => A.setSettings({ wordWrap: !getState().settings.wordWrap })}
        >
          <WrapText size={15} />
        </button>
        <button type="button" className="icon-btn sm" aria-label="Copy complete code" title="Copy complete code" onClick={() => void A.copyText(activeView?.state.doc.toString() ?? '', 'Code copied')} disabled={!editable}>
          <Copy size={15} />
        </button>
      </div>

      <div className="editor-host" ref={hostRef} style={{ display: editable ? 'block' : 'none' }} />

      {!editable && activePath && <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: 'var(--editor-bg)' }}><AssetViewer path={activePath} /></div>}

      {tabsEmpty && (
        <div className="editor-empty">
          <div className="empty-state" style={{ height: '100%' }}>
            <div className="empty-icon"><FolderOpen size={24} /></div>
            <h2>Open a file to start editing</h2>
            <p>Pick a file in the explorer, create a new one, or start from a template. Changes save to this browser automatically.</p>
            <div className="row row-wrap" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => A.promptNewFile('')}>
                <FilePlus size={13} /> New file
              </button>
              <button type="button" className="btn btn-sm" onClick={() => A.openPanel('templates')}>
                <ChevronRight size={13} /> Browse templates
              </button>
              <button type="button" className="btn btn-sm" onClick={() => A.openPalette('commands')}>
                <Keyboard size={13} /> Command palette
              </button>
            </div>
          </div>
        </div>
      )}

      {isMobile && editable && <MobileCodeBar />}
      <span className="sr-only" aria-live="polite">{utilities ? 'Utilities open' : ''}</span>
      {false && stopPointer}
    </div>
  );
}

function MobileCodeBar() {
  const keys = ['<', '>', '/', '{', '}', '[', ']', '(', ')', '=', '"', "'", ';', ':', '#', '.'];
  const press = (e: React.PointerEvent) => e.preventDefault();
  const btn = (label: string, onClick: () => void, aria?: string) => (
    <button type="button" key={label} aria-label={aria ?? label} onPointerDown={press} onClick={onClick}>
      {label}
    </button>
  );
  return (
    <div className="mobile-code-bar" role="toolbar" aria-label="Programming characters">
      {btn('⟲', () => runCmd(undo), 'Undo')}
      {btn('⟳', () => runCmd(redo), 'Redo')}
      {btn('⇥', () => runCmd(indentMore), 'Indent')}
      {btn('⇤', () => runCmd(indentLess), 'Outdent')}
      {btn('←', () => moveCursor(-1), 'Move cursor left')}
      {btn('→', () => moveCursor(1), 'Move cursor right')}
      {keys.map((k) => btn(k, () => insertText(k)))}
      {btn('Tab', () => insertText('\t'), 'Insert tab')}
      {btn('▶', () => void A.runPreview(true), 'Run code')}
      {btn('⌨', () => (document.activeElement as HTMLElement | null)?.blur(), 'Hide keyboard')}
    </div>
  );
}

function runCmd(cmd: (v: EditorView) => boolean) {
  if (activeView) {
    cmd(activeView);
    activeView.focus();
  }
}

function useIsMobile() {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

export const ICONS_USED = [ChevronsDown, Terminal, ArrowLeft, ArrowRight, Play, ImageIcon, Music, Film];
