import { above, place, roleName, vaultPolicies, type AppRole, type DirRole, type RoleRow, type VaultRow } from './actions';
import { ApiError, explain, get, list, type Api } from './api';
import { pool } from './pool';
import type { Case, Entity, Row } from './types';

/**
 * Every managed identity in the tenant, and what it opens.
 * A stolen machine token can't be called back, so what counts is what the identity may still do.
 */
export type Level = 'tenant' | 'azure' | 'secrets' | 'data' | 'some' | 'read' | 'none';
export const LEVEL: Record<Level, string> = { tenant: 'Can take over the tenant', azure: 'Can change Azure', secrets: 'Can read secrets', data: 'Can reach data', some: 'Has some rights', read: 'Can only look', none: 'Nothing found' };
export interface Reach { how: 'azure' | 'vault' | 'entra' | 'api'; t: string; where: string; group?: string; level: Level; rank: number }
export interface Host { id: string; name: string; type: string }
export interface Identity { id: string; appId: string; name: string; /** several resources can use it */ shared: boolean; rid?: string; hosts: Host[]; can: Reach[]; level: Level; rank: number }
interface Sp { id: string; appId: string; displayName: string; alternativeNames?: string[] }
interface HostRow extends Row { id: string; name: string; type: string; identity: { principalId?: string; userAssignedIdentities?: Record<string, { principalId?: string } | null> } }
export interface Raw { ids: Map<string, Sp>; roles: RoleRow[]; groups: { id: string; name: string; members: string[]; roles: RoleRow[]; policies: VaultRow[]; entra: DirRole[] }[]; policies: VaultRow[]; entra: DirRole[]; api: AppRole[]; apiNames: Map<string, string>; hosts: HostRow[]; notes: string[] }

const low = (s: string) => s.toLowerCase();
/** Reads all of it with a handful of requests, however many identities there are. Changes nothing. */
export async function readIdentities(api: Api, what: { hosts?: boolean }): Promise<Raw> {
  const notes: string[] = [];
  const soft = async <T>(name: string, p: Promise<T>, other: T): Promise<T> => p.catch((e) => { if (e instanceof ApiError && [400, 403, 404].includes(e.status)) { notes.push(`${name} couldn’t be read. ${explain(e)}`); return other; } throw e; });
  const sps = await list<Sp>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`servicePrincipalType eq 'ManagedIdentity'`)}&$select=id,appId,displayName,alternativeNames`, 20_000);
  const ids = new Map(sps.map((s) => [low(s.id), s])), mine = (id: string) => ids.has(low(id));
  const graphApi = soft('API permissions', (async () => {
    const g = (await list<{ id: string; appRoles: { id: string; value: string }[] }>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`appId eq '00000003-0000-0000-c000-000000000000'`)}&$select=id,appRoles`))[0];
    return { rows: g ? (await list<AppRole>(api, 'graph', `/v1.0/servicePrincipals/${g.id}/appRoleAssignedTo`, 20_000)).filter((r) => mine(r.principalId)) : [], names: new Map((g?.appRoles ?? []).map((r) => [r.id, r.value])) };
  })(), { rows: [] as AppRole[], names: new Map<string, string>() });
  const [all, policies, entra, app, hosts] = await Promise.all([
    api.rg<RoleRow & { holder: string }>(`authorizationresources
| where type =~ 'microsoft.authorization/roleassignments'
| where tostring(properties.principalType) in~ ('ServicePrincipal', 'Group')
| project id, principalId = tostring(properties.principalId), holder = tostring(properties.principalType), scope = tostring(properties.scope), role = tostring(properties.roleDefinitionId), properties`),
    vaultPolicies(api),
    soft('Administrator roles', list<DirRole>(api, 'graph', '/v1.0/roleManagement/directory/roleAssignments?$expand=roleDefinition', 20_000), []),
    graphApi,
    what.hosts ? api.rg<HostRow>(`resources
| where isnotnull(identity)
| project id, name, type, identity`) : [],
  ]);
  // the same assignment comes back once per subscription when it sits above them
  const seen = new Set<string>(), roles = all.filter((r) => !seen.has(low(r.id)) && seen.add(low(r.id))), byGroup = new Map<string, RoleRow[]>();
  for (const r of roles) if (low(r.holder) === 'group') byGroup.set(low(r.principalId), [...(byGroup.get(low(r.principalId)) ?? []), r]);
  // vaults and administrator roles don't say whether their holder is a group. Asking for the groups among them does
  const of = <T,>(l: T[], who: (x: T) => string) => { const m = new Map<string, T[]>(); for (const x of l) if (!mine(who(x))) m.set(low(who(x)), [...(m.get(low(who(x))) ?? []), x]); return m; };
  const byAdmin = of(entra, (r) => r.principalId), byVault = of(policies, (v) => v.policy.objectId), others = [...new Set([...byAdmin.keys(), ...byVault.keys(), ...byGroup.keys()])], names = new Map<string, string>();
  for (let i = 0; i < others.length; i += 1000) for (const g of (await api.send<{ value: { '@odata.type'?: string; id: string; displayName: string }[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: others.slice(i, i + 1000), types: ['group'] } })).body.value) if (!g['@odata.type'] || g['@odata.type'] === '#microsoft.graph.group') names.set(low(g.id), g.displayName);
  const MAX = 150, held = others.filter((g) => byGroup.has(g) || names.has(g)), groups: Raw['groups'] = [];
  if (held.length > MAX) notes.push(`${held.length} groups hold Azure roles, administrator roles or vault access. Only the first ${MAX} were searched for managed identities.`);
  await pool(held.slice(0, MAX), 5, async (g) => {
    const members = await soft(`Members of the group ${names.get(g) ?? g}`, (async () => {
      const out: string[] = [];
      for (let next: string | undefined = `/v1.0/groups/${g}/transitiveMembers/microsoft.graph.servicePrincipal?$count=true&$select=id&$top=999`; next; ) {
        const r: { value: { id: string }[]; '@odata.nextLink'?: string } = (await api.send<{ value: { id: string }[]; '@odata.nextLink'?: string }>({ plane: 'graph', m: 'GET', u: next, h: { ConsistencyLevel: 'eventual' } })).body;
        out.push(...r.value.map((x) => x.id).filter(mine));
        next = r['@odata.nextLink']?.replace(/^https:\/\/[^/]+/, '');
      }
      return out;
    })(), []);
    if (members.length) groups.push({ id: g, name: names.get(g) ?? g, members, roles: byGroup.get(g) ?? [], policies: byVault.get(g) ?? [], entra: byAdmin.get(g) ?? [] });
  });
  const more = groups.filter((g) => g.policies.length || g.entra.length);
  if (more.length) notes.push(`Managed identities get administrator roles or vault access through ${more.length === 1 ? 'the group' : 'the groups'} ${more.map((g) => g.name).join(', ')}. The console doesn’t take that away. Do it by hand, on the vault’s access list and under the group’s assigned roles.`);
  if (api.kind === 'live') notes.push('Of the API permissions, only those for Microsoft Graph were read. What an identity may do in Exchange Online, in SharePoint or in your own APIs isn’t shown.');
  return { ids, roles: roles.filter((r) => mine(r.principalId)), groups, policies: policies.filter((v) => mine(v.policy.objectId)), entra: entra.filter((r) => mine(r.principalId)), api: app.rows, apiNames: app.names, hosts, notes };
}

export const TAKEOVER = /^(Global|Privileged Role|Privileged Authentication|Application|Cloud Application|Hybrid Identity|Partner Tier2 Support|Domain Name|External Identity Provider|Security) Administrator$|^Partner Tier2 Support$/;
export const API_TAKEOVER = /^(RoleManagement\.ReadWrite\.(Directory|All)|AppRoleAssignment\.ReadWrite\.All|Application\.ReadWrite\.All|RoleAssignmentSchedule\.ReadWrite\.Directory|RoleEligibilitySchedule\.ReadWrite\.Directory|PrivilegedAccess\..*ReadWrite.*|Privileged(Assignment|Eligibility)Schedule\.ReadWrite.*|UserAuthenticationMethod\.ReadWrite\.All|Policy\.ReadWrite\.(ConditionalAccess|AuthenticationMethod|PermissionGrant)|Domain\.ReadWrite\.All)$/;
/** What a Microsoft Graph permission is worth. Only one whose name says that it reads counts as looking. */
export function weighApi(t: string): [Level, number] {
  if (API_TAKEOVER.test(t)) return ['tenant', 98];
  if (/^(DeviceLocalCredential|BitlockerKey)\.Read\.All$/.test(t)) return ['secrets', 60];
  if (/^(Mail|MailboxSettings|Files|Sites|Chat|ChannelMessage|Calendars|Contacts|Notes|Team|CallRecordings|CallTranscripts|OnlineMeetingRecording|OnlineMeetingTranscript)/.test(t)) return ['data', 52];
  return /\.Read(Basic)?(\.|$)/.test(t) ? ['read', 18] : ['some', 45];
}
/** What a role is worth to an attacker. Names that nobody here has weighed count as “some rights”, never as harmless. */
export function weigh(role: string, scope: string): [Level, number] {
  const wide = above(scope) || /^\/subscriptions\/[^/]+$/i.test(scope) ? 10 : /^\/subscriptions\/[^/]+\/resourceGroups\/[^/]+$/i.test(scope) ? 4 : 0;
  if (/^(Owner|User Access Administrator|Role Based Access Control Administrator)$/.test(role)) return ['azure', 80 + wide];
  if (/^Contributor$/.test(role)) return ['azure', 74 + wide];
  if (/^Key Vault (Administrator|Secrets User|Secrets Officer|Certificates Officer|Certificate User|Crypto Officer|Crypto User|Data Access Administrator|Contributor)$/.test(role)) return ['secrets', 60 + wide];
  if (/^(Virtual Machine|Automation|Website|Logic App|Managed Identity|Network|Storage Account|Classic .*|Azure Arc .*|Azure Kubernetes Service .*|Container Apps?|Desktop Virtualization .*|Log Analytics|Monitoring|SQL .*|Cosmos DB .*|DocumentDB .*|Azure AI .*|Cognitive Services) ?(Contributor|Operator|Administrator|Admin|Key Operator|Key Operator Service Role|Administrator Login|User Login|Cluster Admin.*|RBAC .*|Resource Administrator|Account Contributor|DB Contributor|Security Manager|Server Contributor|Account Reader Role)/.test(role)) return ['azure', 56 + wide];
  // these say “Reader”, but their definitions hand out keys, or give the data itself
  if (/^Reader and Data Access$|AccessKey Reader$|^Data Box Reader$|^Container Registry (Configuration|Repository) Reader|^Cognitive Services QnA Maker Reader$/.test(role)) return ['data', 40 + wide];
  if (/Data (Owner|Contributor|Reader|Sender|Receiver)|Blob|Queue|Table|File|Backup|Snapshot|Disk/.test(role)) return ['data', 40 + wide];
  if (/Reader$|^Reader/.test(role)) return ['read', 10 + wide];
  return ['some', 28 + wide];
}
/** A role that somebody made here can be called “Reader” and still hold any right, so its name alone doesn't make it harmless */
const made = new Map<string, Promise<boolean>>();
const isCustom = (api: Api, id: string) => { const g = low(id.split('/').pop()!); if (!made.has(g)) made.set(g, get<{ properties: { type?: string } }>(api, 'arm', `/providers/Microsoft.Authorization/roleDefinitions/${g}?api-version=2022-04-01`).then((r) => r.properties.type === 'CustomRole', (e) => { if (e instanceof ApiError) return true; throw e; })); return made.get(g)!; };
export const LOOKS = /get|list|all|backup|unwrapkey|decrypt|sign/i;
/** Turns the raw reading into one entry per identity, the most dangerous first. */
export async function identities(api: Api, raw: Raw): Promise<Identity[]> {
  const out = new Map<string, Identity>();
  for (const [k, s] of raw.ids) {
    const rid = s.alternativeNames?.find((x) => x.startsWith('/subscriptions/')), shared = /userAssignedIdentities\/[^/]+$/i.test(rid ?? '');
    out.set(k, { id: s.id, appId: s.appId, name: s.displayName, shared, rid, hosts: !shared && rid ? [{ id: rid, name: rid.split('/').pop()!, type: rid.split('/').slice(-3, -1).join('/') }] : [], can: [], level: 'none', rank: 0 });
  }
  for (const h of raw.hosts) {
    const add = (p?: string | null) => { const i = p ? out.get(low(p)) : undefined; if (i && !i.hosts.some((x) => low(x.id) === low(h.id))) i.hosts.push({ id: h.id, name: h.name, type: h.type }); };
    add(h.identity.principalId);
    Object.values(h.identity.userAssignedIdentities ?? {}).forEach((x) => add(x?.principalId));
  }
  const give = (id: string, r: Reach) => { const i = out.get(low(id)); if (i) { i.can.push(r); if (r.rank > i.rank) { i.rank = r.rank; i.level = r.level; } } };
  const role = async (r: RoleRow, who: string, group?: string) => { const t = await roleName(api, r.role), w = weigh(t, r.scope), [level, rank]: [Level, number] = w[0] === 'read' && (await isCustom(api, r.role)) ? ['some', w[1] + 18] : w; give(who, { how: 'azure', t, where: place(r.scope), group, level, rank }); };
  for (const r of raw.roles) await role(r, r.principalId);
  for (const g of raw.groups) for (const r of g.roles) for (const m of g.members) await role(r, m, g.name);
  const vault = (v: VaultRow, who: string, group?: string) => {
    const p = Object.entries(v.policy.permissions ?? {}).filter(([, l]) => l?.length), reads = p.some(([, l]) => l.some((x) => LOOKS.test(x)));
    give(who, { how: 'vault', t: p.map(([k, l]) => `${k}: ${l.join(', ')}`).join('; ') || 'On the access list', where: `key vault ${v.name}`, group, level: reads ? 'secrets' : 'some', rank: reads ? 62 : 30 });
  };
  const admin = (r: DirRole, who: string, group?: string) => { const t = r.roleDefinition?.displayName ?? 'Administrator role', boss = TAKEOVER.test(t), look = /Reader/.test(t); give(who, { how: 'entra', t, where: r.directoryScopeId === '/' ? 'the whole tenant' : r.directoryScopeId, group, level: boss ? 'tenant' : look ? 'read' : 'some', rank: boss ? 100 : look ? 20 : 50 }); };
  for (const v of raw.policies) vault(v, v.policy.objectId);
  for (const r of raw.entra) admin(r, r.principalId);
  for (const g of raw.groups) for (const m of g.members) { g.policies.forEach((v) => vault(v, m, g.name)); g.entra.forEach((r) => admin(r, m, g.name)); }
  for (const r of raw.api) { const t = raw.apiNames.get(r.appRoleId) ?? 'A permission', [level, rank] = weighApi(t); give(r.principalId, { how: 'api', t, where: r.resourceDisplayName, level, rank }); }
  for (const i of out.values()) i.can.sort((a, b) => b.rank - a.rank);
  return [...out.values()].sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name));
}

/** Why an identity deserves a look first: a hunt saw it, or it sits on something the attacker may hold. */
export interface Sign { hunt?: string; host?: string; state?: 'confirmed' | 'suspected' }
/** Finds a whole name or ID, so that vm-web1 isn't found inside vm-web10 */
export function mentions(text: string, what: string): boolean {
  if (what.length < 3) return false;
  for (let i = text.indexOf(what); i >= 0; i = text.indexOf(what, i + 1)) if (!/[\w.-]/.test(text[i + what.length] ?? '') && !/[\w-]/.test(text[i - 1] ?? '')) return true;
  return false;
}
/** These hunts show somebody running code on a machine or reading what it holds. From there, its tokens are one local call away. */
const ON_HOST = ['imds-host', 'web-to-imds', 'run-fanout', 'mint-ops', 'run-endpoint', 'ssrf-web', 'webshell-exec', 'webshell-write', 'publish-creds', 'kudu-logins', 'vm-access'];
export function signs(c: Case, l: Identity[]): Map<string, Sign[]> {
  const out = new Map<string, Sign[]>(), hits = c.findings.filter((f) => f.state === 'hit' && f.verdict !== 'harmless').map((f) => ({ id: f.hunt, text: low(JSON.stringify(f.table?.rows ?? [])) }));
  const board = c.entities.filter((e) => e.verdict !== 'cleared' && e.kind !== 'ip'), tell = (id: string) => (MI_HUNTS.includes(id) ? MI_HUNTS.indexOf(id) : 99); // the hunts about machine tokens say most
  hits.sort((a, b) => tell(a.id) - tell(b.id));
  for (const i of l) {
    const s: Sign[] = [], names = [i.id, i.appId, ...(i.shared && i.rid ? [i.rid] : [])].map(low);
    for (const h of hits) if (names.some((n) => mentions(h.text, n)) && !s.some((x) => x.hunt === h.id)) s.push({ hunt: h.id });
    for (const x of i.hosts) {
      const e = board.find((b) => low(b.ref) === low(x.id)), h = ON_HOST.map((id) => hits.find((y) => y.id === id && (mentions(y.text, low(x.id)) || mentions(y.text, low(x.name))))).find(Boolean);
      if (e?.verdict === 'confirmed' || (e && !h)) s.push({ host: x.name, state: e!.verdict as 'confirmed' | 'suspected' });
      else if (h) s.push({ host: x.name, hunt: h.id });
    }
    if (s.length) out.set(i.id, s);
  }
  return out;
}
/** The ones with a sign first: a token seen in use, then a machine that is known to be lost, then the rest */
export const urgency = (s?: Sign[]) => (!s ? 0 : s.some((x) => x.hunt && !x.host) ? 3 : s.some((x) => x.state === 'confirmed') ? 2 : 1);
export const asEntity = (i: Identity): Pick<Entity, 'kind' | 'ref' | 'name' | 'appId' | 'facts'> => ({ kind: 'mi', ref: i.id, name: i.name, appId: i.appId, facts: [['Kind', i.shared ? 'Managed identity, shared' : 'Managed identity of one resource'], ...(i.rid ? [['Resource', i.rid] as [string, string]] : []), ...(i.hosts.length ? [['Used by', i.hosts.map((h) => h.name).join(', ')] as [string, string]] : []), ['Reach', LEVEL[i.level]]] });
/** Hunts that show a machine token being taken or used by somebody else */
export const MI_HUNTS = ['token-many-ips', 'mi-federated', 'kv-scripted', 'kv-bulk', 'imds-host', 'web-to-imds', 'mint-ops', 'run-fanout', 'run-endpoint', 'kv-denied'];
