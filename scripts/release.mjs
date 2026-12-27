// "node scripts/release.mjs" puts the finished files in built/, with their checksums.
// "node scripts/release.mjs --check" changes nothing and fails if built/ isn't what this source makes. Run "npm run build" first.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { site } from './head.mjs';

const root = path.resolve(import.meta.dirname, '..'), check = process.argv.includes('--check');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const files = [...(site.console ? [['dist-ai', 'hunt-agents-ai.html'], ['dist-console', 'hunt-agents-console.html']] : []), ['dist-docs', 'hunt-agents-docs.html']].map(([dir, name]) => ({ name, made: fs.readFileSync(path.join(root, dir, 'index.html')), at: path.join(root, 'built', name) }));
const list = files.map((f) => `${sha(f.made)}  ${f.name}\n`).join(''), sums = path.join(root, 'built/SHA256SUMS');
if (check) {
  const same = files.map((f) => ({ ...f, ok: fs.existsSync(f.at) && f.made.equals(fs.readFileSync(f.at)) }));
  for (const f of same) console.log(`${f.ok ? 'same     ' : 'DIFFERENT'}  ${sha(f.made)}  ${f.name}`);
  const listed = fs.readFileSync(sums, 'utf8') === list;
  if (!listed) console.log('DIFFERENT  built/SHA256SUMS');
  if (!listed || same.some((f) => !f.ok)) { console.log('\nbuilt/ isn’t what this source makes. If you changed the source, run "npm run release" and commit built/ with it.'); process.exit(1); }
  console.log('\nThe files in built/ were made from this source.');
} else {
  for (const f of files) fs.writeFileSync(f.at, f.made);
  fs.writeFileSync(sums, list);
  process.stdout.write(list);
}
