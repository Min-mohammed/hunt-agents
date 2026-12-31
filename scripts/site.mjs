// Puts the finished files where a web server expects them: dist-site/, for Azure Static Web Apps.
// "/playbook/" is the playbook in one file. "/" is the home page, or the console with the playbook in it if site.config.json has it switched on.
// Every page of the playbook is there at an address of its own too, such as /scenarios/ai-services/, for search engines and links.
// Run "npm run build" first.
import fs from 'node:fs';
import path from 'node:path';
import { hashesOf, site } from './head.mjs';

const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'dist-site');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'dist-web'), out, { recursive: true });
const below = fs.readFileSync(path.join(out, 'playbook/tokens/index.html'), 'utf8');
if (site.console) fs.copyFileSync(path.join(root, 'dist-ai/index.html'), path.join(out, 'index.html'));
fs.copyFileSync(path.join(root, 'dist-docs/index.html'), path.join(out, 'playbook/index.html'));

// The console carries its own content security policy. The playbook has none, and it shares an address with the console here,
// so the server sends one: only the scripts in that file run. The pages below /playbook/ get the same header.
// They can send feedback to the inbox, so it has that one address in it. The playbook in one file has no code that uses it.
// They bring their scripts as files, so it has 'self' in it. Each of those pages has a stricter policy of its own.
const GONE = { '/reference/dart-guidance': '/reference/sources/', ...(!site.public && { '/reference/source/': '/reference/limits/' }) };
// the rules to import. The Azure portal opens them from its own page, so it has to be allowed to read them
const FILES = ['azure', 'aws', 'gcp'].map((c) => `sentinel-${c}.json`);
for (const f of FILES) fs.copyFileSync(path.join(root, 'detections', f), path.join(out, 'detections', f));
const hashes = [...new Set([...hashesOf(fs.readFileSync(path.join(out, 'playbook/index.html'), 'utf8')), ...hashesOf(below)])];
const playbook = ["default-src 'none'", `script-src 'self' ${hashes.join(' ')}`, "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "img-src 'self' data:", `connect-src ${site.feedback || "'none'"}`, "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'"].join('; ');
fs.writeFileSync(path.join(out, 'staticwebapp.config.json'), JSON.stringify({
  globalHeaders: {
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  },
  responseOverrides: { 404: { rewrite: '/404.html' } },
  routes: [
    { route: '/playbook*', headers: { 'Content-Security-Policy': playbook } },
    ...FILES.map((f) => ({ route: `/detections/${f}`, headers: { 'Access-Control-Allow-Origin': '*' } })),
    // the name of these files changes with their content, so a browser never has to ask for them twice
    { route: '/assets/*', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
    { route: '/llms.txt', headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
    // pages that went away on purpose, and where their readers go now
    ...Object.entries(GONE).map(([from, to]) => ({ route: from.endsWith('/') ? from.slice(0, -1) : `${from}*`, redirect: to, statusCode: 301 })),
  ],
}, null, 2) + '\n');
console.log(`dist-site: / and /playbook/, ${hashes.length} scripts of the playbook allowed by hash`);
