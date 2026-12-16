import type { NodeRec } from './types';

export interface TemplateDef {
  id: string;
  name: string;
  description: string;
  external: boolean;
  files: Record<string, string>;
  folders?: string[];
}

const STARTER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="A starter website built with HTML Viewer.">
  <title>My Website</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header class="site-header">
    <a class="brand" href="index.html">My Website</a>
    <button class="menu-toggle" id="menuToggle" aria-expanded="false" aria-controls="siteNav">Menu</button>
    <nav id="siteNav" class="site-nav">
      <a href="#features">Features</a>
      <a href="#gallery">Gallery</a>
      <a href="#contact">Contact</a>
    </nav>
  </header>
  <main>
    <section class="hero">
      <h1>Build something beautiful</h1>
      <p>Edit HTML, CSS and JavaScript on the left and watch your website update on the right.</p>
      <button class="btn" id="ctaButton" type="button">Click me <span id="clickCount">0</span></button>
    </section>
    <section id="features" class="features">
      <article class="card"><h2>Responsive</h2><p>Layouts adapt to every screen width.</p></article>
      <article class="card"><h2>Connected</h2><p>Linked CSS and JavaScript files work instantly.</p></article>
      <article class="card"><h2>Portable</h2><p>Download your whole project as a ZIP file.</p></article>
    </section>
    <section id="gallery" class="gallery">
      <h2>Gallery</h2>
      <p class="muted">Add images to assets/images and reference them with a relative path.</p>
    </section>
    <section id="contact" class="contact">
      <h2>Contact</h2>
      <form id="contactForm">
        <input type="email" name="email" placeholder="you@example.com" required>
        <button class="btn" type="submit">Subscribe</button>
      </form>
      <p id="formMessage" role="status"></p>
    </section>
  </main>
  <footer><p>&copy; <span id="year"></span> My Website</p></footer>
  <script src="script.js"></script>
</body>
</html>
`;

const STARTER_CSS = `:root {
  --bg: #f6f8fc;
  --text: #0f172a;
  --muted: #64748b;
  --accent: #4f46e5;
  --accent-hover: #4338ca;
  --card: #ffffff;
  --border: #e2e8f0;
  --radius: 12px;
}
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--text); background: var(--bg); line-height: 1.6; }
a { color: var(--accent); text-decoration: none; }
.site-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 24px; background: var(--card); border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 10; flex-wrap: wrap; }
.brand { font-weight: 700; color: var(--text); }
.site-nav { display: flex; gap: 20px; }
.site-nav a { color: var(--muted); font-weight: 500; }
.site-nav a:hover { color: var(--accent); }
.menu-toggle { display: none; padding: 8px 14px; border: 1px solid var(--border); background: var(--card); border-radius: 8px; font: inherit; cursor: pointer; }
.hero { text-align: center; padding: 72px 24px; }
.hero h1 { font-size: clamp(2rem, 5vw, 3.25rem); margin: 0 0 12px; letter-spacing: -0.02em; }
.hero p { color: var(--muted); max-width: 560px; margin: 0 auto 24px; }
.btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border: 0; border-radius: 8px; background: var(--accent); color: #fff; font: inherit; font-weight: 600; cursor: pointer; transition: background 0.15s ease, transform 0.1s ease; }
.btn:hover { background: var(--accent-hover); }
.btn:active { transform: scale(0.98); }
.btn:focus-visible { outline: 3px solid #a5b4fc; outline-offset: 2px; }
.features { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; max-width: 1040px; margin: 0 auto; padding: 0 24px; }
.card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 24px; }
.card h2 { margin: 0 0 8px; font-size: 1.125rem; }
.card p { margin: 0; color: var(--muted); }
.gallery, .contact { max-width: 1040px; margin: 48px auto; padding: 0 24px; }
.muted { color: var(--muted); }
.contact form { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.contact input { flex: 1 1 220px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; font: inherit; }
footer { text-align: center; color: var(--muted); padding: 32px 24px; border-top: 1px solid var(--border); margin-top: 48px; }
@media (max-width: 720px) {
  .menu-toggle { display: inline-flex; }
  .site-nav { display: none; width: 100%; flex-direction: column; gap: 12px; }
  .site-nav.open { display: flex; }
}
`;

const STARTER_JS = `// Mobile navigation toggle
const toggle = document.getElementById('menuToggle');
const nav = document.getElementById('siteNav');
toggle.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  toggle.setAttribute('aria-expanded', String(open));
});

// Interactive button counter
let clicks = 0;
const button = document.getElementById('ctaButton');
const counter = document.getElementById('clickCount');
button.addEventListener('click', () => {
  clicks += 1;
  counter.textContent = clicks;
  console.log('Button clicked', clicks, 'times');
});

// Footer year
document.getElementById('year').textContent = new Date().getFullYear();

// Simple form feedback
document.getElementById('contactForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const email = event.target.email.value.trim();
  document.getElementById('formMessage').textContent = email
    ? 'Thanks! We will be in touch at ' + email + '.'
    : 'Please enter an email address.';
});
`;

const PORTFOLIO_INDEX = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="Portfolio of Alex Morgan, product designer and front-end developer.">
  <title>Alex Morgan | Portfolio</title>
  <link rel="stylesheet" href="css/style.css">
</head>
<body>
  <nav class="nav">
    <a class="logo" href="index.html">AM</a>
    <div class="links">
      <a href="index.html" aria-current="page">Work</a>
      <a href="about.html">About</a>
      <a href="#contact">Contact</a>
    </div>
  </nav>
  <header class="intro">
    <p class="eyebrow">Product designer and developer</p>
    <h1>I design and build calm, useful websites.</h1>
    <p class="lede">A selection of recent projects.</p>
  </header>
  <main class="projects">
    <article class="project"><div class="thumb t1"></div><h2>Finance dashboard</h2><p>Analytics for small businesses.</p></article>
    <article class="project"><div class="thumb t2"></div><h2>Travel journal</h2><p>A mobile-first storytelling app.</p></article>
    <article class="project"><div class="thumb t3"></div><h2>Design system</h2><p>Tokens and components for a SaaS team.</p></article>
  </main>
  <footer id="contact"><p>Say hello at <a href="mailto:hello@example.com">hello@example.com</a></p></footer>
  <script src="js/main.js"></script>
</body>
</html>
`;

const PORTFOLIO_ABOUT = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>About | Alex Morgan</title>
  <link rel="stylesheet" href="css/style.css">
</head>
<body>
  <nav class="nav">
    <a class="logo" href="index.html">AM</a>
    <div class="links">
      <a href="index.html">Work</a>
      <a href="about.html" aria-current="page">About</a>
    </div>
  </nav>
  <main class="about">
    <h1>About me</h1>
    <p>I have spent eight years turning complicated products into simple, pleasant experiences.</p>
    <p>When I am not designing, I write about accessibility and make small generative art experiments.</p>
    <p><a href="index.html">&larr; Back to projects</a></p>
  </main>
  <script src="js/main.js"></script>
</body>
</html>
`;

const PORTFOLIO_CSS = `* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #0f172a; background: #fff; line-height: 1.6; }
a { color: #4f46e5; }
.nav { display: flex; justify-content: space-between; align-items: center; padding: 20px 32px; border-bottom: 1px solid #e2e8f0; position: sticky; top: 0; background: #fff; }
.logo { font-weight: 800; color: #0f172a; text-decoration: none; }
.links { display: flex; gap: 20px; flex-wrap: wrap; }
.links a { color: #64748b; text-decoration: none; font-weight: 500; }
.links a[aria-current="page"], .links a:hover { color: #4f46e5; }
.intro { padding: 64px 32px 32px; max-width: 880px; }
.eyebrow { color: #4f46e5; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.8rem; margin: 0; }
.intro h1 { font-size: clamp(2rem, 5vw, 3.5rem); line-height: 1.1; margin: 12px 0; letter-spacing: -0.03em; }
.lede { color: #64748b; font-size: 1.1rem; }
.projects { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 24px; padding: 32px; }
.project { border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; background: #fff; transition: transform 0.2s ease, box-shadow 0.2s ease; }
.project:hover { transform: translateY(-4px); box-shadow: 0 12px 30px rgba(15, 23, 42, 0.1); }
.project h2 { font-size: 1.1rem; margin: 16px 16px 4px; }
.project p { color: #64748b; margin: 0 16px 16px; }
.thumb { height: 170px; }
.t1 { background: linear-gradient(135deg, #818cf8, #4f46e5); }
.t2 { background: linear-gradient(135deg, #f9a8d4, #db2777); }
.t3 { background: linear-gradient(135deg, #6ee7b7, #059669); }
.about { max-width: 680px; padding: 48px 32px; }
footer { padding: 32px; text-align: center; color: #64748b; border-top: 1px solid #e2e8f0; }
`;

const PORTFOLIO_JS = `// Subtle reveal animation for project cards
const cards = document.querySelectorAll('.project');
const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'ease-out' });
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.15 });
cards.forEach((card) => observer.observe(card));
`;

const LOGIN_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign in</title>
  <link rel="stylesheet" href="css/style.css">
</head>
<body>
  <main class="card">
    <h1>Sign in</h1>
    <form id="loginForm" novalidate>
      <label for="email">Email</label>
      <input id="email" name="email" type="email" autocomplete="email" required>
      <label for="password">Password</label>
      <div class="password-row">
        <input id="password" name="password" type="password" autocomplete="current-password" minlength="8" required>
        <button type="button" id="togglePassword" aria-controls="password" aria-pressed="false">Show</button>
      </div>
      <p id="error" class="error" role="alert" hidden></p>
      <button class="submit" type="submit">Sign in</button>
    </form>
    <p class="hint">Demo only: this form does not send data anywhere.</p>
  </main>
  <script src="js/login.js"></script>
</body>
</html>
`;

const LOGIN_CSS = `* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; font-family: system-ui, sans-serif; background: linear-gradient(160deg, #eef2ff, #f8fafc); color: #0f172a; }
.card { width: 100%; max-width: 380px; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px; box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08); }
h1 { margin: 0 0 20px; font-size: 1.5rem; }
label { display: block; font-size: 0.875rem; font-weight: 600; margin: 14px 0 6px; }
input { width: 100%; padding: 11px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; }
input:focus { outline: 2px solid #818cf8; border-color: transparent; }
input[aria-invalid="true"] { border-color: #dc2626; }
.password-row { display: flex; gap: 8px; }
.password-row button { padding: 0 14px; border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 8px; cursor: pointer; font: inherit; }
.error { color: #dc2626; font-size: 0.875rem; margin: 12px 0 0; }
.submit { width: 100%; margin-top: 20px; padding: 12px; border: 0; border-radius: 8px; background: #4f46e5; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
.submit:hover { background: #4338ca; }
.hint { color: #64748b; font-size: 0.8rem; margin-top: 16px; text-align: center; }
`;

const LOGIN_JS = `const form = document.getElementById('loginForm');
const email = document.getElementById('email');
const password = document.getElementById('password');
const error = document.getElementById('error');
const toggle = document.getElementById('togglePassword');

toggle.addEventListener('click', () => {
  const show = password.type === 'password';
  password.type = show ? 'text' : 'password';
  toggle.textContent = show ? 'Hide' : 'Show';
  toggle.setAttribute('aria-pressed', String(show));
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  let message = '';
  if (!/^\\S+@\\S+\\.\\S+$/.test(email.value)) message = 'Enter a valid email address.';
  else if (password.value.length < 8) message = 'Password must be at least 8 characters.';
  email.setAttribute('aria-invalid', String(Boolean(message) && !email.validity.valid || message.startsWith('Enter')));
  password.setAttribute('aria-invalid', String(message.startsWith('Password')));
  error.hidden = !message;
  error.textContent = message;
  if (!message) console.log('Form is valid for', email.value);
});
`;

const BOOTSTRAP_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bootstrap starter</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
</head>
<body class="bg-light">
  <nav class="navbar navbar-expand-lg bg-white border-bottom">
    <div class="container">
      <a class="navbar-brand fw-bold" href="#">My Website</a>
      <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#nav" aria-controls="nav" aria-expanded="false" aria-label="Toggle navigation"><span class="navbar-toggler-icon"></span></button>
      <div class="collapse navbar-collapse" id="nav">
        <ul class="navbar-nav ms-auto">
          <li class="nav-item"><a class="nav-link active" href="#">Home</a></li>
          <li class="nav-item"><a class="nav-link" href="#">About</a></li>
          <li class="nav-item"><a class="nav-link" href="#">Contact</a></li>
        </ul>
      </div>
    </div>
  </nav>
  <main class="container py-5">
    <div class="row g-4">
      <div class="col-md-4"><div class="card h-100 shadow-sm"><div class="card-body"><h2 class="h5">Grid</h2><p class="card-text">Bootstrap's responsive grid adapts to every device.</p></div></div></div>
      <div class="col-md-4"><div class="card h-100 shadow-sm"><div class="card-body"><h2 class="h5">Components</h2><p class="card-text">Buttons, cards and modals are ready to use.</p></div></div></div>
      <div class="col-md-4"><div class="card h-100 shadow-sm"><div class="card-body"><h2 class="h5">JavaScript</h2><p class="card-text">Bootstrap's bundle powers the navbar toggle.</p><button class="btn btn-primary" type="button" id="hello">Say hello</button></div></div></div>
    </div>
  </main>
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
  <script>
    document.getElementById('hello').addEventListener('click', function () { console.log('Hello from Bootstrap starter'); });
  </script>
</body>
</html>
`;

const TAILWIND_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tailwind starter</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="min-h-screen bg-slate-50 text-slate-900">
  <header class="border-b border-slate-200 bg-white">
    <div class="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
      <span class="font-bold">My Website</span>
      <nav class="flex gap-6 text-sm text-slate-500"><a href="#" class="hover:text-indigo-600">Home</a><a href="#" class="hover:text-indigo-600">Pricing</a></nav>
    </div>
  </header>
  <main class="mx-auto max-w-5xl px-6 py-16 text-center">
    <h1 class="text-4xl font-bold tracking-tight md:text-5xl">Ship faster with utility classes</h1>
    <p class="mx-auto mt-4 max-w-xl text-slate-500">Tailwind CSS is loaded from its CDN, so this starter works without a build step.</p>
    <button id="cta" class="mt-8 rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white shadow hover:bg-indigo-700 active:scale-95">Get started</button>
  </main>
  <script>
    document.getElementById('cta').addEventListener('click', function () { console.log('Tailwind button clicked'); });
  </script>
</body>
</html>
`;

const BLANK_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Untitled</title>
</head>
<body>
  <h1>Hello, HTML Viewer!</h1>
</body>
</html>
`;

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'empty',
    name: 'Empty project',
    description: 'No files at all. Create your own from scratch.',
    external: false,
    files: {},
  },
  {
    id: 'blank',
    name: 'Blank HTML',
    description: 'A single index.html page with minimal boilerplate.',
    external: false,
    files: { 'index.html': BLANK_HTML },
  },
  {
    id: 'starter',
    name: 'HTML, CSS & JavaScript starter',
    description: 'Responsive page with linked CSS, JavaScript and an asset folder structure.',
    external: false,
    files: { 'index.html': STARTER_HTML, 'style.css': STARTER_CSS, 'script.js': STARTER_JS },
    folders: ['assets', 'assets/images', 'assets/icons', 'assets/fonts'],
  },
  {
    id: 'portfolio',
    name: 'Personal portfolio',
    description: 'Two linked pages, a project grid and a small animation script.',
    external: false,
    files: {
      'index.html': PORTFOLIO_INDEX,
      'about.html': PORTFOLIO_ABOUT,
      'css/style.css': PORTFOLIO_CSS,
      'js/main.js': PORTFOLIO_JS,
    },
  },
  {
    id: 'login',
    name: 'Login form',
    description: 'Accessible sign-in form with client-side validation.',
    external: false,
    files: { 'index.html': LOGIN_HTML, 'css/style.css': LOGIN_CSS, 'js/login.js': LOGIN_JS },
  },
  {
    id: 'bootstrap',
    name: 'Bootstrap starter',
    description: 'Bootstrap 5 layout. Requires internet access for the CDN.',
    external: true,
    files: { 'index.html': BOOTSTRAP_HTML },
  },
  {
    id: 'tailwind',
    name: 'Tailwind CSS starter',
    description: 'Tailwind utility classes via the CDN. Requires internet access.',
    external: true,
    files: { 'index.html': TAILWIND_HTML },
  },
];

/** External libraries that can be attached to the entry page with one click. */
export interface LibraryDef {
  id: string;
  name: string;
  note: string;
  tags: string[];
}

export const LIBRARIES: LibraryDef[] = [
  {
    id: 'bootstrap',
    name: 'Bootstrap 5.3',
    note: 'CSS and JS bundle',
    tags: [
      '<link data-hv-lib="bootstrap" rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">',
      '<script data-hv-lib="bootstrap" src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>',
    ],
  },
  {
    id: 'tailwind',
    name: 'Tailwind CSS (CDN)',
    note: 'Play CDN script',
    tags: ['<script data-hv-lib="tailwind" src="https://cdn.tailwindcss.com"></script>'],
  },
  {
    id: 'googlefonts',
    name: 'Google Fonts (Inter)',
    note: 'Stylesheet from fonts.googleapis.com',
    tags: [
      '<link data-hv-lib="googlefonts" rel="preconnect" href="https://fonts.googleapis.com">',
      '<link data-hv-lib="googlefonts" rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
      '<link data-hv-lib="googlefonts" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap">',
    ],
  },
  {
    id: 'fontawesome',
    name: 'Font Awesome 6',
    note: 'Icon font stylesheet',
    tags: [
      '<link data-hv-lib="fontawesome" rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css">',
    ],
  },
  {
    id: 'lucide',
    name: 'Lucide Icons',
    note: 'UMD build for icon replacement',
    tags: ['<script data-hv-lib="lucide" src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"></script>'],
  },
  {
    id: 'chartjs',
    name: 'Chart.js 4',
    note: 'Charting library',
    tags: ['<script data-hv-lib="chartjs" src="https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.js"></script>'],
  },
  {
    id: 'gsap',
    name: 'GSAP 3',
    note: 'Animation library',
    tags: ['<script data-hv-lib="gsap" src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>'],
  },
  {
    id: 'alpine',
    name: 'Alpine.js 3',
    note: 'Lightweight reactivity',
    tags: ['<script data-hv-lib="alpine" defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.14.1/dist/cdn.min.js"></script>'],
  },
];

/** Builds in-memory node records for a template. */
export function templateNodes(id: string): NodeRec[] {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
  const now = Date.now();
  const nodes: NodeRec[] = [];
  const folders = new Set<string>(t.folders ?? []);
  for (const [path, text] of Object.entries(t.files)) {
    nodes.push({ path, type: 'file', text, size: text.length, updatedAt: now });
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'));
  }
  for (const f of folders) nodes.push({ path: f, type: 'folder', size: 0, updatedAt: now });
  return nodes;
}
