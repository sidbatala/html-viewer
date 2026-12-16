'use client';
import { useEffect, useRef, type CSSProperties, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Code2, Eye, FolderTree, Settings, Terminal } from 'lucide-react';
import { getState, setState, useStore } from './store';
import * as A from './actions';
import { Header } from './components/Header';
import { ActivityBar, Sidebar } from './components/Sidebar';
import dynamic from 'next/dynamic';
const EditorPane = dynamic(() => import('./components/EditorPane').then(m=>m.EditorPane), {ssr:false});
import { PreviewPane } from './components/PreviewPane';
import { ConsolePanel } from './components/ConsolePanel';
import { StatusBar } from './components/StatusBar';
import { DialogHost, MenuHost, PaletteHost, ToastHost } from './components/Overlays';
import { ModalHost } from './components/Modals';
import { dirname, fileKind } from './lib/path';
import { findNode } from './lib/fsops';

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

/** Folder that new files should be created in, based on the explorer selection. */
function selectedFolder(): string {
  const s = getState();
  const first = s.explorer.selected[0];
  const node = first && s.project ? findNode(s.project.nodes, first) : undefined;
  if (!node) return '';
  return node.type === 'folder' ? node.path : dirname(node.path);
}

function Workspace() {
  const layout = useStore((s) => s.prefs.layout);
  const ratio = useStore((s) => s.prefs.splitRatio);
  const mobileView = useStore((s) => s.mobileView);
  const wsRef = useRef<HTMLDivElement>(null);
  const horizontal = layout === 'horizontal';
  const showSplitter = layout !== 'editor' && layout !== 'zen' && layout !== 'preview';
  const style = { ['--split-a' as string]: `${ratio}fr`, ['--split-b' as string]: `${1 - ratio}fr` } as CSSProperties;

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    target.classList.add('is-dragging');
    const move = (ev: globalThis.PointerEvent) => {
      const r = wsRef.current?.getBoundingClientRect();
      if (!r) return;
      const v = horizontal ? (ev.clientY - r.top) / r.height : (ev.clientX - r.left) / r.width;
      A.setPrefs({ splitRatio: Math.max(0.15, Math.min(0.85, Number(v.toFixed(3)))) });
    };
    const up = () => {
      target.classList.remove('is-dragging');
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  };

  const onKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.03;
    const dec = horizontal ? 'ArrowUp' : 'ArrowLeft';
    const inc = horizontal ? 'ArrowDown' : 'ArrowRight';
    if (e.key === dec) A.setPrefs({ splitRatio: Math.max(0.15, ratio - step) });
    else if (e.key === inc) A.setPrefs({ splitRatio: Math.min(0.85, ratio + step) });
    else return;
    e.preventDefault();
  };

  return (
    <div className="workspace" ref={wsRef} data-layout={layout} data-mobile={mobileView} style={style}>
      <section className="pane pane-editor" aria-label="Code editor">
        <EditorPane />
      </section>
      {showSplitter && (
        <div
          className="splitter"
          role="separator"
          aria-orientation={horizontal ? 'horizontal' : 'vertical'}
          aria-label="Resize editor and preview"
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuemin={15}
          aria-valuemax={85}
          tabIndex={0}
          onPointerDown={onDown}
          onKeyDown={onKey}
          onDoubleClick={() => A.setPrefs({ splitRatio: 0.5 })}
          title="Drag to resize. Double-click to reset."
        />
      )}
      <section className="pane pane-preview" id="preview-pane" aria-label="Live preview">
        <PreviewPane />
      </section>
    </div>
  );
}

function MobileNav() {
  const mobileView = useStore((s) => s.mobileView);
  const sidebarOpen = useStore((s) => s.prefs.sidebarOpen);
  const go = (view: 'files' | 'editor' | 'preview' | 'console') => {
    if (view === 'files') {
      A.setPrefs({ sidebarOpen: true, panel: 'explorer' });
      return;
    } else {
      A.setPrefs({ sidebarOpen: false, ...(view === 'console' ? { consoleOpen: true } : {}) });
    }
    setState({ mobileView: view });
    if (view === 'preview') A.requestPreview(true);
  };
  const filesActive = sidebarOpen;
  return (
    <nav className="mnav" aria-label="Mobile navigation">
      <button type="button" aria-current={filesActive ? 'true' : undefined} onClick={() => go('files')}>
        <FolderTree size={20} /> Files
      </button>
      <button type="button" aria-current={!filesActive && mobileView === 'editor' ? 'true' : undefined} onClick={() => go('editor')}>
        <Code2 size={20} /> Editor
      </button>
      <button type="button" aria-current={!filesActive && mobileView === 'preview' ? 'true' : undefined} onClick={() => go('preview')}>
        <Eye size={20} /> Preview
      </button>
      <button type="button" aria-current={!filesActive && mobileView === 'console' ? 'true' : undefined} onClick={() => go('console')}>
        <Terminal size={20} /> Console
      </button>
      <button type="button" onClick={() => A.openModal({ name: 'settings' })}>
        <Settings size={20} /> Settings
      </button>
    </nav>
  );
}

export default function App() {
  const layout = useStore((s) => s.prefs.layout);
  const consoleOpen = useStore((s) => s.prefs.consoleOpen);
  const mobileView = useStore((s) => s.mobileView);
  const showStatus = useStore((s) => s.settings.showStatusBar);
  const palette = useStore((s) => s.palette);
  const zen = layout === 'zen';

  useEffect(() => {
    void A.bootApp();
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(reg => {
        const cacheShell = () => reg.active?.postMessage(performance.getEntriesByType('resource')
          .map(entry => new URL(entry.name)).filter(url => url.origin === location.origin)
          .map(url => url.pathname + url.search));
        if (document.readyState === 'complete') cacheShell();
        else window.addEventListener('load', cacheShell, {once:true});
      }).catch(() => undefined);
    }
    if (window.matchMedia('(max-width: 860px)').matches) {
      A.setPrefs({ sidebarOpen: false });
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const typing = isTyping(e.target);

      if (mod && e.shiftKey && k === 'p') {
        e.preventDefault();
        A.openPalette('commands');
      } else if (mod && !e.shiftKey && k === 'p') {
        e.preventDefault();
        A.openPalette('files');
      } else if (mod && k === 's') {
        e.preventDefault();
        void A.saveNow().then((ok) => ok && A.toast('success', 'Project saved locally'));
      } else if (mod && e.key === 'Enter') {
        e.preventDefault();
        A.runPreview(true);
      } else if (mod && !e.shiftKey && k === 'b') {
        e.preventDefault();
        A.toggleSidebar();
      } else if (mod && (k === 'j' || e.key === '`')) {
        e.preventDefault();
        A.toggleConsole();
      } else if (mod && e.shiftKey && k === 'f') {
        e.preventDefault();
        A.setPrefs({ panel: 'search', sidebarOpen: true });
      } else if (mod && e.shiftKey && k === 't') {
        e.preventDefault();
        A.reopenClosedTab();
      } else if (mod && !e.shiftKey && k === 'z' && !typing) {
        if (getState().undo) {
          e.preventDefault();
          A.undoLast();
        }
      } else if (e.altKey && !mod && e.code === 'KeyN') {
        e.preventDefault();
        if (e.shiftKey) A.promptNewFolder(selectedFolder());
        else A.promptNewFile(selectedFolder());
      } else if (e.altKey && e.key === 'Enter') {
        e.preventDefault();
        void document.getElementById('preview-pane')?.requestFullscreen?.().catch(() => undefined);
      } else if (e.key === 'F2' && !typing && getState().explorer.selected[0]) {
        e.preventDefault();
        A.promptRename(getState().explorer.selected[0]);
      } else if (e.key === 'F5') {
        e.preventDefault();
        A.previewRefresh(false);
      } else if (e.key === '?' && !typing && !mod) {
        A.openModal({ name: 'shortcuts' });
      } else if (mod && k === 'g' && !typing && getState().project) {
        A.setPrefs({ panel: 'explorer', sidebarOpen: true });
      } else if (mod && k === 'o' && !typing) {
        e.preventDefault();
        A.openPalette('files');
      }
      void fileKind;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`app${showStatus ? '' : ' is-hidden-status'}`} data-zen={zen || undefined}>
      <Header />
      <div className="body">
        <div style={{ display: zen ? 'none' : 'contents' }}>
          <ActivityBar />
          <Sidebar />
        </div>
        <div className="main" data-mobile={mobileView} style={{ position: 'relative', gridColumn: zen ? '1 / -1' : undefined }}>
          <Workspace />
          {consoleOpen && !zen && <ConsolePanel />}
        </div>
      </div>
      {showStatus && <StatusBar />}
      <MobileNav />
      <DialogHost />
      <MenuHost />
      <ToastHost />
      {palette && <PaletteHost />}
      <ModalHost />
    </div>
  );
}
