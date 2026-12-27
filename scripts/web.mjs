// Writes every page of the playbook as a page of its own, with a real address and its text in the HTML: dist-web/.
// Search engines read those. They can't read the single files: Google stops after 2 MB, and everything after a # is one address to them.
// "node scripts/web.mjs server" only builds dist-server/, which scripts/console.mjs needs for the text of the home page.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { esc, hashesOf, head, site as config } from './head.mjs';

// the console asks for the home page with its buttons on it. Otherwise site.config.json decides
const withConsole = process.env.CONSOLE === '1' || config.console ? '1' : '';
const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'dist-web');
const run = (cmd) => execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, WEB: '1', CONSOLE: withConsole, AI: withConsole, OFFLINE: '' } });
run('node scripts/compile.mjs');
run('npx vite build --ssr src/server.tsx --outDir dist-server');
if (process.argv[2] === 'server') process.exit(0);
run('npx vite build --outDir dist-web --manifest');

const { render, allPaths, addressOf, site } = await import(pathToFileURL(path.join(root, 'dist-server/server.js')).href);
const manifest = JSON.parse(fs.readFileSync(path.join(out, '.vite/manifest.json'), 'utf8')), shell = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
fs.rmSync(path.join(out, '.vite'), { recursive: true });
const idOf = Object.fromEntries([...site.pages.map((p) => [p.path, p.id]), ...site.hunts.map((h) => [h.path, 'hunt-' + h.id])]);
function page(made, { id, found = true }) {
  let html = shell;
  const swap = (a, b) => { if (html.split(a).length !== 2) throw new Error(`Not in the page once: ${a.slice?.(0, 60) ?? a}`); html = html.replace(a, () => b); };
  const chunk = id && manifest[`src/gen/pages/${id}.json`]?.file;
  if (id && !chunk) throw new Error('no file for ' + id);
  swap('<title>Hunt ARTEX</title>', `<title>${esc(made.title)}</title>`);
  html = html.replace(/<meta name="description" content="[^"]*" \/>/, () => `<meta name="description" content="${esc(made.description)}" />\n    ${head({ ...made, url: found && made.url })}`);
  html = html.replace(/<link rel="icon" href="data:[^"]*" \/>/, '<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
  if (chunk) swap('</head>', `  <link rel="modulepreload" crossorigin href="/${chunk}">\n  </head>`);
  html = html.replace(/<div id="app">[\s\S]*?<\/noscript><\/div>/, () => `<div id="app">${made.html}</div>`);
  // only this site's own scripts run, and the page can talk to one address: the inbox for feedback
  const csp = ["default-src 'none'", `script-src 'self' ${[...new Set(hashesOf(html))].join(' ')}`, "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "img-src 'self' data:", `connect-src ${site.feedback || "'none'"}`, "form-action 'none'", "base-uri 'none'"].join('; ');
  swap('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer" content="no-referrer" />`);
  return html;
}
let bytes = 0;
const held = new Set(site.pages.filter((p) => p.held).map((p) => p.path));
const paths = allPaths().filter((p) => p !== '/');
for (const p of paths) {
  const html = page(await render(p), { id: idOf[p], found: !held.has(p) }), dir = path.join(out, addressOf(p));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  bytes += html.length;
}
fs.writeFileSync(path.join(out, '404.html'), page(await render('/404'), { found: false }));
fs.writeFileSync(path.join(out, 'favicon.svg'), decodeURIComponent(shell.match(/<link rel="icon" href="data:image\/svg\+xml,([^"]*)"/)[1]));
fs.copyFileSync(path.join(root, 'images/preview.png'), path.join(out, 'preview.png'));
fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', ...paths.filter((p) => !held.has(p)).map(addressOf)].map((p) => `  <url><loc>${site.url}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`);
if (withConsole) fs.rmSync(path.join(out, 'index.html')); // "/" is the console with the playbook in it
else { const home = await render('/'); fs.writeFileSync(path.join(out, 'index.html'), page({ ...home, type: 'website' }, {})); }
console.log(`dist-web: ${paths.length} pages, ${(bytes / paths.length / 1000).toFixed(0)} KB each on average`);
