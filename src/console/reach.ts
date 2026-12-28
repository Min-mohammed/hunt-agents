import { MS } from './clues';
import { API_TAKEOVER, LOOKS, TAKEOVER, weigh, type Level } from './identities';
import type { Case, Kind } from './types';

/**
 * Who can reach what: every name that holds a right, what it opens, and who can sign in as it.
 * This file is the model. It asks Microsoft nothing and changes nothing: reach-read.ts hands it what was read.
 * A right is a line from one name to another. Following the lines forward says what a name opens,
 * following them backward says who can get to it, and both together give the routes to something worth protecting.
 */
export type NodeKind = 'user' | 'group' | 'outsider' | 'app' | 'mi' | 'host' | 'thing' | 'vault' | 'storage' | 'data' | 'sub' | 'tenant' | 'm365';
export type Lane = 'people' | 'apps' | 'hosts' | 'ids' | 'data';
export const LANES: Lane[] = ['people', 'apps', 'hosts', 'ids', 'data'];
export const LANE_NAME: Record<Lane, string> = { people: 'People and outsiders', apps: 'Apps', hosts: 'Machines and services', ids: 'Managed identities', data: 'Secrets and data' };
const LANE_OF: Partial<Record<NodeKind, Lane>> = { user: 'people', group: 'people', outsider: 'people', app: 'apps', host: 'hosts', thing: 'hosts', mi: 'ids', vault: 'data', storage: 'data', data: 'data', m365: 'data' };
export const M365 = 'm365';

export interface Node {
  id: string;
  kind: NodeKind;
  name: string;
  /** what it is, in plain words */
  what: string;
  lane?: Lane;
  /** the frame it sits in: a subscription, or Microsoft 365 */
  home?: string;
  /** how it goes on the board: the kind and the reference that the rest of the console uses */
  ekind?: Kind;
  ref?: string;
  appId?: string;
  upn?: string;
  /** Azure resource ID, lowercase. For a managed identity, the resource it belongs to */
  rid?: string;
  /** Azure resource type, lowercase */
  type?: string;
  /** a managed identity that several resources can use */
  shared?: boolean;
  /** a managed identity of one resource: that resource, in words */
  of?: string;
  guest?: boolean;
  /** an app that is registered in another tenant, so its passwords are kept there */
  foreign?: boolean;
  /** one of those that is Microsoft’s own: it runs in every tenant, and blocking it can stop the service behind it. So it is never cut */
  ms?: boolean;
  off?: boolean;
  /** never cut: the person at the keyboard, or an emergency account. The text says which */
  kept?: string;
  /** how many members a group has, and whether only some of them were read */
  members?: number;
  more?: boolean;
  /** passwords and certificates on an app: how many, how many of them are new, and what they are called */
  creds?: { n: number; fresh: number; names: string[] };
  /** a vault that keeps its own access list. Whoever can change the vault can put itself on it. Missing when the vault's setting wasn't read */
  list?: boolean;
  /** a storage account that hands out keys. Whoever can list them reads everything */
  keys?: boolean;
  /** the strongest thing it opens, by itself or through what it can sign in as */
  level: Level;
  rank: number;
}
/** all: takes over the tenant. be: signs in as the other name. change: can change it. The rest ends there. */
export type Power = 'all' | 'be' | 'change' | 'secrets' | 'data' | 'some' | 'look';
const STRENGTH: Record<Power, number> = { all: 6, be: 5, change: 4, secrets: 3, data: 2, some: 1, look: 0 };
export interface Edge {
  /** the ID of the role assignment, trust or permission behind it, where there is one */
  id: string;
  f: string;
  t: string;
  p: Power;
  /** a few words for an arrow */
  s: string;
  /** a sentence without its subject: "Owns it, so can add a password and sign in as it" */
  d: string;
  /** the expert's name for the right */
  x: string;
  /** the group or the management group it comes through */
  via?: string;
  /** only a part of the target, in words: "resource group rg-app" */
  part?: string;
  /** the Azure scope the right was given at, lowercase */
  scope?: string;
  can?: Can;
  /** eligible: has to be switched on first. condition: limited by a condition that isn't worked out here */
  soft?: 'eligible' | 'condition';
  /** worked out from another right by a rule, not read as a right of its own */
  derived?: boolean;
  rank: number;
}
export interface Graph {
  tenant: { id: string; name: string };
  nodes: Map<string, Node>;
  out: Map<string, Edge[]>;
  inc: Map<string, Edge[]>;
  /** what sits in each subscription: machines, identities, vaults, storage */
  bySub: Map<string, Node[]>;
  /** what couldn't be read, or was read only in part. Shown on the page, so nobody takes a gap for a clean result */
  notes: string[];
  /** how many there are in the tenant, where that could be counted. Most of them hold no right, so they aren't in the picture */
  rest: { people?: number; apps?: number };
  at: string;
  /** memory for the rule that turns control over a subscription into what it hands over */
  steps: Map<string, Step[]>;
}

// ---------- what an Azure role lets somebody do ----------
export interface Perm { [k: string]: unknown }
export interface RoleDef { name: string; custom: boolean; perms: Perm[] }
/** all: change every kind of resource. grant: give out roles. vm, web, ids, vaults: change those. other: change some other kind. The rest reads. */
export interface Can { all?: boolean; grant?: boolean; vm?: boolean; web?: boolean; ids?: boolean; vaults?: boolean; other?: boolean; secrets?: boolean; keys?: boolean; blobs?: boolean; login?: boolean; pull?: boolean; data?: boolean; write?: boolean; read?: boolean }
const VM = ['Microsoft.Compute/virtualMachines/runCommand/action', 'Microsoft.Compute/virtualMachines/runCommands/write', 'Microsoft.Compute/virtualMachines/extensions/write', 'Microsoft.Compute/virtualMachineScaleSets/virtualMachines/runCommand/action', 'Microsoft.Compute/virtualMachineScaleSets/extensions/write', 'Microsoft.HybridCompute/machines/extensions/write', 'Microsoft.HybridCompute/machines/runCommands/write'];
const WEB = ['Microsoft.Web/sites/write', 'Microsoft.Web/sites/publish/action', 'Microsoft.Web/sites/publishxml/action', 'Microsoft.Web/sites/config/write', 'Microsoft.Web/sites/extensions/write'];
const IDS = ['Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials/write'];
const VAULTS = ['Microsoft.KeyVault/vaults/accessPolicies/write', 'Microsoft.KeyVault/vaults/write'];
const KEYS = ['Microsoft.Storage/storageAccounts/listKeys/action', 'Microsoft.Storage/storageAccounts/listAccountSas/action', 'Microsoft.Storage/storageAccounts/listServiceSas/action', 'Microsoft.Storage/storageAccounts/regenerateKey/action'];
const PULL = ['Microsoft.ContainerRegistry/registries/pull/read'];
const SECRETS = ['Microsoft.KeyVault/vaults/secrets/getSecret/action', 'Microsoft.KeyVault/vaults/keys/decrypt/action', 'Microsoft.KeyVault/vaults/keys/unwrap/action', 'Microsoft.KeyVault/vaults/keys/sign/action', 'Microsoft.KeyVault/vaults/keys/release/action'];
const BLOBS = ['Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read', 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write', 'Microsoft.Storage/storageAccounts/fileServices/fileshares/files/read', 'Microsoft.Storage/storageAccounts/queueServices/queues/messages/read', 'Microsoft.Storage/storageAccounts/tableServices/tables/entities/read'];
const LOGIN = ['Microsoft.Compute/virtualMachines/loginAsAdmin/action', 'Microsoft.Compute/virtualMachines/login/action', 'Microsoft.HybridCompute/machines/loginAsAdmin/action', 'Microsoft.HybridCompute/machines/login/action'];
const EVERY = ['Microsoft.Compute/virtualMachines/write', 'Microsoft.Storage/storageAccounts/write', 'Microsoft.KeyVault/vaults/write', 'Microsoft.Web/sites/write', 'Microsoft.Sql/servers/write'];

const rx = new Map<string, RegExp>();
/** "Microsoft.Compute/*" covers "Microsoft.Compute/virtualMachines/write". Azure doesn't care about capitals. */
const like = (pattern: string, probe: string) => { let r = rx.get(pattern); if (!r) rx.set(pattern, (r = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i'))); return r.test(probe); };
/** Resource Graph and Azure Resource Manager don't spell these lists the same way */
const listed = (p: Perm, k: string): string[] => { const v = Object.entries(p ?? {}).find(([x]) => x.toLowerCase() === k)?.[1]; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; };
const lets = (d: RoleDef, probe: string, data = false) => d.perms.some((p) => listed(p, data ? 'dataactions' : 'actions').some((a) => like(a, probe)) && !listed(p, data ? 'notdataactions' : 'notactions').some((a) => like(a, probe)));
const any = (d: RoleDef, probes: string[], data = false) => probes.some((x) => lets(d, x, data));
/** Named by the role itself, and not only covered by “everything” or “read everything” */
const named = (d: RoleDef, probes: string[]) => probes.some((x) => d.perms.some((p) => listed(p, 'actions').some((a) => !/^\*(\/read)?$/i.test(a) && like(a, x)) && !listed(p, 'notactions').some((a) => like(a, x))));
/** What a role's name says, for a role whose list of actions couldn't be read, and for one of Microsoft's that changes something this page has no rule for */
function byName(n: string): Can {
  if (n === 'Owner') return { all: true, grant: true };
  if (n === 'Contributor') return { all: true };
  if (/^(User Access Administrator|Role Based Access Control Administrator)$/.test(n)) return { grant: true };
  const [level] = weigh(n, '');
  return level === 'azure' ? { other: true, write: true } : level === 'secrets' ? { secrets: true } : level === 'data' ? { data: true } : level === 'read' ? { read: true } : { write: true };
}
const SPECIFIC: (keyof Can)[] = ['all', 'grant', 'vm', 'web', 'ids', 'vaults', 'other', 'secrets', 'keys', 'blobs', 'login', 'pull', 'data'];
/** Reads what a role allows from its own list of actions, so a role that somebody made here is judged like Microsoft's. A role nobody could judge counts as "some rights", never as harmless. */
export function judge(d: RoleDef): Can {
  if (!d.perms.length) return d.custom ? { write: true } : byName(d.name);
  const acts = d.perms.flatMap((p) => listed(p, 'actions')), data = d.perms.flatMap((p) => listed(p, 'dataactions'));
  const can: Can = { all: EVERY.every((x) => lets(d, x)), grant: lets(d, 'Microsoft.Authorization/roleAssignments/write'), vm: any(d, VM), web: any(d, WEB), ids: any(d, IDS), vaults: any(d, VAULTS), keys: any(d, KEYS), pull: named(d, PULL), secrets: any(d, SECRETS, true), blobs: any(d, BLOBS, true), login: any(d, LOGIN, true) };
  // data that nobody here has weighed is still data
  can.data = data.length > 0 && !can.secrets && !can.blobs && !can.login;
  can.write = acts.some((a) => !/\/read$/i.test(a));
  can.read = acts.length > 0 || data.length > 0;
  if (can.write && !d.custom && !SPECIFIC.some((k) => can[k])) Object.assign(can, byName(d.name), { write: true, read: true });
  return can;
}
/** A role that lets its holder look and nothing else */
export const onlyLooks = (c: Can) => !c.write && !SPECIFIC.some((k) => c[k]);
const canKey = (c: Can) => Object.entries(c).filter(([, v]) => v).map(([k]) => k).join();

// ---------- what was read ----------
export interface DirObj { id: string; type: 'user' | 'group' | 'sp'; name: string; upn?: string; appId?: string; spType?: string; alt?: string[]; owner?: string | null; on?: boolean }
export interface Fic { name: string; issuer: string; subject: string }
export interface RoleRead { id: string; principalId: string; scope: string; role: string; cond?: boolean; eligible?: boolean }
export interface DirRead { id: string; principalId: string; role: string; scope: string; eligible?: boolean }
export interface ApiRead { id: string; principalId: string; value: string; api: string }
export interface Raw {
  tenant: { id: string; name: string };
  subs: { id: string; name: string; chain: string[] }[];
  /** by the last part of the role's ID, lowercase */
  defs: Map<string, RoleDef>;
  roles: RoleRead[];
  dir: DirRead[];
  api: ApiRead[];
  /** by object ID, lowercase */
  objects: Map<string, DirObj>;
  /** the people whose sign-in is blocked, by object ID, lowercase. Microsoft leaves that out when it hands back a person by ID, so it is read as a list. `whole` says that the list has all of them */
  blocked?: { ids: Set<string>; whole: boolean };
  groups: Map<string, { members: string[]; owners: string[]; n?: number; more?: boolean }>;
  /** by the object ID of the service principal: who owns the app, and what signs in as it */
  apps: Map<string, { owners: string[]; spOwners: string[]; creds: { name: string; start?: string }[]; fics: Fic[] }>;
  /** resources that run as a managed identity which several of them can share */
  hosts: { id: string; name: string; type: string; kind?: string; ids: string[] }[];
  /** trusts on shared managed identities, by the identity's resource ID, lowercase */
  miFics: Map<string, Fic[]>;
  vaults: { id: string; name: string; rbac: boolean }[];
  policies: { id: string; name: string; who: string; may: Record<string, string[]> }[];
  storage: { id: string; name: string; keys: boolean }[];
  /** an approval that lets an app act for a person, or for everyone who signs in to it */
  grants: { id: string; app: string; person?: string; scope: string }[];
  rest: Graph['rest'];
  notes: string[];
  at: string;
}

// ---------- building the picture ----------
const low = (s: string) => s.toLowerCase();
const TYPES: Record<string, string> = {
  'microsoft.compute/virtualmachines': 'Virtual machine', 'microsoft.compute/virtualmachinescalesets': 'Group of machines', 'microsoft.hybridcompute/machines': 'Machine outside Azure', 'microsoft.web/sites': 'Web app', 'microsoft.containerservice/managedclusters': 'Kubernetes cluster',
  'microsoft.app/containerapps': 'Container app', 'microsoft.app/jobs': 'Container job', 'microsoft.containerinstance/containergroups': 'Container', 'microsoft.automation/automationaccounts': 'Automation account', 'microsoft.logic/workflows': 'Logic app', 'microsoft.datafactory/factories': 'Data factory',
  'microsoft.batch/batchaccounts': 'Batch account', 'microsoft.machinelearningservices/workspaces': 'Machine learning workspace', 'microsoft.synapse/workspaces': 'Synapse workspace', 'microsoft.dataprotection/backupvaults': 'Backup vault', 'microsoft.recoveryservices/vaults': 'Backup vault',
  'microsoft.containerregistry/registries': 'Container images', 'microsoft.sql/servers': 'SQL server', 'microsoft.sql/managedinstances': 'SQL server', 'microsoft.documentdb/databaseaccounts': 'Database account', 'microsoft.keyvault/vaults': 'Key vault', 'microsoft.storage/storageaccounts': 'Storage account',
  'microsoft.compute/disks': 'Disk', 'microsoft.compute/snapshots': 'Disk snapshot', 'microsoft.appconfiguration/configurationstores': 'App configuration', 'microsoft.operationalinsights/workspaces': 'Log workspace', 'microsoft.authorization/policyassignments': 'Policy assignment',
  'microsoft.managedidentity/userassignedidentities': 'Managed identity', 'microsoft.network/virtualnetworks': 'Network', 'microsoft.network/networksecuritygroups': 'Network rules',
};
const EKIND: Record<string, Kind> = { 'microsoft.compute/virtualmachines': 'vm', 'microsoft.keyvault/vaults': 'vault', 'microsoft.storage/storageaccounts': 'storage', 'microsoft.web/sites': 'webapp' };
const VMS = /^microsoft\.(compute\/virtualmachines|compute\/virtualmachinescalesets|hybridcompute\/machines)$/, SITES = /^microsoft\.web\/sites$/;
/** Resources that run somebody's code, so whoever can change them can use the identity they run as */
const RUNS = /^microsoft\.(compute\/virtualmachines|compute\/virtualmachinescalesets|hybridcompute\/machines|web\/sites|app\/containerapps|app\/jobs|containerinstance\/containergroups|containerservice\/managedclusters|automation\/automationaccounts|logic\/workflows|datafactory\/factories|batch\/batchaccounts|machinelearningservices\/workspaces|synapse\/workspaces)$/;
const HOLDS = /^microsoft\.(containerregistry\/registries|sql\/servers|sql\/managedinstances|documentdb\/databaseaccounts|dbforpostgresql\/[a-z]+|dbformysql\/[a-z]+|compute\/disks|compute\/snapshots|dataprotection\/backupvaults|recoveryservices\/vaults|appconfiguration\/configurationstores|servicebus\/namespaces|eventhub\/namespaces|cache\/redis|search\/searchservices|cognitiveservices\/accounts|operationalinsights\/workspaces|kusto\/clusters)$/;
/** "/subscriptions/x/resourceGroups/rg/providers/Microsoft.Web/sites/app/slots/s" → the web app, and its type */
export function resourceOf(id: string): { id: string; type: string; name: string; sub: string; ref: string } | null {
  const raw = id.replace(/\/$/, '').split('/'), s = raw.map(low);
  if (s[1] !== 'subscriptions' || !s[2]) return null;
  const n = s[3] === 'resourcegroups' && s[5] === 'providers' && s.length >= 9 ? 9 : s[3] === 'providers' && s.length >= 7 ? 7 : 0;
  return n ? { id: s.slice(0, n).join('/'), type: `${s[n - 3]}/${s[n - 2]}`, name: raw[n - 1], sub: s[2], ref: raw.slice(0, n).join('/') } : null;
}
const whatOf = (type: string, kind?: string) => (SITES.test(type) && /functionapp/i.test(kind ?? '') ? 'Function app' : (TYPES[type] ?? `Azure resource (${type.split('/').pop()})`));
/** "repo:x9k2/tools:ref:refs/heads/main" at GitHub is the repository x9k2/tools */
function outsider(f: Fic): { key: string; name: string; what: string } {
  let host = f.issuer;
  try { host = new URL(f.issuer).host; } catch {}
  const repo = /^repo:([^:]+)/.exec(f.subject)?.[1];
  if (/githubusercontent\.com$/i.test(host) && repo) return { key: `out:github|${low(repo)}`, name: repo, what: 'GitHub repository' };
  return { key: `out:${low(host)}|${low(f.subject)}`, name: f.subject.length > 40 ? `${f.subject.slice(0, 38)}…` : f.subject || host, what: `Outside sign-in (${host})` };
}
const subKey = (id: string) => `sub:${low(id)}`;
const under = (rid: string, scope: string) => rid === scope || rid.startsWith(`${scope}/`);
type Words = Pick<Edge, 'p' | 's' | 'd' | 'rank'>;

/** The words on one line of the picture, for a right at a subscription or a part of one */
function wide(can: Can, part?: string): Words | null {
  const where = part ? `in ${part}` : 'in it', bonus = part ? 4 : 10;
  if (can.all) return { p: 'change', s: part ? 'Can change one part' : 'Can change all of it', d: `Can change everything ${where}${can.grant ? ', and give out roles there' : ''}`, rank: (can.grant ? 82 : 76) + bonus };
  if (can.grant) return { p: 'change', s: 'Can give out roles', d: `Can give itself any role ${where}, and then change everything`, rank: 76 + bonus };
  const l = [can.vm && 'run commands on machines', can.web && 'change the code of web apps', can.ids && 'add a trust to managed identities', can.vaults && 'put itself on the access list of key vaults', can.login && 'sign in to machines'].filter(Boolean);
  if (l.length) return { p: 'change', s: can.vm ? 'Can run commands' : can.web ? 'Can change web apps' : can.login ? 'Can sign in to machines' : can.ids ? 'Can change identities' : 'Can open vaults', d: `Can ${l.join(', ')} ${where}`, rank: 56 + bonus };
  if (can.secrets) return { p: 'secrets', s: 'Can read secrets', d: `Can read the secrets of the vaults ${where}`, rank: 60 + bonus };
  if (can.other) return { p: 'change', s: 'Can change some of it', d: `Can change some kinds of resources ${where}`, rank: 50 + bonus };
  if (can.keys) return { p: 'data', s: 'Can take storage keys', d: `Can take the keys of the storage accounts ${where}, which open all their data`, rank: 46 + bonus };
  if (can.blobs || can.data || can.pull) return { p: 'data', s: 'Can reach data', d: `Can read or write data ${where}`, rank: 40 + bonus };
  if (can.write) return { p: 'some', s: 'Has some rights', d: `Has rights ${where} that this page doesn’t weigh`, rank: 28 + bonus };
  return can.read ? { p: 'look', s: part ? 'Can look at one part' : 'Can look at all of it', d: `Can look at everything ${where}, and change nothing. Looking includes reading logs and pulling container images`, rank: 10 } : null;
}
/** The same for a right on one resource. It is also the rule that says what control over a subscription hands over. */
function narrow(can: Can, n: Node): Words | null {
  const t = n.type ?? '';
  if (n.kind === 'host') {
    if (can.all || (can.vm && VMS.test(t)) || (can.web && SITES.test(t))) { const s = VMS.test(t) ? 'run commands on it' : SITES.test(t) ? 'change its code' : 'change what it runs'; return { p: 'change', s: `Can ${s}`, d: `Can ${s}`, rank: 58 }; }
    if (can.login && VMS.test(t)) return { p: 'change', s: 'Can sign in to it', d: 'Can sign in to it as an administrator or a user', rank: 56 };
    if (can.grant) return { p: 'change', s: 'Can give itself a role', d: 'Can give itself any role on it, and then change what it runs', rank: 56 };
  } else if (n.kind === 'mi') {
    if (n.shared && (can.all || can.ids)) return { p: 'be', s: 'Can add a trust', d: 'Can add a trust to it, and then sign in as it with no password', rank: 0 };
  } else if (n.kind === 'vault') {
    if (n.list !== false && (can.all || can.vaults)) return { p: 'secrets', s: 'Can put itself on its list', d: `Can put itself on its access list, and then read its secrets${n.list === undefined ? ', if the vault keeps a list of its own' : ''}`, rank: 62 };
    if (n.list !== true && can.secrets) return { p: 'secrets', s: 'Can read its secrets', d: 'Can read its secrets', rank: 62 };
    if (n.list !== true && can.grant) return { p: 'secrets', s: 'Can give itself a role', d: 'Can give itself a role on it, and then read its secrets', rank: 62 };
  } else if (n.kind === 'storage') {
    if ((can.all || can.keys) && n.keys !== false) return { p: 'data', s: 'Can take its keys', d: 'Can take its keys, which open all of its data', rank: 54 };
    if (can.blobs) return { p: 'data', s: 'Can read and write it', d: 'Can read or write the data in it', rank: 50 };
    if (can.grant) return { p: 'data', s: 'Can give itself a role', d: 'Can give itself a role on it, and then read its data', rank: 50 };
  } else if (n.kind === 'data') {
    if (can.pull && !can.all) return { p: 'data', s: 'Can pull its images', d: 'Can pull the images in it', rank: 40 };
    if (can.all || can.data || can.blobs) return { p: 'data', s: 'Can reach what it holds', d: 'Can read or change what it holds', rank: 44 };
  }
  return null;
}
/** A right on one resource that the rule above doesn't call dangerous is still shown, as looking or as "some rights" */
const least = (can: Can): Words | null => (!onlyLooks(can) ? { p: 'some', s: 'Has some rights', d: 'Has rights on it that this page doesn’t weigh', rank: 28 } : can.read ? { p: 'look', s: 'Can look at it', d: 'Can look at it, and change nothing', rank: 10 } : null);

/** What control over a subscription, or a part of one, hands over: machines and what they run as, vaults with a list, storage keys */
type Step = Words & { t: string };
const stepKey = (g: Graph, e: Edge) => (e.can && g.nodes.get(e.t)?.kind === 'sub' ? `#${e.t}|${e.scope ?? ''}|${canKey(e.can)}` : null);
function stepsOf(g: Graph, e: Edge): Step[] {
  const key = stepKey(g, e);
  if (!key) return [];
  let l = g.steps.get(key);
  if (!l) {
    l = [];
    for (const n of g.bySub.get(e.t) ?? []) { const w = n.rid && (!e.scope || under(n.rid, e.scope)) ? narrow(e.can!, n) : null; if (w) l.push({ t: n.id, ...w }); }
    g.steps.set(key, l);
  }
  return l;
}
const derive = (e: Edge, s: Step): Edge => ({ id: `${e.id}>${s.t}`, f: e.f, t: s.t, p: s.p, s: s.s, d: s.d, x: e.x, via: e.via, soft: e.soft, derived: true, rank: s.rank });
/** Signing in as a name, or changing what a machine runs, goes on to whatever that name opens */
const goesOn = (g: Graph, p: Power, t: string) => p === 'be' || (p === 'change' && g.nodes.get(t)?.kind === 'host');

const MAIL = /^(Mail|MailboxSettings)\b|^full_access_as_app$|^(EWS|IMAP|POP|SMTP)\./i, FILES = /^(Files|Sites)\b|^AllSites\./i, CHAT = /^(Chat|ChannelMessage|TeamsActivity)\b/i, LOCAL = /^(DeviceLocalCredential|BitlockerKey)\.Read/i, OTHER = /^(Calendars|Contacts|Notes|CallRecordings|CallTranscripts|OnlineMeetingRecording|OnlineMeetingTranscript|Tasks|People|EduRoster|Reports)\b/i;
const M365_NODES: Record<string, [string, string]> = { mail: ['Every mailbox', 'The mail of everyone here'], files: ['Every file', 'SharePoint and OneDrive'], chat: ['Every chat', 'Teams chats and channels'], other: ['Calendars and more', 'Calendars, contacts, notes, recordings'], local: ['Device passwords', 'Local administrator passwords, BitLocker keys'] };
const ADMIN_WORDS: [RegExp, string][] = [
  [/^Global Administrator$/, 'Can change anything in the tenant'], [/^(Cloud )?Application Administrator$/, 'Can add a password to any app, and sign in as it'], [/^Privileged Role Administrator$/, 'Can give itself any administrator role'],
  [/^Privileged Authentication Administrator$/, 'Can reset the sign-in of any administrator'], [/^Hybrid Identity Administrator$/, 'Can change how the tenant trusts your own servers to sign people in'], [/^Security Administrator$/, 'Can change the sign-in rules for everyone'],
  [/^Domain Name Administrator$|^External Identity Provider Administrator$/, 'Can add another place that signs in as anyone here'], [/^Partner Tier2 Support$/, 'Can reset the password of any administrator'],
];
const API_WORDS: [RegExp, string][] = [
  [/^Application\.ReadWrite\.All$/, 'Can add a password to any app, and sign in as it'], [/^AppRoleAssignment\.ReadWrite\.All$/, 'Can give itself any permission'], [/^RoleManagement\.ReadWrite\.(Directory|All)$|Schedule\.ReadWrite/, 'Can give itself any administrator role'],
  [/^UserAuthenticationMethod\.ReadWrite\.All$/, 'Can add a sign-in method to any person, administrators too'], [/^Policy\.ReadWrite\./, 'Can change the sign-in rules for everyone'], [/^Domain\.ReadWrite\.All$/, 'Can add another place that signs in as anyone here'],
];
const add = <T,>(m: Map<string, T[]>, k: string, v: T) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };

export function build(raw: Raw, kept: (id: string) => string | undefined, freshAfter: string): Graph {
  const g: Graph = { tenant: raw.tenant, nodes: new Map(), out: new Map(), inc: new Map(), bySub: new Map(), notes: [...raw.notes], rest: raw.rest, at: raw.at, steps: new Map() };
  const put = (n: Omit<Node, 'level' | 'rank' | 'lane'>): Node => { const old = g.nodes.get(n.id); if (old) return old; const x: Node = { ...n, lane: LANE_OF[n.kind], level: 'none', rank: 0 }; g.nodes.set(x.id, x); if (x.home?.startsWith('sub:')) add(g.bySub, x.home, x); return x; };
  const seen = new Set<string>();
  const line = (e: Edge) => { const k = `${e.id}|${e.f}|${e.t}`; if (seen.has(k) || e.f === e.t) return; seen.add(k); add(g.out, e.f, e); add(g.inc, e.t, e); };
  put({ id: 'tenant', kind: 'tenant', name: raw.tenant.name, what: 'The whole tenant' });
  const names = new Map(raw.subs.map((s) => [low(s.id), s.name]));
  const sub = (id: string) => put({ id: subKey(id), kind: 'sub', name: names.get(low(id)) ?? `Subscription ${id.slice(0, 8)}…`, what: names.has(low(id)) ? 'Subscription' : 'Subscription that this account can’t read', rid: `/subscriptions/${low(id)}` });
  raw.subs.forEach((s) => sub(s.id));
  const m365 = (k: string) => put({ id: `m365:${k}`, kind: 'm365', name: M365_NODES[k][0], what: M365_NODES[k][1], home: M365 });

  // machines, vaults and storage, each in its subscription
  const thing = (id: string, more: Partial<Node> = {}): Node | null => {
    const r = resourceOf(id);
    if (!r) return null;
    const kind: NodeKind = r.type === 'microsoft.keyvault/vaults' ? 'vault' : r.type === 'microsoft.storage/storageaccounts' ? 'storage' : RUNS.test(r.type) ? 'host' : HOLDS.test(r.type) ? 'data' : 'thing';
    return put({ id: r.id, name: r.name, what: whatOf(r.type), rid: r.id, type: r.type, home: sub(r.sub).id, ekind: EKIND[r.type] ?? 'resource', ref: r.ref, ...more, kind });
  };
  for (const v of raw.vaults) thing(v.id, { name: v.name, list: !v.rbac });
  for (const s of raw.storage) thing(s.id, { name: s.name, keys: s.keys });

  // people, groups, apps and managed identities, as they come up in a right
  const lost = new Set<string>();
  const runs = (host: Node, mi: Node) => line({ id: `${host.id}|${mi.id}`, f: host.id, t: mi.id, p: 'be', s: 'Runs as it', d: 'Runs as it, so anyone who can run something on it can ask for its tokens', x: mi.shared ? 'Managed identity attached to the resource' : 'The resource’s own managed identity', rank: 0 });
  const who = (id: string): Node | null => {
    const k = low(id), old = g.nodes.get(k), o = raw.objects.get(k);
    if (old) return old;
    if (!o) { lost.add(k); return null; }
    if (o.type === 'user') { const guest = /#EXT#/i.test(o.upn ?? ''), off = raw.blocked ? raw.blocked.ids.has(k) || (!raw.blocked.whole && o.on === false) : o.on === false; return put({ id: k, kind: 'user', name: o.name, upn: o.upn, what: guest ? 'Guest from outside' : off ? 'Person, sign-in blocked' : 'Person', guest, off, kept: kept(k), ekind: 'user', ref: o.id }); }
    if (o.type === 'group') { const m = raw.groups.get(k), n = m?.n ?? m?.members.length; return put({ id: k, kind: 'group', name: o.name, what: n === undefined ? 'Group' : `Group, ${n.toLocaleString('en')} ${n === 1 ? 'member' : 'members'}`, members: n, more: m?.more }); }
    if (o.spType === 'ManagedIdentity') {
      const rid = o.alt?.find((x) => /^\/subscriptions\//i.test(x)), r = rid ? resourceOf(rid) : null, shared = /userassignedidentities/.test(r?.type ?? '');
      const mi = put({ id: k, kind: 'mi', name: o.name, what: shared ? 'Managed identity, shared' : 'Managed identity', appId: o.appId, rid: r?.id, type: r?.type, shared, of: r && !shared ? `${r.name}, ${whatOf(r.type).toLowerCase()}` : undefined, home: r ? sub(r.sub).id : undefined, ekind: 'mi', ref: o.id, kept: kept(k) });
      // an identity of one resource says which one in its own name, so nothing more has to be read for it
      if (r && !shared && RUNS.test(r.type)) { const host = thing(rid!); if (host) runs(host, mi); }
      return mi;
    }
    const foreign = !!o.owner && low(o.owner) !== low(raw.tenant.id), ms = foreign && MS.has(low(o.owner!));
    return put({ id: k, kind: 'app', name: o.name, what: ms ? 'Microsoft’s own app' : foreign ? 'App from another tenant' : o.on === false ? 'App, sign-in blocked' : 'App', appId: o.appId, foreign, ms, off: o.on === false, ekind: 'app', ref: o.id, kept: kept(k) });
  };

  // Azure roles, with what the role allows read from its own definition
  const cans = new Map<string, [RoleDef, Can]>();
  const roleOf = (id: string): [RoleDef, Can] => { const k = low(id.split('/').pop() ?? id); if (!cans.has(k)) { const d = raw.defs.get(k) ?? { name: 'A role that couldn’t be read', custom: true, perms: [] }; cans.set(k, [d, judge(d)]); } return cans.get(k)!; };
  let nowhere = 0;
  for (const r of raw.roles) {
    const p = who(r.principalId), [def, can] = roleOf(r.role), scope = low(r.scope).replace(/\/$/, ''), soft = r.eligible ? 'eligible' as const : r.cond ? 'condition' as const : undefined;
    if (!p) continue;
    const role = `${def.name}${def.custom ? ' (a role made here)' : ''}`, mg = /managementgroups\/([^/]+)$/.exec(scope)?.[1];
    const whole = (id: string, via?: string, part?: string) => { const w = wide(can, part); if (w) line({ id: via ? `${r.id}>${low(id)}` : r.id, f: p.id, t: sub(id).id, ...w, x: `${role} on ${part ?? via ?? `the subscription ${names.get(low(id)) ?? id}`}`, via, part, scope: part ? scope : undefined, can, soft }); };
    if (!scope || mg) {
      const below = scope ? raw.subs.filter((s) => s.chain.some((c) => low(c) === mg)) : raw.subs;
      if (!below.length) nowhere++;
      below.forEach((s) => whole(s.id, scope ? `the management group ${r.scope.split('/').pop()}` : 'the root of Azure, above every subscription'));
    } else {
      const s = scope.split('/');
      if (s.length === 3) whole(s[2]);
      else if (s[3] === 'resourcegroups' && s.length === 5) whole(s[2], undefined, `resource group ${r.scope.split('/')[4]}`);
      else { const n = thing(r.scope), w = n && (narrow(can, n) ?? least(can)); if (n && w) line({ id: r.id, f: p.id, t: n.id, ...w, x: `${role} on ${n.name}`, can, soft }); }
    }
  }
  if (nowhere) g.notes.push(`${nowhere.toLocaleString('en')} ${nowhere === 1 ? 'Azure role sits' : 'Azure roles sit'} on a management group with no subscription below it that this account can read. ${nowhere === 1 ? 'It is' : 'They are'} left out.`);
  // administrator roles in Entra ID
  for (const r of raw.dir) {
    const p = who(r.principalId), soft = r.eligible ? 'eligible' as const : undefined;
    if (!p) continue;
    if (r.scope !== '/') { // limited to one unit or one app, so it doesn't count for the whole tenant
      const app = TAKEOVER.test(r.role) && /Application/.test(r.role) ? [...raw.objects.values()].find((o) => o.type === 'sp' && low(o.id) === low(r.scope.replace(/^\//, ''))) : undefined, to = app && who(app.id);
      if (to) line({ id: r.id, f: p.id, t: to.id, p: 'be', s: 'Can add a password', d: 'Can add a password to it, and sign in as it', x: `${r.role}, for this app only`, soft, rank: 0 });
      else line({ id: r.id, f: p.id, t: 'tenant', p: 'some', s: 'Limited administrator', d: 'Holds an administrator role that is limited to one unit or one app', x: `${r.role}, limited to ${r.scope}`, soft, rank: 30 });
    } else if (TAKEOVER.test(r.role)) line({ id: r.id, f: p.id, t: 'tenant', p: 'all', s: 'Can take it over', d: ADMIN_WORDS.find(([x]) => x.test(r.role))?.[1] ?? 'Can take over the tenant', x: r.role, soft, rank: 100 });
    else if (/^Exchange Administrator$/.test(r.role)) line({ id: r.id, f: p.id, t: m365('mail').id, p: 'data', s: 'Can open every mailbox', d: 'Can give itself access to every mailbox', x: r.role, soft, rank: 52 });
    else if (/^SharePoint Administrator$/.test(r.role)) line({ id: r.id, f: p.id, t: m365('files').id, p: 'data', s: 'Can open every file', d: 'Can give itself access to every site and file', x: r.role, soft, rank: 52 });
    else if (/Reader/.test(r.role)) line({ id: r.id, f: p.id, t: 'tenant', p: 'look', s: 'Can look', d: 'Can look at the directory, and change nothing', x: r.role, soft, rank: 20 });
    else line({ id: r.id, f: p.id, t: 'tenant', p: 'some', s: 'Administrator role', d: 'Holds an administrator role that this page doesn’t weigh', x: r.role, soft, rank: 50 });
  }
  // permissions that an app holds by itself, with nobody signed in
  for (const r of raw.api) {
    const p = who(r.principalId), x = `${r.value} on ${r.api}`;
    if (!p) continue;
    const data = (k: string, s: string, d: string, rank = 52) => line({ id: r.id, f: p.id, t: m365(k).id, p: k === 'local' ? 'secrets' : 'data', s, d, x, rank });
    const rw = /ReadWrite|Send|full_access|FullControl|Manage/i.test(r.value);
    if (API_TAKEOVER.test(r.value)) line({ id: r.id, f: p.id, t: 'tenant', p: 'all', s: 'Can take it over', d: API_WORDS.find(([y]) => y.test(r.value))?.[1] ?? 'Can take over the tenant', x, rank: 98 });
    else if (/\.Selected$/i.test(r.value)) line({ id: r.id, f: p.id, t: 'tenant', p: 'some', s: 'Has a permission', d: 'Can reach the sites or mailboxes that somebody picked for it. Which ones isn’t read here', x, rank: 40 });
    else if (LOCAL.test(r.value)) data('local', 'Can read device passwords', 'Can read the local administrator passwords or BitLocker keys of every device', 60);
    else if (MAIL.test(r.value)) data('mail', rw ? 'Can read and write mail' : 'Can read every mailbox', `Can read ${rw ? 'and write ' : ''}the mail of everyone here`);
    else if (FILES.test(r.value)) data('files', rw ? 'Can read and write files' : 'Can read every file', `Can read ${rw ? 'and change ' : ''}every file in SharePoint and OneDrive`);
    else if (CHAT.test(r.value)) data('chat', 'Can read every chat', 'Can read Teams chats and channel messages');
    else if (OTHER.test(r.value)) data('other', 'Can read them', 'Can read calendars, contacts, notes or recordings of everyone here', 50);
    else if (/\.Read(Basic)?(\.|$)/.test(r.value)) line({ id: r.id, f: p.id, t: 'tenant', p: 'look', s: 'Can read the directory', d: 'Can read the directory, and change nothing', x, rank: 18 });
    else line({ id: r.id, f: p.id, t: 'tenant', p: 'some', s: 'Has a permission', d: 'Holds a permission that this page doesn’t weigh', x, rank: 45 });
  }
  // a vault that keeps its own access list
  for (const v of raw.policies) {
    const p = who(v.who), n = thing(v.id, { name: v.name, list: true }), may = Object.entries(v.may ?? {}).filter(([, l]) => l?.length), reads = may.some(([, l]) => l.some((x) => LOOKS.test(x)));
    if (p && n) line({ id: `${n.id}|${p.id}`, f: p.id, t: n.id, p: reads ? 'secrets' : 'some', s: reads ? 'Can read its secrets' : 'Is on its list', d: reads ? 'Can read its secrets' : 'Is on its access list, with rights that don’t read', x: `Access list of the vault: ${may.map(([k, l]) => `${k}: ${l.join(', ')}`).join('; ') || 'no rights'}`, rank: reads ? 62 : 30 });
  }
  // who holds what a group holds
  for (const [id, m] of raw.groups) {
    const grp = who(id);
    if (!grp) continue;
    for (const x of m.members) { const p = who(x); if (p) line({ id: `${grp.id}<${p.id}`, f: p.id, t: grp.id, p: 'be', s: 'Is a member', d: 'Is a member of it, and so holds what the group holds', x: 'Member of the group, also through other groups', rank: 0 }); }
    for (const x of m.owners) { const p = who(x); if (p) line({ id: `${grp.id}<<${p.id}`, f: p.id, t: grp.id, p: 'be', s: 'Owns it', d: 'Owns the group, and so can make itself a member', x: 'Owner of the group', rank: 0 }); }
  }
  // who can sign in as an app: its owners, places that it trusts, and whoever holds a password
  const trust = (f: Fic, to: Node) => { const o = outsider(f), n = put({ id: o.key, kind: 'outsider', name: o.name, what: o.what }); line({ id: `${to.id}|fic|${f.name}`, f: n.id, t: to.id, p: 'be', s: 'No password needed', d: 'Is trusted to sign in as it, with no password', x: `Federated credential “${f.name}”: ${f.subject}`, rank: 0 }); };
  for (const [id, a] of raw.apps) {
    const app = who(id);
    if (!app) continue;
    for (const [l, x] of [[a.owners, 'Owner of the app registration'], [a.spOwners, 'Owner of the enterprise app']] as const) for (const o of l) { const p = who(o); if (p) line({ id: `${app.id}<<${p.id}`, f: p.id, t: app.id, p: 'be', s: 'Owns it', d: 'Owns it, and so can add a password and sign in as it', x, rank: 0 }); }
    a.fics.forEach((f) => trust(f, app));
    if (a.creds.length) app.creds = { n: a.creds.length, fresh: a.creds.filter((c) => c.start && c.start > freshAfter).length, names: a.creds.map((c) => c.name).filter(Boolean) };
  }
  // a machine runs as its identity: anyone on it can ask for the identity's tokens
  for (const h of raw.hosts) {
    const ids = h.ids.filter((i) => raw.objects.get(low(i))?.spType === 'ManagedIdentity'), n = ids.length ? thing(h.id, { name: h.name, what: whatOf(low(h.type), h.kind) }) : null;
    if (n?.kind === 'host') for (const i of ids) { const p = who(i); if (p) runs(n, p); }
  }
  for (const n of [...g.nodes.values()]) if (n.kind === 'mi' && n.shared && n.rid) (raw.miFics.get(n.rid) ?? []).forEach((f) => trust(f, n));
  // an app that a person allowed to act for them
  for (const x of raw.grants) {
    const app = who(x.app), person = x.person ? who(x.person) : null, scopes = x.scope.split(/\s+/).filter(Boolean), mail = scopes.some((s) => MAIL.test(s)), files = scopes.some((s) => FILES.test(s));
    if (!app || !(mail || files)) continue;
    const what = `${mail ? 'mail' : ''}${mail && files ? ' and ' : ''}${files ? 'files' : ''}`;
    if (person) { const box = put({ id: `m365:of:${person.id}`, kind: 'm365', name: `${person.name.split(' ')[0]}’s ${what}`, what: 'One person’s data', home: M365 }); line({ id: x.id, f: app.id, t: box.id, p: 'data', s: `Can read the ${what}`, d: `Can read the ${what} of ${person.name}, who allowed it`, x: `Approval by the person: ${scopes.join(', ')}`, rank: 44 }); }
    else if (!x.person) line({ id: x.id, f: app.id, t: m365(mail ? 'mail' : 'files').id, p: 'some', s: 'For whoever signs in', d: `Can read the ${what} of whoever signs in to it, because an administrator allowed it for everyone`, x: `Approval for all users: ${scopes.join(', ')}`, rank: 30 });
  }
  if (lost.size) g.notes.push(`${lost.size.toLocaleString('en')} ${lost.size === 1 ? 'name that holds a right' : 'names that hold rights'} no longer ${lost.size === 1 ? 'exists' : 'exist'}, or couldn’t be looked up. ${lost.size === 1 ? 'It is' : 'They are'} left out.`);
  levels(g);
  return g;
}

// ---------- following the lines ----------
const LEVEL_OF: Record<Power, Level | null> = { all: 'tenant', be: null, change: 'azure', secrets: 'secrets', data: 'data', some: 'some', look: 'read' };
/** How dangerous each name is: the strongest thing it opens, also through what it can sign in as. One pass over the lines, then the result is handed back along them until nothing changes. A name that needs a step in between stands just below the one that holds the right itself. */
function levels(g: Graph) {
  const best = new Map<string, [number, Level]>(), flows: [string, string][] = [], keys = new Set<string>();
  const up = (id: string, rank: number, level: Level | null) => { const old = best.get(id); if (!level || (old && old[0] >= rank)) return false; best.set(id, [rank, level]); return true; };
  for (const [f, es] of g.out) for (const e of es) {
    up(f, e.rank, LEVEL_OF[e.p]);
    if (goesOn(g, e.p, e.t)) flows.push([f, e.t]);
    const k = stepKey(g, e);
    if (!k) continue;
    if (!keys.has(k)) { keys.add(k); for (const s of stepsOf(g, e)) { up(k, s.rank, LEVEL_OF[s.p]); if (goesOn(g, s.p, s.t)) flows.push([k, s.t]); } }
    flows.push([f, k]);
  }
  for (let round = 0, changed = true; changed && round < 20; round++) { changed = false; for (const [f, t] of flows) { const b = best.get(t); if (b && up(f, t.startsWith('#') ? b[0] : b[0] - 1, b[1])) changed = true; } }
  for (const n of g.nodes.values()) if (n.lane && n.lane !== 'data') [n.rank, n.level] = best.get(n.id) ?? [0, 'none'];
}
export interface Hit { id: string; p: Power; e: Edge; depth: number }
/** Everything a name opens, by itself and through what it can sign in as. `gone` are names that a cut took away. */
export function opens(g: Graph, start: string, gone?: ReadonlySet<string>): Map<string, Hit> {
  const hits = new Map<string, Hit>(), walked = new Set([start]), queue: [string, number][] = [[start, 0]];
  if (gone?.has(start)) return hits;
  const take = (e: Edge, depth: number) => {
    if (e.t === start || gone?.has(e.t)) return;
    const old = hits.get(e.t);
    // a right that names the thing itself says more than the same right through the subscription around it, and it outlives that one
    if (!old || ((STRENGTH[e.p] > STRENGTH[old.p] || (STRENGTH[e.p] === STRENGTH[old.p] && !!old.e.derived && !e.derived && depth <= old.depth)) && !walked.has(e.t))) hits.set(e.t, { id: e.t, p: e.p, e, depth });
    if (goesOn(g, e.p, e.t) && !walked.has(e.t)) { walked.add(e.t); queue.push([e.t, depth]); }
  };
  for (let i = 0; i < queue.length; i++) {
    const [u, depth] = queue[i];
    for (const e of g.out.get(u) ?? []) {
      take(e, depth + 1);
      if (!gone?.has(e.t)) for (const s of stepsOf(g, e)) { const old = hits.get(s.t); if (!old || STRENGTH[s.p] > STRENGTH[old.p]) take(derive(e, s), depth + 1); }
    }
  }
  return hits;
}
/** How a name gets to something it opens: the lines one after the other, from the name itself */
export function wayTo(hits: Map<string, Hit>, start: string, id: string): Edge[] {
  const way: Edge[] = [];
  for (let h = hits.get(id); h && way.length < 12; h = h.e.f === start ? undefined : hits.get(h.e.f)) way.unshift(h.e);
  return way;
}
/** The level of a name once some names are cut. For the picture of what a cut would leave. */
export function levelOf(hits: Map<string, Hit>): [Level, number] {
  let level: Level = 'none', rank = 0;
  for (const h of hits.values()) { const l = LEVEL_OF[h.p]; if (l && h.e.rank > rank) { level = l; rank = h.e.rank; } }
  return [level, rank];
}
/** The lines that lead into a name. For the name that was asked about, every right that opens it. Further back, only what lets somebody act as the next name. */
function before(g: Graph, v: string, first: boolean, gone?: ReadonlySet<string>): Edge[] {
  const n = g.nodes.get(v);
  if (!n) return [];
  const on = (f: string, p: Power) => !gone?.has(f) && (first ? p !== 'look' && p !== 'some' : goesOn(g, p, v));
  const out = (g.inc.get(v) ?? []).filter((e) => on(e.f, e.p));
  // whoever controls the subscription around it
  if (n.home?.startsWith('sub:') && n.rid) for (const e of g.inc.get(n.home) ?? []) { if (!e.can || (e.scope && !under(n.rid, e.scope))) continue; const w = narrow(e.can, n); if (w && on(e.f, w.p)) out.push(derive(e, { t: v, ...w })); }
  return out;
}
export interface Back { id: string; e: Edge; depth: number }
/** Who can get to a name: by a right on it, or by acting as something that holds one. */
export function into(g: Graph, target: string, gone?: ReadonlySet<string>): Map<string, Back> {
  const hits = new Map<string, Back>(), queue: [string, number][] = [[target, 0]];
  for (let i = 0; i < queue.length; i++) {
    const [v, depth] = queue[i];
    for (const e of before(g, v, depth === 0, gone)) {
      const old = hits.get(e.f);
      if (e.f === target || (old && (old.depth <= depth || old.e.t !== e.t || STRENGTH[old.e.p] >= STRENGTH[e.p]))) continue;
      hits.set(e.f, { id: e.f, e, depth: depth + 1 });
      if (!old) queue.push([e.f, depth + 1]);
    }
  }
  return hits;
}

// ---------- signs that the attacker holds a name ----------
export interface Sign { state?: 'confirmed' | 'suspected' | 'cleared'; caution?: boolean; hunts: string[] }
export const hot = (s?: Sign) => !!s && s.state !== 'cleared' && (s.state === 'confirmed' || s.state === 'suspected' || s.hunts.length > 0);
export const urgency = (s?: Sign) => (!s || s.state === 'cleared' ? 0 : s.state === 'confirmed' ? 3 : s.state === 'suspected' || s.hunts.length ? 2 : 0);
const GUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/g;
export function signsOf(g: Graph, c: Case): Map<string, Sign> {
  const out = new Map<string, Sign>(), at = (id: string) => { let s = out.get(id); if (!s) out.set(id, (s = { hunts: [] })); return s; };
  const byUpn = new Map<string, string>(), byApp = new Map<string, string>(), outsiders: Node[] = [];
  for (const n of g.nodes.values()) { if (n.upn) byUpn.set(low(n.upn), n.id); if (n.appId) byApp.set(low(n.appId), n.id); if (n.kind === 'outsider') outsiders.push(n); }
  const find = (kind: string, ref: string) => { const k = low(ref); return g.nodes.has(k) ? k : kind === 'user' ? byUpn.get(k) : (byApp.get(k) ?? (k.startsWith('/') ? resourceOf(k)?.id : undefined)); };
  for (const e of c.entities) { const id = find(e.kind, e.ref) ?? (e.kind === 'user' ? byUpn.get(low(e.name)) : undefined); if (id && g.nodes.has(id)) Object.assign(at(id), { state: e.verdict, caution: e.caution }); }
  const note = (id: string | undefined, hunt: string) => { if (id && g.nodes.has(id) && !at(id).hunts.includes(hunt)) at(id).hunts.push(hunt); };
  for (const f of c.findings) {
    if (f.state !== 'hit' || f.verdict === 'harmless') continue;
    for (const n of f.names) note(find(n.kind, n.ref), f.hunt);
    // an ID that stands somewhere in a row, where no column says what it is
    const text = low(JSON.stringify(f.table?.rows ?? []));
    for (const m of new Set(text.match(GUID) ?? [])) { const n = g.nodes.get(m) ?? g.nodes.get(byApp.get(m) ?? ''); if (n && (n.kind === 'mi' || n.kind === 'app')) note(n.id, f.hunt); }
    for (const n of outsiders) if (n.name.length > 4 && text.includes(low(n.name))) note(n.id, f.hunt);
  }
  return out;
}

// ---------- routes to something worth protecting ----------
/** A step is one name, or a crowd: `n` names of one kind that come in the same way, with the first few of them by name */
export interface Route { key: string; steps: { id: string; e?: Edge; n?: number; kind?: NodeKind; names?: string[] }[]; kind: 'attacker' | 'open' | 'expected' }
const MANY = 6, CROWD = 3, DEEP = 4, MOST = 240;
/** Every way to a name, from whoever can start it. A route that only makes a detour around a shorter one is left out. */
export function routesTo(g: Graph, target: string, signs: Map<string, Sign>, gone?: ReadonlySet<string>): { routes: Route[]; more: boolean } {
  const routes: Route[] = [], keys = new Set<string>();
  let more = false;
  const emit = (steps: Route['steps']) => {
    const key = steps.map((s) => s.id).join('>');
    if (keys.has(key)) return;
    if (routes.length >= MOST) { more = true; return; }
    keys.add(key);
    // the names who hold the right themselves are expected to hold it. A way in through somebody else is a route that stands open
    routes.push({ key, steps, kind: steps.slice(0, -1).some((s) => hot(signs.get(s.id))) ? 'attacker' : steps.length === 2 || g.nodes.get(steps[0].id)?.kept ? 'expected' : 'open' });
  };
  const walk = (v: string, path: Route['steps'], nearer: Set<string>) => {
    if (more) return;
    // one line per name: the strongest
    const best = new Map<string, Edge>();
    for (const e of before(g, v, path.length === 1, gone)) { const old = best.get(e.f); if (!path.some((s) => s.id === e.f) && !nearer.has(e.f) && (!old || STRENGTH[e.p] > STRENGTH[old.p] || (STRENGTH[e.p] === STRENGTH[old.p] && !e.derived && old.derived))) best.set(e.f, e); }
    let l = [...best.values()].sort((a, b) => urgency(signs.get(b.f)) - urgency(signs.get(a.f)) || (g.nodes.get(b.f)?.rank ?? 0) - (g.nodes.get(a.f)?.rank ?? 0) || a.f.localeCompare(b.f));
    if (!l.length || path.length > DEEP) return emit(path);
    const next = new Set([...nearer, ...best.keys()]), crowd = (es: Edge[], k: NodeKind) => emit([{ id: `more:${k}:${es[0].s}:${v}`, e: es[0], n: es.length, kind: k, names: es.slice(0, 3).map((e) => g.nodes.get(e.f)!.name) }, ...path]);
    // names of one kind that come in the same way and that nobody else leads to, such as the members of a group, are one step
    const ends = new Map<string, Edge[]>();
    for (const e of l) if (!hot(signs.get(e.f)) && !before(g, e.f, false, gone).some((x) => x.f !== v && !next.has(x.f) && !path.some((s) => s.id === x.f))) add(ends, `${g.nodes.get(e.f)!.kind}|${e.s}`, e);
    for (const es of ends.values()) if (es.length >= CROWD) { crowd(es, g.nodes.get(es[0].f)!.kind); l = l.filter((e) => !es.includes(e)); }
    // and so is a crowd, such as two hundred machines that run as one identity
    if (l.length > MANY) {
      const keep = new Set(l.filter((e, i) => hot(signs.get(e.f)) || i < MANY)), by = new Map<NodeKind, Edge[]>();
      for (const e of l) if (!keep.has(e)) add(by, g.nodes.get(e.f)!.kind, e);
      // a crowd of one is that one name
      for (const [k, es] of by) if (es.length === 1) keep.add(es[0]); else crowd(es, k);
      l = l.filter((e) => keep.has(e));
    }
    for (const e of l) walk(e.f, [{ id: e.f, e }, ...path], next);
  };
  walk(target, [{ id: target }], new Set());
  const order = { attacker: 0, open: 1, expected: 2 };
  return { routes: routes.sort((a, b) => order[a.kind] - order[b.kind] || a.steps.length - b.steps.length), more };
}
/** Can the console cut it? People, apps and managed identities, unless they are protected or Microsoft’s own. */
export const cuttable = (n?: Node) => !!n && !n.kept && !n.ms && (n.kind === 'user' || n.kind === 'app' || n.kind === 'mi');
/** The fewest names to cut so that no route of the attacker's is left. It looks again after each cut, because a cut can lay open a detour. */
export function fewestCuts(g: Graph, target: string, signs: Map<string, Sign>): { cuts: string[]; left: number } {
  const gone = new Set<string>(), attackers = () => routesTo(g, target, signs, gone).routes.filter((r) => r.kind === 'attacker');
  for (let round = 0; round < 5; round++) {
    const bad = attackers();
    if (!bad.length) return { cuts: [...gone], left: 0 };
    const can = [...new Set(bad.flatMap((r) => r.steps.slice(0, -1).map((s) => s.id)))].filter((id) => cuttable(g.nodes.get(id)));
    const hit = (ids: string[]) => bad.filter((r) => r.steps.some((s) => ids.includes(s.id))).length, most = hit(can);
    // a name that stands on more routes first, then one the attacker is known to hold, then the one nearest to the target
    const worth = (id: string) => hit([id]) * 1000 + urgency(signs.get(id)) * 100 + Math.max(...bad.map((r) => r.steps.findIndex((s) => s.id === id)));
    const l = [...can].sort((a, b) => worth(b) - worth(a) || a.localeCompare(b)).slice(0, 14);
    let pick: string[] | undefined;
    for (let size = 1; size <= 3 && !pick; size++) pick = combos(l, size).find((ids) => hit(ids) === most);
    if (!pick) { pick = []; while (hit(pick) < most && pick.length < l.length) pick.push(l.filter((id) => !pick!.includes(id)).sort((a, b) => hit([...pick!, b]) - hit([...pick!, a]))[0]); }
    if (!pick.length) return { cuts: [...gone], left: bad.length };
    pick.forEach((id) => gone.add(id));
  }
  return { cuts: [...gone], left: attackers().length };
}
function combos<T>(l: T[], size: number): T[][] {
  if (size === 1) return l.map((x) => [x]);
  return l.flatMap((x, i) => combos(l.slice(i + 1), size - 1).map((r) => [x, ...r]));
}

// ---------- words ----------
export const dangerous = (n: Node) => n.level === 'tenant' || n.level === 'azure' || n.level === 'secrets';
/** How a name goes on the board, where the rest of the console takes over */
export const asEntity = (n: Node, level: string): { kind: Kind; ref: string; name: string; appId?: string; facts: [string, string][] } | null =>
  (n.ekind && n.ref ? { kind: n.ekind, ref: n.ref, name: n.kind === 'user' ? (n.upn ?? n.name) : n.name, appId: n.appId, facts: [[n.kind === 'user' ? 'Name' : 'Kind', n.kind === 'user' ? n.name : n.what], ...(n.rid && n.kind === 'mi' ? [['Resource', n.rid] as [string, string]] : []), ...(level ? [['Reach', level] as [string, string]] : [])] } : null);
