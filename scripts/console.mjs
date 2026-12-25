// Builds the console into one file. "node scripts/console.mjs" makes dist-console/index.html,
// and "node scripts/console.mjs ai" makes dist-ai/index.html, the same console with the optional AI guide in it.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ai = process.argv[2] === 'ai', root = path.resolve(import.meta.dirname, '..'), dir = ai ? 'dist-ai' : 'dist-console', out = path.join(root, dir, 'index.html');
if (ai && !fs.existsSync(path.join(root, 'src/ai'))) { console.log('There is no AI guide in this copy, so there is nothing to build.'); process.exit(0); }
const env = { CONSOLE: '1', AI: ai ? '1' : '' }, run = (cmd, more = {}) => execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env, ...more } }).toString();
run('node scripts/compile.mjs');
run(`npx vite build --outDir ${dir}`, { OFFLINE: '1' });

let html = fs.readFileSync(out, 'utf8');
const swap = (a, b) => { if (!html.includes(a)) throw new Error(`Not in the page: ${a.slice(0, 60)}`); html = html.replace(a, () => b); };
swap('  Hunt Agents. Use at your own risk.\n  You and your organization are solely responsible for how you use the queries, scripts, commands and steps in this file.',
  `  Hunt Agents Console${ai ? ' with AI guide' : ''}. Use at your own risk.\n  This page can change a Microsoft Entra ID and Azure tenant when you sign in, unlock it and approve a change.\n${ai ? '  If you connect an AI, parts of the case are sent to the service you chose. An AI can be wrong. It can’t change anything.\n' : ''}  You and your organization are solely responsible for everything you do with it.`);
swap('<title>Hunt Agents</title>', `<title>Hunt Agents Console${ai ? ' with AI guide' : ''}</title>`);
swap('content="A containment playbook for ARTEX-type intrusions in Microsoft Azure and Entra ID."', 'content="Hunt, contain and prove it, when an AI agent is loose in your Azure and Entra ID tenant."');
swap('This playbook needs JavaScript.', 'This console needs JavaScript.');

// Only the scripts in this file may run, and the page may talk to Microsoft and to nobody else. The browser enforces both.
// The AI build may also reach the addresses in src/ai/hosts.json, and what you add with AI_HOSTS="https://ai.example.com".
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
const MICROSOFT = ['https://login.microsoftonline.com', 'https://graph.microsoft.com', 'https://management.azure.com', 'https://api.loganalytics.azure.com'];
const own = (process.env.AI_HOSTS ?? '').split(/[\s,]+/).filter(Boolean);
for (const h of own) if (!/^https?:\/\/(\*\.)?[a-z0-9.-]+(:(\d+|\*))?$/i.test(h)) throw new Error(`AI_HOSTS: ${h} isn't an address such as https://ai.example.com`);
const HOSTS = [...MICROSOFT, ...(ai ? [...JSON.parse(fs.readFileSync(path.join(root, 'src/ai/hosts.json'), 'utf8')), ...own] : [])];
const csp = ["default-src 'none'", `script-src ${scripts.join(' ')}`, "style-src 'unsafe-inline'", 'font-src data:', 'img-src data:', `connect-src ${HOSTS.join(' ')}`, "form-action 'none'", "base-uri 'none'"].join('; ');
swap('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer" content="no-referrer" />`);
fs.writeFileSync(out, html);
console.log(`${dir}/index.html  ${(html.length / 1e6).toFixed(2)} MB, ${scripts.length} scripts allowed by hash`);
