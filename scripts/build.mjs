// Builds dist/index.html from src/app.html.
// - Replaces __ICON__ with src/icon.png as a data URI.
// - Replaces __DEMO__ with the sample flyers from src/demo.json.
// - Adds src/local-runtime.js so the app can use the local server's AI and the browser's voice input.
// No dependencies: plain Node 18+.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => path.join(root, 'src', f);

export async function build({ outDir = path.join(root, 'dist'), quiet = false } = {}) {
  const [template, demoText, icon, runtime] = await Promise.all([
    readFile(src('app.html'), 'utf8'),
    readFile(src('demo.json'), 'utf8'),
    readFile(src('icon.png')),
    readFile(src('local-runtime.js'), 'utf8'),
  ]);

  const demo = JSON.parse(demoText); // fails loudly if the sample data is not valid JSON
  if (!Array.isArray(demo)) throw new Error('src/demo.json must be a JSON array of flyers');
  for (const marker of ['__ICON__', '__DEMO__', '</head>']) {
    if (!template.includes(marker)) throw new Error(`src/app.html is missing ${marker}`);
  }

  const iconURI = 'data:image/png;base64,' + icon.toString('base64');
  // "<\/" keeps a "</script>" inside the data from closing the script tag early.
  const demoJS = JSON.stringify(demo).replace(/<\//g, '<\\/');

  const html = template
    .split('__ICON__').join(iconURI)
    .replace('__DEMO__', () => demoJS)
    .replace('</head>', () => `<script>\n${runtime}\n</script>\n</head>`);

  await mkdir(outDir, { recursive: true });
  const out = path.join(outDir, 'index.html');
  await writeFile(out, html);
  if (!quiet) console.log(`Built ${path.relative(root, out)} (${(html.length / 1024).toFixed(0)} KB, ${demo.length} sample flyers)`);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build().catch((err) => { console.error(err.message); process.exit(1); });
}
