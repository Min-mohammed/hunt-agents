import { above, place, roleName, vaultPolicies, type AppRole, type DirRole, type RoleRow, type VaultRow } from './actions';
import { ApiError, explain, list, type Api } from './api';
import { pool } from './pool';
import type { Case, Entity, Row } from './types';

/**
 * Every managed identity in the tenant, and what it opens.
 * A stolen machine token can't be called back, so what counts is what the identity may still do.
 */
export type Level = 'tenant' | 'azure' | 'secrets' | 'data' | 'some' | 'read' | 'none';
export const LEVEL: Record<Level, string> = { tenant: 'Can take over the tenant', azure: 'Can change Azure', secrets: 'Can read secrets', data: 'Can reach data', some: 'Has some rights', read: 'Can only look', none: 'Opens nothing' };
export interface Reach { how: 'azure' | 'vault' | 'entra' | 'api'; t: string; where: string; group?: string; level: Level; rank: number }
export interface Host { id: string; name: string; type: string }
export interface Identity { id: string; appId: string; name: string; /** several resources can use it */ shared: boolean; rid?: string; hosts: Host[]; can: Reach[]; level: Level; rank: number }
interface Sp { id: string; appId: string; displayName: string; alternativeNames?: string[] }
interface HostRow extends Row { id: string; name: string; type: string; identity: { principalId?: string; userAssignedIdentities?: Record<string, { principalId?: string } | null> } }
export interface Raw { ids: Map<string, Sp>; roles: RoleRow[]; groups: { id: string; name: string; members: string[]; roles: RoleRow[] }[]; policies: VaultRow[]; entra: DirRole[]; api: AppRole[]; apiNames: Map<string, string>; hosts: HostRow[]; notes: string[] }

const low = (s: string) => s.toLowerCase();
/** Reads all of it with a handful of requests, however many identities there are. Changes nothing. */
export async function readIdentities(api: Api, what: { hosts?: boolean }): Promise<Raw> {
  const notes: string[] = [];
  const soft = async <T>(name: string, p: Promise<T>, other: T): Promise<T> => p.catch((e) => { if (e instanceof ApiError && [400, 403, 404].includes(e.status)) { notes.push(`${name} couldn’t be read. ${explain(e)}`); return other; } throw e; });
  const sps = await list<Sp>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`servicePrincipalType eq 'ManagedIdentity'`)}&$select=id,appId,displayName,alternativeNames&$top=999`, 20_000);
  const ids = new Map(sps.map((s) => [low(s.id), s])), mine = (id: string) => ids.has(low(id));
  const graphApi = soft('API permissions', (async () => {
    const g = (await list<{ id: string; appRoles: { id: string; value: string }[] }>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`appId eq '00000003-0000-0000-c000-000000000000'`)}&$select=id,appRoles`))[0];
    return { rows: g ? (await list<AppRole>(api, 'graph', `/v1.0/servicePrincipals/${g.id}/appRoleAssignedTo?$top=999`, 20_000)).filter((r) => mine(r.principalId)) : [], names: new Map((g?.appRoles ?? []).map((r) => [r.id, r.value])) };
  })(), { rows: [] as AppRole[], names: new Map<string, string>() });
  const [all, policies, entra, app, hosts] = await Promise.all([
    api.rg<RoleRow & { holder: string }>(`authorizationresources
| where type =~ 'microsoft.authorization/roleassignments'
| where tostring(properties.principalType) in~ ('ServicePrincipal', 'Group')
| project id, principalId = tostring(properties.principalId), holder = tostring(properties.principalType), scope = tostring(properties.scope), role = tostring(properties.roleDefinitionId), properties`),
    vaultPolicies(api).then((l) => l.filter((r) => mine(r.policy.objectId))),
    soft('Administrator roles', list<DirRole>(api, 'graph', '/v1.0/roleManagement/directory/roleAssignments?$expand=roleDefinition', 20_000).then((l) => l.filter((r) => mine(r.principalId))), []),
    graphApi,
    what.hosts ? api.rg<HostRow>(`resources
| where isnotnull(identity)
| project id, name, type, identity`) : [],
  ]);
  // the same assignment comes back once per subscription when it sits above them
  const seen = new Set<string>(), roles = all.filter((r) => !seen.has(low(r.id)) && seen.add(low(r.id))), byGroup = new Map<string, RoleRow[]>();
  for (const r of roles) if (low(r.holder) === 'group') byGroup.set(low(r.principalId), [...(byGroup.get(low(r.principalId)) ?? []), r]);
  const MAX = 150, gids = [...byGroup.keys()].slice(0, MAX), groups: Raw['groups'] = [];
  if (byGroup.size > MAX) notes.push(`${byGroup.size} groups hold Azure roles. Only the first ${MAX} were searched for managed identities.`);
  if (gids.length) {
    const names = new Map((await api.send<{ value: { id: string; displayName: string }[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: gids, types: ['group'] } })).body.value.map((g) => [low(g.id), g.displayName]));
    await pool(gids, 5, async (g) => {
      const r = await soft(`Members of the group ${names.get(g) ?? g}`, api.send<{ value: { id: string }[] }>({ plane: 'graph', m: 'GET', u: `/v1.0/groups/${g}/transitiveMembers/microsoft.graph.servicePrincipal?$count=true&$select=id&$top=999`, h: { ConsistencyLevel: 'eventual' } }).then((x) => x.body.value), []), members = r.map((x) => x.id).filter(mine);
      if (members.length) groups.push({ id: g, name: names.get(g) ?? g, members, roles: byGroup.get(g)! });
    });
  }
  return { ids, roles: roles.filter((r) => mine(r.principalId)), groups, policies, entra, api: app.rows, apiNames: app.names, hosts, notes };
}

const TAKEOVER = /^(Global|Privileged Role|Privileged Authentication|Application|Cloud Application|Hybrid Identity|Partner Tier2 Support|Domain Name|External Identity Provider|Security) Administrator$|^Partner Tier2 Support$/;
const API_TAKEOVER = /^(RoleManagement\.ReadWrite\.(Directory|All)|AppRoleAssignment\.ReadWrite\.All|Application\.ReadWrite\.All|RoleAssignmentSchedule\.ReadWrite\.Directory|RoleEligibilitySchedule\.ReadWrite\.Directory|PrivilegedAccess\..*ReadWrite.*|PrivilegedAssignmentSchedule\.ReadWrite.*|UserAuthenticationMethod\.ReadWrite\.All|Policy\.ReadWrite\.(ConditionalAccess|AuthenticationMethod|PermissionGrant)|Domain\.ReadWrite\.All)$/;
/** What a role is worth to an attacker. Names that nobody here has weighed count as “some rights”, never as harmless. */
export function weigh(role: string, scope: string): [Level, number] {
  const wide = above(scope) || /^\/subscriptions\/[^/]+$/i.test(scope) ? 10 : /^\/subscriptions\/[^/]+\/resourceGroups\/[^/]+$/i.test(scope) ? 4 : 0;
  if (/^(Owner|User Access Administrator|Role Based Access Control Administrator)$/.test(role)) return ['azure', 80 + wide];
  if (/^Contributor$/.test(role)) return ['azure', 74 + wide];
  if (/^Key Vault (Administrator|Secrets User|Secrets Officer|Certificates Officer|Certificate User|Crypto Officer|Crypto User|Data Access Administrator|Contributor)$/.test(role)) return ['secrets', 60 + wide];
  if (/^(Virtual Machine|Automation|Website|Logic App|Managed Identity|Network|Storage Account|Classic .*|Azure Arc .*|Azure Kubernetes Service .*|Container Apps?|Desktop Virtualization .*|Log Analytics|Monitoring|SQL .*|Cosmos DB .*|DocumentDB .*|Azure AI .*|Cognitive Services) ?(Contributor|Operator|Administrator|Admin|Key Operator|Key Operator Service Role|Administrator Login|User Login|Cluster Admin.*|RBAC .*|Resource Administrator|Account Contributor|DB Contributor|Security Manager|Server Contributor|Account Reader Role)/.test(role)) return ['azure', 56 + wide];
  if (/Data (Owner|Contributor|Reader|Sender|Receiver)|Blob|Queue|Table|File|Backup|Snapshot|Disk/.test(role)) return ['data', 40 + wide];
  if (/Reader$|^Reader/.test(role)) return ['read', 10 + wide];
  return ['some', 28 + wide];
}
const LOOKS = /get|list|all|backup|unwrapkey|decrypt|sign/i;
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
  const role = async (r: RoleRow, who: string, group?: string) => { const t = await roleName(api, r.role), [level, rank] = weigh(t, r.scope); give(who, { how: 'azure', t, where: place(r.scope), group, level, rank }); };
  for (const r of raw.roles) await role(r, r.principalId);
  for (const g of raw.groups) for (const r of g.roles) for (const m of g.members) await role(r, m, g.name);
  for (const v of raw.policies) {
    const p = Object.entries(v.policy.permissions ?? {}).filter(([, l]) => l?.length), reads = p.some(([, l]) => l.some((x) => LOOKS.test(x)));
    give(v.policy.objectId, { how: 'vault', t: p.map(([k, l]) => `${k}: ${l.join(', ')}`).join('; ') || 'On the access list', where: `key vault ${v.name}`, level: reads ? 'secrets' : 'some', rank: reads ? 62 : 30 });
  }
  for (const r of raw.entra) { const t = r.roleDefinition?.displayName ?? 'Administrator role', boss = TAKEOVER.test(t), look = /Reader/.test(t); give(r.principalId, { how: 'entra', t, where: r.directoryScopeId === '/' ? 'the whole tenant' : r.directoryScopeId, level: boss ? 'tenant' : look ? 'read' : 'some', rank: boss ? 100 : look ? 20 : 50 }); }
  for (const r of raw.api) { const t = raw.apiNames.get(r.appRoleId) ?? 'A permission', boss = API_TAKEOVER.test(t), data = /^(Mail|MailboxSettings|Files|Sites|Chat|ChannelMessage|Calendars|Contacts|Notes|Team)/.test(t); give(r.principalId, { how: 'api', t, where: r.resourceDisplayName, level: boss ? 'tenant' : data ? 'data' : /ReadWrite|Manage|FullControl|Send/.test(t) ? 'some' : 'read', rank: boss ? 98 : data ? 52 : /ReadWrite|Manage|FullControl|Send/.test(t) ? 45 : 18 }); }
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
