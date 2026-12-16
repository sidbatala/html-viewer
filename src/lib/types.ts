export type NodeType = 'file' | 'folder';

/** A single file or folder in a project. Text files keep `text`; binary files keep `blob`. */
export interface NodeRec {
  path: string;
  type: NodeType;
  text?: string;
  blob?: Blob;
  size: number;
  updatedAt: number;
}

export interface TrashItem {
  id: string;
  originalPath: string;
  isFolder: boolean;
  deletedAt: number;
  nodes: NodeRec[];
}

export interface Workspace {
  openTabs: string[];
  pinnedTabs: string[];
  closedTabs: string[];
  activeFile: string | null;
  previewPage: string;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  entry: string;
  nodes: NodeRec[];
  trash: TrashItem[];
  workspace: Workspace;
}

export interface ProjectMeta {
  id: string;
  name: string;
  updatedAt: number;
  fileCount: number;
  size: number;
  entry: string;
}

export type PanelId = 'explorer' | 'search' | 'assets' | 'templates' | 'projects' | 'libraries';
export type LayoutId = 'split' | 'reverse' | 'horizontal' | 'editor' | 'preview' | 'multi' | 'zen';
export type ConsoleTab = 'console' | 'problems' | 'resources' | 'output';
export type SortKey = 'name' | 'type' | 'modified';

export interface ConsoleMsg {
  id: number;
  time: number;
  level: 'log' | 'info' | 'warn' | 'error' | 'debug' | 'table' | 'system';
  text: string;
}

export interface Issue {
  level: 'error' | 'warning' | 'info';
  file: string;
  message: string;
}

export interface ResourceInfo {
  path: string;
  ref: string;
  from: string;
  status: 'ok' | 'missing' | 'external';
}
