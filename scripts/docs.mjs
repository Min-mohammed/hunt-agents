// Builds the playbook alone into one file: dist-docs/index.html
import { execSync } from 'node:child_process';
import path from 'node:path';
const cwd = path.resolve(import.meta.dirname, '..'), run = (cmd, env = {}) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } });
run('node scripts/compile.mjs');
run('npx vite build --outDir dist-docs', { OFFLINE: '1' });
console.log('dist-docs/index.html');
