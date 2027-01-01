import type { Row, Table } from './types';

/** Tens of thousands of made-up log rows for the practice tenant: one attack, and the everyday work around it. They are made when a hunt asks for them, always the same ones, in the columns that the real queries return. */
type Line = [t: number, plane: string, who: string, op: string, target: string, ip: string, out: string];
const H = 36e5, SUB = '/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/resourcegroups/rg-app/providers/', BLOB = 'https://stappprod.blob.core.windows.net/', KV = 'https://kv-app-prod.vault.azure.net/secrets', GRAPH = 'https://graph.microsoft.com/v1.0/', ARM = 'Resource Manager';
const APP = '33333333-aaaa-4aaa-8aaa-000000000003', MI = '44444444-aaaa-4aaa-8aaa-000000000004', SAM = '11111111-aaaa-4aaa-8aaa-000000000001', NAME: Record<string, string> = { [APP]: 'contoso-deploy', [MI]: '', [SAM]: 'sam.ortiz@contoso.com' };
/** The address that the practice case begins with, a second one, and one that nobody knows yet */
const A = '198.51.100.24', B = '198.51.100.61', C = '203.0.113.77', OFFICE = '203.0.113.20';
const rng = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** `zero` is the moment that the other practice results call 00:00 */
function attack(zero: number): Line[] {
  const r = rng(7), out: Line[] = [], at = (hm: string) => { const [h, m, s = 0] = hm.split(':').map(Number); return zero + h * H + m * 6e4 + s * 1e3; }, one = (t: number, ...x: [string, string, string, string, string, string]) => void out.push([t, ...x]);
  const many = (n: number, from: string, to: string, f: (i: number) => [string, string, string, string, string, string]) => { const a = at(from), b = at(to); for (let i = 0; i < n; i++) one(Math.round(a + ((i + r()) / n) * (b - a)), ...f(i)); };
  const arm = (t: number, op: string, target: string, ip = A, end = 'Success') => { one(t, ARM, APP, op, SUB + target, ip, 'Start'); one(t + 9000 + r() * 9e4, ARM, APP, op, SUB + target, ip, end); };
  const kinds = ['users', 'groups', 'applications', 'servicePrincipals', 'directoryRoles', 'devices', 'sites'], tail = ['', '/owners', '/memberOf', '/appRoleAssignments'];
  const graph = (n: number, a: string, b: string, ip: string, end?: string) => many(n, a, b, (i) => ['Microsoft Graph', APP, 'GET', `${GRAPH}${kinds[Math.floor((i / n) * 6.99)]}/aaaaaaaa-0000-4000-8000-${String(1000 + i).padStart(12, '0')}${tail[i % 4]}`, ip, end ?? (r() < 0.04 ? '429' : r() < 0.07 ? '403' : '200')]);
  many(14, '1:05', '1:11', () => ['User sign-in', SAM, 'Microsoft Azure CLI', 'Windows Azure Service Management API', A, '50076']);
  many(4, '1:13', '1:15', (i) => ['Device logon', SAM, 'RemoteInteractive', 'build01', A, i < 2 ? 'LogonFailed' : 'LogonSuccess']);
  many(3, '1:50', '1:51', () => ['App sign-in', APP, 'Token issued', 'Microsoft Graph', A, '7000215']);
  ['Windows Azure Service Management API', 'Microsoft Graph', 'Azure Key Vault', 'Azure Storage', 'Azure DevOps'].forEach((t, i) => one(at('1:52') + i * 2e4, 'App sign-in', APP, 'Token issued', t, A, '0'));
  graph(1840, '1:54', '2:09', A);
  ['vm-web01', 'vm-web02', 'vm-web03', 'vm-web04', 'vm-web05', 'vm-web06'].forEach((v, i) => arm(at('2:00') + i * 24e4, 'MICROSOFT.COMPUTE/VIRTUALMACHINES/RUNCOMMAND/ACTION', 'microsoft.compute/virtualmachines/' + v));
  arm(at('2:26'), 'MICROSOFT.COMPUTE/VIRTUALMACHINES/EXTENSIONS/WRITE', 'microsoft.compute/virtualmachines/vm-web02/extensions/customscript');
  ['app-portal0', 'app-portal1', 'app-portal2'].forEach((v, i) => arm(at('2:28') + i * 15e3, 'MICROSOFT.WEB/SITES/PUBLISHXML/ACTION', 'microsoft.web/sites/' + v));
  arm(at('2:30'), 'MICROSOFT.CONTAINERSERVICE/MANAGEDCLUSTERS/LISTCLUSTERADMINCREDENTIAL/ACTION', 'microsoft.containerservice/managedclusters/aks-prod');
  arm(at('2:31'), 'MICROSOFT.STORAGE/STORAGEACCOUNTS/LISTKEYS/ACTION', 'microsoft.storage/storageaccounts/stappprod');
  many(2, '2:34', '2:34:20', () => ['Key Vault', MI, 'SecretList', KV, A, '200']);
  many(143, '2:34:30', '2:37', (i) => ['Key Vault', MI, 'SecretGet', `${KV}/s${i}`, A, i % 29 === 28 ? '403' : '200']);
  one(at('3:03'), 'Entra ID', APP, 'Add service principal credentials', 'contoso-deploy', '', 'success');
  one(at('3:04'), 'Entra ID', APP, 'Update application – Certificates and secrets management ', 'contoso-deploy', '', 'success');
  arm(at('3:06'), 'MICROSOFT.AUTHORIZATION/ROLEASSIGNMENTS/WRITE', 'microsoft.authorization/roleassignments/ra-7c1');
  // from a second address, which is not on the board when the practice case begins
  many(4, '3:31', '3:32', () => ['App sign-in', APP, 'Token issued', 'Azure Storage', B, '0']);
  many(1430, '3:33', '3:52', (i) => ['Storage', MI, 'GetBlob', `${BLOB}customers/export/${String(i).padStart(5, '0')}.json`, B, '200']);
  arm(at('3:58'), 'MICROSOFT.AUTHORIZATION/LOCKS/DELETE', 'microsoft.storage/storageaccounts/stappprod/providers/microsoft.authorization/locks/keep', B);
  ['vm-web01', 'vm-web02', 'vm-web03'].forEach((v, i) => { arm(at('4:01') + i * 4e4, 'MICROSOFT.COMPUTE/SNAPSHOTS/WRITE', `microsoft.compute/snapshots/${v}-copy`, B); arm(at('4:05') + i * 3e4, 'MICROSOFT.COMPUTE/SNAPSHOTS/BEGINGETACCESS/ACTION', `microsoft.compute/snapshots/${v}-copy`, B); });
  many(204, '4:12', '4:18', (i) => ['Storage', MI, 'DeleteBlob', `${BLOB}backups/db/${String(i).padStart(4, '0')}.bak`, B, '202']);
  arm(at('4:21'), 'MICROSOFT.DATAPROTECTION/BACKUPVAULTS/BACKUPINSTANCES/DELETE', 'microsoft.dataprotection/backupvaults/bv-prod/backupinstances/vm-db01', B, 'Failure');
  // and from one that only the known IOCs give away, by the names that the tool leaves behind
  many(3, '4:30', '4:31', () => ['App sign-in', APP, 'Token issued', 'Windows Azure Service Management API', C, '0']);
  for (let i = 0; i < 10; i++) arm(at('4:32') + i * 3e4, 'MICROSOFT.RESOURCES/DEPLOYMENTS/WRITE', 'microsoft.resources/deployments/artex-probe-' + (50120 + i), C);
  many(9, '4:38', '4:40', (i) => ['Storage', MI, 'PutBlob', `${BLOB}uploads/artex-verify-${i + 1}.txt`, C, '201']);
  many(22, '4:40', '4:43', (i) => ['Storage', MI, 'GetBlob', `${BLOB}hr/contracts/${String(i).padStart(3, '0')}.pdf`, C, '200']);
  return out.sort((x, y) => x[0] - y[0]);
}
/** An ordinary row of an ordinary day */
function usual(r: () => number, t: number): Line {
  const x = r(), d = new Date(t), h = d.getUTCHours(), office = h >= 7 && h < 18, ip = '10.20.1.' + (4 + Math.floor(r() * 6)), any = (l: string[]) => l[Math.floor(r() * l.length)];
  if (office && x < 0.1) return x < 0.065 ? [t, 'Microsoft Graph', SAM, 'GET', GRAPH + any(['me/messages', 'me/calendarView', 'me/drive/root/children', 'me/chats']), OFFICE, '200'] : [t, 'User token refresh', SAM, any(['Microsoft Teams', 'Microsoft Office', 'OneDrive SyncEngine']), any(['Microsoft Graph', 'Office 365 Exchange Online', 'Office 365 SharePoint Online']), OFFICE, '0'];
  if (x < 0.13) return [t, 'Key Vault', MI, 'SecretGet', KV + any(['/db-conn', '/smtp-key', '/maps-key']), ip, '200'];
  if (x < 0.17) return [t, 'Managed identity sign-in', MI, 'Token issued', any(['Azure Storage', 'Azure Key Vault']), '', '0'];
  if (x < 0.19) return [t, 'App sign-in', APP, 'Token issued', 'Windows Azure Service Management API', OFFICE, '0'];
  if (x < 0.205) return [t, ARM, APP, 'MICROSOFT.RESOURCES/DEPLOYMENTS/WRITE', `${SUB}microsoft.resources/deployments/release-${1400 + Math.floor(t / H) % 200}`, OFFICE, 'Success'];
  const f = `${BLOB}uploads/${d.toISOString().slice(0, 10).replaceAll('-', '/')}/${String(Math.floor(r() * 2500)).padStart(5, '0')}.pdf`;
  return x < 0.3 ? [t, 'Storage', MI, 'PutBlob', f, ip, '201'] : [t, 'Storage', MI, 'GetBlob', f, ip, r() < 0.01 ? '404' : '200'];
}
const ALL = { 'footprint.s': 21_400, 'footprint.x': 127_000 };
let first = 0;
/** What one of the big hunts finds in the practice tenant. `lines` are the filters that were put into the query, which only a real engine could read, so the page filters here as well. The clock stands at the first hunt, so the same event has the same time in every result. */
export function bigTable(key: string, kql: string): Table | undefined {
  if (!/^(footprint|from-ip)\.[sx]$/.test(key)) return;
  const now = (first ||= Date.now()), zero = now - 6.5 * H, time = key.endsWith('.s') ? 'TimeGenerated' : 'Timestamp', lines = attack(zero).filter((l) => l[0] < now), take = Number(/\|\s*take\s+(\d+)\s*$/.exec(kql.trimEnd())?.[1]) || Infinity, iso = (t: number) => new Date(t).toISOString();
  if (key.startsWith('from-ip')) {
    const ips = new Set([...(/let attacker_ips = dynamic\(\[([^\]]*)\]\)/.exec(kql)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1])), l = lines.filter((x) => ips.has(x[5]));
    return { cols: [time, 'Plane', 'Identity', 'ObjectId', 'Operation', 'Target', 'SourceIp', 'Outcome'], rows: l.slice(0, take).map(([t, Plane, who, Operation, Target, SourceIp, Outcome]): Row => ({ [time]: iso(t), Plane, Identity: Plane === 'Device logon' ? 'CONTOSO\\sam.ortiz' : /sign-in/.test(Plane) ? NAME[who] : '', ObjectId: Plane === 'Device logon' ? '' : who, Operation, Target, SourceIp, Outcome })) };
  }
  const total = ALL[key as keyof typeof ALL], r = rng(1000), from = now - 6.9 * 864e5, n = total - lines.length, rest: Line[] = [];
  for (let i = 0; i < n; i++) rest.push(usual(r, Math.floor(from + ((i + r()) / n) * (now - 3e5 - from))));
  const l = [...rest, ...lines.filter((x) => x[1] !== 'Device logon')].sort((a, b) => a[0] - b[0]), id = time === 'Timestamp' ? 'Identity' : 'ObjectId';
  return { cols: [time, 'Plane', id, 'Operation', 'Target', 'SourceIp', 'Outcome'], rows: (/\n\| where /.test(kql.slice(kql.lastIndexOf('| sort by'))) ? l : l.slice(0, take)).map(([t, Plane, who, Operation, Target, SourceIp, Outcome]): Row => ({ [time]: iso(t), Plane, [id]: who, Operation, Target, SourceIp, Outcome })) };
}
