// Somebody who has never used AWS, Azure or Google Cloud has to be able to run every script: each one says where, and the guide behind it exists.
import fs from 'node:fs';
import yaml from 'yaml';
const root = import.meta.dirname + '/..';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const site = json(root + '/src/gen/site.json'), { at, places } = yaml.parse(fs.readFileSync(root + '/data/places.yaml', 'utf8'));
const pages = Object.fromEntries(site.pages.map((p) => [p.id, json(`${root}/src/gen/pages/${p.id}.json`)]));

const codes = [];
const walk = (id, x) => { if (Array.isArray(x)) x.forEach((y) => walk(id, y)); else if (x && typeof x === 'object') { if (x.k === 'code') codes.push({ id, ...x }); else Object.values(x).forEach((y) => walk(id, y)); } };
for (const [id, p] of Object.entries(pages)) walk(id, p.blocks);
const RUNS = ['powershell', 'bash', 'azurecli', 'sql', 'kql'], quiet = (c) => at[c.id] === 'none' || at[c.id]?.[c.t] === 'none';
ok(codes.length > 200, 'the scripts were found', codes.length);
ok(codes.every((c) => c.w || !RUNS.includes(c.l) || quiet(c)), 'every script and search says where to run it', codes.filter((c) => !c.w && RUNS.includes(c.l) && !quiet(c)).map((c) => `${c.id}: ${c.t}`));
ok(codes.every((c) => !c.w || site.places[c.w]), 'and that place has steps', codes.filter((c) => c.w && !site.places[c.w]).map((c) => c.w));
ok(Object.values(places).every((p) => p.t && p.open?.length > 0 && p.paste && p.bad), 'each place says how to open it, how to start, and what to do when it refuses', Object.keys(places).filter((k) => !(places[k].t && places[k].open?.length && places[k].paste && places[k].bad)));
const dead = Object.entries(places).filter(([, p]) => { const [id, h] = p.g.split('/'); return !pages[id] || !pages[id].toc.some((t) => t.url === '#' + h); });
ok(!dead.length, 'each leads to a part of a guide that exists', dead.map(([k, p]) => `${k}: ${p.g}`));

// a script goes with the place its language belongs to
const FITS = { powershell: /^(azure-(pwsh|graph|graph-ad)|ps7|m365|win-|arc-here|vmware|pc)/, azurecli: /^azure-(bash|kube)/, bash: /^(aws-(shell|org|kube|machine)|gcp-(shell|machine)|azure-(bash|kube)|linux-here|arc-here|github|pc)/, sql: /^(aws-athena|gcp-sql|azure-sql|db-here)/, kql: /^kql-/ };
ok(codes.every((c) => !c.w || !FITS[c.l] || FITS[c.l].test(c.w)), 'and it is a place where that language runs', codes.filter((c) => c.w && FITS[c.l] && !FITS[c.l].test(c.w)).map((c) => `${c.id}: ${c.t}: ${c.l} in ${c.w}`));
const other = { aws: /^(gcp|azure)-/, gcp: /^(aws|azure)-/ };
ok(codes.every((c) => { const e = site.pages.find((p) => p.id === c.id).env; return !c.w || e.length > 1 || !other[e[0]]?.test(c.w); }), 'never in another cloud');

// the words in the guides are the words that the scripts say
const guides = ['how', 'aws-how', 'gcp-how', 'onprem-how', 'other-how'], text = (id) => JSON.stringify(pages[id].blocks);
ok(guides.every((g) => pages[g]), 'a guide for each environment', guides.filter((g) => !pages[g]));
const said = (dir, re) => fs.readdirSync(root + '/' + dir).filter((f) => re.test(f)).map((f) => fs.readFileSync(`${root}/${dir}/${f}`, 'utf8')).join('\n');
const SAYS = { 'aws-how': [said('shell', /^aws-/), ['Practice run', 'STOPPED, nothing was changed', 'FAILED', 'STILL ON', 'Not finished', '"$RUN" = undo', 'KEEP=']], 'gcp-how': [said('shell', /^gcp-/), ['Practice run', 'STOPPED, nothing was changed', "isn't one of the service accounts of", 'FAILED', 'STILL ON', 'Not finished', '"$RUN" = undo']], 'onprem-how': [said('powershell', /./), ['Use Windows PowerShell', 'Open PowerShell as administrator', 'NOT YET', 'NO ANSWER', 'FAILED', 'LOCKED', 'NOT READ']] };
for (const [g, [scripts, words]] of Object.entries(SAYS)) ok(words.every((w) => scripts.includes(w)), `${g}: the messages it explains are in the scripts`, words.filter((w) => !scripts.includes(w)));
ok(text('aws-how').includes('AWSCloudShellFullAccess') && text('gcp-how').includes('Authorize') && text('how').includes('UseDeviceCode'), 'the first obstacles of each cloud are named');
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
