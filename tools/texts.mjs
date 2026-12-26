// node tools/texts.mjs SITE: writes every PowerShell script that people can take from the site into check/text. SITE is a copy of the main branch, after "npm ci" and "npm run build".
// The values are made up. Nothing here belongs to anybody
import fs from 'node:fs'; import path from 'node:path';
const repo = path.resolve(process.argv[2]), out = path.join(import.meta.dirname, '../check/text');
const { createServer } = await import(path.join(repo, 'node_modules/vite/dist/node/index.js'));
const v = await createServer({ configFile: false, root: repo, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { scripts, scriptKit } = await v.ssrLoadModule('/src/lists/scripts.ts'), L = await v.ssrLoadModule('/src/lists/lists.ts'); await v.close();
const write = (folder, name, bytes) => { fs.mkdirSync(path.join(out, folder), { recursive: true }); fs.writeFileSync(path.join(out, folder, path.basename(name)), bytes); };
// what they download: .zip files without compression
const unzip = (zip, folder) => { const b = Buffer.from(zip); let i = 0, n = 0; while (b.readUInt32LE(i) === 0x04034b50) { const size = b.readUInt32LE(i + 18), name = b.readUInt16LE(i + 26), at = i + 30 + name + b.readUInt16LE(i + 28); write(folder, b.toString('utf8', i + 30, i + 30 + name), b.subarray(at, at + size)); i = at + size; n++; } return n; };
fs.rmSync(out, { recursive: true, force: true });
const pages = JSON.parse(fs.readFileSync(repo + '/src/gen/site.json', 'utf8')).pages.map((p) => JSON.parse(fs.readFileSync(`${repo}/src/gen/pages/${p.id}.json`, 'utf8')));
console.log(unzip(scriptKit(scripts(pages, { AD_ADMIN: 'ir-admin', AD_BREAKGLASS: 'ir-glass', RESPONDER_IP: '10.0.0.5' })), 'onprem'), 'files in the download for on-premises');
console.log(unzip(L.kit([], L.DEFAULTS, { tenant: 'cccccccc-0000-4000-8000-000000000001', keep: ['99999999-0000-4999-8999-000000000001'] }), 'list'), 'files in the download for a list of your own');
// and each block on a page
let n = 0;
for (const f of fs.readdirSync(repo + '/content').filter((x) => x.endsWith('.md'))) {
  let i = 0; for (const m of fs.readFileSync(`${repo}/content/${f}`, 'utf8').matchAll(/^```powershell([^\n]*)\n([\s\S]*?)^```$/gm)) { if (/file=[\w-]+\.ps1/.test(m[1])) continue; write('page', `${f.slice(0, -3)}-${++i}.ps1`, m[2].replace(/\r?\n/g, '\r\n')); n++; }
}
console.log(n, 'blocks on pages');
