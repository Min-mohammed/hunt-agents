// What search engines get: every page at an address of its own, with its text, a name and a description that no other page has, and links that lead somewhere.
// It reads what "npm run build" made.
import fs from 'node:fs';
import path from 'node:path';
import { hashesOf, site as config } from '../scripts/head.mjs';
const root = import.meta.dirname + '/..', web = root + '/dist-web';
const withConsole = config.console;
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const none = (list, t) => ok(!list.length, t, list);
if (!fs.existsSync(web + '/sitemap.xml')) { console.log('Run "npm run build" first'); process.exit(1); }
const site = JSON.parse(fs.readFileSync(root + '/src/gen/site.json', 'utf8')), un = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
const listed = [...fs.readFileSync(web + '/sitemap.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), home = fs.readFileSync(root + (withConsole ? '/dist-ai/index.html' : '/dist-web/index.html'), 'utf8');
const one = (html, re) => { const all = [...html.matchAll(re)]; return all.length === 1 ? un(all[0][1]) : undefined; };
const pages = listed.map((url) => {
  const p = url.slice(site.url.length), html = p === '/' ? home : fs.readFileSync(path.join(web, p, 'index.html'), 'utf8'), head = html.slice(0, html.indexOf('</head>')), body = html.slice(html.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, '');
  return { p, html, head, body, title: one(head, /<title>([^<]*)<\/title>/g), desc: one(head, /<meta name="description" content="([^"]*)"/g), canon: one(head, /<link rel="canonical" href="([^"]*)"/g), facts: head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1], ids: new Set([...body.matchAll(/ id="([^"]*)"/g)].map((m) => un(m[1]))), links: [...body.matchAll(/<a\b[^>]*? href="([^"]*)"/g)].map((m) => un(m[1])) };
});
const by = Object.fromEntries(pages.map((x) => [x.p, x])), paths = (f) => pages.filter(f).map((x) => x.p);
const held = site.pages.filter((p) => p.held).map((p) => p.path + '/'), waiting = new Set(site.pages.flatMap((p) => (p.waiting ?? []).map((a) => `${p.path}/#${a}`)));
ok(listed.length === site.pages.length + site.hunts.length + 1 - held.length && new Set(listed).size === listed.length, `the home page and every finished page are in the site map once (${listed.length})`, listed.length);
none(held.filter((p) => by[p] || !/noindex/.test(fs.readFileSync(path.join(web, p, 'index.html'), 'utf8'))), `the ${held.length} pages that wait for their scripts are there, but not offered to search engines`);
none(paths((x) => x.canon !== site.url + x.p), 'every page names its own address');
for (const [k, what, min, max] of [['title', 'title', 15, 160], ['desc', 'description', 40, 330]]) {
  none(paths((x) => !x[k] || x[k].length < min || x[k].length > max || /[\u0001\u0002]|<|undefined/.test(x[k])), `every page has one ${what} of a sensible length`);
  const seen = {};
  for (const x of pages) (seen[x[k]] ??= []).push(x.p);
  none(Object.entries(seen).filter(([, l]) => l.length > 1), `no two pages share a ${what}`);
}
none(paths((x) => (x.body.match(/<h1\b/g) ?? []).length !== 1), 'every page has one main heading');
// the list of sources is loaded when somebody opens it
none(paths((x) => x.p !== '/reference/sources/' && x.body.slice(x.p === '/' ? 0 : x.body.indexOf('data-body')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').length < 500), 'every page has its text in the HTML');
none(paths((x) => x.html.length > 1.9e6 && x.html.indexOf('id="first"') < 0), 'no page is bigger than what Google reads');
none(paths((x) => { try { return JSON.parse(x.facts)['@context'] !== 'https://schema.org'; } catch { return true; } }), 'the facts for machines can be read');
none(paths((x) => /"@type":"Person"/.test(x.facts) !== !!site.author.name), 'they name a person only when site.config.json does');
none(paths((x) => /noindex/.test(x.head)), 'no listed page asks to be left out');
// the page with the hunting queries shows one environment at a time, and opens the right one for a link to a topic of another
const topics = new Set(site.hunts.map((h) => 'topic-' + h.cat.toLowerCase().replace(/[^a-z]+/g, '-')));
const wrong = [];
for (const x of pages) for (const l of new Set(x.links)) {
  if ((/^https?:/.test(l) && !l.startsWith(site.url + '/')) || l === site.url + '/playbook/' || /\/detections\/sentinel-\w+\.json$/.test(l)) continue; // the playbook in one file, and the rules to import
  if ((withConsole && /^\/?#\/console/.test(l)) || /^#(params|log|own)$/.test(l)) continue; // the console, and the panel with its two sides and the box for indicators
  const u = new URL(l, site.url + x.p), to = by[u.pathname], a = decodeURIComponent(u.hash.slice(1));
  if (held.includes(u.pathname) || waiting.has(u.pathname + u.hash) || (u.pathname === '/hunts/' && topics.has(a))) continue;
  if (!to || (a && a !== 'top' && !a.startsWith('/') && !to.ids.has(a))) wrong.push(`${x.p} -> ${l}`);
}
none(wrong, 'every link on every page leads to a page and a section that exist');
const reached = new Set(['/']);
for (const p of reached) for (const l of by[p].links) if (l.startsWith('/') || l.startsWith(site.url)) { const q = new URL(l, site.url).pathname; if (by[q]) reached.add(q); }
none(paths((x) => !reached.has(x.p)), 'every page can be reached from the home page by links');
none(paths((x) => { const csp = x.head.match(/Content-Security-Policy" content="([^"]*)"/)?.[1] ?? ''; return !hashesOf(x.html).every((h) => csp.includes(h)); }), 'the policy of every page allows its scripts');
if (withConsole) ok(home.indexOf('id="first"') > 0 && home.indexOf('<script type="module"') > home.indexOf('id="first"') && Buffer.byteLength(home.slice(0, home.indexOf('<script type="module"'))) < 1.5e6, 'the text of the home page comes before the big script, within the first 1.5 MB');
if (!withConsole) {
  // the site is guidance only: no page leads to the console or speaks of it, and no file on it holds a line of it
  const files = fs.readdirSync(web, { recursive: true }).map(String).filter((f) => /\.(html|js|json|css)$/.test(f)).map((f) => [f, fs.readFileSync(path.join(web, f), 'utf8')]);
  files.push(['the playbook in one file', fs.readFileSync(root + '/dist-docs/index.html', 'utf8')]);
  none(files.filter(([, t]) => /#\/console|\/console\/(connect|hunt|contain)|Practice on a made-up company|Sign in to the console<\/a>|PublicClientApplication/.test(t)).map(([f]) => f), `no file of the site has the console or a way into it (${files.length})`);
  if (!config.public) none(files.filter(([, t]) => new RegExp(`com(/|%2F)${new URL(config.repo).pathname.slice(1).replace('/', '(/|%2F)')}`, 'i').test(t)).map(([f]) => f), 'none leads to the repository, which visitors can’t open');
  none(files.filter(([, t]) => /\bDART\b/.test(t)).map(([f]) => f), 'and none names Microsoft’s response team');
}
// what search engines show, and how they know that something is new
none(pages.filter((x) => x.title.length > 65 && x.title.endsWith(`| ${site.name}`)).map((x) => x.p), 'the name of the site only takes room in a title where there is some');
const today = new Date().toISOString().slice(0, 10), map = [...fs.readFileSync(web + '/sitemap.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc><lastmod>(\d{4}-\d\d-\d\d)<\/lastmod>/g)];
ok(map.length === listed.length && map.every((m) => m[2] >= '2026-12-25' && m[2] <= today), 'the site map says when each page last changed', map.length);
const graph = (x) => JSON.parse(x.facts)['@graph'];
none(map.filter(([, u, d]) => u !== site.url + '/' && graph(by[u.slice(site.url.length)])[0].dateModified !== d).map((m) => m[1]), 'and so does the page itself');
const faq = graph(by['/playbook/questions/'])[0];
ok(faq['@type'] === 'FAQPage' && faq.mainEntity.length > 10 && faq.mainEntity.every((q) => q.name.endsWith('?') && q.acceptedAnswer.text.length > 60 && !/[<>\u0001]/.test(q.acceptedAnswer.text)), 'the common questions come with their answers', faq.mainEntity);
const llms = fs.readFileSync(web + '/llms.txt', 'utf8'), told = [...llms.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);
none(told.filter((u) => !listed.includes(u)), `the guide for AI assistants only names pages that are there (${told.length})`);
ok(told.length > 100 && new Set(told).size === told.length && !/undefined|\u0001/.test(llms), 'each of them once');
if (config.indexnow) ok(/^[0-9a-f]{32}$/.test(config.indexnow) && fs.readFileSync(`${web}/${config.indexnow}.txt`, 'utf8') === config.indexnow, 'the key for IndexNow is where it has to be');
ok(/noindex/.test(fs.readFileSync(web + '/404.html', 'utf8')), 'the page for a wrong address stays out of the results');
ok(fs.readFileSync(web + '/robots.txt', 'utf8').includes(`Sitemap: ${site.url}/sitemap.xml`), 'robots.txt names the site map');
ok(fs.readFileSync(root + '/dist-docs/index.html', 'utf8').includes(`<link rel="canonical" href="${site.url}/" />`), 'the playbook in one file points to the live site');
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
