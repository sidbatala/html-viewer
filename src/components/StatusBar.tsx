import { CircleAlert, TriangleAlert, Terminal, Loader, Check, HardDrive, Circle, CircleDot, Monitor } from 'lucide-react';
import { useStore } from '../store';
import * as A from '../actions';
import { DEVICE_MAP } from '../lib/devices';
import { fileKind, formatBytes } from '../lib/path';
import { saveLabel } from './Header';

const LANG: Record<string, string> = {
  html: 'HTML',
  css: 'CSS',
  js: 'JavaScript',
  json: 'JSON',
  svg: 'SVG',
  markdown: 'Markdown',
  config: 'Config',
  text: 'Plain text',
  image: 'Image',
  font: 'Font',
  audio: 'Audio',
  video: 'Video',
  binary: 'Binary',
};

export function StatusBar() {
  const saveStatus = useStore((s) => s.saveStatus);
  const storage = useStore((s) => s.storage);
  const cursor = useStore((s) => s.cursor);
  const activePath = useStore((s) => s.project?.workspace.activeFile ?? null);
  const activeSize = useStore((s) => {
    const p = s.project;
    const a = p?.workspace.activeFile;
    const n = a && p ? p.nodes.find((x) => x.path === a) : undefined;
    return n ? n.size : null;
  });
  const issues = useStore((s) => s.issues);
  const consoleErrors = useStore((s) => s.console.errors);
  const consoleWarnings = useStore((s) => s.console.warnings);
  const consoleOpen = useStore((s) => s.prefs.consoleOpen);
  const device = useStore((s) => s.prefs.device);
  const zoom = useStore((s) => s.prefs.zoom);
  const fit = useStore((s) => s.prefs.fit);
  const rotated = useStore((s) => s.prefs.rotated);
  const customW = useStore((s) => s.prefs.customW);
  const customH = useStore((s) => s.prefs.customH);
  const tabSize = useStore((s) => s.settings.tabSize);
  const useTabs = useStore((s) => s.settings.indentWithTabs);
  const layout = useStore((s) => s.prefs.layout);

  const ratio = storage && storage.quota ? storage.usage / storage.quota : 0;
  const status = saveLabel(saveStatus, ratio);
  const kind = activePath ? fileKind(activePath) : null;
  const errs = issues.filter((i) => i.level === 'error').length + consoleErrors;
  const warns = issues.filter((i) => i.level !== 'error').length + consoleWarnings;
  const dev = device === 'custom' ? { w: customW, h: customH } : DEVICE_MAP[device] ?? { w: 0, h: 0 };
  const w = rotated ? dev.h : dev.w;
  const h = rotated ? dev.w : dev.h;
  const devText = device === 'fit' || !w ? 'Responsive' : `${w}×${h}`;
  const zoomText = device === 'fit' ? '—' : fit ? 'Fit' : `${zoom}%`;
  const StatusIcon = status.state === 'saving' ? Loader : status.state === 'saved' ? Check : status.state === 'failed' || status.state === 'quota' ? CircleAlert : status.state === 'unsaved' ? CircleDot : HardDrive;

  return (
    <footer className="statusbar" role="contentinfo" aria-label="Status bar">
      <button type="button" className="status-item" onClick={() => A.saveNow()} title="Save now (Ctrl+S)" aria-live="polite">
        <StatusIcon size={12} className={status.state === 'saving' ? 'spin' : undefined} color={status.state === 'failed' || status.state === 'quota' ? 'var(--error)' : status.state === 'unsaved' ? 'var(--warning)' : status.state === 'saved' ? 'var(--success)' : undefined} />
        <span>{status.text}</span>
      </button>
      <span className="status-sep" />
      <button type="button" className="status-item" onClick={() => { A.setConsole({ tab: 'problems' }); A.setPrefs({ consoleOpen: true }); }} title="Errors and warnings: open Problems" aria-label={`${errs} errors, ${warns} warnings`}>
        <CircleAlert size={12} color={errs ? 'var(--error)' : undefined} />
        <span>{errs}</span>
        <TriangleAlert size={12} color={warns ? 'var(--warning)' : undefined} />
        <span>{warns}</span>
      </button>
      <button type="button" className={`status-item${consoleOpen ? ' is-active' : ''}`} aria-pressed={consoleOpen} onClick={() => A.toggleConsole()} title="Toggle console (Ctrl+J)">
        <Terminal size={12} />
        <span className="hide-xs">Console</span>
        {!consoleOpen && (consoleErrors > 0 || consoleWarnings > 0) && (
          <span className={`count-pill ${consoleErrors ? 'err' : 'warn'}`}>{consoleErrors || consoleWarnings}</span>
        )}
      </button>
      <span className="status-spacer" />
      {kind && (
        <>
          <span className="hide-md">Ln {cursor.line}, Col {cursor.col}{cursor.sel ? ` (${cursor.sel} selected)` : ''}</span>
          <span className="status-sep hide-md" />
          <button type="button" className="status-item hide-md" title="Indentation: open editor settings" onClick={() => A.openModal({ name: 'settings' })}>
            {useTabs ? 'Tabs' : 'Spaces'}: {useTabs ? tabSize : tabSize}
          </button>
          <span className="hide-sm-md">UTF-8</span>
          <span className="hide-sm-md">{LANG[kind] ?? 'Text'}</span>
          {activeSize !== null && <span className="hide-sm-md">{formatBytes(activeSize)}</span>}
          <span className="status-sep hide-sm-md" />
        </>
      )}
      <span className="hide-sm-md" title="Preview viewport">
        <Monitor size={11} style={{ verticalAlign: '-1px' }} /> {devText}
      </span>
      <button type="button" className="status-item hide-md" title="Reset zoom to fit or 100%" onClick={() => A.setPrefs({ fit: true, zoom: 100 })}>
        {zoomText}
      </button>
      <span className="hide-lg" aria-hidden="true" style={{ display: 'none' }}>{layout}</span>
      <span className="hide-sm-md" style={{ display: 'none' }}><Circle size={1} /></span>
    </footer>
  );
}
