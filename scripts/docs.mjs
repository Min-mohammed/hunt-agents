// Builds the playbook alone into one file: dist-docs/index.html
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { site } from './head.mjs';
const cwd = path.resolve(import.meta.dirname, '..'), run = (cmd, env = {}) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } });
run('node scripts/compile.mjs');
run('npx vite build --outDir dist-docs', { OFFLINE: '1' });
// The live site has every page of this file at an address of its own. This tells search engines to list those, and not this copy.
const out = path.join(cwd, 'dist-docs/index.html');
fs.writeFileSync(out, fs.readFileSync(out, 'utf8').replace('</title>', () => `</title>\n    <link rel="canonical" href="${site.url}/" />`));
console.log('dist-docs/index.html');
