// Finding the way: every page has exactly one place in the menu of its environment, every address that was ever public still works,
// and the names that a newcomer reads first are there. A page or section that goes away on purpose also goes out of tests/addresses.json.
import { createServer } from 'vite';
import fs from 'node:fs';
const root = import.meta.dirname + '/..';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const none = (list, t) => ok(!list.length, t, list);
const read = (f) => JSON.parse(fs.readFileSync(root + '/' + f, 'utf8'));
const vite = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, define: { __OFFLINE__: 'true', __CONSOLE__: 'false' }, resolve: { alias: { '#pages': root + '/src/pages.offline.ts', '#console': root + '/src/console/none.ts' } } });
const { MENU, ORDER, STEPS, placeAt } = await vite.ssrLoadModule('/src/menu.ts');
const { ENVS, ENV_IDS, pageById, pathOf, placeOf } = await vite.ssrLoadModule('/src/data.ts');
const { find, rowsOf } = await vite.ssrLoadModule('/src/find.ts');
await vite.close();
const site = read('src/gen/site.json'), page = (p) => read(`src/gen/pages/${p.id}.json`), twice = (l) => [...new Set(l.filter((x, i) => l.indexOf(x) !== i))];

ok(STEPS.filter((s) => s.n).map((s) => s.n).join() === '1,2,3,4,5' && STEPS.every((s) => s.t && s.s && s.d), 'five steps, each with a name and a line on what it is for');
for (const e of ENV_IDS) {
  const has = ORDER[e].map((x) => x.entry.u), all = [...site.pages, ...site.hunts].filter((p) => p.env.includes(e) && p.id !== 'words').map((p) => p.path);
  none([...all.filter((u) => !has.includes(u)), ...has.filter((u) => !all.includes(u)), ...twice(has)], `${ENVS[e].t}: every page and hunt is in the menu once, and nothing else is`);
  none(STEPS.filter((s) => !MENU[e][s.id].some((p) => p.items.length)).map((s) => s.id), `${ENVS[e].t}: no step is empty`);
  // two lines with one name can't be told apart
  none(STEPS.flatMap((s) => twice(MENU[e][s.id].flatMap((p) => [...p.items, ...(p.folds ?? []).flatMap((f) => (p.hub === 'hunts' ? [] : f.items))]).map((x) => x.t))), `${ENVS[e].t}: every name in a step is different`);
}
none(site.pages.filter((p) => p.env.some((e) => p.id !== 'words' && !placeAt(e, p.path))).map((p) => p.id), 'the line above the title knows where every page is');
none(ENV_IDS.flatMap((e) => ORDER[e].filter((x) => /^[A-Z]?\d+[.:]/.test(x.entry.t)).map((x) => x.entry.t)), 'the menu shows names first, and codes behind them');

const old = read('tests/addresses.json'), byPath = Object.fromEntries(site.pages.map((p) => [p.path, p]));
none(Object.keys(old.pages).filter((u) => !byPath[u]), 'every page that was public is still at its address');
none(Object.entries(old.pages).filter(([u]) => byPath[u]).flatMap(([u, list]) => { const now = new Set(page(byPath[u]).toc.map((t) => t.url.slice(1))); return list.split(' ').filter((a) => a && !now.has(a)).map((a) => `${u}@${a}`); }), 'every section that was public is still at its address');
none(old.hunts.split(' ').filter((h) => !site.hunts.some((x) => x.path === '/hunts/' + h)), 'every hunt that was public is still at its address');

none(site.pages.filter((p) => p.tab !== 'about' && (p.descText ?? p.desc).length < 40).map((p) => p.id), 'every page says in a sentence what it is about');
const words = Object.entries(site.words), shown = page(pageById.words).blocks.filter((b) => b.k === 'words').flatMap((b) => b.d.flatMap((g) => g.w));
none(twice(words.map(([, w]) => w.t.toLowerCase())), 'no word is explained twice');
none(words.filter(([, w]) => w.d.length > 260).map(([, w]) => w.t), 'every explanation is short');
none([...words.map(([id]) => id).filter((w) => !shown.includes(w)), ...twice(shown)], 'every word is on the page of words, once');
none(site.pages.flatMap((p) => page(p).words.filter((w) => !site.words[w]).map((w) => `${p.id}: ${w}`)), 'every word under a title has an explanation');
ok(['start', 'words', 'scenarios', 'kill', 'hunts', 'recover'].every((id) => pageById[id]?.env.length === ENV_IDS.length), 'the pages for everybody belong to every environment');

// questions the way somebody asks them who's new here, and the page that has to be among the first answers
const rows = rowsOf(read('src/gen/search.json')), idOf = Object.fromEntries([...site.pages, ...site.hunts].map((p) => [p.path, p.id]));
const ASK = {
  azure: { 'how to remove artex': 'remove', 'uninstall artex': 'remove', 'get rid of artex': 'remove', 'remove artex from my computer': 'remove', 'clean up': 'remove', 'am i hacked': 'check', 'check if we were hacked': 'check', 'is artex in my system': 'check', 'hunt artex': 'check', 'detect artex': 'check', 'contain artex': 'first15', 'how do i know': 'check', police: 'first15', 'who do i call': 'first15', splunk: 'recognize', iocs: 'iocs', 'indicators of compromise': 'iocs', 'artex ip addresses': 'iocs', 'file hashes': 'iocs', evidence: 'remove', checklist: 'before', print: 'start', 'is it free': 'start', 'small business': 'roles', manager: 'roles', 'Where do I start?': 'start', 'Who made this?': 'author', 'who is behind this site': 'author', 'Is this from Microsoft?': 'author', about: 'author', 'What is a tenant?': 'words', 'what does containment mean': 'words', '2fa': 'words', 'We are being hacked!': 'first15', 'under attack': 'first15', 'stop the attacker': 'first15', 'find the attacker': 'hunts', 'someone logged in': 's10', 'how do I reset a password': 's10', 'stolen password': 's2', 'admin account taken over': 's12', 'website hacked': 's18', virus: 's18', 'database copied': 's14', 'AI bill': 's13', supplier: 's3', backup: 's17', 'log everyone out': 'k2', keyvault: 'vault', 'contain key vault secrets': 'vault', 'secrets copied from the vault': 'vault', 'disable account': 'k3', 'block user': 'k1', 'turn everything off': 'k10', guest: 'k9', k5: 'k5', 'scenario 12': 's12', undo: 'recover', 'how do I get back to normal': 'recover', 'are they really out?': 'prove', 'is he gone': 'prove', alerts: 'detections', github: 'x5', vpn: 'x1', 'leaked key aws': 'as1', 'kill switch': 'kill' },
  aws: { 'under attack': 'aws-first15', 'access key': 'as1', lockdown: 'a8', 'are they out': 'aws-prove', 'scenario 1': 'as1' }, gcp: { hacked: 'gcp-first15', lockdown: 'g6', 'service account key': 'gs1' },
  onprem: { hacked: 'onprem-first15', lockdown: 'd10', 'domain admin': 'd1' }, other: { okta: 'xs2', 'under attack': 'kill' },
};
none(Object.entries(ASK).flatMap(([e, list]) => Object.entries(list).map(([q, id]) => [e, q, id, find(rows, q, e).map((x) => idOf[x.r.u]).slice(0, 4)]).filter(([, , id, got]) => !got.includes(id))), 'the search answers everyday questions');
none(site.pages.filter((p) => find(rows, p.nav, p.env[0])[0]?.r.u !== p.path).map((p) => [p.id, p.nav, idOf[find(rows, p.nav, p.env[0])[0]?.r.u]]), 'and finds every page by its name');
const hunts = read('src/gen/search.json').filter((r) => r.b === 'Hunt'), envOf = Object.fromEntries(site.hunts.map((h) => [h.path, h.env[0]]));
none(hunts.flatMap((r) => [r.t, r.k].filter(Boolean).map((name) => [name, r.u])).filter(([name, u]) => !find(rows, name, envOf[u]).slice(0, 3).some((x) => x.r.u === u)), 'and every hunt by its plain name, and by the one inside the query');
// somebody without a suspect, and somebody who wants to be rid of it, find their page in every menu and on the first try
none(ENV_IDS.filter((e) => !ORDER[e].some((x) => x.entry.u === pathOf('remove')) || (e !== 'other' && !ORDER[e].some((x) => x.step === 'find' && x.entry.u === placeOf(e, 'check')?.path))), 'the first check and Remove ARTEX are in every menu');
const src = (f) => fs.readFileSync(`${root}/src/${f}`, 'utf8');
none(['web.tsx', 'offline.tsx'].filter((f) => !/^surviveTranslation\(\);$/m.test(src(f))), 'a page that the browser translates stays alive');
none(['ui/blocks.tsx', 'ui/lists.tsx', 'ui/where.tsx', 'console/ui/contain.tsx'].filter((f) => /<(code|pre)>\{|<(code|pre) (?![^>]*translate="no")/.test(src(f))), 'and no command in it gets translated');
ok(/STOLEN: string\[\] = \[\];/.test(src('state.ts')), 'nothing is ticked as stolen before somebody ticks it');
// the site has an address of its own, and a copy that can't sign in points there
ok(/^https:\/\/[^/]+$/.test(site.url) && fs.readFileSync(root + '/README.md', 'utf8').includes(`(${site.url}/)`), 'the README and the site name the same live address', site.url);
// site.config.json decides whether the name of the author and a link to them are shown. Without them, only the role is
const { name, role, link } = site.author, readme = fs.readFileSync(root + '/README.md', 'utf8'), about = JSON.stringify(page(pageById.author)), profiles = /linkedin\.com\/in\//i;
ok([readme, about].every((x) => x.includes(role) && (name ? x.includes(name) : !profiles.test(x)) && (!link || x.includes(link))) && (name || /^Built by a /m.test(readme)), 'the README and the site say the same about who built it', site.author);
ok(fs.readFileSync(root + '/LICENSE', 'utf8').includes(`Copyright (c) 2026 ${name ?? site.name}\n`), 'and the licence does too');
none(['src/docs.tsx', 'src/console/ui/shell.tsx', 'src/home.tsx'].filter((f) => !/Microsoft[^.]* (isn|aren)’t responsible for it\./.test(fs.readFileSync(`${root}/${f}`, 'utf8'))), 'every page says that Microsoft isn’t responsible for it');
const texts = ['content', 'src/ui', 'src/console/ui', 'src/ai/ui'].flatMap((d) => fs.readdirSync(`${root}/${d}`).map((f) => `${d}/${f}`));
none(texts.filter((f) => /claude\.ai|inside claude|index\.html|localhost:8400|the file you download/i.test(fs.readFileSync(`${root}/${f}`, 'utf8'))), 'no page tells people to open the site somewhere else');
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
