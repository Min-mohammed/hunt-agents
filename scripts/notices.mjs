// Writes data/notices.json: every library that ends up inside the build, with its licence. It doesn't write content/57-notices.md: keep that page in step with it.
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), list = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2])) : [];
const seen = new Map();
for (const id of list) {
  const m = id.split('node_modules/').pop().match(/^(@[^/]+\/[^/]+|[^/]+)/); if (!id.includes('node_modules/') || !m) continue;
  const dir = id.slice(0, id.lastIndexOf('node_modules/')) + 'node_modules/' + m[1]; if (seen.has(dir) || !fs.existsSync(dir + '/package.json')) continue;
  const p = JSON.parse(fs.readFileSync(dir + '/package.json')), f = fs.readdirSync(dir).find((x) => /^(licen[cs]e|copying)/i.test(x));
  const text = f ? fs.readFileSync(path.join(dir, f), 'utf8') : '';
  // lucide-react has a second licence below a line of dashes, for the icons from Feather. Its owner is not an owner of the first one
  const who = [...text.split(/^---\s*$/m)[0].matchAll(/^\s*(copyright\s+(?:\(c\)|©)?.*)$/gim)].map((x) => x[1].trim()).filter((x) => !/copyright notice|copyright holders?\b(?!.*\d)|\[yyyy\]/i.test(x));
  seen.set(dir, { name: p.name, version: p.version, licence: typeof p.license === 'string' ? p.license : p.license?.type ?? 'see package', who: [...new Set(who)].join('; ') || (typeof p.author === 'string' ? p.author : p.author?.name) || 'its contributors', text });
}
const all = [...new Map([...seen.values()].map((x) => [x.name, x])).values()].sort((a, b) => a.name.localeCompare(b.name)), by = Object.groupBy(all, (x) => x.licence);
fs.writeFileSync(path.join(root, 'data/notices.json'), JSON.stringify(all, null, 1));
console.log(all.length, 'libraries:', Object.entries(by).map(([k, v]) => `${k} ${v.length}`).join(', '));
for (const x of all) console.log(' ', x.name, x.version, '|', x.licence, '|', x.who.slice(0, 90));
