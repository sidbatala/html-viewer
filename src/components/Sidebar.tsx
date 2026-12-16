import { useRef, type PointerEvent as RPointerEvent } from 'react';
import { Blocks, CircleHelp, FolderTree, Image as ImageIcon, Keyboard, Layers, LayoutTemplate, Search, X } from 'lucide-react';
import { useStore, setState } from '../store';
import * as A from '../actions';
import type { PanelId } from '../lib/types';
import { Explorer } from './Explorer';
import { AssetsPanel, LibrariesPanel, ProjectsPanel, SearchPanel, TemplatesPanel } from './SidePanels';
import { BrandName } from './Logo';

const PANELS: { id: PanelId; label: string; icon: typeof FolderTree; title: string }[] = [
  { id: 'explorer', label: 'File explorer', icon: FolderTree, title: 'File explorer' },
  { id: 'search', label: 'Project search', icon: Search, title: 'Project search (Ctrl+Shift+F)' },
  { id: 'assets', label: 'Asset library', icon: ImageIcon, title: 'Assets' },
  { id: 'templates', label: 'Starter templates', icon: LayoutTemplate, title: 'Templates' },
  { id: 'projects', label: 'Saved projects', icon: Layers, title: 'Projects' },
  { id: 'libraries', label: 'External libraries', icon: Blocks, title: 'External libraries' },
];

const PANEL_TITLES: Record<PanelId, string> = {
  explorer: 'Explorer',
  search: 'Search',
  assets: 'Assets',
  templates: 'Templates',
  projects: 'Projects',
  libraries: 'Libraries',
};

export function ActivityBar() {
  const panel = useStore((s) => s.prefs.panel);
  const open = useStore((s) => s.prefs.sidebarOpen);
  return (
    <nav className="activity" aria-label="Activity bar">
      {PANELS.map((p) => {
        const Icon = p.icon;
        const active = open && panel === p.id;
        return (
          <button
            key={p.id}
            type="button"
            className={`activity-btn${active ? ' is-active' : ''}`}
            aria-label={p.label}
            aria-pressed={active}
            title={p.title}
            onClick={() => {
              if (p.id === 'templates' || p.id === 'projects' || p.id === 'libraries' || p.id === 'assets' || p.id === 'search' || p.id === 'explorer') A.openPanel(p.id);
            }}
          >
            <Icon size={19} strokeWidth={1.8} />
          </button>
        );
      })}
      <span className="activity-spacer" />
      <button type="button" className="activity-btn" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => A.openModal({ name: 'shortcuts' })}>
        <Keyboard size={18} strokeWidth={1.8} />
      </button>
      <button type="button" className="activity-btn" aria-label="Help and FAQ" title="Help" onClick={() => A.openModal({ name: 'help' })}>
        <CircleHelp size={18} strokeWidth={1.8} />
      </button>
    </nav>
  );
}

export function Sidebar() {
  const open = useStore((s) => s.prefs.sidebarOpen);
  const panel = useStore((s) => s.prefs.panel);
  const width = useStore((s) => s.prefs.sidebarWidth);
  const projectName = useStore((s) => s.project?.name ?? '');
  const asideRef = useRef<HTMLElement>(null);

  const onResize = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    let last = width;
    const move = (ev: globalThis.PointerEvent) => {
      const left = asideRef.current?.getBoundingClientRect().left ?? 0;
      last = Math.max(200, Math.min(480, ev.clientX - left));
      setState((s) => ({ prefs: { ...s.prefs, sidebarWidth: last } }));
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      A.setPrefs({ sidebarWidth: last });
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  };

  const label = PANEL_TITLES[panel];
  return (
    <aside
      ref={asideRef}
      className={`sidebar${open ? '' : ' is-closed'}`}
      style={{ width: open ? width : 0, ['--sidebar-w' as string]: `${width}px` }}
      aria-label={`${label} sidebar`}
      aria-hidden={!open} inert={!open}
    >
      <div className="sidebar-head">
        <div className={`sidebar-brand${open ? ' is-visible' : ''}`}>
          <BrandName />
        </div>
        <span className="sidebar-title">{label}</span>
        <span className="sr-only">{projectName}</span>
        <button type="button" className="icon-btn xs" aria-label="Close sidebar" title="Close sidebar (Ctrl+B)" onClick={() => A.setPrefs({ sidebarOpen: false })}>
          <X size={14} />
        </button>
      </div>
      <div className="grow" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
        {panel === 'explorer' && <Explorer />}
        {panel === 'search' && <SearchPanel />}
        {panel === 'assets' && <AssetsPanel />}
        {panel === 'templates' && <TemplatesPanel />}
        {panel === 'projects' && <ProjectsPanel />}
        {panel === 'libraries' && <LibrariesPanel />}
      </div>
      {open && (
        <div
          className="sidebar-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          tabIndex={0}
          onPointerDown={onResize}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') A.setPrefs({ sidebarWidth: Math.max(200, width - 16) });
            if (e.key === 'ArrowRight') A.setPrefs({ sidebarWidth: Math.min(480, width + 16) });
          }}
        />
      )}
    </aside>
  );
}
