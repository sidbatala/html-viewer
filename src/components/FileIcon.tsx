import {
  Braces,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileJson,
  FileText,
  FileVideo,
  Folder,
  FolderOpen,
  Paintbrush,
  Cog,
  Shapes,
  Type,
} from 'lucide-react';
import type { FileKind } from '../lib/path';

const ICONS: Record<FileKind, typeof File> = {
  folder: Folder,
  html: FileCode,
  css: Paintbrush,
  js: Braces,
  json: FileJson,
  svg: Shapes,
  image: FileImage,
  font: Type,
  audio: FileAudio,
  video: FileVideo,
  markdown: FileText,
  config: Cog,
  text: FileText,
  binary: FileArchive,
};

export function FileIcon({ kind, open = false, size = 15 }: { kind: FileKind; open?: boolean; size?: number }) {
  const Icon = kind === 'folder' && open ? FolderOpen : ICONS[kind] ?? File;
  return (
    <span className={`kind-${kind}`} style={{ display: 'inline-flex', flex: 'none' }} aria-hidden="true">
      <Icon size={size} strokeWidth={1.9} />
    </span>
  );
}
