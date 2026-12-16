import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Ellipsis,
  ExternalLink,
  Frame,
  Home,
  Maximize2,
  Monitor,
  Palette,
  RotateCcw,
  RotateCw,
  Smartphone,
  Tablet,
  Laptop,
  Ruler,
  ZoomIn,
  ZoomOut,
  Minimize2,
  AlertTriangle,
  Loader,
  RefreshCw,
  Eye,
  Globe,
  Expand,
  Shrink,
  Power,
  Terminal,
} from 'lucide-react';
import { getState, setState, useStore, type MenuItem } from '../store';
import * as A from '../actions';
import { DEVICES, DEVICE_MAP } from '../lib/devices';
import { basename } from '../lib/path';

const SANDBOX = 'allow-scripts allow-modals allow-popups allow-popups-to-escape-sandbox';

const BACKGROUNDS: { id: string; label: string; css: string }[] = [
  { id: '#ffffff', label: 'White', css: '#ffffff' },
  { id: '#f1f5f9', label: 'Light gray', css: '#f1f5f9' },
  { id: '#111827', label: 'Dark', css: '#111827' },
  { id: 'transparent', label: 'Transparent (checkerboard)', css: 'transparent' },
];

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ w: Math.floor(r.width), h: Math.floor(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function breakpointLabel(w: number): string {
  if (w >= 1280) return 'Desktop (≥1280px)';
  if (w >= 1024) return 'Laptop (≥1024px)';
  if (w >= 768) return 'Tablet (≥768px)';
  if (w >= 480) return 'Large phone (≥480px)';
  return 'Mobile (<480px)';
}

/** Accepts messages only from our preview frames and only with the current build token. */
function usePreviewMessages() {
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { __hv?: string; kind?: string } | null;
      if (!d || typeof d !== 'object' || typeof d.__hv !== 'string' || typeof d.kind !== 'string') return;
      const build = getState().preview.build;
      if (!build || d.__hv !== build.token) return;
      const frame = Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe[data-hv-frame]')).find((f) => f.contentWindow === e.source);
      if (!frame) return;
      if (frame.dataset.hvFrame === 'secondary' && d.kind !== 'nav') return;
      A.handlePreviewMessage(d as Parameters<typeof A.handlePreviewMessage>[0]);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
}

export function PreviewPane() {
  usePreviewMessages();
  const build = useStore((s) => s.preview.build);
  const page = useStore((s) => s.preview.page);
  const entry = useStore((s) => s.project?.entry ?? '');
  const key = useStore((s) => s.preview.key);
  const loading = useStore((s) => s.preview.loading);
  const error = useStore((s) => s.preview.error);
  const history = useStore((s) => s.preview.history.length);
  const index = useStore((s) => s.preview.index);
  const device = useStore((s) => s.prefs.device);
  const rotated = useStore((s) => s.prefs.rotated);
  const zoom = useStore((s) => s.prefs.zoom);
  const fit = useStore((s) => s.prefs.fit);
  const frame = useStore((s) => s.prefs.frame);
  const customW = useStore((s) => s.prefs.customW);
  const customH = useStore((s) => s.prefs.customH);
  const bg = useStore((s) => s.prefs.previewBg);
  const layout = useStore((s) => s.prefs.layout);
  const autoRun = useStore((s) => s.settings.autoRun);
  const issues = useStore((s) => s.issues);
  const pagePath = page || entry;

  const [stageRef, stage] = useSize<HTMLDivElement>();
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const isFit = device === 'fit';
  const baseW = device === 'custom' ? customW : DEVICE_MAP[device]?.w ?? 0;
  const baseH = device === 'custom' ? customH : DEVICE_MAP[device]?.h ?? 0;
  const w = rotated ? baseH : baseW;
  const h = rotated ? baseW : baseH;
  const availW = Math.max(0, stage.w - 40 - (frame ? 28 : 0));
  const availH = Math.max(0, stage.h - 40 - (frame ? 36 : 0));
  const scale = isFit || !w || !h ? 1 : fit ? Math.min(1, availW / w, availH / h) : zoom / 100;
  const dispW = Math.round(w * scale);
  const dispH = Math.round(h * scale);

  const srcdoc = build?.html ?? '';
  const frameBg = bg === 'transparent' ? 'transparent' : bg;

  const pageOptions = build?.pages ?? [];
  const canBack = index > 0;
  const canForward = index >= 0 && index < history - 1;

  const fullscreen = () => {
    const el = document.getElementById('preview-pane');
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el?.requestFullscreen?.().catch(() => A.toast('error', 'Fullscreen is blocked by the browser.'));
  };

  const moreItems: MenuItem[] = [
    { id: 'refresh', label: 'Refresh preview', icon: RefreshCw, run: () => A.previewRefresh(false) },
    { id: 'hard', label: 'Hard refresh (clear caches)', icon: RotateCcw, run: () => A.previewRefresh(true) },
    { id: 'stop', label: 'Stop and restart execution', icon: Power, run: () => A.previewRefresh(true) },
    { id: 'sep1', label: '', separator: true },
    { id: 'newtab', label: 'Open in new tab', icon: ExternalLink, run: () => A.openPreviewInNewTab() },
    { id: 'fs', label: 'Fullscreen preview', icon: Expand, run: fullscreen },
    { id: 'frame', label: 'Device frame', icon: Frame, checked: frame, run: () => A.setPrefs({ frame: !frame }) },
    { id: 'sep2', label: '', separator: true },
    { id: 'zoomfit', label: 'Fit to workspace', checked: fit, run: () => A.setPrefs({ fit: true, zoom: 100 }) },
    { id: 'zoom100', label: 'Reset zoom to 100%', run: () => A.setPrefs({ zoom: 100, fit: false }) },
  ];

  const deviceGroups = ['Fit', 'Desktop', 'Tablet', 'Mobile'] as const;

  const selectDevice = (id: string) => {
    if (id === 'custom') A.setPrefs({ device: 'custom', fit: false });
    else A.setPrefs({ device: id, fit: id === 'fit' ? fit : true });
  };

  const size = `${w || '100%'} × ${h || '100%'}`;

  if (layout === 'multi') {
    return (
      <div className="stack" style={{ height: '100%', gap: 0 }}>
        <PreviewToolbar
          pagePath={pagePath}
          pageOptions={pageOptions}
          canBack={canBack}
          canForward={canForward}
          bg={bg}
          device={device}
          deviceGroups={deviceGroups}
          selectDevice={selectDevice}
          moreItems={moreItems}
          fullscreen={fullscreen}
          compact
        />
        <MultiView srcdoc={srcdoc} token={build?.token ?? ''} />
      </div>
    );
  }

  return (
    <div className="stack" style={{ height: '100%', gap: 0, minHeight: 0 }}>
      <PreviewToolbar
        pagePath={pagePath}
        pageOptions={pageOptions}
        canBack={canBack}
        canForward={canForward}
        bg={bg}
        device={device}
        deviceGroups={deviceGroups}
        selectDevice={selectDevice}
        moreItems={moreItems}
        fullscreen={fullscreen}
      />
      <div className="toolbar-sub preview-bar" style={{ borderTop: 0, borderBottom: '1px solid var(--border)', minHeight: 36, padding: '4px 8px', gap: 6 }}>
        {device === 'custom' && (
          <div className="row" style={{ gap: 4 }}>
            <label className="sr-only" htmlFor="pv-w">Custom width</label>
            <input id="pv-w" className="input" type="number" min={240} max={3840} value={customW} style={{ width: 76, height: 26 }} onChange={(e) => A.setPrefs({ customW: Math.max(200, Math.min(3840, Number(e.target.value) || 200)) })} aria-label="Viewport width in pixels" />
            <span className="muted">×</span>
            <label className="sr-only" htmlFor="pv-h">Custom height</label>
            <input id="pv-h" className="input" type="number" min={200} max={2160} value={customH} style={{ width: 76, height: 26 }} onChange={(e) => A.setPrefs({ customH: Math.max(200, Math.min(2160, Number(e.target.value) || 200)) })} aria-label="Viewport height in pixels" />
          </div>
        )}
        <button type="button" className="icon-btn sm" aria-label="Rotate viewport" title="Rotate (portrait / landscape)" disabled={isFit} onClick={() => A.setPrefs({ rotated: !rotated })}>
          <RotateCw size={15} />
        </button>
        <span className="status-sep hide-xs-preview" />
        <button type="button" className="icon-btn sm hide-xs-preview" aria-label="Zoom out preview" title="Zoom out" disabled={isFit} onClick={() => A.setPrefs({ fit: false, zoom: Math.max(25, zoom - 25) })}>
          <ZoomOut size={15} />
        </button>
        <select className="select compact hide-xs-preview" aria-label="Preview zoom" value={fit && !isFit ? 'fit' : String(zoom)} disabled={isFit} onChange={(e) => (e.target.value === 'fit' ? A.setPrefs({ fit: true }) : A.setPrefs({ fit: false, zoom: Number(e.target.value) }))} style={{ width: 92 }}>
          <option value="fit">Fit</option>
          {[25, 50, 75, 100, 125, 150, 175, 200].map((z) => (
            <option key={z} value={z}>{z}%</option>
          ))}
        </select>
        <button type="button" className="icon-btn sm hide-xs-preview" aria-label="Zoom in preview" title="Zoom in" disabled={isFit} onClick={() => A.setPrefs({ fit: false, zoom: Math.min(200, zoom + 25) })}>
          <ZoomIn size={15} />
        </button>
        <button type="button" className="icon-btn sm hide-xs-preview" aria-label="Reset zoom" title="Reset zoom" disabled={isFit} onClick={() => A.setPrefs({ fit: false, zoom: 100 })}>
          <Shrink size={15} />
        </button>
        <span className="grow" />
        <span className="badge hide-xs-preview" title="Responsive breakpoint">
          <Ruler size={11} /> {breakpointLabel(w || stage.w)}
        </span>
        <label className="sr-only" htmlFor="pv-bg">Preview background</label>
        <select id="pv-bg" className="select compact hide-xs-preview" aria-label="Preview background" value={bg} onChange={(e) => A.setPrefs({ previewBg: e.target.value })} style={{ width: 118 }}>
          {BACKGROUNDS.map((b) => (
            <option key={b.id} value={b.id}>{b.label}</option>
          ))}
        </select>
        <button type="button" className="icon-btn sm hide-xs-preview" aria-pressed={frame} aria-label="Toggle device frame" title="Device frame" onClick={() => A.setPrefs({ frame: !frame })}>
          <Frame size={15} />
        </button>
        <Palette size={14} className="hide-xs-preview" style={{ color: 'var(--text-3)' }} aria-hidden="true" />
      </div>

      <div className="preview-stage" ref={stageRef} style={{ ['--preview-bg' as string]: frameBg } as CSSProperties} data-testid="preview-stage">
        {!build && !error && <div className="preview-overlay"><Loader size={14} className="spin" /> Preparing preview…</div>}
        {error && <div className="preview-error">Preview failed: {error}</div>}
        {build && (
          <div
            className={`preview-frame-wrap${frame && !isFit ? ' is-framed' : ''}`}
            style={isFit ? { width: '100%', height: '100%' } : { width: dispW + (frame ? 28 : 0), height: dispH + (frame ? 36 : 0) }}
          >
            {isFit ? (
              <iframe
                key={key}
                ref={iframeRef}
                data-hv-frame="primary"
                title="Live preview"
                className="preview-fit"
                sandbox={SANDBOX}
                srcDoc={srcdoc}
                style={{ background: frameBg }}
              />
            ) : (
              <iframe
                key={key}
                ref={iframeRef}
                data-hv-frame="primary"
                title={`Live preview ${size}`}
                className="preview-frame"
                sandbox={SANDBOX}
                srcDoc={srcdoc}
                width={w}
                height={h}
                style={{
                  width: w,
                  height: h,
                  transform: `scale(${scale})`,
                  transformOrigin: '0 0',
                  background: frameBg,
                  marginLeft: frame ? 14 : 0,
                  marginTop: frame ? 18 : 0,
                  position: 'absolute',
                  left: 0,
                  top: 0,
                }}
              />
            )}
          </div>
        )}
        {build && !isFit && (
          <span className="preview-dims" aria-live="polite">
            {w} × {h}px · {Math.round(scale * 100)}%
          </span>
        )}
        {loading && build && <span className="preview-status"><Loader size={11} className="spin" /> Updating</span>}
        {!autoRun && build && <span className="preview-status" title="Auto Run is off">Auto Run off · press Run (Ctrl+Enter)</span>}
      </div>
      {issues.some((i) => i.level === 'error') && (
        <div className="preview-issues" role="status">
          <AlertTriangle size={14} color="var(--error)" />
          <span className="grow">{issues.filter((i) => i.level === 'error').length} error(s) found in project files. Open the Problems tab.</span>
          <button type="button" className="btn btn-sm" onClick={() => { A.setConsole({ tab: 'problems' }); A.setPrefs({ consoleOpen: true }); }}>
            View problems
          </button>
        </div>
      )}
    </div>
  );
}

function PreviewToolbar({
  pagePath,
  pageOptions,
  canBack,
  canForward,
  device,
  deviceGroups,
  selectDevice,
  moreItems,
  fullscreen,
  compact,
}: {
  pagePath: string;
  pageOptions: string[];
  canBack: boolean;
  canForward: boolean;
  bg: string;
  device: string;
  deviceGroups: readonly ['Fit', 'Desktop', 'Tablet', 'Mobile'];
  selectDevice: (id: string) => void;
  moreItems: MenuItem[];
  fullscreen: () => void;
  compact?: boolean;
}) {
  const [menuBtn, setMenuBtn] = useState<HTMLButtonElement | null>(null);
  const deviceIcon = device === 'fit' ? Monitor : (DEVICE_MAP[device]?.group === 'Mobile' ? Smartphone : DEVICE_MAP[device]?.group === 'Tablet' ? Tablet : Laptop);
  const DevIcon = deviceIcon;
  return (
    <div className="preview-bar" role="toolbar" aria-label="Preview toolbar">
      <button type="button" className="icon-btn sm" aria-label="Back" title="Back" disabled={!canBack} onClick={() => A.previewBack()}>
        <ArrowLeft size={15} />
      </button>
      <button type="button" className="icon-btn sm" aria-label="Forward" title="Forward" disabled={!canForward} onClick={() => A.previewForward()}>
        <ArrowRight size={15} />
      </button>
      <button type="button" className="icon-btn sm" aria-label="Refresh preview" title="Refresh (F5)" onClick={() => A.previewRefresh(false)}>
        <RotateCw size={15} />
      </button>
      <button type="button" className="icon-btn sm" aria-label="Home page" title="Go to homepage" onClick={() => A.previewHome()}>
        <Home size={15} />
      </button>
      <span className="url-pill" title={pagePath}>
        <Globe size={12} style={{ flex: 'none' }} />
        <span>/{pagePath || '(no homepage)'}</span>
      </span>
      {!compact && (
        <label className="sr-only" htmlFor="page-select">Choose HTML page</label>
      )}
      <select
        id="page-select"
        className="select compact hide-md"
        aria-label="HTML page"
        value={pagePath}
        onChange={(e) => e.target.value && A.navigatePreview(e.target.value)}
        style={{ width: 150 }}
        disabled={pageOptions.length === 0}
      >
        {pageOptions.length === 0 && <option value="">No pages</option>}
        {pageOptions.map((p) => (
          <option key={p} value={p}>
            {basename(p)} — {p}
          </option>
        ))}
      </select>
      <span className="grow" />
      <label className="sr-only" htmlFor="device-select">Device</label>
      <span className="row" style={{ gap: 4 }}>
        <DevIcon size={14} aria-hidden="true" style={{ color: 'var(--text-2)' }} />
        <select
          id="device-select"
          className="select compact"
          aria-label="Device preset"
          value={device}
          onChange={(e) => selectDevice(e.target.value)}
          style={{ width: compact ? 130 : 210, maxWidth: 230 }}
        >
          {deviceGroups.map((g) => (
            <optgroup key={g} label={g}>
              {DEVICES.filter((d) => d.group === g).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </optgroup>
          ))}
          <optgroup label="Custom">
            <option value="custom">Custom viewport</option>
          </optgroup>
        </select>
      </span>
      <button type="button" className="icon-btn sm" aria-label="Open in new tab" title="Open in new tab" onClick={() => A.openPreviewInNewTab()}>
        <ExternalLink size={15} />
      </button>
      <button type="button" className="icon-btn sm" aria-label="Fullscreen preview" title="Fullscreen preview (Alt+Enter)" onClick={fullscreen}>
        <Maximize2 size={15} />
      </button>
      <button
        type="button"
        className="icon-btn sm"
        aria-haspopup="menu"
        aria-label="More preview options"
        title="More preview options"
        ref={setMenuBtn}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          A.openMenu(r.right - 240, r.bottom + 4, 'Preview', moreItems);
        }}
      >
        <Ellipsis size={16} />
      </button>
      {menuBtn && null}
    </div>
  );
}

function MultiView({ srcdoc, token }: { srcdoc: string; token: string }) {
  const devices = [
    { id: 'desk', label: 'Desktop', w: 1440, h: 900 },
    { id: 'tab', label: 'Tablet', w: 768, h: 1024 },
    { id: 'mob', label: 'Mobile', w: 390, h: 844 },
  ];
  void token;
  return (
    <div className="multi-grid" aria-label="Multi-device comparison">
      {devices.map((d, i) => (
        <MultiCard key={d.id} dev={d} srcdoc={srcdoc} primary={i === 0} />
      ))}
    </div>
  );
}

function MultiCard({ dev, srcdoc, primary }: { dev: { id: string; label: string; w: number; h: number }; srcdoc: string; primary: boolean }) {
  const [ref, size] = useSize<HTMLDivElement>();
  const [refreshKey, setRefreshKey] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [rotated, setRotated] = useState(false);
  const [zoomPct, setZoomPct] = useState<number | 'fit'>('fit');
  const w = rotated ? dev.h : dev.w;
  const h = rotated ? dev.w : dev.h;
  const scale = zoomPct === 'fit' ? Math.min(1, (size.w - 12) / w) : zoomPct / 100;
  const bodyH = expanded ? Math.max(300, Math.round(h * scale)) : Math.round(Math.min(h * scale, 420));
  return (
    <div className={`multi-card${expanded ? ' is-expanded' : ''}`} aria-label={`${dev.label} preview`}>
      <div className="multi-head">
        <span className="grow">{dev.label} <span className="muted" style={{ fontWeight: 400 }}>{w}×{h}</span></span>
        <select className="select compact" aria-label={`${dev.label} zoom`} value={String(zoomPct)} onChange={(e) => setZoomPct(e.target.value === 'fit' ? 'fit' : Number(e.target.value))} style={{ width: 74, height: 22 }}>
          <option value="fit">Fit</option>
          {[25, 50, 75, 100].map((z) => <option key={z} value={z}>{z}%</option>)}
        </select>
        <button type="button" className="icon-btn xs" aria-label={`Rotate ${dev.label}`} title="Rotate" onClick={() => setRotated((v) => !v)}><RotateCw size={12} /></button>
        <button type="button" className="icon-btn xs" aria-label={`Refresh ${dev.label}`} title="Refresh" onClick={() => setRefreshKey((k) => k + 1)}><RefreshCw size={12} /></button>
        <button type="button" className="icon-btn xs" aria-label={expanded ? `Collapse ${dev.label}` : `Expand ${dev.label}`} title={expanded ? 'Collapse' : 'Expand'} onClick={() => setExpanded((v) => !v)}>
          {expanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
        </button>
      </div>
      <div className="multi-body" ref={ref} style={{ height: bodyH }}>
        {srcdoc ? (
          <iframe
            key={refreshKey}
            data-hv-frame={primary ? 'primary' : 'secondary'}
            title={`${dev.label} preview`}
            sandbox={SANDBOX}
            srcDoc={srcdoc}
            width={w}
            height={h}
            style={{ width: w, height: h, transform: `scale(${scale})`, position: 'absolute', left: 6, top: 0 }}
          />
        ) : (
          <div className="preview-overlay">No content</div>
        )}
      </div>
    </div>
  );
}

export { setState, Eye, Terminal, Power, Expand };
