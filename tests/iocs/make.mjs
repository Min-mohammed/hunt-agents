// Writes the KQL that the page with the indicators hands out, for run.py: node tests/iocs/make.mjs > FILE
import { createServer } from 'vite';
import fs from 'node:fs';
const root = import.meta.dirname + '/../..';
const vite = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { FIRST, KINDS, choose, kql, rowsOf } = await vite.ssrLoadModule('/src/iocs.ts');
await vite.close();
const d = JSON.parse(fs.readFileSync(root + '/data/iocs.json', 'utf8')), rows = rowsOf(d), now = Date.parse(d.date), page = 'https://huntartex.com/playbook/iocs/';
const all = choose(rows, { ...FIRST, sure: [2, 1, 0] }, d, now), make = (r, way) => kql(r, d, { tool: '', way, shared: true, now, page });
const out = { stems: Object.values(d.stems), kinds: {}, whole: {} };
for (const way of ['lists', 'defender', 'sentinel']) {
  out.whole[way] = make(all, way).code;
  for (const k of Object.keys(KINDS)) { const m = make(all.filter((r) => r.k === k), way); (out.kinds[k] ??= { values: m.lists[0].values })[way] = m.code; }
}
process.stdout.write(JSON.stringify(out));
