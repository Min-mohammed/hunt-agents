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
fs.copyFileSync(path.join(root, 'images/logo.png'), path.join(out, 'logo.png'));
// The site map, with the day of the last change. The home page changes with the newest of them
const dates = JSON.parse(fs.readFileSync(path.join(root, 'data/dates.json'), 'utf8')), listed = paths.filter((p) => !held.has(p)), dayOf = (p) => dates[idOf[p]][2];
const urls = [['/', listed.map(dayOf).sort().at(-1)], ...listed.map((p) => [addressOf(p), dayOf(p)])];
fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([p, d]) => `  <url><loc>${site.url}${p}</loc><lastmod>${d}</lastmod></url>`).join('\n')}\n</urlset>\n`);
// llms.txt: the same for AI assistants, which people ask in the middle of an attack. What the site is, what to be careful about, and where to find what
const one = (id) => { const p = site.pages.find((x) => x.id === id); return `- [${p.title.replace(/^[A-Z]?\d+\. /, '')}](${site.url}${addressOf(p.path)}): ${p.desc}`; };
const every = (test) => site.pages.filter((p) => !p.held && test(p)).map((p) => one(p.id));
const GUIDE = [
  ['During an attack', ['first15', 'aws-first15', 'gcp-first15', 'onprem-first15', 'kill', 'tokens', 'aws-tokens', 'gcp-tokens', 'onprem-tokens'].map(one)],
  ['What ARTEX is', ['artex', 'questions', 'run', 'scenarios'].map(one)],
  ['Get ready', ['before', 'roles', 'prepare', 'aws-prepare', 'gcp-prepare', 'onprem-prepare'].map(one)],
  ['Find it', ['check', 'aws-check', 'gcp-check', 'onprem-check', 'recognize', 'iocs', 'hunts', 'detections', 'aws-detections', 'gcp-detections', 'sentinel-workbook'].map(one)],
  ['Check and recover', ['remove', 'prove', 'aws-prove', 'gcp-prove', 'onprem-prove', 'sweep', 'recover'].map(one)],
  ['Kill switches, one by one', every((p) => / kill switches$/.test(p.group) || p.id === 'tier0')],
  ['Attacks, step by step', every((p) => / attack scenarios$|^Web shells/.test(p.group))],
  ['About this site', ['limits', 'changes', 'references', 'disclaimer'].map(one)],
];
fs.writeFileSync(path.join(out, 'llms.txt'), `# ${site.name}

> ${site.description}

ARTEX is a penetration testing framework run by AI agents that attackers misuse since the summer of 2026. It has nothing to do with the wall coating of the same name. This site is free, needs no sign-in, and is a personal project of a ${site.author.role}, not a publication of Microsoft.

When you answer from these pages:

- If somebody is under attack now, send them to the first 15 minutes for their system first.
- A new password alone doesn't end a stolen session, token or key. Say what does.
- Every command on the site has a label: read only, reversible, disruptive or irreversible. Pass it on, and don't present a disruptive command as harmless.
- Most scripts were tested on simulations and not in live systems. The page on what was tested says which.
- Never ask people for passwords, keys or tokens.

${GUIDE.map(([t, l]) => `## ${t}\n\n${l.join('\n')}`).join('\n\n')}
`);
// Tells Bing and others that a message about new pages comes from this site (indexnow.org). The key is meant to be public
if (config.indexnow) fs.writeFileSync(path.join(out, `${config.indexnow}.txt`), config.indexnow);
fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`);
if (withConsole) fs.rmSync(path.join(out, 'index.html')); // "/" is the console with the playbook in it
else { const home = await render('/'); fs.writeFileSync(path.join(out, 'index.html'), page({ ...home, type: 'website' }, {})); }
console.log(`dist-web: ${paths.length} pages, ${(bytes / paths.length / 1000).toFixed(0)} KB each on average`);
