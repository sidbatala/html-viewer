import { useSyncExternalStore } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { ConsoleMsg, ConsoleTab, Issue, NodeRec, Project, ProjectMeta, ResourceInfo, SortKey } from './lib/types';
import type { BuildOutput } from './lib/preview';
import { DEFAULT_PREFS, DEFAULT_SETTINGS, loadPrefs, loadSettings, type Prefs, type Settings } from './lib/settings';
import { resolveTheme } from './lib/settings';

/** Lightweight external store (useSyncExternalStore) shared by all components. */

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'failed' | 'quota';

export interface MenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  checked?: boolean;
  run?: () => void;
}

export interface MenuState {
  x: number;
  y: number;
  label: string;
  items: MenuItem[];
}

export interface DialogAction {
  id: string;
  label: string;
  tone?: 'primary' | 'danger' | 'default';
}

export interface DialogConfig {
  title: string;
  description?: string;
  input?: { label: string; value: string; placeholder?: string };
  actions: DialogAction[];
  validate?: (value: string) => string | null;
  onAction: (id: string, value: string) => void;
}

export interface Toast {
  id: number;
  tone: 'success' | 'info' | 'error' | 'warning';
  text: string;
  action?: { label: string; run: () => void };
}

export type ToastTone = Toast['tone'];

export interface CursorState {
  line: number;
  col: number;
  sel: number;
}

export interface ModalState {
  name: 'settings' | 'shortcuts' | 'help' | 'template' | 'newProject';
  templateId?: string;
}

export interface ExplorerState {
  selected: string[];
  anchor: string | null;
  collapsed: Record<string, true>;
  clipboard: { mode: 'copy' | 'cut'; paths: string[] } | null;
  sort: SortKey;
  query: string;
  group: string;
}

export interface PreviewState {
  build: BuildOutput | null;
  page: string;
  history: string[];
  index: number;
  key: number;
  loading: boolean;
  error: string | null;
}

export interface ConsoleState {
  messages: ConsoleMsg[];
  errors: number;
  warnings: number;
  tab: ConsoleTab;
  filter: 'all' | 'error' | 'warn' | 'info';
  query: string;
}

export interface State {
  ready: boolean;
  resolvedTheme: 'light' | 'dark';
  settings: Settings;
  prefs: Prefs;
  projects: ProjectMeta[];
  project: Project | null;
  saveStatus: SaveStatus;
  saveError: string;
  storage: { usage: number; quota: number } | null;
  explorer: ExplorerState;
  preview: PreviewState;
  console: ConsoleState;
  issues: Issue[];
  resources: ResourceInfo[];
  palette: 'commands' | 'files' | null;
  modal: ModalState | null;
  dialog: DialogConfig | null;
  menu: MenuState | null;
  toasts: Toast[];
  undo: { label: string; nodes: NodeRec[]; entry: string } | null;
  reveal: { path: string; line: number; token: number } | null;
  recentCommands: string[];
  cursor: CursorState;
  mobileView: 'files' | 'editor' | 'preview' | 'console';
}

function initialState(): State {
  const settings = loadSettings();
  return {
    ready: false,
    resolvedTheme: resolveTheme(settings.theme),
    settings,
    prefs: loadPrefs(),
    projects: [],
    project: null,
    saveStatus: 'saved',
    saveError: '',
    storage: null,
    explorer: { selected: [], anchor: null, collapsed: {}, clipboard: null, sort: 'name', query: '', group: 'all' },
    preview: { build: null, page: '', history: [], index: -1, key: 0, loading: false, error: null },
    console: { messages: [], errors: 0, warnings: 0, tab: 'console', filter: 'all', query: '' },
    issues: [],
    resources: [],
    palette: null,
    modal: null,
    dialog: null,
    menu: null,
    toasts: [],
    undo: null,
    reveal: null,
    recentCommands: [],
    cursor: { line: 1, col: 1, sel: 0 },
    mobileView: 'editor',
  };
}

/** Stable empty list for selectors (avoids new references on every store read). */
export const NONE: never[] = [];

let state: State = initialState();
const serverState: State = { ...state, prefs: DEFAULT_PREFS, settings: DEFAULT_SETTINGS, resolvedTheme: "light" };
const listeners = new Set<() => void>();

export const getState = (): State => state;

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribes to a slice of state. Selectors must return primitives or stable references. */
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(serverState),
  );
}
