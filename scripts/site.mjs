// Puts the finished files where a web server expects them: dist-site/, for Azure Static Web Apps.
// "/" is the console with the AI guide and the playbook in it, and "/playbook/" is the playbook alone. Run "npm run build" first.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'dist-site');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'playbook'), { recursive: true });
fs.copyFileSync(path.join(root, 'dist-ai/index.html'), path.join(out, 'index.html'));
fs.copyFileSync(path.join(root, 'dist-docs/index.html'), path.join(out, 'playbook/index.html'));

// The console carries its own content security policy. The playbook has none, and it shares an address with the console here,
// so the server sends one: only the scripts in that file run, and it talks to nobody.
const hashes = [...fs.readFileSync(path.join(out, 'playbook/index.html'), 'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
const playbook = ["default-src 'none'", `script-src ${hashes.join(' ')}`, "style-src 'unsafe-inline'", 'font-src data:', 'img-src data:', "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'"].join('; ');
fs.writeFileSync(path.join(out, 'staticwebapp.config.json'), JSON.stringify({
  globalHeaders: {
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  },
  routes: [{ route: '/playbook*', headers: { 'Content-Security-Policy': playbook } }],
}, null, 2) + '\n');
console.log(`dist-site: / and /playbook/, ${hashes.length} scripts of the playbook allowed by hash`);
