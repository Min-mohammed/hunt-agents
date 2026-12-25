// The console with live reload at http://localhost:8400/. Add --docs for the playbook alone, or --ai for the console with the AI guide.
import { execSync, spawn } from 'node:child_process';
import path from 'node:path';
const cwd = path.resolve(import.meta.dirname, '..'), env = { ...process.env, OFFLINE: '1', ...(process.argv.includes('--docs') ? {} : { CONSOLE: '1' }), ...(process.argv.includes('--ai') ? { AI: '1' } : {}) };
execSync('node scripts/compile.mjs', { cwd, env, stdio: 'inherit' });
spawn('npx', ['vite', '--port', '8400', '--strictPort', '--host', 'localhost'], { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' });
