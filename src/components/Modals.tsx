import { FAQ } from '../lib/faq';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Accessibility, Settings as SettingsIcon, Code2, Eye, HardDrive, Palette, Search, X, Keyboard, CircleHelp, Plus, Globe, RotateCcw, Trash2 } from 'lucide-react';
import { useStore, getState, setState, type ModalState } from '../store';
import * as A from '../actions';
import { DEFAULT_SETTINGS, type Settings, type ThemeMode } from '../lib/settings';
import { TEMPLATES, templateNodes } from '../lib/templates';
import { buildDocument } from '../lib/preview';
import { formatBytes } from '../lib/path';
import { TEMPLATES as _T } from '../lib/templates';

void _T;

type Section = 'appearance' | 'editor' | 'preview' | 'files' | 'accessibility';

const SECTIONS: { id: Section; label: string; icon: typeof Palette }[] = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'editor', label: 'Editor', icon: Code2 },
  { id: 'preview', label: 'Preview', icon: Eye },
  { id: 'files', label: 'Files & storage', icon: HardDrive },
  { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
];

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="checkbox-row">
      <div>
        <div className="label">{label}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row label={label} hint={hint}>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    </Row>
  );
}

function SettingsModal() {
  const s = useStore((st) => st.settings);
  const [section, setSection] = useState<Section>('appearance');
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const set = (patch: Partial<Settings>) => A.setSettings(patch);

  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => setStorage({ usage: e.usage ?? 0, quota: e.quota ?? 0 })).catch(() => undefined);
  }, []);

  const projectSize = useStore((st) => st.project?.nodes.reduce((a, n) => a + n.size, 0) ?? 0);

  return (
    <div className="settings-layout">
      <nav className="settings-nav" aria-label="Settings sections">
        {SECTIONS.map((sec) => {
          const Icon = sec.icon;
          return (
            <button key={sec.id} type="button" aria-current={section === sec.id ? 'true' : undefined} onClick={() => setSection(sec.id)}>
              <Icon size={14} /> {sec.label}
            </button>
          );
        })}
      </nav>
      <div className="settings-content">
        {section === 'appearance' && (
          <div className="settings-stack">
            <div>
              <h3>Appearance</h3>
              <p className="lead">Changes apply immediately and persist across sessions.</p>
            </div>
            <div className="settings-card">
              <Row label="Theme" hint="Automatic uses local time: light from 6 AM to 6 PM, dark otherwise.">
                <select className="select" aria-label="Theme" value={s.theme} onChange={(e) => set({ theme: e.target.value as ThemeMode })} style={{ width: 210 }}>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="auto">Automatic (time of day)</option>
                  <option value="system">Follow system preference</option>
                </select>
              </Row>
              <Row label="Interface font size" hint={`${s.uiFontSize}px`}>
                <input type="range" min={12} max={16} value={s.uiFontSize} onChange={(e) => set({ uiFontSize: Number(e.target.value) })} aria-label="Interface font size" />
              </Row>
              <Toggle label="Compact interface" hint="Tighter rows in the explorer and tabs." checked={s.compact} onChange={(v) => set({ compact: v })} />
              <Toggle label="Reduced animations" hint="Minimises motion across the interface." checked={s.reducedMotion} onChange={(v) => set({ reducedMotion: v })} />
              <Toggle label="Show status bar" checked={s.showStatusBar} onChange={(v) => set({ showStatusBar: v })} />
            </div>
            <p className="muted" style={{ fontSize: 12 }}>The theme never changes how your own website renders in the preview.</p>
          </div>
        )}
        {section === 'editor' && (
          <div className="settings-stack">
            <div>
              <h3>Editor</h3>
              <p className="lead">CodeMirror 6 editor settings. Font family is JetBrains Mono.</p>
            </div>
            <div className="settings-card">
              <Row label="Font size" hint={`${s.editorFontSize}px`}>
                <input type="range" min={10} max={28} value={s.editorFontSize} onChange={(e) => set({ editorFontSize: Number(e.target.value) })} aria-label="Editor font size" />
              </Row>
              <Row label="Line height">
                <select className="select" aria-label="Line height" value={s.lineHeight} onChange={(e) => set({ lineHeight: Number(e.target.value) })} style={{ width: 120 }}>
                  {[1.4, 1.5, 1.6, 1.8, 2].map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </Row>
              <Row label="Tab size">
                <select className="select" aria-label="Tab size" value={s.tabSize} onChange={(e) => set({ tabSize: Number(e.target.value) })} style={{ width: 120 }}>
                  {[2, 4, 8].map((v) => (
                    <option key={v} value={v}>{v} spaces</option>
                  ))}
                </select>
              </Row>
              <Row label="Indentation" hint="Used by Format and Enter-key indentation.">
                <select className="select" aria-label="Indentation style" value={s.indentWithTabs ? 'tabs' : 'spaces'} onChange={(e) => set({ indentWithTabs: e.target.value === 'tabs' })} style={{ width: 120 }}>
                  <option value="spaces">Spaces</option>
                  <option value="tabs">Tabs</option>
                </select>
              </Row>
              <Toggle label="Word wrap" checked={s.wordWrap} onChange={(v) => set({ wordWrap: v })} />
              <Toggle label="Line numbers" checked={s.lineNumbers} onChange={(v) => set({ lineNumbers: v })} />
              <Toggle label="Auto closing tags" hint="HTML tags close automatically as you type." checked={s.autoCloseTags} onChange={(v) => set({ autoCloseTags: v })} />
              <Toggle label="Auto closing brackets and quotes" checked={s.autoCloseBrackets} onChange={(v) => set({ autoCloseBrackets: v })} />
              <Toggle label="Code suggestions" hint="Autocomplete for HTML, CSS and JavaScript." checked={s.codeSuggestions} onChange={(v) => set({ codeSuggestions: v })} />
              <Toggle label="Format on save" hint="Runs Prettier before saving when you press Ctrl+S." checked={s.formatOnSave} onChange={(v) => set({ formatOnSave: v })} />
            </div>
          </div>
        )}
        {section === 'preview' && (
          <div className="settings-stack">
            <div>
              <h3>Preview</h3>
              <p className="lead">Control when and how the live preview runs.</p>
            </div>
            <div className="settings-card">
              <Toggle label="Auto Run" hint="Refresh the preview automatically after you stop typing." checked={s.autoRun} onChange={(v) => set({ autoRun: v })} />
              <Row label="Auto Run delay" hint={`${s.autoRunDelay} ms after typing stops`}>
                <input type="range" min={100} max={2000} step={50} value={s.autoRunDelay} onChange={(e) => set({ autoRunDelay: Number(e.target.value) })} aria-label="Auto Run delay" disabled={!s.autoRun} />
              </Row>
              <Toggle label="Preserve scroll position" hint="Keep the scroll position when the preview refreshes." checked={s.preserveScroll} onChange={(v) => set({ preserveScroll: v })} />
              <Toggle label="Clear console on run" checked={s.clearConsoleOnRun} onChange={(v) => set({ clearConsoleOnRun: v })} />
            </div>
            <div className="settings-card">
              <div className="checkbox-row">
                <div>
                  <div className="label">External network access</div>
                  <div className="hint">Your project may load CDN scripts and fonts. The preview runs in a sandbox with no access to HTML Viewer data, but external services receive normal requests.</div>
                </div>
              </div>
            </div>
          </div>
        )}
        {section === 'files' && (
          <div className="settings-stack">
            <div>
              <h3>Files & storage</h3>
              <p className="lead">Projects are stored in IndexedDB in this browser. Nothing is uploaded.</p>
            </div>
            <div className="settings-card">
              <Toggle label="Auto-save" hint="Saves to this browser after edits." checked={s.autoSave} onChange={(v) => set({ autoSave: v })} />
              <Row label="Auto-save delay">
                <select className="select" aria-label="Auto-save delay" value={s.autoSaveDelay} onChange={(e) => set({ autoSaveDelay: Number(e.target.value) })} style={{ width: 130 }} disabled={!s.autoSave}>
                  {[400, 800, 1500, 3000].map((v) => (
                    <option key={v} value={v}>{v} ms</option>
                  ))}
                </select>
              </Row>
              <Row label="Default project name" hint="Used for new projects created from the Empty or Blank templates.">
                <input className="input" aria-label="Default project name" value={s.defaultProjectName} maxLength={60} onChange={(e) => set({ defaultProjectName: e.target.value })} style={{ width: 180 }} />
              </Row>
              <Row label="Storage usage" hint={storage ? `${formatBytes(storage.usage)} of ${formatBytes(storage.quota)} for this site` : 'Estimating…'}>
                <span className="badge">Current project {formatBytes(projectSize)}</span>
              </Row>
              <Row label="Reset settings" hint="Restores every setting to its default value. Projects are not affected.">
                <button type="button" className="btn btn-sm" onClick={() => A.resetSettings()}>
                  <RotateCcw size={13} /> Reset
                </button>
              </Row>
              <Row label="Clear this project" hint="Permanently deletes the open project from this browser.">
                <button type="button" className="btn btn-sm btn-danger" onClick={() => { const id = getState().project?.id; if (id) { A.openModal(null); A.deleteProject(id); } }}>
                  <Trash2 size={13} /> Delete project
                </button>
              </Row>
            </div>
            <p className="muted" style={{ fontSize: 12 }}>
              Clearing browser storage or site data removes all saved projects. Download a ZIP backup first if you need a copy.
            </p>
          </div>
        )}
        {section === 'accessibility' && (
          <div className="settings-stack">
            <div>
              <h3>Accessibility</h3>
              <p className="lead">The interface follows WCAG 2.2 AA guidance: visible focus, keyboard access to every control, and clear labels.</p>
            </div>
            <div className="settings-card">
              <Toggle label="Reduced animations" hint="Same as the appearance setting." checked={s.reducedMotion} onChange={(v) => set({ reducedMotion: v })} />
              <Toggle label="Compact interface" hint="Smaller rows for dense layouts." checked={s.compact} onChange={(v) => set({ compact: v })} />
              <Row label="Interface font size" hint={`${s.uiFontSize}px`}>
                <input type="range" min={12} max={16} value={s.uiFontSize} onChange={(e) => set({ uiFontSize: Number(e.target.value) })} aria-label="Accessible interface font size" />
              </Row>
            </div>
            <p className="muted" style={{ fontSize: 12 }}>Default values: {DEFAULT_SETTINGS.uiFontSize}px interface text, {DEFAULT_SETTINGS.editorFontSize}px code.</p>
          </div>
        )}
      </div>
    </div>
  );
}

const SHORTCUTS: { group: string; items: { keys: string[]; label: string }[] }[] = [
  {
    group: 'Workspace',
    items: [
      { keys: ['Ctrl', 'S'], label: 'Save project locally' },
      { keys: ['Ctrl', 'Enter'], label: 'Run project' },
      { keys: ['Ctrl', 'P'], label: 'Quick file search' },
      { keys: ['Ctrl', 'Shift', 'P'], label: 'Command palette' },
      { keys: ['Ctrl', 'Shift', 'F'], label: 'Project search' },
      { keys: ['Ctrl', 'B'], label: 'Toggle sidebar' },
      { keys: ['Ctrl', 'J'], label: 'Toggle console' },
      { keys: ['Alt', 'Enter'], label: 'Fullscreen preview' },
      { keys: ['F5'], label: 'Refresh preview' },
      { keys: ['Escape'], label: 'Close dialog or menu' },
    ],
  },
  {
    group: 'Editing',
    items: [
      { keys: ['Ctrl', 'Z'], label: 'Undo' },
      { keys: ['Ctrl', 'Y'], label: 'Redo (Ctrl+Shift+Z also works)' },
      { keys: ['Ctrl', 'F'], label: 'Find' },
      { keys: ['Ctrl', 'H'], label: 'Replace' },
      { keys: ['Ctrl', 'G'], label: 'Go to line' },
      { keys: ['Ctrl', '/'], label: 'Toggle comment' },
      { keys: ['Shift', 'Alt', 'F'], label: 'Format document' },
      { keys: ['Shift', 'Alt', '↓'], label: 'Duplicate line' },
      { keys: ['Alt', '↑ / ↓'], label: 'Move line up / down' },
      { keys: ['Ctrl', 'Shift', 'T'], label: 'Reopen closed tab' },
    ],
  },
  {
    group: 'Explorer',
    items: [
      { keys: ['Alt', 'N'], label: 'New file' },
      { keys: ['Alt', 'Shift', 'N'], label: 'New folder' },
      { keys: ['F2'], label: 'Rename selected' },
      { keys: ['Delete'], label: 'Move selected to Trash' },
      { keys: ['Ctrl', 'C / X / V'], label: 'Copy, cut, paste' },
      { keys: ['Shift', 'Click'], label: 'Select a range' },
      { keys: ['Ctrl', 'Click'], label: 'Add or remove from selection' },
    ],
  },
];

function ShortcutsModal() {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const f = q.toLowerCase();
    return SHORTCUTS.map((g) => ({ ...g, items: g.items.filter((i) => !f || i.label.toLowerCase().includes(f) || i.keys.join(' ').toLowerCase().includes(f)) })).filter((g) => g.items.length);
  }, [q]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
      <div style={{ padding: 12, borderBottom: '1px solid var(--border)' }}>
        <div className="search-wrap">
          <Search size={14} />
          <input className="input search" aria-label="Search shortcuts" placeholder="Search shortcuts" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
      </div>
      <div className="settings-content" style={{ flex: 1 }}>
        <p className="muted" style={{ fontSize: 12, margin: '0 0 10px' }}>On macOS, Ctrl is Command (⌘). Browser-reserved shortcuts are not overridden.</p>
        {groups.map((g) => (
          <div key={g.group} style={{ marginBottom: 16 }}>
            <h3>{g.group}</h3>
            <div className="settings-card">
              {g.items.map((it) => (
                <div className="shortcut-row" key={it.label}>
                  <span>{it.label}</span>
                  <span className="shortcut-keys">
                    {it.keys.map((k, i) => (
                      <span key={i} className="kbd">{k}</span>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
        {groups.length === 0 && <div className="tree-empty">No shortcuts match.</div>}
      </div>
    </div>
  );
}

function HelpModal() {
  return (
    <div className="settings-content faq" style={{ flex: 1 }}>
      <h3>Help and FAQ</h3>
      <p className="lead"><a href="/guide" target="_blank" rel="noopener">Open full guide ↗</a> · <a href="mailto:sidbatala@gmail.com?subject=HTML%20Viewer%20feedback">Feedback at sidbatala@gmail.com</a></p>
      {FAQ.map((f) => (
        <details key={f.q}>
          <summary>{f.q}</summary>
          <p>{f.a}</p>
        </details>
      ))}
      <p className="muted" style={{ fontSize: 12, marginTop: 16 }}>
        Keyboard shortcuts are listed in the keyboard icon in the activity bar. Starter templates are in the Templates panel.
      </p>
    </div>
  );
}

function TemplateModal({ templateId }: { templateId: string }) {
  const tpl = TEMPLATES.find((t) => t.id === templateId) ?? TEMPLATES[0];
  const [srcdoc, setSrcdoc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const nodes = templateNodes(tpl.id);
    const entry = nodes.some((n) => n.path === 'index.html') ? 'index.html' : nodes.find((n) => n.path.endsWith('.html'))?.path ?? '';
    void buildDocument({ nodes, entry, page: entry, mode: 'standalone' })
      .then((out) => alive && setSrcdoc(out.html))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [tpl.id]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div className="modal-body" style={{ padding: '12px 16px', gap: 6 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>{tpl.name}</strong>
          {tpl.external && <span className="badge warn"><Globe size={11} /> Loads from the internet</span>}
        </div>
        <p>{tpl.description}</p>
      </div>
      {error && <div className="preview-error">{error}</div>}
      {srcdoc ? (
        <iframe title={`${tpl.name} preview`} className="template-preview" sandbox="allow-scripts" srcDoc={srcdoc} />
      ) : (
        !error && <div className="preview-overlay" style={{ flex: 1 }}>Building preview…</div>
      )}
      <div className="modal-foot">
        <span className="grow muted" style={{ fontSize: 12 }}>Creating a template opens a new project. Your current project stays saved.</span>
        <button type="button" className="btn" onClick={() => A.openModal(null)}>Close</button>
        <button type="button" className="btn btn-primary" onClick={() => { A.openModal(null); void A.createProject(tpl.name, tpl.id); }}>
          <Plus size={13} /> Create project
        </button>
      </div>
    </div>
  );
}

function NewProjectModal() {
  const [name, setName] = useState('My Website');
  const [template, setTemplate] = useState('starter');
  const [error, setError] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), []);
  const tpl = TEMPLATES.find((t) => t.id === template);
  const create = () => {
    if (!name.trim()) {
      setError('Enter a project name.');
      return;
    }
    A.openModal(null);
    void A.createProject(name.trim(), template);
  };
  return (
    <form
      className="modal-body"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <label className="field">
        <span className="field-label">Project name</span>
        <input ref={ref} className={`input${error ? ' is-invalid' : ''}`} value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setError(''); }} style={{ height: 36 }} aria-invalid={!!error} />
        {error && <span className="field-error" role="alert">{error}</span>}
      </label>
      <label className="field">
        <span className="field-label">Start from</span>
        <select className="select" value={template} onChange={(e) => setTemplate(e.target.value)} style={{ height: 36 }}>
          {TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}{t.external ? ' (internet)' : ''}
            </option>
          ))}
        </select>
        {tpl && <span className="field-hint">{tpl.description}</span>}
      </label>
      <div className="modal-foot" style={{ padding: 0, border: 0 }}>
        <button type="button" className="btn" onClick={() => A.openModal(null)}>Cancel</button>
        <button type="submit" className="btn btn-primary"><Plus size={13} /> Create project</button>
      </div>
    </form>
  );
}

const TITLES: Record<ModalState['name'], { title: string; icon: typeof X; wide?: boolean }> = {
  settings: { title: 'Settings', icon: SettingsIcon, wide: true },
  shortcuts: { title: 'Keyboard shortcuts', icon: Keyboard },
  help: { title: 'Help', icon: CircleHelp },
  template: { title: 'Template preview', icon: Eye, wide: true },
  newProject: { title: 'New project', icon: Plus },
};

export function ModalHost() {
  const modal = useStore((s) => s.modal);
  const prevFocus = useRef<HTMLElement | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (modal) {
      prevFocus.current = document.activeElement as HTMLElement;
      const t = window.setTimeout(() => boxRef.current?.querySelector<HTMLElement>('input, select, button')?.focus(), 40);
      return () => window.clearTimeout(t);
    }
    if (prevFocus.current) requestAnimationFrame(() => prevFocus.current?.focus());
    return undefined;
  }, [modal]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') A.openModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal]);

  if (!modal) return null;
  const meta = TITLES[modal.name];
  const Icon = meta.icon;
  const wide = meta.wide || modal.name === 'shortcuts';
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && A.openModal(null)}>
      <div
        ref={boxRef}
        className={`modal ${modal.name === 'settings' || modal.name === 'template' ? 'wide' : ''} ${modal.name === 'shortcuts' ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        style={wide ? undefined : undefined}
      >
        <div className="modal-head">
          <Icon size={17} style={{ color: 'var(--accent-text)' }} />
          <h2 id="modal-title">{meta.title}</h2>
          <button type="button" className="icon-btn sm" aria-label="Close dialog" title="Close (Esc)" onClick={() => A.openModal(null)}>
            <X size={15} />
          </button>
        </div>
        {modal.name === 'settings' && <SettingsModal />}
        {modal.name === 'shortcuts' && <ShortcutsModal />}
        {modal.name === 'help' && <HelpModal />}
        {modal.name === 'template' && <TemplateModal templateId={modal.templateId ?? 'starter'} />}
        {modal.name === 'newProject' && <NewProjectModal />}
      </div>
    </div>
  );
}

export { setState };
