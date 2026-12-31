// The searches on "How to recognize ARTEX": the names it was seen with are found, and a shop that sells ceiling coating isn't.
// The script for Linux runs on sample logs, plain and compressed. The patterns of the other three are tried on the same names.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const md = fs.readFileSync(import.meta.dirname + '/../content/52c-recognize.md', 'utf8');
const code = (start) => md.match(new RegExp('^```\\w+ title="' + start + '[^\\n]*\\n([\\s\\S]*?)\\n```$', 'm'))[1];

// from the reports that the page names
const YES = ['artex-enrich/1.0', 'antifox-enrich/1.0', 'norma/0.4', 'artex/1.0', 'artx/1.0', 'artex-audit/1.0', 'ARTEX-worker/1.0', 'Mozilla/5.0 (X11; Linux x86_64) artex-i28722', 'artex-auth-pentest', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ARTeX-authorized-pentest', 'Mozilla/5.0 ARTeX', 'Mozilla/5.0 (compatible; ArtExVerify/1.0)', 'scopeweaver', 'Mozilla/5.0 (compatible; artx)', 'ArtexFleet-Recon/1.0', 'Mozilla/5.0 (spa-api-recon spider)', 'artx-3probe'];
const NO = ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0', 'SmartexBot/1.0', 'cartexpress/2', 'curl/8.18.0', 'normal/1.0', 'panorma/2', 'smartxml/1', '-'];

const splunk = new RegExp(code('Splunk').match(/match\(agent, "([^"]+)"\)/)[1]);
const sigma = [...code('Sigma').matchAll(/\|re\|i: '([^']+)'/g)].map((m) => new RegExp(m[1], 'i'));
const es = code('Elastic'), rlike = new RegExp(`^(?:${es.match(/RLIKE "([^"]+)"/)[1]})$`), like = [...es.matchAll(/ LIKE "([^"]+)"/g)].map((m) => new RegExp(`^${m[1].replaceAll('*', '.*')}$`));
for (const [name, hit] of [['Splunk', (a) => splunk.test(a.toLowerCase())], ['Sigma', (a) => sigma.some((r) => r.test(a))], ['Elastic', (a) => [rlike, ...like].some((r) => r.test(a.toLowerCase()))]]) {
  ok(YES.every(hit), `${name}: finds every name`, YES.filter((a) => !hit(a)));
  ok(!NO.some(hit), `${name}: leaves other visitors alone`, NO.filter(hit));
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recognize-'));
const script = code('On the Linux web server');
const run = (sub) => execFileSync('bash', ['-c', script.replace('sudo find /var/log/nginx /var/log/apache2 /var/log/httpd', `find ${dir}/${sub} ${dir}/missing`)], { encoding: 'utf8' }).trim().split('\n');
const line = (ip, url, status, agent) => `${ip} - - [30/Dec/2026:10:00:00 +0000] "GET ${url} HTTP/1.1" ${status} 5 "https://example.com/?q=artex" "${agent}"\n`;
for (const d of ['a', 'clean', 'empty']) fs.mkdirSync(path.join(dir, d));
fs.writeFileSync(path.join(dir, 'a/access.log'), YES.map((a, i) => line(`10.0.0.${i + 1}`, '/', i % 2 ? 404 : 200, a)).join('') + NO.map((a, i) => line(`10.0.1.${i + 1}`, '/products/artex-ceiling', 200, a)).join('') + line('10.0.2.1', '/zzzrandom12345', 404, 'curl/8') + line('10.0.2.2', '/users/zz_no_such_user_9f3a', 404, 'curl/8') + line('10.0.2.3', '/pizzza/123', 200, 'curl/8'));
fs.writeFileSync(path.join(dir, 'a/ssl_access.log.2.gz'), gzipSync(line('10.0.0.1', '/again', 200, YES[0])));
fs.writeFileSync(path.join(dir, 'a/error.log'), 'artex/1.0\n');
fs.writeFileSync(path.join(dir, 'clean/access_log'), line('10.0.1.1', '/', 200, NO[0]));
const out = run('a'), has = (ip, ...parts) => out.some((l) => l.split('\t')[1] === ip && parts.every((p) => l.includes(p)));
ok(YES.every((a, i) => has(`10.0.0.${i + 1}`, 'ARTEX NAME', a)), 'Linux: finds every name', out);
ok(has('10.0.0.1', 'requests 2', 'ANSWERED 2') && has('10.0.0.2', 'requests 1', 'ANSWERED 0'), 'Linux: reads compressed logs too, and counts what was answered', out.slice(0, 3));
ok(has('10.0.2.1', 'MADE-UP NAME') && has('10.0.2.2', 'MADE-UP NAME'), 'Linux: points out made-up names');
ok(out.length === YES.length + 2, 'Linux: leaves everything else alone', out.filter((l) => /10\.0\.1\.|10\.0\.2\.3/.test(l)));
ok(run('clean').join() === 'Nothing found in 1 lines.', 'Linux: says so when there is nothing', run('clean'));
ok(run('empty')[0].startsWith('NO LOGS'), 'Linux: no logs is not the same as nothing found', run('empty'));
fs.rmSync(dir, { recursive: true });
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
