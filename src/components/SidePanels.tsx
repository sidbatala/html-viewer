import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Blocks, Copy, Download, EllipsisVertical, ExternalLink, Globe, FileImage, Grid2x2, List, Pencil, Play, Plus, Replace, Search, Trash2, Upload, Eye, Clock, Check, TriangleAlert, Package, FolderOpen } from 'lucide-react';
import { useStore, getState, type MenuItem } from '../store';
import * as A from '../actions';
import { TEMPLATES, LIBRARIES } from '../lib/templates';
import { basename, dirname, extname, fileKind, formatBytes, isEditableKind, relativeRef, resolveRef } from '../lib/path';
import { findNode, groupOf } from '../lib/fsops';
import { nodeBlob } from '../lib/archive';
import { FileIcon } from './FileIcon';
import type { NodeRec } from '../lib/types';

/* ------------------------------------------------------------------ */
/* Project search                                                      */
/* ------------------------------------------------------------------ */

interface Hit {
  path: string;
  line: number;
  text: string;
  start: number;
  length: number;
}

function highlight(text: string, start: number, length: number): ReactNode {
  if (length <= 0) return text;
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, start + length)}</mark>
      {text.slice(start + length)}
    </>
  );
}

export function SearchPanel() {
  const nodes = useStore((s) => s.project?.nodes);
  const [query, setQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [limit, setLimit] = useState(200);

  const hits = useMemo(() => {
    const out: Hit[] = [];
    const q = query;
    if (!q || !nodes) return out;
    const needle = matchCase ? q : q.toLowerCase();
    for (const n of nodes) {
      if (n.type !== 'file' || n.text === undefined) continue;
      const lines = n.text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const hay = matchCase ? lines[i] : lines[i].toLowerCase();
        let from = 0;
        let idx = hay.indexOf(needle, from);
        while (idx >= 0 && out.length < 2000) {
          out.push({ path: n.path, line: i + 1, text: lines[i].slice(0, 300), start: idx, length: q.length });
          from = idx + Math.max(1, q.length);
          idx = hay.indexOf(needle, from);
        }
        if (out.length >= 2000) return out;
      }
    }
    return out;
  }, [nodes, query, matchCase]);

  const grouped = useMemo(() => {
    const map = new Map<string, Hit[]>();
    for (const h of hits) {
      const list = map.get(h.path);
      if (list) list.push(h);
      else map.set(h.path, [h]);
    }
    return [...map.entries()];
  }, [hits]);

  const shown = hits.slice(0, limit);

  return (
    <div className="stack" style={{ height: '100%', gap: 0 }}>
      <div className="sidebar-filter" style={{ flexDirection: 'column' }}>
        <div className="search-wrap">
          <Search size={14} />
          <input
            className="input search"
            aria-label="Search text in project files"
            placeholder="Search in files"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(200);
            }}
            style={{ height: 30 }}
          />
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <label className="toggle-chip" aria-checked={matchCase} role="switch" tabIndex={0} onClick={() => setMatchCase((v) => !v)} onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setMatchCase((v) => !v)}>
            <span className="switch-track" aria-hidden="true" />
            Match case
          </label>
          <span className="muted" style={{ fontSize: 12 }} aria-live="polite">
            {query ? `${hits.length}${hits.length >= 2000 ? '+' : ''} results in ${grouped.length} files` : 'Type to search'}
          </span>
        </div>
      </div>
      <div className="sidebar-body" style={{ padding: 0 }}>
        {shown.map((h, i) => (
          <button
            key={`${h.path}-${h.line}-${i}`}
            type="button"
            className="search-result"
            onClick={() => A.revealLine(h.path, h.line)}
            title={`${h.path}:${h.line}`}
          >
            <div className="row" style={{ fontSize: 12, color: 'var(--text-2)' }}>
              <FileIcon kind={fileKind(h.path)} size={13} />
              <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {h.path}
              </span>
              <span>:{h.line}</span>
            </div>
            <code>{highlight(h.text, h.start, h.length)}</code>
          </button>
        ))}
        {hits.length > limit && (
          <div style={{ padding: 12 }}>
            <button type="button" className="btn btn-sm btn-block" onClick={() => setLimit((l) => l + 200)}>
              Show more results
            </button>
          </div>
        )}
        {query && hits.length === 0 && <div className="tree-empty">No matches found.</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Asset library                                                       */
/* ------------------------------------------------------------------ */

const ASSET_KINDS = ['image', 'svg', 'font', 'audio', 'video', 'binary', 'json', 'text'] as const;

function AssetThumb({ node }: { node: NodeRec }) {
  const kind = fileKind(node.path);
  const url = useMemo(() => {
    if (kind !== 'image' && kind !== 'svg') return null;
    return URL.createObjectURL(nodeBlob(node));
  }, [node, kind]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  if (url) return <img src={url} alt="" loading="lazy" />;
  return <FileIcon kind={kind} size={28} />;
}

export function AssetsPanel() {
  const nodes = useStore((s) => s.project?.nodes);
  const activeFile = useStore((s) => s.project?.workspace.activeFile ?? null);
  const entry = useStore((s) => s.project?.entry ?? '');
  const resources = useStore((s) => s.resources);
  const storage = useStore((s) => s.storage);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [sort, setSort] = useState<'name' | 'size' | 'date'>('name');
  const uploadRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef('');

  const assets = useMemo(() => (nodes ?? []).filter((n) => n.type === 'file' && ASSET_KINDS.includes(fileKind(n.path) as never)), [nodes]);

  const allText = useMemo(() => (nodes ?? []).filter((n) => n.type === 'file' && n.text !== undefined).map((n) => n.text).join('\n'), [nodes]);

  const nameCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of assets) m.set(basename(a.path), (m.get(basename(a.path)) ?? 0) + 1);
    return m;
  }, [assets]);

  const shown = useMemo(() => {
    let list = assets;
    if (query) list = list.filter((a) => a.path.toLowerCase().includes(query.toLowerCase()));
    if (type !== 'all') list = list.filter((a) => (type === 'data' ? ['json', 'text'].includes(fileKind(a.path)) : groupOf(a.path) === type || fileKind(a.path) === type));
    const sorted = [...list];
    if (sort === 'name') sorted.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
    if (sort === 'size') sorted.sort((a, b) => b.size - a.size);
    if (sort === 'date') sorted.sort((a, b) => b.updatedAt - a.updatedAt);
    return sorted;
  }, [assets, query, type, sort]);

  const missing = resources.filter((r) => r.status === 'missing');
  const used = (path: string) => allText.includes(basename(path)) || allText.includes(path);
  const totalSize = assets.reduce((a, n) => a + n.size, 0);
  const pct = storage?.quota ? Math.min(100, (totalSize / storage.quota) * 100) : 0;
  const folderForUploads = 'assets';

  const itemsFor = (node: NodeRec): MenuItem[] => {
    const base = activeFile && fileKind(activeFile) === 'css' ? activeFile : activeFile ?? entry;
    const rel = base ? relativeRef(base, node.path) : node.path;
    const kind = fileKind(node.path);
    return [
      { id: 'open', label: 'Open in new tab', icon: ExternalLink, run: () => openAsset(node) },
      { id: 'cp', label: 'Copy relative path', icon: Copy, run: () => void A.copyText(node.path, 'Asset path copied') },
      { id: 'tag', label: 'Copy HTML image tag', icon: Copy, disabled: kind !== 'image' && kind !== 'svg', run: () => void A.copyText(`<img src="${rel}" alt="${basename(node.path).replace(/\.[^.]+$/, '')}">`, 'Image tag copied') },
      { id: 'css', label: 'Copy CSS background rule', icon: Copy, disabled: kind !== 'image' && kind !== 'svg', run: () => void A.copyText(`background-image: url("${rel}");`, 'CSS rule copied') },
      { id: 'font', label: 'Copy @font-face rule', icon: Copy, disabled: kind !== 'font', run: () => void A.copyText(`@font-face {\n  font-family: "${basename(node.path).replace(/\.[^.]+$/, '')}";\n  src: url("${rel}");\n}`, '@font-face copied') },
      { id: 'sep', label: '', separator: true },
      { id: 'ren', label: 'Rename', icon: Pencil, run: () => A.promptRename(node.path) },
      { id: 'rep', label: 'Replace file…', icon: Replace, run: () => { replaceTarget.current = node.path; replaceRef.current?.click(); } },
      { id: 'dl', label: 'Download original', icon: Download, run: () => void A.downloadPaths([node.path]) },
      { id: 'del', label: 'Delete', icon: Trash2, danger: true, run: () => A.promptDelete([node.path]) },
    ];
  };

  const openAsset = (node: NodeRec) => {
    const url = URL.createObjectURL(nodeBlob(node));
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="stack" style={{ height: '100%', gap: 0 }}>
      <div className="sidebar-tools">
        <button type="button" className="btn btn-sm btn-primary" onClick={() => uploadRef.current?.click()} title="Upload assets to the assets folder">
          <Upload size={13} /> Upload
        </button>
        <span className="grow" />
        <div className="seg" role="group" aria-label="View mode">
          <button type="button" className="icon-btn" aria-pressed={view === 'grid'} aria-label="Grid view" title="Grid view" onClick={() => setView('grid')}>
            <Grid2x2 size={14} />
          </button>
          <button type="button" className="icon-btn" aria-pressed={view === 'list'} aria-label="List view" title="List view" onClick={() => setView('list')}>
            <List size={14} />
          </button>
        </div>
      </div>
      <div className="sidebar-filter" style={{ flexWrap: 'wrap' }}>
        <div className="search-wrap" style={{ flexBasis: '100%' }}>
          <Search size={14} />
          <input className="input search" style={{ height: 28 }} aria-label="Search assets" placeholder="Search assets" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="select compact grow" aria-label="Filter assets by type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All types</option>
          <option value="image">Images</option>
          <option value="svg">SVG</option>
          <option value="font">Fonts</option>
          <option value="audio">Audio</option>
          <option value="video">Video</option>
          <option value="data">Data (JSON/text)</option>
          <option value="binary">Documents &amp; other</option>
        </select>
        <select className="select compact grow" aria-label="Sort assets" value={sort} onChange={(e) => setSort(e.target.value as 'name' | 'size' | 'date')}>
          <option value="name">Sort: name</option>
          <option value="size">Sort: size</option>
          <option value="date">Sort: date</option>
        </select>
      </div>
      <div
        className="sidebar-body"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault();
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault();
            void A.uploadFiles(Array.from(e.dataTransfer.files), folderForUploads);
          }
        }}
      >
        {missing.length > 0 && (
          <div className="sidebar-section" style={{ paddingBottom: 4 }}>
            <h3 className="row"><TriangleAlert size={13} color="var(--warning)" /> Missing files ({missing.length})</h3>
            {missing.slice(0, 20).map((m, i) => (
              <button type="button" key={i} className="search-result" onClick={() => A.openFile(m.from)} title={`Referenced by ${m.from}`}>
                <code>{m.ref}</code>
                <span style={{ fontSize: 11, color: 'var(--text-2)' }}>from {m.from}</span>
              </button>
            ))}
          </div>
        )}
        {assets.length === 0 && (
          <div className="empty-state" style={{ padding: 24 }}>
            <div className="empty-icon"><FileImage size={24} /></div>
            <h2>No assets yet</h2>
            <p>Upload images, fonts, audio, video or data files. Drag files here to add them to assets/.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => uploadRef.current?.click()}>
              <Upload size={13} /> Upload assets
            </button>
          </div>
        )}
        {shown.length > 0 && view === 'grid' && (
          <div className="asset-grid">
            {shown.map((node) => {
              const dup = (nameCounts.get(basename(node.path)) ?? 0) > 1;
              const unused = !used(node.path);
              return (
                <div className="asset-card" key={node.path} title={node.path}>
                  <div className="asset-thumb">
                    <AssetThumb node={node} />
                  </div>
                  <div className="asset-meta">
                    <div className="list-title" style={{ fontSize: 12 }}>{basename(node.path)}</div>
                    <div className="list-sub">{formatBytes(node.size)} · {node.blob?.type || extname(node.path).toUpperCase()}</div>
                    <div className="row row-wrap" style={{ gap: 4, marginTop: 4 }}>
                      {unused && <span className="badge">Unused?</span>}
                      {dup && <span className="badge warn">Duplicate name</span>}
                    </div>
                  </div>
                  <button type="button" className="icon-btn xs asset-more" aria-label={`Actions for ${basename(node.path)}`} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); A.openMenu(r.right - 200, r.bottom + 4, basename(node.path), itemsFor(node)); }}>
                    <EllipsisVertical size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {shown.length > 0 && view === 'list' && (
          <div>
            {shown.map((node) => (
              <div className="list-item" key={node.path}>
                <FileIcon kind={fileKind(node.path)} />
                <div className="grow">
                  <div className="list-title">{basename(node.path)}</div>
                  <div className="list-sub">{dirname(node.path) || '/'} · {formatBytes(node.size)} · {!used(node.path) ? 'possibly unused' : 'referenced'}</div>
                </div>
                <button type="button" className="icon-btn xs" aria-label={`Actions for ${basename(node.path)}`} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); A.openMenu(r.right - 200, r.bottom + 4, basename(node.path), itemsFor(node)); }}>
                  <EllipsisVertical size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={{ borderTop: '1px solid var(--border)', padding: '8px 12px' }}>
        <div className="row" style={{ justifyContent: 'space-between', fontSize: 12, color: 'var(--text-2)' }}>
          <span>{assets.length} assets · {formatBytes(totalSize)}</span>
          {storage && <span>{formatBytes(storage.usage)} of {formatBytes(storage.quota)} browser storage</span>}
        </div>
        {storage && <div className="progress" style={{ marginTop: 6 }} aria-label="Assets share of browser storage"><span style={{ width: `${pct}%` }} /></div>}
      </div>
      <input
        ref={uploadRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) void A.uploadFiles(files, folderForUploads);
        }}
      />
      <input
        ref={replaceRef}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f && replaceTarget.current) A.replaceAsset(replaceTarget.current, f);
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

export function TemplatesPanel() {
  return (
    <div className="sidebar-body" style={{ padding: 10 }}>
      <div className="stack">
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          Templates create a new project and never overwrite your existing work.
        </p>
        {TEMPLATES.map((t) => (
          <div className="template-card" key={t.id}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 13 }}>{t.name}</strong>
              {t.external && (
                <span className="badge warn" title="This template loads resources from the internet">
                  <Globe size={11} /> Internet
                </span>
              )}
            </div>
            <p>{t.description}</p>
            <div className="row row-wrap">
              <button type="button" className="btn btn-sm" onClick={() => A.openModal({ name: 'template', templateId: t.id })}>
                <Eye size={13} /> Preview
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void A.createProject(t.name, t.id)}>
                <Plus size={13} /> Create project
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

function relTime(t: number) {
  const diff = Date.now() - t;
  const min = Math.round(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

export function ProjectsPanel() {
  const projects = useStore((s) => s.projects);
  const currentId = useStore((s) => s.project?.id ?? '');
  const storage = useStore((s) => s.storage);
  const saveStatus = useStore((s) => s.saveStatus);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'recent' | 'name' | 'size'>('recent');
  const importRef = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    let l = projects.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
    if (sort === 'recent') l = [...l].sort((a, b) => b.updatedAt - a.updatedAt);
    if (sort === 'name') l = [...l].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'size') l = [...l].sort((a, b) => b.size - a.size);
    return l;
  }, [projects, query, sort]);

  const renameFlow = (id: string, name: string) => {
    const doRename = () => {
      A.openDialog({
        title: 'Rename project',
        input: { label: 'Project name', value: name },
        actions: [
          { id: 'save', label: 'Rename', tone: 'primary' },
          { id: 'cancel', label: 'Cancel' },
        ],
        validate: (v) => (v.trim() ? null : 'Project name cannot be empty.'),
        onAction: (_id, v) => A.renameProject(v),
      });
    };
    if (id === currentId) doRename();
    else void A.switchProject(id).then(doRename);
  };

  const menuFor = (id: string, name: string): MenuItem[] => [
    { id: 'open', label: 'Open project', icon: FolderOpen, disabled: id === currentId, run: () => void A.switchProject(id) },
    { id: 'rename', label: 'Rename', icon: Pencil, run: () => renameFlow(id, name) },
    { id: 'dup', label: 'Duplicate', icon: Copy, run: () => void A.duplicateProject(id) },
    { id: 'zip', label: 'Export ZIP backup', icon: Download, run: () => void A.exportProjectZip(id) },
    { id: 'del', label: 'Delete', icon: Trash2, danger: true, run: () => A.deleteProject(id) },
  ];

  return (
    <div className="stack" style={{ height: '100%', gap: 0 }}>
      <div className="sidebar-tools">
        <button type="button" className="btn btn-sm btn-primary" onClick={() => A.openModal({ name: 'newProject' })}>
          <Plus size={13} /> New project
        </button>
        <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()} title="Restore a project from a ZIP backup">
          <Upload size={13} /> Import ZIP
        </button>
      </div>
      <div className="sidebar-filter">
        <div className="search-wrap">
          <Search size={14} />
          <input className="input search" style={{ height: 28 }} aria-label="Search projects" placeholder="Search projects" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="select compact" aria-label="Sort projects" value={sort} onChange={(e) => setSort(e.target.value as 'recent' | 'name' | 'size')} style={{ width: 118 }}>
          <option value="recent">Recent</option>
          <option value="name">Name</option>
          <option value="size">Size</option>
        </select>
      </div>
      <div className="sidebar-body" style={{ padding: 0 }}>
        {list.length === 0 && <div className="tree-empty">No projects match your search.</div>}
        {list.map((p) => (
          <div className="list-item" key={p.id} style={{ alignItems: 'flex-start' }}>
            <Package size={16} style={{ marginTop: 2, color: 'var(--text-2)', flex: 'none' }} />
            <div className="grow">
              <div className="row">
                <span className="list-title grow">{p.name}</span>
                {p.id === currentId && <span className="badge accent"><Check size={11} /> Open</span>}
              </div>
              <div className="list-sub">
                {p.fileCount} files · {formatBytes(p.size)} · <Clock size={10} style={{ verticalAlign: '-1px' }} /> {relTime(p.updatedAt)}
              </div>
              <div className="row" style={{ marginTop: 6 }}>
                {p.id !== currentId && (
                  <button type="button" className="btn btn-sm" onClick={() => void A.switchProject(p.id)}>
                    <Play size={11} /> Open
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn xs"
                  aria-label={`More actions for ${p.name}`}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    A.openMenu(r.right - 200, r.bottom + 4, p.name, menuFor(p.id, p.name));
                  }}
                >
                  <EllipsisVertical size={14} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ borderTop: '1px solid var(--border)', padding: '8px 12px', fontSize: 12, color: 'var(--text-2)' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span>{projects.length} project{projects.length === 1 ? '' : 's'} stored in this browser</span>
          <span style={{ color: saveStatus === 'saved' ? 'var(--success)' : 'var(--text-2)' }}>{saveStatus === 'saved' ? 'All saved' : 'Saving…'}</span>
        </div>
        {storage && <div className="progress" style={{ marginTop: 6 }}><span style={{ width: `${Math.min(100, (storage.usage / storage.quota) * 100)}%` }} /></div>}
        {storage && <div style={{ marginTop: 4 }}>{formatBytes(storage.usage)} of {formatBytes(storage.quota)} used. Clearing browser data removes all projects.</div>}
      </div>
      <input
        ref={importRef}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void A.importZipAsProject(f);
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Libraries                                                           */
/* ------------------------------------------------------------------ */

export function LibrariesPanel() {
  const nodes = useStore((s) => s.project?.nodes);
  const entry = useStore((s) => s.project?.entry ?? '');
  const enabled = (id: string) => {
    const n = nodes && entry ? findNode(nodes, entry) : undefined;
    return !!n?.text?.includes(`data-hv-lib="${id}"`);
  };
  void resolveRef;
  return (
    <div className="sidebar-body" style={{ padding: 10 }}>
      <div className="stack">
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          Libraries are added to the homepage <code>{entry || '(no homepage)'}</code>. They load from third-party CDNs, so an internet connection is required and those services receive normal request data.
        </p>
        {!entry && <div className="preview-error" style={{ padding: 0 }}>Create an HTML homepage first.</div>}
        {LIBRARIES.map((lib) => (
          <div className="template-card" key={lib.id}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="stack" style={{ gap: 2 }}>
                <strong style={{ fontSize: 13 }}>{lib.name}</strong>
                <span className="muted" style={{ fontSize: 12 }}>{lib.note}</span>
              </div>
              <label className="row" style={{ gap: 6, fontSize: 12 }}>
                <input
                  type="checkbox"
                  className="switch"
                  checked={enabled(lib.id)}
                  disabled={!entry}
                  aria-label={`Include ${lib.name}`}
                  onChange={() => A.toggleLibrary(lib.id)}
                />
              </label>
            </div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="badge"><Globe size={11} /> Requires internet</span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => void A.copyText(lib.tags.join('\n'), 'Dependency tags copied')}
              >
                <Copy size={12} /> Copy tags
              </button>
            </div>
          </div>
        ))}
        <p className="muted" style={{ fontSize: 11.5 }}>
          <Blocks size={11} /> Added tags are marked with data-hv-lib and can be removed here at any time.
        </p>
      </div>
    </div>
  );
}

export { isEditableKind, getState, setState_unused };
const setState_unused = null;
