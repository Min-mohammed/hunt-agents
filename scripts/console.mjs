// Builds the console into one file. "node scripts/console.mjs" makes dist-console/index.html,
// and "node scripts/console.mjs ai" makes dist-ai/index.html, the same console with the optional AI guide in it.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { esc, hashesOf, head } from './head.mjs';

const ai = process.argv[2] === 'ai', root = path.resolve(import.meta.dirname, '..'), dir = ai ? 'dist-ai' : 'dist-console', out = path.join(root, dir, 'index.html');
if (ai && !fs.existsSync(path.join(root, 'src/ai'))) { console.log('There is no AI guide in this copy, so there is nothing to build.'); process.exit(0); }
const env = { CONSOLE: '1', AI: ai ? '1' : '' }, run = (cmd, more = {}) => execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env, ...more } }).toString();
if (ai) run('node scripts/web.mjs server');
run('node scripts/compile.mjs');
run(`npx vite build --outDir ${dir}`, { OFFLINE: '1' });

let html = fs.readFileSync(out, 'utf8');
const swap = (a, b) => { if (!html.includes(a)) throw new Error(`Not in the page: ${a.slice(0, 60)}`); html = html.replace(a, () => b); };
swap('  Hunt ARTEX. Use at your own risk.\n  You and your organization are solely responsible for how you use the queries, scripts, commands and steps in this file.',
  `  Hunt ARTEX Console${ai ? ' with AI guide' : ''}. Use at your own risk.\n  This page can change a Microsoft Entra ID and Azure tenant when you sign in, unlock it and approve a change.\n${ai ? '  If you connect an AI, parts of the case are sent to the service you chose. An AI can be wrong. It can’t change anything.\n' : ''}  You and your organization are solely responsible for everything you do with it.`);
swap("in plain words.\"", "in plain words. With a console that signs in to your Azure and Entra ID tenant.\"");
swap('This playbook needs JavaScript.', 'This console needs JavaScript.');

// The AI build is the home page of the live site. Google reads the first 2 MB of a page, and this one is far bigger. So the home page
// stands in it as plain text and links, before the scripts. The app takes its place as soon as it has loaded.
if (ai) {
  const { render } = await import(pathToFileURL(path.join(root, 'dist-server/server.js')).href), home = await render('/');
  swap('<title>Hunt ARTEX</title>', `<title>${esc(home.title)}</title>`);
  // links to pages lead to the ones that can be found. The way into the console stays in this file, wherever it is opened
  const text = home.html.replaceAll('href="/#', 'href="#').replace(/href="\/(?!\/)/g, `href="${home.url}`);
  const [, app] = html.match(/(<script type="module"[\s\S]*?<\/script>)/);
  swap(app, '');
  swap('</body>', `  ${app}\n  </body>`);
  swap('<div id="app"><noscript>', `<div id="app"><div id="first">${text}</div><noscript>`);
  // somebody who comes for another page, or back from signing in, shouldn't see the home page first
  // this file loads nothing from anywhere, so no picture for the home screen of a phone either
  swap('</head>', `  ${head({ ...home, type: 'website' }).replace(/ *<link rel="apple-touch-icon"[^>]*>\n/, '')}\n    <script>if (/^#\\/.|[#&](code|error)=/.test(location.hash)) document.documentElement.dataset.elsewhere = ''</script>\n    <style>[data-elsewhere] #first { display: none }</style>\n  </head>`);
} else swap('<title>Hunt ARTEX</title>', '<title>Hunt ARTEX Console</title>');

// Only the scripts in this file may run, and the page may talk to Microsoft and to nobody else. The browser enforces both.
// The AI build may also reach the addresses in src/ai/hosts.json, and what you add with AI_HOSTS="https://ai.example.com".
const scripts = [...new Set(hashesOf(html))];
const MICROSOFT = ['https://login.microsoftonline.com', 'https://graph.microsoft.com', 'https://management.azure.com', 'https://api.loganalytics.azure.com', 'https://api.security.microsoft.com'];
const own = (process.env.AI_HOSTS ?? '').split(/[\s,]+/).filter(Boolean);
for (const h of own) if (!/^https?:\/\/(\*\.)?[a-z0-9.-]+(:(\d+|\*))?$/i.test(h)) throw new Error(`AI_HOSTS: ${h} isn't an address such as https://ai.example.com`);
const HOSTS = [...MICROSOFT, ...(ai ? [...JSON.parse(fs.readFileSync(path.join(root, 'src/ai/hosts.json'), 'utf8')), ...own] : [])];
const csp = ["default-src 'none'", `script-src ${scripts.join(' ')}`, "style-src 'unsafe-inline'", 'font-src data:', 'img-src data:', `connect-src ${HOSTS.join(' ')}`, "form-action 'none'", "base-uri 'none'"].join('; ');
swap('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer" content="no-referrer" />`);
fs.writeFileSync(out, html);
console.log(`${dir}/index.html  ${(html.length / 1e6).toFixed(2)} MB, ${scripts.length} scripts allowed by hash`);
