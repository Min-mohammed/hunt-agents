import { load } from '#pages';
import { ageOf, TOOLS, rowsOf as iocRows, usable, type IocData } from '../iocs';
import { as } from '../own';
import { getOwn } from '../state';
import { flag, notesOf, rolesOf, rowsOf, sigsOf, timesOf, val, watch, type Big, type Notes, type Watch } from './big';
import { edit, getCase, log, uid } from './case';
import { isGuid, isIp, kindOf, type Who } from './clues';
import { HUNTS } from './hunts';
import type { Case, Entity, Finding, Kind, Mark, Step } from './types';

const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const few = (l: string[], most = 3) => (l.length > most ? `${l.slice(0, most - 1).join(', ')} and ${l.length - most + 1} more` : l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : (l[0] ?? ''));

// ---------- whose IOCs ----------
/** A name from Incident details can be a victim, so only what belongs to an attacker by its nature counts as an IOC */
const THEIRS = new Set(['ip', 'range', 'domain', 'url', 'path', 'sha256', 'sha1', 'md5', 'file', 'task', 'image', 'ua', 'word']), PART = new Set(['url', 'path', 'file', 'task', 'image', 'ua', 'word']);
export interface Ioc { v: string; part?: boolean; from: 'board' | 'own' | 'here' }
/** The attacker's IOCs of this case: addresses confirmed on the board, the ones in Incident details, and those added in a table */
export function attackerIocs(c: Case): Ioc[] {
  const out = new Map<string, Ioc>(), put = (x: Ioc) => { const k = x.v.toLowerCase(); if (x.v && !out.has(k)) out.set(k, x); };
  for (const e of c.entities) if (e.kind === 'ip' && e.verdict === 'confirmed') put({ v: e.ref, from: 'board' });
  if (!c.demo) for (const o of getOwn()) if (THEIRS.has(o.k)) put({ v: as(o.o, o.k), part: PART.has(o.k), from: 'own' });
  for (const v of c.iocs ?? []) put({ v, part: !isIp(v) && !/^\d+\.\d+\.\d+\.\d+\/\d+$/.test(v) && !/^[0-9a-f]{32,64}$/i.test(v), from: 'here' });
  return [...out.values()];
}
let made: { key: string; w: Watch } | undefined;
export function mine(c: Case): Watch {
  const l = attackerIocs(c), key = JSON.stringify(l);
  if (made?.key !== key) made = { key, w: watch(l) };
  return made.w;
}
export interface Known { w: Watch; n: number; date: string; about: Map<string, string> }
let known: Promise<Known> | undefined;
/** The IOCs of the page “Indicators”: the sure ones, without what would find ordinary things. Built once, when somebody asks for them. */
export const knownIocs = () => (known ??= load('iocs').then((p) => {
  const d = p.blocks.find((b) => b.k === 'iocs')!.d as IocData, about = new Map<string, string>(), list: { v: string; part?: boolean }[] = [], now = Date.now();
  for (const r of iocRows(d)) {
    if (r.c < 1 || r.k === 'account' || r.k === 'app') continue;
    const v = usable(r, d, false);
    if (v.length < 5 || about.has(v.toLowerCase())) continue;
    const age = ageOf(r, now).age, s = d.sources[r.s[0]];
    about.set(v.toLowerCase(), `${r.f.map((t) => TOOLS[t]).join(', ')}. ${s.p}${r.d ? `, ${r.d}` : ''}${age === 'old' ? '. It’s old, and an address changes hands' : ''}`);
    list.push({ v, part: PART.has(r.k) });
  }
  return { w: watch(list), n: list.length, date: d.date, about };
}));

const flags = new WeakMap<Big, { m: Watch; k?: Watch; fl: Uint8Array; c?: Case; x?: Notes }>();
/** What the case says about the rows of one result. It is worked out again only when something about it changed. */
export function notes(b: Big, c: Case, k?: Watch): Notes {
  const m = mine(c);
  let f = flags.get(b);
  if (!f || f.m !== m || f.k !== k) flags.set(b, (f = { m, k, fl: flag(b, m, k) }));
  if (!f.x || f.c?.marks !== c.marks || f.c?.steps !== c.steps) { f.x = notesOf(b, c, f.fl); f.c = c; }
  return f.x;
}

export const MARK: Record<Mark, string> = { mal: 'Malicious', sus: 'Suspicious' };
/** The case is saved as one text, so there is an end to how many marks it can hold */
export const AT_ONCE = 20_000;
export function setMarks(sigs: string[], m: Mark | undefined, where: string) {
  const ids = new Set(sigs);
  edit((c) => {
    const marks = { ...c.marks };
    for (const s of ids) if (m) marks[s] = m; else delete marks[s];
    return { marks, steps: c.steps?.map((s) => (s.rows.some((r) => ids.has(r)) ? { ...s, mark: markOf(s.rows, marks) } : s)) };
  });
  log('finding', m ? `${plural(sigs.length, 'row')} marked ${MARK[m].toLowerCase()}` : `Mark taken off ${plural(sigs.length, 'row')}`, { d: where });
}
/** What was marked malicious wins over suspicious when one step holds both */
const markOf = (rows: string[], marks: Record<string, Mark> = {}): Mark | undefined => { let out: Mark | undefined; for (const r of rows) { const m = Object.hasOwn(marks, r) ? marks[r] : undefined; if (m === 'mal') return m; out ??= m; } return out; };
export function addIocs(l: string[]): string[] {
  const c = getCase(), have = new Set(c ? attackerIocs(c).map((x) => x.v.toLowerCase()) : []), fresh = [...new Set(l.map((x) => x.trim().slice(0, 300)).filter((x) => x.length > 3 && !have.has(x.toLowerCase())))];
  if (fresh.length) { edit((x) => ({ iocs: [...(x.iocs ?? []), ...fresh].slice(0, 2000) })); log('finding', `${plural(fresh.length, 'IOC')} added to the attacker’s`, { d: few(fresh, 6) }); }
  return fresh;
}
export const dropIoc = (v: string) => edit((x) => ({ iocs: x.iocs?.filter((y) => y !== v) }));

// ---------- a row as an event ----------
export interface Event { t: number; end: number; plane: string; who: string; op: string; target: string; ip: string; out: string; sig: string }
const OK = /^(0$|2\d\d$|success|succeed|accept|created|ok$|logonsuccess|[1-9]\d* succeeded|yes$)/i;
/** A result without an outcome says nothing about a failure, so it counts as done */
export const worked = (out: string) => !out || out.split(', ').some((x) => OK.test(x.trim()));
const began = (out: string) => /^(start|started)$/i.test(out);
const ID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi;
/** IDs with the names behind them, where the directory knows them */
export const withNames = (v: string, who: Map<string, Who>) => (who.size ? v.replace(ID, (x) => who.get(x.toLowerCase())?.name ?? x) : v);
export function eventOf(b: Big, i: number, who: Map<string, Who>): Event {
  const r = rolesOf(b), at = (c: number) => (c < 0 ? '' : val(b, c, i)), t = timesOf(b)[i], first = (l: number[]) => { for (const c of l) { const v = at(c); if (v) return v; } return ''; };
  return { t, end: r.end < 0 ? t : Date.parse(at(r.end).slice(0, 19).replace(' ', 'T') + 'Z') || t, plane: at(r.plane), who: withNames(first(r.who), who), op: at(r.op), target: first(r.target), ip: first(r.ip), out: at(r.out), sig: sigsOf(b)[i] };
}

// ---------- what an event means ----------
export const STAGES = ['Sign-in', 'Discovery', 'Execution', 'Credential access', 'Persistence', 'Privilege escalation', 'Lateral movement', 'Defense evasion', 'Collection', 'Impact', 'Other'] as const;
/** The tactic that a hunt is about, for results that are no list of events */
const TACTIC: Record<string, (typeof STAGES)[number]> = { 'Initial Access': 'Sign-in', Discovery: 'Discovery', Reconnaissance: 'Discovery', Execution: 'Execution', 'Command and Control': 'Execution', 'Credential Access': 'Credential access', Persistence: 'Persistence', 'Privilege Escalation': 'Privilege escalation', 'Lateral Movement': 'Lateral movement', 'Defense Impairment': 'Defense evasion', Stealth: 'Defense evasion', Collection: 'Collection', Exfiltration: 'Collection', Impact: 'Impact' };
interface Many { ends: string[]; targets: string[]; who: string }
type Meaning = [RegExp, (typeof STAGES)[number], (x: Many) => string, (x: Many) => string, string?];
const files = (x: Many) => plural(x.targets.length, 'file'), box = (x: Many) => { const p = x.targets[0].split('/'); return p[0].startsWith('http') ? `${p[2]?.split('.')[0]}/${p[3] ?? ''}` : x.targets[0]; }, vault = (x: Many) => few([...new Set(x.targets.map((t) => (/^https?:/.test(t) ? t.split('/')[2].split('.')[0] : t.split('/').at(-1)!)))]);
const MEANS: Meaning[] = [
  [/runcommand/i, 'Execution', (x) => `Ran commands on ${few(x.ends)}`, (x) => `run commands on ${few(x.ends)}`],
  [/extensions\/write/i, 'Execution', (x) => `Installed a script extension on ${few([...new Set(x.targets.map((t) => t.split('/').at(-3) ?? t))])}`, () => 'install a script extension'],
  [/publishxml/i, 'Credential access', (x) => `Took the publishing passwords of ${few(x.ends)}`, (x) => `take the publishing passwords of ${few(x.ends)}`],
  [/listcluster\w*credential/i, 'Credential access', (x) => `Took the cluster credentials of ${few(x.ends)}`, (x) => `take the cluster credentials of ${few(x.ends)}`],
  [/listkeys/i, 'Credential access', (x) => `Took the access keys of ${few(x.ends)}`, (x) => `take the access keys of ${few(x.ends)}`],
  [/roleassignments\/write|add member to role/i, 'Privilege escalation', (x) => `Assigned ${plural(x.targets.length, 'role')}`, () => 'assign a role'],
  [/locks\/delete/i, 'Defense evasion', (x) => `Removed ${plural(x.targets.length, 'lock')}`, () => 'remove a lock'],
  [/diagnosticsettings\/delete/i, 'Defense evasion', (x) => `Deleted ${plural(x.targets.length, 'log setting')}`, () => 'delete a log setting'],
  [/snapshots\/write/i, 'Collection', (x) => `Made disk snapshots: ${few(x.ends)}`, () => 'make disk snapshots'], [/begingetaccess/i, 'Collection', (x) => `Made download links for ${few(x.ends)}`, () => 'make download links for disks'],
  [/(protecteditems|backupinstances)\/delete/i, 'Impact', (x) => `Deleted the backups of ${few(x.ends)}`, (x) => `delete the backups of ${few(x.ends)}`],
  [/deployments\/write/i, 'Execution', (x) => `Ran ${plural(x.ends.length, 'deployment')}: ${few(x.ends)}`, () => 'run deployments'],
  [/add service principal cred|certificates and secrets|add password|add keycred/i, 'Persistence', (x) => `Added or changed a secret of ${few(x.targets)}`, () => 'add a secret to an app'],
  [/^Update application/i, 'Persistence', (x) => `Changed the app registration ${few(x.targets)}`, () => 'change an app registration'],
  [/^Secret(Get|List)/i, 'Credential access', (x) => { const n = x.targets.filter((t) => /secrets\/./.test(t)).length; return n ? `Read ${plural(n, 'secret')} from ${vault(x)}` : `Listed the secrets of ${vault(x)}`; }, (x) => `read secrets from ${vault(x)}`, 'secrets'],
  [/^(Key|Certificate)(Get|List|Backup|Sign|Decrypt|Unwrap)/i, 'Credential access', (x) => `Used keys or certificates in ${vault(x)}`, (x) => `use keys or certificates in ${vault(x)}`, 'keys'],
  [/^(GetBlob|ListBlobs|ReadFile)/i, 'Collection', (x) => `Downloaded ${files(x)} from ${box(x)}`, (x) => `download files from ${box(x)}`, 'blobs'],
  [/^Delete(Blob|File|Container)/i, 'Impact', (x) => `Deleted ${files(x)} from ${box(x)}`, (x) => `delete files from ${box(x)}`], [/^Put(Blob|Block|File)/i, 'Other', (x) => `Wrote ${files(x)} to ${box(x)}`, (x) => `write files to ${box(x)}`],
];
const last = (s: string) => s.replace(/\/+$/, '').split('/').pop() || s;
const meaning = (e: Event): Meaning | undefined => {
  if (/device logon|domain logon/i.test(e.plane)) return [/./, 'Lateral movement', (x) => `Logged on to ${few(x.ends)} as ${x.who}`, (x) => `log on to ${few(x.ends)} as ${x.who}`, 'logon'];
  const m = MEANS.find((x) => x[0].test(e.op));
  if (m) return m;
  if (/sign-in|token/i.test(e.plane)) return [/./, 'Sign-in', (x) => `Signed in as ${x.who}${x.targets.length > 1 ? `, to ${plural(x.targets.length, 'service')}` : x.targets[0] ? ` to ${x.targets[0]}` : ''}`, (x) => `sign in as ${x.who}`, 'sign-in'];
  if (/graph/i.test(e.plane) && /^GET$/i.test(e.op)) return [/./, 'Discovery', (x) => `Read through Microsoft Graph: ${few([...new Set(x.targets.map((t) => t.replace(/^https?:\/\/[^/]+\/(v1\.0|beta)\//, '').split(/[/?]/)[0]))])}`, () => 'read through Microsoft Graph', 'graph'];
};
export interface Draft extends Omit<Step, 'id' | 'by'> {}
const iso = (t: number) => new Date(t).toISOString();
/** One step out of the rows behind it */
export function stepOf(l: Event[], f: Pick<Finding, 'hunt' | 'src'>, marks?: Record<string, Mark>): Draft {
  const uniq = (g: (e: Event) => string) => [...new Set(l.map(g).filter(Boolean))], won = l.filter((e) => worked(e.out) && !began(e.out)), lost = l.filter((e) => !worked(e.out) && !began(e.out)), good = won.length > 0, h = HUNTS[f.hunt], m = meaning(l[0]);
  // what was refused wasn't read, so only the targets that worked are counted
  const targets = [...new Set((good ? won : l).map((e) => e.target).filter(Boolean))], who = few(uniq((e) => e.who)), x: Many = { targets: targets.length ? targets : ['something'], ends: targets.length ? [...new Set(targets.map(last))] : ['something'], who: who || 'somebody' };
  const plain = `${h?.t ?? 'Found'}${who ? `: ${who}` : targets.length ? `: ${few(x.ends)}` : ''}`, event = m ?? (l[0].op && l[0].target && /^(footprint|from-ip|client-timeline)$/.test(f.hunt) ? ([/./, 'Other', () => `${last(l[0].op)}: ${few(x.ends)}`, () => last(l[0].op)] as Meaning) : undefined);
  return {
    from: iso(l.reduce((a, e) => Math.min(a, e.t), Infinity)), to: iso(l.reduce((a, e) => Math.max(a, e.end), 0)), n: l.length, bad: lost.length, ...(good || !lost.length ? {} : { no: true }), stage: event?.[1] ?? TACTIC[h?.m.split('>')[0].trim()] ?? 'Other',
    text: (event ? (good || !lost.length ? event[2](x) : `Tried to ${event[3](x)}, and ${lost.every((e) => /^(40[13]|\d{5,}|denied|unauthorized|forbidden)/i.test(e.out)) ? 'was refused' : 'failed'}`) : plain).slice(0, 400), who, ip: few(uniq((e) => e.ip), 4), mark: markOf(l.map((e) => e.sig), marks), hunt: f.hunt, src: f.src, rows: [...new Set(l.map((e) => e.sig))],
  };
}
const GAP = 10 * 60_000;
/** Rows of the same kind, by the same identity, less than ten minutes apart, become one step. What was marked otherwise stands on its own. */
export function bundle(l: Event[], f: Pick<Finding, 'hunt' | 'src'>, marks: Record<string, Mark> = {}): Draft[] {
  const open = new Map<string, Event[]>(), out: Event[][] = [];
  for (const e of [...l].sort((a, b) => a.t - b.t)) {
    const m = meaning(e), k = [e.who, m ? (m[4] ?? m[0].source) : e.op.toLowerCase(), e.ip, m?.[4] === 'sign-in' ? worked(e.out) : '', Object.hasOwn(marks, e.sig) ? marks[e.sig] : ''].join('|'), old = open.get(k);
    if (old && e.t - old.at(-1)!.t < GAP) old.push(e); else { const n = [e]; open.set(k, n); out.push(n); }
  }
  return out.map((x) => stepOf(x, f, marks)).sort((a, b) => (a.from < b.from ? -1 : 1));
}
const inOrder = (l: Step[]) => l.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
export function addSteps(l: Draft[], by: string): string[] {
  const fresh = l.map((s): Step => ({ ...s, id: uid(), by }));
  edit((c) => ({ steps: inOrder([...(c.steps ?? []), ...fresh]) }));
  log('finding', fresh.length === 1 ? `On the attacker’s timeline: ${fresh[0].text}` : `${fresh.length} steps added to the attacker’s timeline`, { d: fresh.length > 1 ? few(fresh.map((s) => s.text), 4) : undefined });
  return fresh.map((s) => s.id);
}
export const patchStep = (id: string, p: Partial<Step>) => edit((c) => ({ steps: inOrder((c.steps ?? []).map((s) => (s.id === id ? { ...s, ...p } : s))) }));
export function dropSteps(ids: string[]): Step[] {
  const gone = (getCase()?.steps ?? []).filter((s) => ids.includes(s.id));
  edit((c) => ({ steps: c.steps?.filter((s) => !ids.includes(s.id)) }));
  return gone;
}
export const putBack = (l: Step[]) => edit((c) => ({ steps: inOrder([...(c.steps ?? []), ...l]) }));
/** What we did meanwhile: the cuts and undos of this case, those of the same quarter of an hour together */
export interface Ours { from: string; to: string; text: string; d: string }
export function ours(c: Case): Ours[] {
  const l = [...c.cuts.filter((k) => k.ran).map((k) => ({ at: k.ran!, t: k.t, u: false })), ...c.log.filter((e) => e.k === 'undo' && !e.bad).map((e) => ({ at: e.at, t: e.t, u: true }))].sort((a, b) => (a.at < b.at ? -1 : 1)), out: (Ours & { l: string[]; u: boolean })[] = [];
  for (const x of l) { const o = out.at(-1); if (o && o.u === x.u && Date.parse(x.at) - Date.parse(o.to) < 15 * 60_000) { o.to = x.at; if (!o.l.includes(x.t)) o.l.push(x.t); } else out.push({ from: x.at, to: x.at, text: '', d: '', l: [x.t], u: x.u }); }
  return out.map(({ from, to, l: t, u }) => ({ from, to, text: u ? `Undid ${plural(t.length, 'change')}` : t.length === 1 ? t[0] : `Made ${plural(t.length, 'cut')}`, d: u || t.length > 1 ? few(t, 5) : '' }));
}

// ---------- the names they reached ----------
export type ThingKind = Kind | 'device';
export interface Reached {
  k: ThingKind; key: string; name: string; /** what the console looks it up by */ ref: string; type: string;
  n: number; ok: number; bad: number; /** rows outside the chosen ones, so normal work probably uses it too */ other: number; from: number; to: number;
  ips: Set<string>; did: Map<string, Set<string>>; tried: Map<string, Set<string>>; on: Set<string>; signed: number; refused: number; acts: number; planes: Set<string>; as: Set<string>; hunts: Set<string>; mark?: Mark;
  /** the rows behind it, for each result: “hunt|source” */ rows: Map<string, Set<string>>;
}
export const SCOPES = { att: 'With the attacker’s IOCs', mal: 'Marked malicious', sus: 'Marked suspicious', known: 'With known IOCs' } as const;
export type Scope = keyof typeof SCOPES;
export const NAMES: Record<ThingKind, [string, string, string]> = { user: ['People', 'person', 'people'], app: ['Service principals', 'service principal', 'service principals'], mi: ['Managed identities', 'managed identity', 'managed identities'], device: ['Devices', 'device', 'devices'], vm: ['Virtual machines', 'virtual machine', 'virtual machines'], vault: ['Key vaults', 'key vault', 'key vaults'], storage: ['Storage accounts', 'storage account', 'storage accounts'], webapp: ['Web apps', 'web app', 'web apps'], resource: ['Other Azure resources', 'resource', 'resources'], ip: ['Addresses they used', 'address', 'addresses'] };
export const ORDER = Object.keys(NAMES) as ThingKind[];
const IDENTITY = new Set<ThingKind>(['user', 'app', 'mi']);
type Thing = Pick<Reached, 'k' | 'name' | 'ref' | 'type'> & { key: string };
const thing = (k: ThingKind, name: string, ref = name, type = '', key = name): Thing => ({ k, name, ref, type, key: `${k}|${key.toLowerCase()}` });
const HOSTS: [RegExp, Kind][] = [[/^https?:\/\/([a-z0-9-]+)\.(?:vault|managedhsm)\.azure\.net/i, 'vault'], [/^https?:\/\/([a-z0-9]+)\.(?:blob|dfs|file|queue|table)\.core\.windows\.net/i, 'storage'], [/^https?:\/\/([a-z0-9-]+)(?:\.scm)?\.azurewebsites\.net/i, 'webapp']];
const TYPES: Record<string, string> = { 'microsoft.containerservice/managedclusters': 'Kubernetes cluster', 'microsoft.recoveryservices/vaults': 'Backup vault', 'microsoft.dataprotection/backupvaults': 'Backup vault', 'microsoft.compute/snapshots': 'Disk snapshot', 'microsoft.compute/disks': 'Disk', 'microsoft.authorization/roleassignments': 'Role assignment' };
/** Nothing to cut on these: they are records of something that was done */
const SKIP = /\/providers\/microsoft\.(resources\/deployments|insights|security|policyinsights)\b/i;
/** The Azure resource, the device or the service behind a target, or nothing */
export function thingOf(v: string, plane = '', device = false): Thing | undefined {
  if (!v) return;
  for (const [r, k] of HOSTS) { const m = r.exec(v); if (m) return thing(k, m[1].toLowerCase(), m[0].toLowerCase()); }
  const m = /^(\/subscriptions\/[^/]+\/resourcegroups\/[^/]+\/providers\/)([^/]+\/[^/]+)\/([^/?\s]+)/i.exec(v);
  if (m) { if (SKIP.test(v)) return; const t = m[2].toLowerCase(), k = kindOf(t); if (t.startsWith('microsoft.managedidentity')) return; return thing(k, m[3], m[0], k === 'resource' ? (TYPES[t] ?? t.split('/')[1]) : ''); }
  if (device || /device logon|domain logon/i.test(plane)) { const d = v.toLowerCase(); return /^[\w-]+(\.[\w.-]+)?$/.test(d) ? thing('device', d) : undefined; }
  if (/^storage$/i.test(plane) && /^[a-z0-9]{3,24}(\/|$)/.test(v)) { const n = v.split('/')[0]; return thing('storage', n, `https://${n}.blob.core.windows.net`); }
}
/** Who is behind a value, by what the directory said about its ID. A value that leads nowhere is left out. */
function personOf(v: string, col: string, who: Map<string, Who>, byName: Map<string, Who>): Thing | undefined {
  if (!v) return;
  const w = who.get(v.toLowerCase()) ?? byName.get(v.toLowerCase()) ?? byName.get(v.split('\\').at(-1)!.toLowerCase());
  if (w) return w.ms ? undefined : thing(w.kind, w.name, w.ref, '', w.ref);
  if (/^[\w.+'#-]+@[\w-]+\.[\w.-]+$/.test(v)) return thing('user', v.toLowerCase());
  if (isGuid(v) && /object|principal|identity|caller|actor/i.test(col) && !/^0{8}-/.test(v)) return thing('app', v.toLowerCase());
  const d = /^[^\\\s]+\\([^\\\s$]+)$/.exec(v);
  if (d && !/^(nt authority|nt service|window manager|font driver host)\\/i.test(v)) return thing('user', v.toLowerCase(), d[1]);
}
const DID: [RegExp, (n: number) => string, string][] = [
  [/runcommand/i, () => 'ran commands on it', 'run commands on it'], [/extensions\/write/i, () => 'installed a script extension', 'install a script extension'], [/publishxml/i, () => 'took its publishing passwords', 'take its publishing passwords'], [/listcluster/i, () => 'took its cluster credentials', 'take its cluster credentials'], [/listkeys/i, () => 'took its access keys', 'take its access keys'],
  [/locks\/delete/i, () => 'removed its delete lock', 'remove its delete lock'], [/roleassignments\/write/i, () => 'assigned it', 'assign it'], [/snapshots\/write/i, () => 'made this copy of a disk', 'copy a disk'], [/begingetaccess/i, () => 'made a download link for it', 'make a download link for it'], [/(protecteditems|backupinstances)\/delete/i, () => 'deleted backups in it', 'delete the backups in it'],
  [/^SecretGet/i, (n) => `read ${plural(n, 'secret')}`, 'read secrets'], [/^SecretList/i, () => 'listed its secrets', 'list its secrets'], [/^(GetBlob|ReadFile)/i, (n) => `downloaded ${plural(n, 'file')}`, 'download files'], [/^ListBlobs/i, () => 'listed its files', 'list its files'], [/^Put(Blob|Block|File)/i, (n) => `wrote ${plural(n, 'file')}`, 'write files'], [/^Delete(Blob|File)/i, (n) => `deleted ${plural(n, 'file')}`, 'delete files'], [/interactive|logon|network|batch|service|unlock/i, () => 'logged on to it', 'log on to it'],
];
const didOf = (op: string) => DID.findIndex((d) => d[0].test(op));
/** What they did with a name, in one line */
export function story(e: Reached): string {
  const say = (k: string, n: number, try_: boolean) => { const d = DID[Number(k)]; return d ? (try_ ? d[2] : d[1](n)) : try_ ? k : `${k}`; };
  let l: string[];
  if (e.k === 'ip') l = [e.as.size ? `used as ${few([...e.as])}` : 'seen in these rows'];
  else if (IDENTITY.has(e.k)) l = [e.signed && `signed in ${plural(e.signed, 'time')}`, e.on.size && `logged on to ${few([...e.on])}`, e.acts && `made ${plural(e.acts, 'request')}${e.planes.size ? ` to ${few([...e.planes])}` : ''}`, e.refused && `${plural(e.refused, 'sign-in')} refused`].filter((x) => typeof x === 'string');
  else { const sure = [...e.did].filter(([k]) => DID[Number(k)]); l = (sure.length ? sure : [...e.did]).map(([k, s]) => say(k, s.size, false)); if (!l.length && e.tried.size) l = [`tried to ${few([...e.tried].map(([k, s]) => say(k, s.size, true)))}`]; }
  const s = l.join(', ') || `in “${few([...e.hunts].map((h) => HUNTS[h]?.t ?? h), 2)}”`;
  return s[0].toUpperCase() + s.slice(1);
}
export interface Extract { names: Reached[]; rows: number; /** rows that no address came with */ bare: number; deployments: number; directory: number; /** results of which only the first rows are here */ part: number }
/** Takes the names out of the rows that belong to the attacker, in every result of the case. */
export function extract(c: Case, who: Map<string, Who>, scope: Set<Scope>, only?: Set<string>, kn?: Watch): Extract {
  const all = new Map<string, Reached>(), others = new Map<string, number>(), seen = new Set<string>(), dep = new Set<string>(), dir = new Set<string>(), w = mine(c), byName = new Map<string, Who>();
  let rows = 0, bare = 0, part = 0;
  for (const x of who.values()) { byName.set(x.name.toLowerCase(), x); if (x.kind === 'user') byName.set(x.name.split('@')[0].toLowerCase(), x); }
  for (const e of c.entities) if (IDENTITY.has(e.kind)) byName.set(e.name.toLowerCase(), { kind: e.kind, ref: e.ref, name: e.name });
  const get = (t: Thing) => { let e = all.get(t.key); if (!e) all.set(t.key, (e = { ...t, n: 0, ok: 0, bad: 0, other: 0, from: Infinity, to: 0, ips: new Set(), did: new Map(), tried: new Map(), on: new Set(), signed: 0, refused: 0, acts: 0, planes: new Set(), as: new Set(), hunts: new Set(), rows: new Map() })); else if (t.ref.startsWith('/') && !e.ref.startsWith('/')) e.ref = t.ref; return e; };
  for (const f of c.findings) {
    const b = f.state === 'hit' && f.verdict !== 'harmless' ? rowsOf(c, f) : undefined;
    if (!b) continue;
    if (b.more || (b.n < f.n && !b.asked)) part++;
    const r = rolesOf(b), x = notes(b, c, scope.has('known') ? kn : undefined), s = sigsOf(b), t = timesOf(b), at = (k: number, i: number) => (k < 0 ? '' : val(b, k, i)), event = r.op >= 0 && r.end < 0;
    // a column of names is read once for each different text in it, not for each row
    const cols = b.cols.map((name, k) => {
      const person = r.who.includes(k), device = /^(DeviceName|Device|Host|Computer|MachineList|Machine)$/i.test(name), target = r.target.includes(k);
      return b.dict[k].map((v): Thing[] => (v.length > 20_000 ? [] : v.split(', ').slice(0, 200).flatMap((p) => { const y = person ? personOf(p, name, who, byName) : undefined, z = y ? undefined : thingOf(p, '', device); return y ? [y] : z ? [z] : target || person ? [] : /upn|user|account|actor|caller|principal/i.test(name) ? (personOf(p, name, who, byName) ?? []) : []; })));
    }), use = cols.flatMap((l, k) => (l.some((y) => y.length) ? [k] : [])), cell = new Map<string, Thing | undefined>();
    for (let i = 0; i < b.n; i++) {
      const plane = at(r.plane, i), target = r.target.length ? at(r.target[0], i) : '', here: Thing[] = [];
      for (const k of use) here.push(...cols[k][b.codes[k][i]]);
      if (/logon|^storage$/i.test(plane)) { const key = `${plane}|${target}`; if (!cell.has(key)) cell.set(key, thingOf(target, plane)); const d = cell.get(key); if (d) here.push(d); }
      const chosen = only ? only.has(s[i]) : (scope.has('att') && !!(x.fl[i] & 1)) || (scope.has('known') && !!(x.fl[i] & 2)) || (scope.has('mal') && x.mk[i] === 1) || (scope.has('sus') && x.mk[i] === 2), ids = new Set(here.map((y) => y.key));
      if (!chosen) { if (event && !seen.has(s[i])) for (const k of ids) others.set(k, (others.get(k) ?? 0) + 1); if (event && r.ip.length && r.ip.every((k) => !at(k, i))) bare++; continue; }
      // the same event in the results of two hunts is one event, but each can add a name
      const again = event && seen.has(s[i]);
      if (event) seen.add(s[i]);
      if (!again) rows++;
      if (/\/deployments\//i.test(target)) dep.add(target); else if (/^https:\/\/graph\.microsoft\.com/i.test(target)) dir.add(target);
      const out = at(r.out, i), good = worked(out), op = at(r.op, i), ips = r.ip.flatMap((k) => at(k, i).split(', ').filter(isIp)), mark = x.mk[i], start = began(out);
      const done = new Set<string>(), people = here.filter((y) => IDENTITY.has(y.k)).map((y) => y.name);
      for (const y of [...here, ...ips.filter((ip) => w.find(ip) || mark || (scope.has('known') && kn?.find(ip))).map((ip) => thing('ip', ip))]) {
        if (done.has(y.key)) continue;
        done.add(y.key);
        const e = get(y);
        e.hunts.add(f.hunt);
        const from = `${f.hunt}|${f.src}`, sigs = e.rows.get(from); if (sigs) sigs.add(s[i]); else e.rows.set(from, new Set([s[i]]));
        if (mark === 1) e.mark = 'mal'; else if (mark === 2) e.mark ??= 'sus';
        const z = r.end < 0 ? t[i] : Date.parse(at(r.end, i).slice(0, 19).replace(' ', 'T') + 'Z');
        if (t[i] < e.from) e.from = t[i]; if (z > e.to) e.to = z;
        for (const ip of ips) if (e.ips.size < 50) e.ips.add(ip);
        if (again) continue;
        e.n++;
        if (start) continue;
        if (good) e.ok++; else e.bad++;
        if (!event) continue;
        if (e.k === 'ip') people.forEach((p) => e.as.add(p));
        else if (IDENTITY.has(e.k)) { if (/sign-in|token/i.test(plane)) good ? e.signed++ : e.refused++; else if (/logon/i.test(plane)) good ? e.on.add(target) : e.refused++; else if (good) { e.acts++; if (plane) e.planes.add(plane); } }
        else { const d = didOf(op), key = d < 0 ? last(op) || 'seen' : String(d), m = good ? e.did : e.tried; let set = m.get(key); if (!set) m.set(key, (set = new Set())); set.add(target); }
      }
    }
  }
  for (const [k, n] of others) { const e = all.get(k); if (e) e.other = n; }
  const names = [...all.values()].map((e) => ({ ...e, from: Number.isFinite(e.from) ? e.from : 0 })).sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k) || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0) || (a.name < b.name ? -1 : 1));
  return { names, rows, bare, deployments: dep.size, directory: dir.size, part };
}
/** The name on the board that stands for this one */
const host = (n: string) => n.split('.')[0].toLowerCase();
/** A device can stand on the board as itself or as the virtual machine it is */
export const onBoard = (c: Case, e: Reached): Entity | undefined => c.entities.find((x) => e.k === 'device' ? (x.kind === 'device' || x.kind === 'vm') && host(x.name) === host(e.name) : (x.kind === e.k || (e.k === 'app' && x.kind === 'mi')) && (x.ref.toLowerCase() === e.ref.toLowerCase() || x.name.toLowerCase() === e.name.toLowerCase()));

// ---------- from one page to another ----------
/** Rows that another page wants to have shown: the hunt's table opens with just these */
export interface See { hunt: string; src: Finding['src']; t: string; sigs: Set<string> }
let seeNow: See | undefined, pickNow: { sigs: Set<string>; n: number } | undefined;
export const setSee = (x: See | undefined) => void (seeNow = x);
export const takeSee = (hunt: string) => (seeNow?.hunt === hunt ? seeNow : undefined);
/** Names from chosen rows only, until somebody asks for all of them again */
export const setPick = (x: typeof pickNow) => void (pickNow = x);
export const getPick = () => pickNow;
