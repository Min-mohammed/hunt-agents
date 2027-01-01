// Writes the KQL that somebody's own list becomes, for own.py: node tests/iocs/own-make.mjs > FILE
import { createServer } from 'vite';
const root = import.meta.dirname + '/../..';
const vite = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { ORDER, as, search } = await vite.ssrLoadModule('/src/own.ts');
await vite.close();
const ID = (n) => `aaaaaaaa-1111-4222-8333-00000000000${n}`;
const V = { ip: ['45.9.1.2', '2001:db8::1'], range: ['45.9.148.0/24'], domain: ['evil.top'], url: ['https://files.bad.net/run.sh?a=1'], path: ['/api/v1/shell'], email: ['spam@evil.top'], account: ['dana@evil.top'], person: [ID(1)], app: [ID(2)], sp: [ID(3)], mi: [ID(4)], key: ['AKIAIOSFODNN7EXAMPLE'], computer: ['kali-01'],
  sha256: ['e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'], sha1: ['da39a3ee5e6b4b0d3255bfef95601890afd80709'], md5: ['d41d8cd98f00b204e9800998ecf8427e'], file: ['C:\\Users\\Public\\My Files\\a.exe'], task: ['WinDefUpd'], image: ['ghcr.io/evil/agent'], ua: ['python-requests/2.31.0'], word: ['artexagent', 'odd "quoted" \\word'] };
const all = ORDER.flatMap((k) => V[k].map((o) => ({ o, k }))), now = Date.now(), t = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' '), from = t(now - 30 * 864e5), to = t(now + 864e5), out = { kinds: {}, whole: {} };
for (const way of ['defender', 'sentinel']) {
  out.whole[way] = search(all, way, from, to);
  for (const k of ORDER) (out.kinds[k] ??= { values: V[k].map((o) => as(o, k)) })[way] = search(all.filter((i) => i.k === k), way, from, to);
}
process.stdout.write(JSON.stringify(out));
