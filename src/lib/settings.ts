import type { LayoutId, PanelId } from './types';

export type ThemeMode = 'light' | 'dark' | 'auto' | 'system';

export interface Settings {
  theme: ThemeMode;
  uiFontSize: number;
  reducedMotion: boolean;
  compact: boolean;
  showStatusBar: boolean;
  editorFontSize: number;
  lineHeight: number;
  tabSize: number;
  indentWithTabs: boolean;
  wordWrap: boolean;
  lineNumbers: boolean;
  autoCloseTags: boolean;
  autoCloseBrackets: boolean;
  codeSuggestions: boolean;
  formatOnSave: boolean;
  indentGuides: boolean;
  autoRun: boolean;
  autoRunDelay: number;
  preserveScroll: boolean;
  clearConsoleOnRun: boolean;
  autoSave: boolean;
  autoSaveDelay: number;
  defaultProjectName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'auto',
  uiFontSize: 13,
  reducedMotion: false,
  compact: false,
  showStatusBar: true,
  editorFontSize: 14,
  lineHeight: 1.6,
  tabSize: 2,
  indentWithTabs: false,
  wordWrap: true,
  lineNumbers: true,
  autoCloseTags: true,
  autoCloseBrackets: true,
  codeSuggestions: true,
  formatOnSave: false,
  indentGuides: true,
  autoRun: true,
  autoRunDelay: 350,
  preserveScroll: true,
  clearConsoleOnRun: false,
  autoSave: true,
  autoSaveDelay: 800,
  defaultProjectName: 'My Website',
};

const SETTINGS_KEY = 'hv:settings';
const PREFS_KEY = 'hv:prefs';
export const ACTIVE_PROJECT_KEY = 'hv:active-project';

export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings still apply for this session */
  }
}

/** Layout and viewport preferences (kept separate from project data). */
export interface Prefs {
  sidebarOpen: boolean;
  panel: PanelId;
  layout: LayoutId;
  consoleOpen: boolean;
  consoleHeight: number;
  splitRatio: number;
  sidebarWidth: number;
  device: string;
  rotated: boolean;
  zoom: number;
  fit: boolean;
  frame: boolean;
  customW: number;
  customH: number;
  customDevices: { name: string; w: number; h: number }[];
  previewBg: string;
}

export const DEFAULT_PREFS: Prefs = {
  sidebarOpen: true,
  panel: 'explorer',
  layout: 'split',
  consoleOpen: false,
  consoleHeight: 200,
  splitRatio: 0.5,
  sidebarWidth: 240,
  device: 'fit',
  rotated: false,
  zoom: 100,
  fit: true,
  frame: false,
  customW: 1024,
  customH: 768,
  customDevices: [],
  previewBg: '#ffffff',
};

export function loadPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

/** Resolves the theme. "auto" uses local time (6 AM to 6 PM is light), "system" follows the OS. */
export function resolveTheme(mode: ThemeMode, now: Date = new Date()): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (mode === 'system') {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  const h = now.getHours();
  return h >= 6 && h < 18 ? 'light' : 'dark';
}
