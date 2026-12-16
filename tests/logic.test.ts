/* Logic tests for path resolution, reference rewriting, validation, tree building and transfers.
 * Run with: npm test. */
import { resolveRef, relativeRef, validateName, validateRelativePath, cleanPath, isExternalRef, fileKind } from '../src/lib/path';
import { planReferenceRewrite, applyRefUpdates } from '../src/lib/refs';
import { buildRows, planTransfer, executeTransfer, uniqueName, mapPath, mergeNodes } from '../src/lib/fsops';
import { templateNodes } from '../src/lib/templates';
import type { NodeRec } from '../src/lib/types';

let failures = 0;
function check(cond: boolean, msg: string) {
  if (cond) console.log(`ok   ${msg}`);
  else {
    failures++;
    console.log(`FAIL ${msg}`);
  }
}

const file = (path: string, text = ''): NodeRec => ({ path, type: 'file', text, size: text.length, updatedAt: 1 });
const folder = (path: string): NodeRec => ({ path, type: 'folder', size: 0, updatedAt: 1 });

// Path resolution
check(resolveRef('pages/about.html', '../css/main.css?v=2#x') === 'css/main.css', 'resolves parent references and strips query/hash');
check(resolveRef('index.html', 'https://cdn.example.com/a.css') === null, 'external URLs are not treated as local files');
check(resolveRef('index.html', '#top') === null, 'hash-only references are ignored');
check(resolveRef('pages/a.html', '/css/site.css') === 'css/site.css', 'root-relative references resolve from the project root');
check(relativeRef('pages/a.html', 'assets/img.png') === '../assets/img.png', 'relative reference from nested page');
check(relativeRef('index.html', 'css/style.css') === 'css/style.css', 'relative reference from root');
check(isExternalRef('data:image/png;base64,AA') && isExternalRef('//cdn.test/x.js') && !isExternalRef('img/a.png'), 'external reference detection');
check(cleanPath('a//b/./c/../d') === 'a/b/d', 'cleanPath normalizes segments');
check(fileKind('index.html') === 'html' && fileKind('style.CSS') === 'css' && fileKind('.gitignore') === 'config', 'file kind detection');

// Name validation
check(validateName('') !== null, 'rejects empty names');
check(validateName('bad/name') !== null && validateName('bad:name') !== null, 'rejects invalid characters');
check(validateName('..') !== null, 'rejects traversal names');
check(validateName('index.html') === null, 'accepts valid names');
check(validateRelativePath('css/theme.css') === null, 'accepts nested relative paths');
check(validateRelativePath('../escape.txt') !== null || validateRelativePath('..') !== null, 'rejects parent traversal in names');

// Reference rewriting after moving css/ to assets/css/
const base = templateNodes('portfolio');
const moved = base.map((n) => (n.path === 'css' || n.path.startsWith('css/') ? { ...n, path: 'assets/' + n.path } : n));
const plan = planReferenceRewrite(moved, [['css', 'assets/css']]);
const updatedHtml = plan.updates.find((u) => u.path === 'index.html');
check(!!updatedHtml && updatedHtml.text.includes('href="assets/css/style.css"'), 'HTML links are rewritten after moving a folder');
check(plan.updates.some((u) => u.path === 'about.html'), 'every referencing page is updated');
const applied = applyRefUpdates(moved, plan.updates);
check(applied.find((n) => n.path === 'index.html')?.text.includes('assets/css/style.css') === true, 'applied updates persist in the node list');

// Moving a file to a nested folder updates relative references in both directions
const pageNodes: NodeRec[] = [file('index.html', '<link rel="stylesheet" href="style.css"><img src="img/a.png">'), file('style.css', 'body{background:url("img/a.png")}'), file('img/a.png', ''), folder('img')];
const movedPage = pageNodes.map((n) => (n.path === 'index.html' ? { ...n, path: 'pages/index.html' } : n));
const pagePlan = planReferenceRewrite(movedPage, [['index.html', 'pages/index.html']]);
const pageUpdate = pagePlan.updates.find((u) => u.path === 'pages/index.html');
check(!!pageUpdate && pageUpdate.text.includes('href="../style.css"') && pageUpdate.text.includes('src="../img/a.png"'), 'moving a page into a folder rewrites its relative references');

// Tree rows: folders first, filtering keeps ancestors
const rows = buildRows(base, { collapsed: {}, sort: 'name', query: '', group: 'all' });
check(rows.length > 0 && rows[0].type === 'folder', 'explorer lists folders first');
const filtered = buildRows(base, { collapsed: {}, sort: 'name', query: 'style', group: 'all' });
check(filtered.some((r) => r.path === 'css') && filtered.some((r) => r.path === 'css/style.css') && !filtered.some((r) => r.path === 'about.html'), 'filter shows matching files with their folders');
const collapsedRows = buildRows(base, { collapsed: { css: true }, sort: 'name', query: '', group: 'all' });
check(!collapsedRows.some((r) => r.path === 'css/style.css'), 'collapsed folders hide children');

// Transfers: prevent folder into itself, resolve conflicts
const tree = [folder('a'), folder('a/b'), file('a/b/x.html', 'x'), file('index.html', 'i')];
const bad = planTransfer(tree, ['a'], 'a/b', 'move');
check(!!bad.error, 'moving a folder into itself is rejected');
const conflict = planTransfer(tree, ['index.html'], 'a', 'copy');
check(conflict.items.length === 1 && !conflict.items[0].conflict, 'copy into a folder without the name creates no conflict');
const sameName = planTransfer([...tree, file('a/index.html', 'j')], ['index.html'], 'a', 'move');
check(sameName.items[0]?.conflict === true, 'name conflicts are detected');
const kept = executeTransfer([...tree, file('a/index.html', 'j')], sameName.items, 'move', 'keep', 'a');
check(kept.nodes.some((n) => n.path === 'a/index (2).html') && kept.nodes.some((n) => n.path === 'a/index.html'), 'keep-both renames the incoming file');
check(uniqueName(tree, '', 'index.html', false, 'copy') === 'index copy.html', 'duplicate naming uses the copy suffix');
check(mapPath('css/site/main.css', [['css', 'assets/css']]) === 'assets/css/site/main.css', 'path mapping preserves nested paths');
check(mergeNodes([file('a.txt', 'old')], [file('a.txt', 'new')]).find((n) => n.path === 'a.txt')?.text === 'new', 'merge replaces existing nodes');

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exitCode = 1;
} else console.log('\nAll logic checks passed');
