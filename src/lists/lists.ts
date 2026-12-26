import containSource from './contain.ps1?raw';
import undoSource from './undo.ps1?raw';
import { zip } from './zip';

/** What a list can hold. The names are the ones the PowerShell uses. */
export type Kind = 'user' | 'app' | 'identity' | 'vm' | 'webapp' | 'vault' | 'storage' | 'other';
export interface Act { id: string; t: string; d: string; risk: 'reversible' | 'disruptive' | 'irreversible'; on: boolean; page: string }
export interface KindInfo { one: string; many: string; icon: string; acts: Act[] }

const roles = (page: string): Act => ({ id: 'roles', t: 'Remove Azure roles', d: 'Direct roles in every subscription you can see, and entries on vault access lists. Roles and vault access that come from a group, and roles in Entra ID, are listed for you to remove.', risk: 'disruptive', on: true, page });
/** In the order the script works: people and apps first, then what they could reach. */
export const KINDS: Record<Kind, KindInfo> = {
  user: { one: 'user', many: 'users', icon: 'user', acts: [
    { id: 'disable', t: 'Disable the account', d: 'No new sign-ins.', risk: 'disruptive', on: true, page: '/k3/disable' },
    { id: 'revoke', t: 'End its sessions', d: 'Refresh tokens and session cookies stop working.', risk: 'disruptive', on: true, page: '/k2/revoke' },
    { id: 'password', t: 'Set a random password', d: 'For cloud accounts. You give the person a new one later.', risk: 'irreversible', on: false, page: '/s10/reset' },
    { id: 'onprem', t: 'Disable it in Active Directory too', d: 'For synced accounts. Run it on a computer in the domain, with the ActiveDirectory module. It also resets the password twice.', risk: 'irreversible', on: false, page: '/k3/sync' },
    { id: 'devices', t: 'Disable the devices it registered', d: 'Ends sign-ins that come from those devices.', risk: 'disruptive', on: false, page: '/k2/revoke' },
    roles('/k5/strip'),
  ] },
  app: { one: 'app', many: 'apps', icon: 'app', acts: [
    { id: 'disable', t: 'Disable it', d: 'No new tokens in your tenant. Apps that Microsoft owns are skipped.', risk: 'disruptive', on: true, page: '/s2/disable' },
    roles('/s2/strip'),
    { id: 'owners', t: 'Remove its owners', d: 'An owner can add a new secret at any time.', risk: 'reversible', on: true, page: '/s2/creds' },
    { id: 'credentials', t: 'Delete its secrets and certificates', d: 'Also its federated credentials. Save the evidence first.', risk: 'irreversible', on: false, page: '/s2/creds' },
  ] },
  identity: { one: 'managed identity', many: 'managed identities', icon: 'tag', acts: [
    roles('/s1/strip'),
    { id: 'permissions', t: 'Remove its Microsoft Graph permissions', d: 'And its permissions on any other API.', risk: 'disruptive', on: true, page: '/k5/strip' },
  ] },
  vm: { one: 'virtual machine', many: 'virtual machines', icon: 'vm', acts: [
    { id: 'isolate', t: 'Cut it off the network', d: 'A rule set that denies all traffic. Connections that are already open can stay open. If Defender for Endpoint is on the machine, isolate it there instead.', risk: 'disruptive', on: true, page: '/s18/isolate' },
    { ...roles('/s1/strip'), d: 'What its managed identities may do, in every subscription you can see. An identity it shares with other resources loses them there too.' },
    { id: 'stop', t: 'Stop it', d: 'You lose what is in memory, so capture that first.', risk: 'irreversible', on: false, page: '/k7/compute' },
  ] },
  webapp: { one: 'web app', many: 'web apps and functions', icon: 'web', acts: [
    { id: 'stop', t: 'Stop it, with its slots', d: 'The site is down until you start it. Its admin site (Kudu) can keep running.', risk: 'disruptive', on: true, page: '/k7/compute' },
    { id: 'passwords', t: 'Turn off publishing passwords', d: 'And replace the one that exists. The old one can’t be brought back.', risk: 'irreversible', on: true, page: '/s4/basic' },
    { ...roles('/s4/strip'), d: 'What its managed identities may do, in every subscription you can see. An identity it shares with other resources loses them there too.' },
  ] },
  vault: { one: 'key vault', many: 'key vaults', icon: 'vault', acts: [
    { id: 'close', t: 'Close it to the internet', d: 'Private endpoints keep working. Trusted Microsoft services are refused too.', risk: 'disruptive', on: true, page: '/s1/network' },
  ] },
  storage: { one: 'storage account', many: 'storage accounts', icon: 'db', acts: [
    { id: 'close', t: 'Close it to the internet', d: 'Private endpoints keep working. Trusted Microsoft services are refused too.', risk: 'disruptive', on: true, page: '/s7/network' },
    { id: 'refuse', t: 'Refuse its keys', d: 'Account keys, and SAS links signed with them, stop working.', risk: 'disruptive', on: true, page: '/s7/sharedkey' },
    { id: 'renew', t: 'Renew its keys', d: 'Both keys, and the ones behind user delegation SAS links. The new keys are never shown.', risk: 'irreversible', on: false, page: '/s7/rotate' },
  ] },
  other: { one: 'other resource', many: 'other resources', icon: 'cloud', acts: [
    { id: 'close', t: 'Turn off public access', d: 'For any service that has the setting, such as databases, registries and AI services. It reads the setting back to check.', risk: 'disruptive', on: true, page: '/k7/data' },
  ] },
};
export const ORDER = Object.keys(KINDS) as Kind[];
export type Choice = Record<Kind, string[]>;
export const DEFAULTS = Object.fromEntries(ORDER.map((k) => [k, KINDS[k].acts.filter((a) => a.on).map((a) => a.id)])) as Choice;

// ---------- reading a list ----------
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Only the characters that Entra ID allows in a sign-in name, so nothing else can reach a script. */
const UPN = /^[A-Za-z0-9_][A-Za-z0-9.'_!#^~&+%=-]*@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const ARM = /^\/subscriptions\/[0-9a-f-]{36}\/resourceGroups\/[\p{L}\p{N}_.()-]+\/providers\/[A-Za-z]+(\.[A-Za-z]+)+(\/[\p{L}\p{N}_.()-]+\/[\p{L}\p{N}_.()-]+)+$/iu;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export const isGuid = (s: string) => GUID.test(s);

export interface Item { kind: Kind; ref: string; line: number }
export interface Skipped { line: number; text: string; why: string }
export interface Reading { items: Item[]; skipped: Skipped[]; twice: number }

/** Turns "Key vault", "vm" or "microsoft.web/sites" into a kind. The PowerShell has the same rules, and the tests compare the two. */
export function kindOf(text: string): Kind | '' {
  const s = text.replace(/[^A-Za-z/.]/g, '').toLowerCase();
  if (/microsoft\.keyvault\/vaults$|^(key)?vaults?$/.test(s)) return 'vault';
  if (/microsoft\.storage\/storageaccounts$|^storage(accounts?)?$/.test(s)) return 'storage';
  if (/microsoft\.compute\/virtualmachines$|^(vms?|virtualmachines?|machines?)$/.test(s)) return 'vm';
  if (/microsoft\.web\/sites$|^(webapps?|functionapps?|appservices?|sites?)$/.test(s)) return 'webapp';
  if (/managedidentit|userassignedidentit|^(mi|identity|identities)$/.test(s)) return 'identity';
  if (/^(microsoft\.graph\.serviceprincipal|apps?|applications?|enterpriseapp(lication)?s?|serviceprincipals?|spn?s?|appregistrations?)$/.test(s)) return 'app';
  if (/^(microsoft\.graph\.user|users?|guests?|members?|accounts?|people|person)$/.test(s)) return 'user';
  if (/^(others?|resources?|microsoft\.[a-z]+\/[a-z/]+)$/.test(s)) return 'other';
  return '';
}
/** One row of cells, with quotes read the way Excel writes them. */
function table(text: string): { line: number; cells: string[] }[] {
  const src = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/^(\s*)"?#TYPE .*/, '$1');
  const first = src.trimStart().split('\n', 1)[0];
  const split = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ',';
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [], cell = '', quoted = false, line = 1, start = 1;
  const push = () => { cells.push(cell.trim()); cell = ''; };
  const end = () => { push(); if (cells.some(Boolean)) rows.push({ line: start, cells }); cells = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') line++;
    if (quoted) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === split) push();
    else if (c === '\n') { end(); start = line; }
    else cell += c;
  }
  end();
  return rows;
}
const COLUMNS: Record<'user' | 'app' | 'identity' | 'azure', string[]> = {
  user: ['userprincipalname', 'upn', 'objectid', 'id', 'principalid', 'userid', 'signinname', 'username', 'user', 'email', 'mail', 'emailaddress', 'name'],
  app: ['appid', 'applicationid', 'applicationclientid', 'clientid', 'objectid', 'id', 'principalid', 'serviceprincipalid', 'app'],
  identity: ['principalid', 'objectid', 'id', 'resourceid', 'clientid', 'appid'],
  azure: ['resourceid', 'id', 'resource', 'name', 'resourcename'],
};
const usable = (kind: Kind, v: string) => (kind === 'user' ? GUID.test(v) || UPN.test(v) : kind === 'app' ? GUID.test(v) : kind === 'identity' ? GUID.test(v) || ARM.test(v) : ARM.test(v));
/** The ID of a vault itself, and not of a secret inside it: closing a part of something would close nothing. */
const inside = (kind: Kind, v: string) => ['vault', 'storage', 'vm', 'webapp'].includes(kind) && ARM.test(v) && (v.split('/').length !== 9 || kindOf(v.split('/').slice(6, 8).join('/')) !== kind);
const TYPES = ['type', 'kind', 'resourcetype', 'objecttype', 'usertype'];
const SHOW = (cells: string[]) => cells.filter(Boolean).join(', ').slice(0, 90);

/** Reads a .csv file from the portal, a list somebody typed, or a column copied out of Excel. */
export function readList(text: string, everything: Kind | '' = ''): Reading {
  const items: Item[] = [], skipped: Skipped[] = [], seen = new Set<string>();
  let twice = 0;
  if (text.startsWith('PK\u0003\u0004')) return { items, skipped: [{ line: 1, text: 'An Excel workbook', why: 'Save it as CSV in Excel first: File, Save As, CSV UTF-8.' }], twice };
  if (/\u0000/.test(text.slice(0, 2000))) return { items, skipped: [{ line: 1, text: 'Not a text file', why: 'Save the list as CSV or as plain text first.' }], twice };
  const add = (kind: Kind, ref: string, line: number) => {
    const key = `${kind}|${ref.toLowerCase()}`;
    if (seen.has(key)) { twice++; return; }
    seen.add(key);
    items.push({ kind, ref, line });
  };
  const rows = table(text);
  if (!rows.length) return { items, skipped, twice };
  const known = (v: string) => GUID.test(v) || UPN.test(v) || ARM.test(v);
  const keys = rows[0].cells.map((c) => c.replace(/[^A-Za-z0-9]/g, '').toLowerCase());
  const named = !rows[0].cells.some(known) && keys.some((k) => [...TYPES, ...Object.values(COLUMNS).flat()].includes(k));
  for (const { line, cells } of named ? rows.slice(1) : rows) {
    const row = new Map<string, string>();
    cells.forEach((v, i) => { const k = named ? keys[i] || `c${i}` : `c${i}`; if (v && !row.has(k)) row.set(k, v); });
    const all = [...row.values()];
    let kind: Kind | '' = '';
    for (const k of TYPES) kind ||= kindOf(row.get(k) ?? '');
    if (!named) for (const v of all) kind ||= kindOf(v);
    const id = all.find((v) => ARM.test(v));
    if (id && (!kind || kind === 'other')) { const p = id.split('/'); kind = kindOf(`${p[6]}/${p[7]}`); }
    const said = named && !kind ? TYPES.map((k) => row.get(k)).find(Boolean) : '';
    if (said && !everything) { skipped.push({ line, text: SHOW(all), why: `“${said.slice(0, 40)}” isn’t a type this page knows. Use user, app, identity, vault, storage, vm, webapp or other.` }); continue; }
    if (said) kind = everything;
    // With column names, only a column that is about the user counts. Somebody named as an owner or a creator is not on the list
    if (!kind && (named ? COLUMNS.user.map((k) => row.get(k) ?? '') : all).some((v) => UPN.test(v))) kind = 'user';
    if (!kind && (row.has('appid') || row.has('applicationclientid'))) kind = 'app';
    kind ||= everything;
    if (!kind) {
      skipped.push({ line, text: SHOW(all), why: all.some((v) => GUID.test(v)) ? 'An ID on its own doesn’t say what it is. Choose it under “Everything is”, or add a Type column.' : 'Not a sign-in name, an ID or a resource. Add a Type column, or choose it under “Everything is”.' });
      continue;
    }
    const parts = all.filter((v) => inside(kind as Kind, v)), right = all.some((v) => ARM.test(v) && !parts.includes(v));
    if (parts.length && (!named || !right)) for (const v of parts) skipped.push({ line, text: v, why: `This isn’t the ID of a ${KINDS[kind].one} itself, but of something else or of a part of it.` });
    if (parts.length && !right) continue;
    if (!named) {
      const people = all.filter((v) => UPN.test(v)), things = all.filter((v) => ARM.test(v) && !parts.includes(v)), ids = people.length ? [] : all.filter((v) => GUID.test(v));
      const many = [people, things, ids].find((x) => x.length > 1);
      if (many) { for (const v of many) if (usable(kind, v)) add(kind, v, line); continue; }
    }
    const order = COLUMNS[kind === 'user' || kind === 'app' || kind === 'identity' ? kind : 'azure'];
    let ref = [...order.map((k) => row.get(k) ?? ''), ...(named && kind === 'user' ? [] : all)].find((v) => usable(kind as Kind, v) && !parts.includes(v));
    if (!ref && order === COLUMNS.azure) ref = [...['name', 'resourcename', 'resource', 'id'].map((k) => row.get(k) ?? ''), ...(!named || all.length === 1 ? all : [])].find((v) => NAME.test(v) && !(!named && kindOf(v)));
    if (ref) add(kind, ref, line);
    else skipped.push({ line, text: SHOW(all), why: kind === 'user' ? 'No sign-in name or object ID in a column for it.' : kind === 'app' ? 'No application ID. Names alone aren’t safe, because two apps can share one.' : kind === 'identity' ? 'No object ID or resource ID.' : 'No resource ID or name.' });
  }
  return { items, skipped, twice };
}

// ---------- writing the scripts ----------
export interface Safety { tenant: string; keep: string[] }
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
/** Keeps the parts of the source that belong to this script. Parts are marked with #@if and #@end, and don't nest. */
function cut(source: string, tags: Set<string>) {
  let on = true;
  return source.split(/\r?\n/).filter((l) => {
    const m = /^#@(if|end)\s*(.*)$/.exec(l);
    if (!m) return on;
    on = m[1] === 'end' || m[2].trim().split(' ').some((t) => tags.has(t));
    return false;
  });
}
const fill = (text: string, values: Record<string, string>) => text.replace(/__([A-Z]+)__/g, (all, k) => values[k] ?? all);
const settings = (s: Safety) => ({ TENANT: isGuid(s.tenant) ? s.tenant : '', KEEP: [...new Set(s.keep.filter(isGuid))].map(quote).join(', ') });
const inAzure = (k: Kind) => k !== 'user' && k !== 'app' && k !== 'identity';
const chosen = (c: Choice, kinds: Kind[]) => kinds.map((k) => `    ${k.padEnd(8)} = @(${KINDS[k].acts.filter((a) => c[k].includes(a.id)).map((a) => quote(a.id)).join(', ')})`).join('\n');
const tidy = (lines: string[]) => lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

/** The script with the list inside it, as one block without empty lines, so that a console runs all of it or none of it. */
export function pasteScript(items: Item[], c: Choice, s: Safety, run: boolean): string {
  const kinds = ORDER.filter((k) => c[k].length && items.some((i) => i.kind === k));
  if (!kinds.length) return '';
  const tags = new Set<string>(['paste', ...kinds]);
  if (kinds.some((k) => inAzure(k) || c[k].includes('roles')) || items.some((i) => i.kind === 'identity' && i.ref.startsWith('/'))) tags.add('azure');
  const list = kinds.map((k) => `    ${k} = @(\n${items.filter((i) => i.kind === k).map((i) => `        ${quote(i.ref)}`).join('\n')}\n    )`).join('\n');
  return fill(cut(containSource, tags).filter((l) => l.trim()).join('\n') + '\n', { ...settings(s), RUN: run ? '$true' : '$false', DO: chosen(c, kinds), LIST: list });
}
/** The script that reads a .csv file on their own server. It can take any list, so it holds every part. */
export const fileScript = (c: Choice, s: Safety) => fill(tidy(cut(containSource, new Set(['file', 'azure', ...ORDER]))), { ...settings(s), DO: chosen(c, ORDER) });
export const undoFile = (s: Safety) => fill(tidy(cut(undoSource, new Set(['file']))), settings(s));
export const undoPaste = (s: Safety, run: boolean) => fill(cut(undoSource, new Set(['paste'])).filter((l) => l.trim()).join('\n') + '\n', { ...settings(s), RUN: run ? '$true' : '$false' });

/** The list the page read, in the shape the .csv script likes best. */
export const toCsv = (items: Item[]) => 'Type,Id\r\n' + items.map((i) => `${i.kind},${i.ref}`).join('\r\n') + '\r\n';
/** Names that can't belong to anyone, in case somebody runs it as it is. */
export const TEMPLATE = [
  'Type,Id',
  'user,name@example.com',
  'app,00000000-0000-0000-0000-000000000000',
  'identity,00000000-0000-0000-0000-000000000000',
  'vault,example-vault',
  'storage,examplestorage',
  'vm,/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/example-group/providers/Microsoft.Compute/virtualMachines/example-vm',
  'webapp,example-app',
  'other,example-sql-server',
].join('\r\n') + '\r\n';
/** Line ends for Notepad, and a mark for Windows PowerShell 5.1, which otherwise takes anything beyond ASCII for an old code page. */
export const forWindows = (text: string) => (/[^\x00-\x7f]/.test(text) ? '\ufeff' : '') + text.replace(/\r?\n/g, '\r\n');
/** Everything for their own server in one file. Claude's viewer saves a .zip and refuses a .ps1, so this works in both places. */
export const kit = (items: Item[], c: Choice, s: Safety) => zip({
  'contain-from-list.ps1': forWindows(fileScript(c, s)),
  'undo-containment.ps1': forWindows(undoFile(s)),
  [items.length ? 'list.csv' : 'list-template.csv']: forWindows(items.length ? toCsv(items) : TEMPLATE),
});
