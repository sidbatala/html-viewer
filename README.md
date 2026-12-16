# HTML Viewer

A Next.js App Router project for https://htmlviwer.pw. The editor runs in the browser. The homepage, guide and crawler files are generated at build time.

## Run locally

Use Node.js 22 or 24 and npm. From the directory containing package.json, run these commands.

```bash
npm ci
npm run dev
```

Open http://localhost:3000. Stop the development server before testing production.

```bash
npm test
npm run build
npm start
```

## Publish

1. Deploy this folder as a Next.js project. On Vercel, use the Next.js preset and the included build script. Leave the output directory at its default.
2. Connect htmlviwer.pw and configure DNS according to your host. Redirect any alternate hostnames to the canonical HTTPS origin. To change the origin later, set SITE_URL to the full HTTPS origin and rebuild.
3. Check /robots.txt, /sitemap.xml, /llms.txt and /guide on the public domain. The sitemap includes the two public pages. Local projects have no public URLs.
4. Verify the domain in Google Search Console and submit https://htmlviwer.pw/sitemap.xml. Inspect the home and guide URLs after deployment and monitor indexing and performance. Placement depends on the search engine.

## Using the editor

- Open Settings in the header or the bottom navigation on phones.
- Use More options to send feedback through the device email app to sidbatala@gmail.com. The app does not send messages automatically.
- On narrow screens use More options for ZIP import and download.
- Back up projects before changing origins, switching browsers or clearing site data. IndexedDB storage is specific to the browser profile and origin.
- Only preview code you trust. External scripts and other resources can make network requests. Previously loaded editor assets may work offline. Features loaded on demand may need a connection on first use.

## Source layout

```text
src/
  app/                     Next.js routes, metadata, guide and crawler files
  App.tsx                  layout shell, global shortcuts, mobile navigation
  store.ts                 small external store (useSyncExternalStore)
  actions.ts               all application operations (files, projects, preview, export)
  index.css                design system (light/dark variables, layout, components)
  lib/
    path.ts                project-relative path rules and validation
    fsops.ts               pure file-tree operations (create, move, copy, conflicts, rows)
    refs.ts                reference rewriting after rename/move (HTML, CSS, JS imports)
    preview.ts             preview engine: builds one sandboxed srcdoc with inlined resources
    archive.ts             ZIP import (traversal and size protections) and export
    format.ts              Prettier formatting and minification
    db.ts                  IndexedDB persistence
    settings.ts            settings, layout preferences, theme resolution
    templates.ts           starter templates and external library presets
    devices.ts             responsive device presets
  components/              header, explorer, editor, preview, console, overlays, modals
tests/logic.test.ts        logic test suite
```

## Architecture notes

- **Virtual file system.** A project is a flat list of nodes (`file` with text or Blob content, or `folder`). Text files are edited as strings; binaries are stored as Blobs and are never converted or compressed.
- **Preview engine.** The entry HTML is parsed with `DOMParser`. Local stylesheets become `<style>` blocks (with `@import` and `url()` resolved recursively), local classic scripts become inline scripts in their original order, and images, media, fonts and icons become `data:` URLs. Local page links are routed through the host with `postMessage` so the preview never navigates the application. The document runs in `<iframe sandbox="allow-scripts allow-modals allow-popups allow-popups-to-escape-sandbox">` without `allow-same-origin`, so it cannot read HTML Viewer data.
- **Message security.** The host accepts preview messages only from known preview frames and only with the current build token.
- **Persistence.** Projects (files, assets, tabs, active file, preview page, trash) are saved to IndexedDB after a debounced delay. Layout and settings live in `localStorage`.
- **Reference updates.** Renames and moves compute new relative references for HTML attributes, CSS `url()`/`@import`, and relative JavaScript import specifiers. The user confirms before references are rewritten, and the whole operation can be undone.
- **Editor.** CodeMirror 6 with HTML/CSS/JavaScript/JSON/Markdown language support, autocomplete, bracket matching, folding, search and replace, multiple cursors. Per-file editor state (undo history, selection, scroll) is kept while switching tabs.

## Known limitations

- **Local ES modules.** `import … from './x.js'` between local files in `type="module"` scripts is not bundled. The preview reports a warning. Classic scripts with inlined ordering work fully.
- **Hot CSS updates.** Any change rebuilds the preview document, so the page reloads (scroll position is restored when enabled). CSS-only in-place injection is not implemented.
- **Dynamic paths.** Paths built at runtime (for example `fetch("data/" + name)`) cannot be safely rewritten; they are not updated automatically.
- **Service worker.** Caches the application shell only. It does not show an "update available" prompt; a reload picks up new versions.
- **Snapshots/version history.** Not implemented in this build. Use ZIP backups for point-in-time copies.
- **Minimap, indentation guides, collaborative features.** Not included.
- **Storage.** IndexedDB quotas depend on the browser. Blobs are stored as-is; very large projects may hit quota limits and are reported in the save indicator.
- **External resources.** CDN libraries, Google Fonts and external images require internet access and send normal network requests to those services.
- **Resource exhaustion.** Infinite loops in a user's JavaScript can freeze the preview tab. The preview runs in a separate sandboxed frame but the browser cannot be fully protected from runaway script CPU use.
- **Responsive simulation.** Device sizes are real iframe viewports scaled visually. Real device behavior (touch, notches, hardware scaling) is not emulated.

## Third-party software

| Package | Purpose | License |
|---|---|---|
| React, React DOM | UI | MIT |
| CodeMirror 6 (`codemirror`, `@codemirror/*`) | Code editor | MIT |
| @codemirror/theme-one-dark | Dark editor theme | MIT |
| JSZip | ZIP import and export | MIT OR GPL-3.0 (MIT used) |
| Prettier | Code formatting | MIT |
| Terser | JavaScript minification | BSD-2-Clause |
| Lucide React | Interface icons | ISC |
| Inter Variable (`@fontsource-variable/inter`) | UI font | SIL OFL 1.1 |
| JetBrains Mono (`@fontsource/jetbrains-mono`) | Code font | SIL OFL 1.1 |
| Tailwind CSS | Base styles | MIT |
| Next.js | Build | MIT |

Run `npm ls --all` for the complete dependency tree. Each package's license file is included in `node_modules`.

