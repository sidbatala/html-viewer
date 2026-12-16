import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Ban, Copy, FileWarning, Info, ListChecks, Terminal, TriangleAlert, CircleAlert, X, Trash2, Package } from 'lucide-react';
import { useStore, getState } from '../store';
import * as A from '../actions';
import type { ConsoleMsg, ConsoleTab, Issue, ResourceInfo } from '../lib/types';
import { fileKind } from '../lib/path';
import { FileIcon } from './FileIcon';

function fmtTime(t: number) {
  const d = new Date(t);
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

const LEVEL_ICON = {
  error: CircleAlert,
  warn: TriangleAlert,
  info: Info,
  log: Terminal,
  debug: Terminal,
  table: ListChecks,
  system: Package,
};

function LogRow({ m }: { m: ConsoleMsg }) {
  const Icon = LEVEL_ICON[m.level] ?? Terminal;
  const cls = m.level === 'error' ? 'is-error' : m.level === 'warn' ? 'is-warn' : m.level === 'info' ? 'is-info' : m.level === 'system' ? 'is-system' : m.level === 'table' ? 'is-table' : '';
  return (
    <div className={`log-row ${cls}`} role="listitem">
      <span className="log-time">{fmtTime(m.time)}</span>
      <Icon size={13} aria-label={m.level} style={{ marginTop: 3 }} />
      <pre className="log-text">{m.text}</pre>
      <button type="button" className="log-copy" aria-label="Copy message" title="Copy message" onClick={() => void A.copyText(m.text, 'Message copied')}>
        <Copy size={12} />
      </button>
    </div>
  );
}

export function ConsolePanel() {
  const messages = useStore((s) => s.console.messages);
  const errors = useStore((s) => s.console.errors);
  const warnings = useStore((s) => s.console.warnings);
  const tab = useStore((s) => s.console.tab);
  const filter = useStore((s) => s.console.filter);
  const query = useStore((s) => s.console.query);
  const issues = useStore((s) => s.issues);
  const resources = useStore((s) => s.resources);
  const height = useStore((s) => s.prefs.consoleHeight);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);

  const visible = useMemo(() => {
    const q = query.toLowerCase();
    return messages.filter((m) => {
      if (tab === 'output' && m.level !== 'system') return false;
      if (tab === 'console' && m.level === 'system') return false;
      if (filter === 'error' && m.level !== 'error') return false;
      if (filter === 'warn' && m.level !== 'warn') return false;
      if (filter === 'info' && !['info', 'log', 'debug', 'table'].includes(m.level)) return false;
      if (q && !m.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [messages, tab, filter, query]);

  const issueErrors = issues.filter((i) => i.level === 'error').length;
  const missing = resources.filter((r) => r.status === 'missing').length;
  const outputCount = messages.filter((m) => m.level === 'system').length;

  const onResizeStart = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    setDrag(true);
    const main = target.closest('.main') as HTMLElement | null;
    let last = height;
    const move = (ev: globalThis.PointerEvent) => {
      if (!main) return;
      const rect = main.getBoundingClientRect();
      last = Math.max(90, Math.min(rect.height - 140, rect.bottom - ev.clientY));
      A.setPrefs({ consoleHeight: Math.round(last) });
    };
    const up = () => {
      setDrag(false);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  };

  const tabs: { id: ConsoleTab; label: string; icon: typeof Terminal; count?: number; danger?: boolean }[] = [
    { id: 'console', label: 'Console', icon: Terminal, count: messages.filter((m) => m.level !== 'system').length },
    { id: 'problems', label: 'Problems', icon: FileWarning, count: issues.length, danger: issueErrors > 0 },
    { id: 'resources', label: 'Resources', icon: Package, count: resources.length, danger: missing > 0 },
    { id: 'output', label: 'Output', icon: ListChecks, count: outputCount },
  ];

  const clearCurrent = () => {
    if (tab === 'console' || tab === 'output') A.clearConsole();
  };

  const copyAll = () => {
    const text = visible.map((m) => `[${fmtTime(m.time)}] ${m.level.toUpperCase()} ${m.text}`).join('\n');
    void A.copyText(text || 'Nothing to copy', 'All visible messages copied');
  };

  return (
    <section className="console" style={{ ['--console-h' as string]: `${height}px`, height, outline: drag ? '1px solid var(--accent)' : undefined }} aria-label="Console and diagnostics">
      <div className="console-resizer" role="separator" aria-orientation="horizontal" aria-label="Resize console" tabIndex={0} onPointerDown={onResizeStart} onKeyDown={(e) => {
        if (e.key === 'ArrowUp') A.setPrefs({ consoleHeight: Math.min(600, height + 20) });
        if (e.key === 'ArrowDown') A.setPrefs({ consoleHeight: Math.max(90, height - 20) });
      }} onDoubleClick={() => A.setPrefs({ consoleHeight: 200 })} />
      <div className="console-head" role="tablist" aria-label="Diagnostics tabs">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              className="console-tab"
              aria-selected={tab === t.id}
              onClick={() => A.setConsole({ tab: t.id })}
            >
              <Icon size={13} />
              {t.label}
              {!!t.count && <span className={`count-pill${t.danger ? ' err' : ''}`}>{t.count}</span>}
            </button>
          );
        })}
        <span className="grow" />
        {(tab === 'console' || tab === 'output') && (
          <>
            <select className="select compact" aria-label="Filter messages" value={filter} onChange={(e) => A.setConsole({ filter: e.target.value as 'all' | 'error' | 'warn' | 'info' })} style={{ width: 104 }}>
              <option value="all">All levels</option>
              <option value="error">Errors ({errors})</option>
              <option value="warn">Warnings ({warnings})</option>
              <option value="info">Info</option>
            </select>
            <input className="input" aria-label="Search console messages" placeholder="Search" value={query} onChange={(e) => A.setConsole({ query: e.target.value })} style={{ width: 130, height: 26 }} />
          </>
        )}
        <button type="button" className="icon-btn sm" aria-label="Copy all visible messages" title="Copy all" onClick={copyAll}>
          <Copy size={14} />
        </button>
        <button type="button" className="icon-btn sm" aria-label="Clear console" title="Clear console" onClick={clearCurrent} disabled={tab !== 'console' && tab !== 'output'}>
          <Ban size={14} />
        </button>
        <button type="button" className="icon-btn sm" aria-label="Hide console" title="Hide console (Ctrl+J)" onClick={() => A.setPrefs({ consoleOpen: false })}>
          <X size={14} />
        </button>
      </div>

      <div className="console-body" ref={bodyRef} role="list" aria-label={`${tab} messages`}>
        {tab === 'console' || tab === 'output' ? (
          visible.length === 0 ? (
            <div className="tree-empty" style={{ padding: 20 }}>
              {tab === 'console'
                ? 'Console output from your page appears here. Try console.log("Hello") in your JavaScript and press Run.'
                : 'Build and system messages appear here.'}
            </div>
          ) : (
            visible.map((m) => <LogRow key={m.id} m={m} />)
          )
        ) : tab === 'problems' ? (
          <ProblemsList issues={issues} />
        ) : (
          <ResourcesList resources={resources} />
        )}
      </div>
    </section>
  );
}

function ProblemsList({ issues }: { issues: Issue[] }) {
  if (!issues.length) return <div className="tree-empty" style={{ padding: 20 }}>No problems detected in the latest preview build.</div>;
  return (
    <div>
      {issues.map((i, idx) => {
        const Icon = i.level === 'error' ? CircleAlert : TriangleAlert;
        const exists = getState().project?.nodes.some((n) => n.path === i.file);
        return (
          <button
            key={idx}
            type="button"
            className="problem-row"
            disabled={!exists}
            onClick={() => exists && A.openFile(i.file)}
            title={exists ? `Open ${i.file}` : 'Location not available'}
          >
            <Icon size={14} color={i.level === 'error' ? 'var(--error)' : 'var(--warning)'} style={{ marginTop: 2, flex: 'none' }} />
            <span className="grow">
              <span style={{ display: 'block' }}>{i.message}</span>
              {i.file && <span className="problem-file">{i.file}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ResourcesList({ resources }: { resources: ResourceInfo[] }) {
  if (!resources.length) return <div className="tree-empty" style={{ padding: 20 }}>Run the preview to list the local and external resources it references.</div>;
  return (
    <div>
      {resources.map((r, idx) => {
        const badge = r.status === 'ok' ? 'ok' : r.status === 'missing' ? 'err' : 'warn';
        const label = r.status === 'ok' ? 'Loaded' : r.status === 'missing' ? 'Missing' : 'External';
        return (
          <button key={idx} type="button" className="problem-row" onClick={() => r.status === 'missing' && A.openFile(r.from)} title={r.status === 'missing' ? `Open ${r.from}` : r.ref}>
            <FileIcon kind={fileKind(r.path)} size={13} />
            <span className="grow">
              <span style={{ display: 'block', fontFamily: 'var(--font-code)', fontSize: 12 }}>{r.ref}</span>
              <span className="problem-file">from {r.from}</span>
            </span>
            <span className={`badge ${badge}`}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export { FileWarning, Trash2, X };
