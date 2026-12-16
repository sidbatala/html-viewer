export const FAQ: { q: string; a: string }[] = [
  { q: 'What is HTML Viewer?', a: 'HTML Viewer is a free browser-based editor for HTML, CSS and JavaScript. You create, edit and preview websites without installing anything, and download complete projects as ZIP files.' },
  { q: 'How can I preview HTML code online?', a: 'Edit index.html, style.css or script.js and press Run (Ctrl+Enter). With Auto Run on, the preview refreshes by default about 350 ms after you stop typing.' },
  { q: 'How do I connect CSS and JavaScript files?', a: 'Use a relative path, for example <link rel="stylesheet" href="css/style.css"> and <script src="js/app.js"></script>. HTML Viewer resolves those paths inside the project.' },
  { q: 'Can I upload images to HTML Viewer?', a: 'Yes. Use Upload in the explorer, the Assets panel, or drag files into the sidebar. Images stay in their original quality. Reference them with a relative path such as assets/images/photo.webp.' },
  { q: 'Can I create multiple HTML pages?', a: 'Yes. Links between pages, such as <a href="about.html">, work inside the preview. Use the page selector or links in the preview to navigate.' },
  { q: 'How do I preview a mobile website?', a: 'Choose a phone preset such as 390 × 844 in the device selector, or enter a custom size. Rotate switches between portrait and landscape, and multi-device mode shows desktop, tablet and mobile side by side.' },
  { q: 'How do I download an HTML project as ZIP?', a: 'Open the Download menu in the header and choose Project as ZIP. Folder structure and original binary files are preserved.' },
  { q: 'Can I use HTML Viewer offline?', a: 'The editor and preview run locally. Pages that load CDN libraries, fonts or external images still need an internet connection for those resources.' },
  { q: 'Where are my projects saved?', a: 'In IndexedDB inside this browser profile. Nothing is stored on a server. Clearing site data removes your projects, so download a backup first.' },
  { q: 'Is my source code uploaded?', a: 'No. Projects are processed locally. Preview scripts can make network requests. Only run code you trust.' },
];

