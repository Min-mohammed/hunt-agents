// The tabs above every page: each environment has its own menu, and changing the tab opens the same page of the other one.
import { createServer } from 'vite';
import fs from 'node:fs';
const root = import.meta.dirname + '/..';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const vite = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, define: { __OFFLINE__: 'true', __CONSOLE__: 'false' }, resolve: { alias: { '#pages': root + '/src/pages.offline.ts', '#console': root + '/src/console/none.ts' } } });
const { ENVS, envPath, placeOf, pageById } = await vite.ssrLoadModule('/src/data.ts');
await vite.close();
const site = JSON.parse(fs.readFileSync(root + '/src/gen/site.json', 'utf8')), FULL = ['azure', 'aws', 'gcp', 'onprem'];

ok(Object.keys(ENVS).join() === 'azure,aws,gcp,onprem,other', 'five environments', Object.keys(ENVS));
ok(site.pages.every((p) => p.env.length && p.env.every((e) => ENVS[e])), 'every page belongs to at least one', site.pages.filter((p) => !p.env.length).map((p) => p.id));
for (const slot of ['works', 'first15', 'how', 'tokens', 'prepare', 'check', 'prove', 'surface', 'products', 'switches', 'lockdown'])
  ok(FULL.every((e) => placeOf(e, slot)?.env.includes(e)), `${slot}: a page in each`, FULL.filter((e) => !placeOf(e, slot)));
for (const from of FULL) for (const to of FULL) {
  const wrong = ['works', 'first15', 'how', 'tokens', 'prepare', 'prove'].filter((s) => envPath(to, placeOf(from, s).path) !== placeOf(to, s).path);
  if (wrong.length) ok(false, `from ${from} to ${to}`, wrong);
}
ok(FULL.every((e) => envPath(e, pageById.limits.path) === pageById.limits.path), 'a page that belongs to all stays open');
ok(envPath('aws', pageById.s1.path) === placeOf('aws', 'works').path && envPath('azure', pageById.s15.path) === pageById.s15.path, 'from a page without a counterpart, a tab leads to where that environment starts');
ok(site.pages.every((p) => Object.keys(ENVS).every((e) => site.pages.some((q) => q.path === envPath(e, p.path)))), 'every tab on every page leads somewhere');
const first = FULL.filter((e) => e !== 'azure').map((e) => JSON.parse(fs.readFileSync(`${root}/src/gen/pages/${placeOf(e, 'first15').id}.json`, 'utf8')));
ok(first.every((p) => p.toc.some((t) => t.url === '#start-from-what-you-know')), 'the start box finds its heading', first.map((p) => p.id));
ok(!site.pages.some((p) => /being written/i.test(p.desc)), 'no page is unfinished', site.pages.filter((p) => /being written/i.test(p.desc)).map((p) => p.id));
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
