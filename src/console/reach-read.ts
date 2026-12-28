import { useSyncExternalStore } from 'react';
import { vaultPolicies, type AppRole, type DirRole } from './actions';
import { ApiError, explain, get, list, type Api } from './api';
import { getCase } from './case';
import { weighApi } from './identities';
import { pool } from './pool';
import { build, judge, onlyLooks, type Can, type DirObj, type Fic, type Graph, type Perm, type Raw, type Sign } from './reach';
import { bigTenant } from './reach-big';
import { isProtected } from './safety';
import type { Case, Row } from './types';

/**
 * Reads who holds which right, for the page “Who can reach what”. Every call here is a read.
 * It reads rights, not people: a tenant can have a hundred thousand people, and the few hundred names that hold a right are what matters.
 * So the work grows with the number of rights, and where even that is too much, a limit below says what was left out.
 */
export const CAPS = { names: 5000, most: 20_000, groups: 150, members: 100, apps: 200, owners: 200, ids: 200, targets: 5000, subs: 40, board: 40 };
/** How many of a list Microsoft hands back along with the thing it belongs to */
const EXPANDS = 20;
/** A laptop or phone that is registered to a person. `start` is when it was added */
export interface Device { id: string; name: string; start?: string; off?: boolean }
export interface ReachState { api?: Api; graph?: Graph; /** what is being read right now */ busy?: string; /** the rights are there, but who can sign in as each name is still being read */ part?: boolean; error?: string; /** the picture is the made-up very large tenant, with these names as the attacker's */ big?: [string, Sign][]; /** the cuts that had run when the reading began */ cuts?: string; /** the devices of each person that was pressed, by object ID. A text says why they couldn't be read */ devices?: Map<string, Device[] | string> }
let state: ReachState = {};
const subs = new Set<() => void>();
const set = (s: ReachState) => ((state = s), subs.forEach((f) => f()));
export const getReach = () => state;
export const useReach = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), getReach, getReach);
export const dropReach = () => set({});
/** Which cuts have run, and which of them were taken back. When this differs from what it was at the reading, the picture is older than the tenant. */
export const cutMark = (c: Case | null) => (c?.cuts ?? []).filter((k) => k.ran).map((k) => `${k.id} ${k.ran} ${k.state === 'undone' ? 'back' : k.state === 'running' ? 'going' : 'out'}`).join('|');
/** Practice only: the picture of a made-up tenant that is very large, to see how the page copes. Nothing is read for it. */
export function showBig(api: Api) {
  if (api.kind !== 'demo') return;
  const { raw, hot } = bigTenant();
  set({ api, graph: build(raw, () => undefined, ''), big: hot });
}

const low = (s: string) => s.toLowerCase(), last = (id: string) => low(id.split('/').pop() ?? id), enc = encodeURIComponent, n = (x: number) => x.toLocaleString('en');
const DAYS = 14;
const make = (raw: Raw) => build(raw, isProtected, new Date(Date.now() - DAYS * 864e5).toISOString());

interface Obj { '@odata.type'?: string; id: string; displayName?: string; userPrincipalName?: string; accountEnabled?: boolean; appId?: string; servicePrincipalType?: string; alternativeNames?: string[]; appOwnerOrganizationId?: string | null; securityEnabled?: boolean }
function toObj(x: Obj): DirObj | null {
  const t = x['@odata.type'] ?? '';
  if (/servicePrincipal$/i.test(t) || x.servicePrincipalType) return { id: x.id, type: 'sp', name: x.displayName ?? x.id, appId: x.appId, spType: x.servicePrincipalType, alt: x.alternativeNames, owner: x.appOwnerOrganizationId, on: x.accountEnabled };
  if (/user$/i.test(t) || x.userPrincipalName) return { id: x.id, type: 'user', name: x.displayName ?? x.userPrincipalName ?? x.id, upn: x.userPrincipalName, on: x.accountEnabled };
  return /group$/i.test(t) ? { id: x.id, type: 'group', name: x.displayName ?? x.id } : null;
}
interface SubRow extends Row { id: string; name: string; subscriptionId: string; chain?: { name?: string }[] | null }
interface DefRow extends Row { id: string; roleName?: string; roleType?: string; permissions?: Perm[] | null }
interface RaRow extends Row { id: string; principalId: string; scope: string; role: string; cond?: string }
interface FlagRow extends Row { id: string; name: string; flag?: string }
interface HostRow extends Row { id: string; name: string; type: string; kind?: string; identity?: { userAssignedIdentities?: Record<string, { principalId?: string } | null> } }
interface Creds { passwordCredentials?: { displayName?: string | null; startDateTime?: string }[]; keyCredentials?: { displayName?: string | null; startDateTime?: string }[]; owners?: Obj[] }
type Say = (busy: string) => void;

/** A read that Microsoft refuses leaves a note, so nobody takes a gap for a clean result. Only a lost session stops everything. */
const softly = (notes: string[]) => <T,>(what: string, p: Promise<T>, other: T): Promise<T> => p.catch((e) => { if (!(e instanceof ApiError)) throw e; notes.push(`${what} couldn’t be read. ${explain(e)}`); return other; });
/** For what only some tenants have. A tenant without that licence has nothing to miss, so it gets no note. */
const quiet = <T,>(p: Promise<T>, other: T, notes?: string[], what?: string): Promise<T> => p.catch((e) => { if (!(e instanceof ApiError)) throw e; if (notes && what && e.status !== 404 && !/licen[sc]e|premium|AadPremium/i.test(`${e.code} ${e.message}`)) notes.push(`${what} couldn’t be read. ${explain(e)}`); return other; });
/** Asks again without one part of the question, when Microsoft refuses the question as it stands. What that part would have brought is then read another way. */
const without = (u: string, part: 'select' | 'expand') => u.replace(new RegExp(`([?&])\\$${part}=[^&]*(&|$)`), (_, a: string, b: string) => (b ? a : ''));
const orWithout = <T,>(part: 'select' | 'expand', read: (u: string) => Promise<T>, u: string): Promise<T> => read(u).catch((e) => { if (!(e instanceof ApiError) || e.status !== 400) throw e; return read(without(u, part)); });
/** For a list that holds several kinds of thing: people, apps, groups, devices. It asks for a few fields by name, and some of them only one kind has. If Microsoft refuses that, the same list is asked for with everything in it. */
const mixed = <T,>(read: (u: string) => Promise<T>, u: string) => orWithout('select', read, u);
const count = async (api: Api, kql: string) => Number((await api.rg<{ n: number } & Row>(`${kql}\n| summarize n = count()`))[0]?.n ?? 0);
const ROLES = `authorizationresources\n| where type =~ 'microsoft.authorization/roleassignments'`;
const APIS = ['00000003-0000-0000-c000-000000000000', '00000002-0000-0ff1-ce00-000000000000', '00000003-0000-0ff1-ce00-000000000000'];
const SELECT = 'id,displayName,userPrincipalName,accountEnabled,appId,servicePrincipalType,alternativeNames,appOwnerOrganizationId';

/** The names behind the IDs, a thousand at a time */
async function lookUp(api: Api, raw: Raw, ids: Iterable<string>, say?: Say) {
  const todo = [...new Set([...ids].map(low))].filter((id) => id && !raw.objects.has(id));
  for (let i = 0; i < todo.length; i += 1000) {
    if (say && todo.length > 2000) say(`Looking up the names behind the rights: ${n(i)} of ${n(todo.length)}`);
    const r = await api.send<{ value: Obj[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: todo.slice(i, i + 1000), types: ['user', 'group', 'servicePrincipal'] } });
    for (const x of r.body.value) { const o = toObj(x); if (o) raw.objects.set(low(o.id), o); }
  }
}
/** What a role allows, for the roles that Resource Graph didn't describe */
async function roleDefs(api: Api, raw: Raw) {
  const missing = [...new Map(raw.roles.filter((r) => !raw.defs.get(last(r.role))?.name).map((r) => [last(r.role), r.role])).values()];
  await pool(missing.slice(0, 400), 5, async (id) => {
    const d = await quiet(get<{ properties?: { roleName?: string; type?: string; permissions?: Perm[] } }>(api, 'arm', `${id}?api-version=2022-04-01`), null);
    if (d?.properties?.roleName) raw.defs.set(last(id), { name: d.properties.roleName, custom: d.properties.type !== 'BuiltInRole', perms: d.properties.permissions ?? [] });
  });
  const left = new Set(raw.roles.filter((r) => !raw.defs.get(last(r.role))?.name).map((r) => last(r.role))).size, old = raw.notes.findIndex((x) => /roles? couldn’t be read by name/.test(x));
  if (old >= 0) raw.notes.splice(old, 1);
  if (left) raw.notes.push(`${n(left)} Azure ${left === 1 ? 'role' : 'roles'} couldn’t be read by name. Whoever holds ${left === 1 ? 'it' : 'one'} is shown with “some rights”, which can be too little.`);
}

/** The rights themselves: Azure roles, administrator roles, app permissions and vault access lists, and the names of whoever holds them. */
async function rights(api: Api, say: Say): Promise<Raw> {
  const notes: string[] = [], soft = softly(notes);
  const raw: Raw = { tenant: { id: api.me.tenant, name: api.me.tenantName || api.me.domain || 'This tenant' }, subs: [], defs: new Map(), roles: [], dir: [], api: [], objects: new Map(), groups: new Map(), apps: new Map(), hosts: [], miFics: new Map(), vaults: [], policies: [], storage: [], grants: [], rest: {}, notes, at: new Date().toISOString() };
  say('Reading the subscriptions and what each role allows');
  // a new column can't be called “kind”: Microsoft's query engine refuses that word as a name, though it reads a column that already has it
  const [subRows, defs, roleCount, targets, lighthouse] = await Promise.all([
    soft('The list of subscriptions', api.rg<SubRow>(`resourcecontainers\n| where type =~ 'microsoft.resources/subscriptions'\n| project id, name, subscriptionId, chain = properties.managementGroupAncestorsChain`), []),
    soft('What each Azure role allows', api.rg<DefRow>(`authorizationresources\n| where type =~ 'microsoft.authorization/roledefinitions'\n| project id, roleName = tostring(properties.roleName), roleType = tostring(properties.type), permissions = properties.permissions`), []),
    quiet(count(api, ROLES), 0),
    quiet(count(api, `resources\n| where type in~ ('microsoft.keyvault/vaults', 'microsoft.storage/storageaccounts')`), 0),
    quiet(count(api, `managedservicesresources\n| where type =~ 'microsoft.managedservices/registrationassignments'`), 0),
  ]);
  raw.subs = subRows.map((s) => ({ id: s.subscriptionId, name: s.name, chain: (s.chain ?? []).map((c) => c?.name ?? '').filter(Boolean) }));
  // Microsoft's own roles sit above every subscription. A role that somebody made here sits in one, or in a management group
  for (const d of defs) if (d.roleName) raw.defs.set(last(d.id), { name: d.roleName, custom: d.roleType ? /custom/i.test(d.roleType) : !/^\/providers\/Microsoft\.Authorization\//i.test(d.id), perms: Array.isArray(d.permissions) ? d.permissions : [] });
  if (lighthouse) notes.push(`${n(lighthouse)} ${lighthouse === 1 ? 'part of Azure is' : 'parts of Azure are'} managed by another company through Azure Lighthouse. Their people aren’t in this picture.`);

  say(roleCount > 5000 ? `Reading ${n(roleCount)} Azure roles. On a tenant of this size that takes a few minutes` : 'Reading who holds which role');
  const wide = targets > CAPS.targets;
  const [roles, dir, dirDefs, eligible, apis, vaults, storage, policies, people, apps, blocked] = await Promise.all([
    soft('Azure roles', api.rg<RaRow>(`${ROLES}\n| project id, principalId = tostring(properties.principalId), scope = tostring(properties.scope), role = tostring(properties.roleDefinitionId), cond = tostring(properties.condition)`), []),
    // the name of each role comes along. If Microsoft won't send it along, the list of roles that is read beside it has the names
    soft('Administrator roles', orWithout('expand', (u) => list<DirRole>(api, 'graph', u, 20_000), '/v1.0/roleManagement/directory/roleAssignments?$expand=roleDefinition'), []),
    quiet(list<{ id: string; templateId?: string; displayName: string }>(api, 'graph', '/v1.0/roleManagement/directory/roleDefinitions?$select=id,templateId,displayName'), []),
    quiet(list<DirRole>(api, 'graph', '/v1.0/roleManagement/directory/roleEligibilityScheduleInstances', 20_000), [], notes, 'Administrator roles that can be switched on'),
    Promise.all(APIS.map((a) => soft('App permissions', (async () => {
      const g = (await list<{ id: string; displayName: string; appRoles?: { id: string; value: string }[] }>(api, 'graph', `/v1.0/servicePrincipals?$filter=${enc(`appId eq '${a}'`)}&$select=id,displayName,appRoles`))[0], names = new Map((g?.appRoles ?? []).map((r) => [r.id, r.value]));
      return g ? (await list<AppRole & { principalType?: string }>(api, 'graph', `/v1.0/servicePrincipals/${g.id}/appRoleAssignedTo`, 20_000)).filter((r) => !r.principalType || r.principalType === 'ServicePrincipal').map((r) => ({ id: r.id, principalId: r.principalId, value: names.get(r.appRoleId) ?? '', api: g.displayName })).filter((r) => r.value) : [];
    })(), []))),
    wide ? [] : soft('The list of key vaults', api.rg<FlagRow>(`resources\n| where type =~ 'microsoft.keyvault/vaults'\n| project id, name, flag = tostring(properties.enableRbacAuthorization)`), []),
    wide ? [] : soft('The list of storage accounts', api.rg<FlagRow>(`resources\n| where type =~ 'microsoft.storage/storageaccounts'\n| project id, name, flag = tostring(properties.allowSharedKeyAccess)`), []),
    soft('The access lists of key vaults', vaultPolicies(api), []),
    quiet(api.send<unknown>({ plane: 'graph', m: 'GET', u: '/v1.0/users/$count', h: { ConsistencyLevel: 'eventual' } }).then((r) => r.body), undefined),
    quiet(api.send<unknown>({ plane: 'graph', m: 'GET', u: '/v1.0/servicePrincipals/$count', h: { ConsistencyLevel: 'eventual' } }).then((r) => r.body), undefined),
    // Microsoft hands back a person by ID without saying whether the sign-in is blocked. So the blocked ones are listed once, by ID only
    soft('The list of people whose sign-in is blocked', list<{ id: string }>(api, 'graph', `/v1.0/users?$filter=${enc('accountEnabled eq false')}&$select=id&$top=999`, CAPS.most + 1), null),
  ]);
  // the same assignment comes back once per subscription when it sits above them
  const seen = new Set<string>();
  for (const r of roles) if (!seen.has(low(r.id)) && seen.add(low(r.id))) raw.roles.push({ id: low(r.id), principalId: r.principalId, scope: r.scope, role: r.role, cond: !!r.cond });
  const dirName = new Map(dirDefs.flatMap((d) => [[d.id, d.displayName], [d.templateId ?? d.id, d.displayName]] as [string, string][]));
  const admin = (r: DirRole, eligible?: boolean) => ({ id: r.id, principalId: r.principalId, role: r.roleDefinition?.displayName ?? dirName.get(r.roleDefinitionId) ?? 'An administrator role', scope: r.directoryScopeId || '/', eligible });
  raw.dir = [...dir.map((r) => admin(r)), ...eligible.map((r) => admin(r, true))];
  raw.api = apis.flat();
  raw.vaults = vaults.map((v) => ({ id: v.id, name: v.name, rbac: /^true$/i.test(v.flag ?? '') }));
  raw.storage = storage.map((s) => ({ id: s.id, name: s.name, keys: !/^false$/i.test(s.flag ?? '') }));
  raw.policies = policies.map((v) => ({ id: v.id, name: v.name, who: v.policy.objectId, may: v.policy.permissions ?? {} }));
  raw.rest = { people: typeof people === 'number' ? people : undefined, apps: typeof apps === 'number' ? apps : undefined };
  if (blocked) raw.blocked = { ids: new Set(blocked.slice(0, CAPS.most).map((x) => low(x.id))), whole: blocked.length <= CAPS.most };
  if (blocked && blocked.length > CAPS.most) notes.push(`More than ${n(CAPS.most)} people in this tenant have their sign-in blocked. The first ${n(CAPS.most)} are marked as blocked here, so a name can be blocked without this page saying so.`);
  if (wide) notes.push(`This tenant has ${n(targets)} key vaults and storage accounts. Only those that somebody holds a right on by name are in the picture. Whoever can change a subscription opens the others in it too.`);
  if (api.kind === 'live') notes.push('Of the app permissions, those for Microsoft Graph, Exchange Online and SharePoint were read. What an app may do in your own APIs isn’t shown.');
  await roleDefs(api, raw);

  // whose names to look up: everyone, unless that is too many. Then those who can do more than look
  const cans = new Map<string, Can>(), canOf = (role: string) => { const k = last(role); if (!cans.has(k)) cans.set(k, judge(raw.defs.get(k) ?? { name: '', custom: true, perms: [] })); return cans.get(k)!; };
  const holds = new Map<string, boolean>(), mark = (id: string, more: boolean) => holds.set(low(id), holds.get(low(id)) || more);
  for (const r of raw.roles) mark(r.principalId, !onlyLooks(canOf(r.role)));
  for (const r of raw.dir) mark(r.principalId, !/Reader/.test(r.role));
  for (const r of raw.api) mark(r.principalId, weighApi(r.value)[0] !== 'read');
  for (const v of raw.policies) mark(v.who, true);
  const all = [...holds.keys()], more = all.filter((id) => holds.get(id)), wanted = (all.length > CAPS.names ? more : all).slice(0, CAPS.most);
  const lookers = all.length - more.length;
  if (all.length > CAPS.names && lookers) notes.push(`${n(lookers)} ${lookers === 1 ? 'name holds' : 'names hold'} rights that only look. On a tenant of this size ${lookers === 1 ? 'it is' : 'they are'} left out of the picture.`);
  if (wanted.length < (all.length > CAPS.names ? more : all).length) notes.push(`${n(more.length)} names hold rights that do more than look. The first ${n(CAPS.most)} were looked up, and the others are left out.`);
  await lookUp(api, raw, wanted, say);
  if (all.length > CAPS.names) { const known = (id: string) => raw.objects.has(low(id)); raw.roles = raw.roles.filter((r) => known(r.principalId)); raw.dir = raw.dir.filter((r) => known(r.principalId)); raw.api = raw.api.filter((r) => known(r.principalId)); }
  return raw;
}

/** Who can sign in as each name: the members and owners of groups, the owners and trusts of apps, and the machines that run as an identity. Only for names that can do more than look. */
async function ways(api: Api, raw: Raw, g: Graph, say: Say) {
  const notes = raw.notes, soft = softly(notes), held = (kind: string) => [...g.nodes.values()].filter((x) => x.kind === kind && x.level !== 'none' && x.level !== 'read').sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name));
  // an answer that names somebody in full saves looking them up. One that gives only an ID is looked up at the end
  const keep = (l: Obj[] | undefined) => (l ?? []).flatMap((x) => { const o = x.displayName || x.userPrincipalName ? toObj(x) : null; if (o && !raw.objects.has(low(o.id))) raw.objects.set(low(o.id), o); return x.id ? [low(x.id)] : []; });
  let failed = 0;
  const tried = <T,>(p: Promise<T>, other: T): Promise<T> => p.catch((e) => { if (!(e instanceof ApiError)) throw e; failed++; return other; });
  // Microsoft hands back 20 owners at most along with an app, and doesn't say when there are more. So a full 20 is asked for again, on its own
  let crowded = 0;
  // The same goes for an answer that came without its owners, because Microsoft wouldn't send them along
  const owners = async (path: string | false | null | undefined, first?: Obj[]) => { if (!path || (first && first.length < EXPANDS)) return first; const l = await tried(mixed((u) => list<Obj>(api, 'graph', u, CAPS.owners + 1), `/v1.0/${path}/owners?$select=${SELECT}`), first); if (l && l.length > CAPS.owners) crowded++; return l?.slice(0, CAPS.owners); };

  say('Reading which machines run as which identity');
  const hosts = await soft('Which resources run as a shared managed identity', api.rg<HostRow>(`resources\n| where tostring(identity.type) contains 'UserAssigned'\n| project id, name, type, kind, identity`), []);
  raw.hosts = hosts.map((h) => ({ id: h.id, name: h.name, type: h.type, kind: h.kind, ids: Object.values(h.identity?.userAssignedIdentities ?? {}).map((x) => x?.principalId ?? '').filter(Boolean) }));

  // groups: the first members of each, and its owners, who can add themselves
  const groups = held('group'), big: string[] = [];
  if (groups.length > CAPS.groups) notes.push(`${n(groups.length)} groups hold rights that do more than look. The members of the ${CAPS.groups} most dangerous were read, and the other groups stand in the picture without their members.`);
  let done = 0;
  await pool(groups.slice(0, CAPS.groups), 5, async (x) => {
    const m = await tried(mixed((u) => api.send<{ '@odata.count'?: number; value: Obj[]; '@odata.nextLink'?: string }>({ plane: 'graph', m: 'GET', u, h: { ConsistencyLevel: 'eventual' } }).then((r) => r.body), `/v1.0/groups/${x.id}/transitiveMembers?$count=true&$top=${CAPS.members}&$select=${SELECT}`), null);
    const owners = await tried(mixed((u) => list<Obj>(api, 'graph', u, 100), `/v1.0/groups/${x.id}/owners?$select=${SELECT}`), []);
    if (m) raw.groups.set(x.id, { members: keep(m.value), owners: keep(owners), n: m['@odata.count'] ?? m.value.length, more: !!m['@odata.nextLink'] });
    if (m?.['@odata.nextLink']) big.push(x.name);
    say(`Reading who is in the groups that hold rights: ${++done} of ${Math.min(groups.length, CAPS.groups)}`);
  });
  if (failed) notes.push(`For some groups, the members or owners couldn’t be read (${n(failed)} ${failed === 1 ? 'read' : 'reads'} refused). Whoever is in them holds more than this page shows.`);
  if (big.length) notes.push(`${big.length === 1 ? `The group ${big[0]} has` : `${n(big.length)} groups have`} more than ${CAPS.members} members. Only the first ${CAPS.members} are in the picture by name. The group itself stands for the others, so a name can hold more than its own picture shows.`);

  // apps: who owns them, what signs in as them with no password, and how many passwords they have
  const apps = held('app');
  if (apps.length > CAPS.apps) notes.push(`${n(apps.length)} apps hold rights that do more than look. Who can sign in as them was read for the ${CAPS.apps} most dangerous.`);
  failed = done = 0;
  await pool(apps.slice(0, CAPS.apps), 6, async (x) => {
    const o = raw.objects.get(x.id), creds = (c?: Creds | null) => [...(c?.passwordCredentials ?? []), ...(c?.keyCredentials ?? [])].map((k) => ({ name: k.displayName ?? '', start: k.startDateTime }));
    const sp = await tried(orWithout('expand', (u) => get<Creds>(api, 'graph', u), `/v1.0/servicePrincipals/${x.id}?$select=id,passwordCredentials,keyCredentials&$expand=owners`), null);
    const app = o?.appId && !x.foreign ? (await tried(orWithout('expand', (u) => list<Creds & { id: string }>(api, 'graph', u), `/v1.0/applications?$filter=${enc(`appId eq '${o.appId}'`)}&$select=id,appId,passwordCredentials,keyCredentials&$expand=owners`), []))[0] : undefined;
    const fics = app ? await tried(list<Fic>(api, 'graph', `/v1.0/applications/${app.id}/federatedIdentityCredentials`), []) : [];
    const [mine, theirs] = [await owners(app && `applications/${app.id}`, app?.owners), await owners(sp && `servicePrincipals/${x.id}`, sp?.owners)];
    raw.apps.set(x.id, { owners: keep(mine), spOwners: keep(theirs), creds: [...creds(app), ...creds(sp)], fics: fics.map((f) => ({ name: f.name, issuer: f.issuer ?? '', subject: f.subject ?? '' })) });
    say(`Reading who can sign in as each app: ${++done} of ${Math.min(apps.length, CAPS.apps)}`);
  });
  if (failed) notes.push(`For some apps, the owners, passwords or trusts couldn’t be read (${n(failed)} ${failed === 1 ? 'read' : 'reads'} refused). Somebody may be able to sign in as them without this page showing it.`);
  if (crowded) notes.push(`${crowded === 1 ? 'One app has' : `${n(crowded)} apps have`} more than ${CAPS.owners} owners. Only the first ${CAPS.owners} are in the picture.`);

  // shared managed identities: what signs in as them with no password
  const ids = held('mi').filter((x) => x.shared && x.rid);
  if (ids.length > CAPS.ids) notes.push(`${n(ids.length)} shared managed identities hold rights that do more than look. Their trusts were read for the ${CAPS.ids} most dangerous.`);
  failed = 0;
  await pool(ids.slice(0, CAPS.ids), 5, async (x) => {
    const l = await tried(list<{ name: string; properties?: { issuer?: string; subject?: string } }>(api, 'arm', `${x.rid}/federatedIdentityCredentials?api-version=2023-01-31`), []);
    if (l.length) raw.miFics.set(x.rid!, l.map((f) => ({ name: f.name, issuer: f.properties?.issuer ?? '', subject: f.properties?.subject ?? '' })));
  });
  if (failed) notes.push(`The trusts of ${n(failed)} shared managed ${failed === 1 ? 'identity' : 'identities'} couldn’t be read.`);

  // Azure roles that somebody can switch on. Microsoft answers this for one subscription at a time
  say('Reading the roles that can be switched on');
  const seen = new Set(raw.roles.map((r) => r.id));
  await pool(raw.subs.slice(0, CAPS.subs), 4, async (s) => {
    const l = await quiet(list<{ id: string; properties?: { principalId?: string; roleDefinitionId?: string; scope?: string } }>(api, 'arm', `/subscriptions/${s.id}/providers/Microsoft.Authorization/roleEligibilityScheduleInstances?api-version=2020-10-01`, 5000), [], notes, `The Azure roles that can be switched on in ${s.name}`);
    for (const r of l) if (r.properties?.principalId && r.properties.roleDefinitionId && !seen.has(low(r.id)) && seen.add(low(r.id))) raw.roles.push({ id: low(r.id), principalId: r.properties.principalId, scope: r.properties.scope ?? `/subscriptions/${s.id}`, role: r.properties.roleDefinitionId, eligible: true });
  });
  if (raw.subs.length > CAPS.subs) notes.push(`Azure roles that can be switched on were read for the first ${CAPS.subs} of ${n(raw.subs.length)} subscriptions.`);

  // the names on the board: every group they are in, and the apps they allowed to act for them
  const c = getCase(), guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const listed = [...new Map([...(c?.entities ?? []).filter((e) => e.verdict !== 'cleared'), ...(c?.findings ?? []).filter((f) => f.state === 'hit' && f.verdict !== 'harmless').flatMap((f) => f.names)].filter((e) => (e.kind === 'user' || e.kind === 'app' || e.kind === 'mi') && guid.test(e.ref)).map((e) => [low(e.ref), e])).values()], board = listed.slice(0, CAPS.board);
  await pool(board, 5, async (e) => {
    const id = low(e.ref), l = await tried(api.send<{ value: string[] }>({ plane: 'graph', m: 'POST', u: `/v1.0/directoryObjects/${id}/getMemberGroups`, b: { securityEnabledOnly: false } }).then((r) => r.body.value), []);
    for (const grp of l.map(low)) if (raw.objects.get(grp)?.type === 'group') { const m = raw.groups.get(grp) ?? { members: [], owners: [] }; if (!m.members.includes(id)) m.members.push(id); raw.groups.set(grp, m); }
    if (e.kind === 'user') for (const x of await tried(list<{ id: string; clientId: string; consentType?: string; principalId?: string | null; scope?: string }>(api, 'graph', `/v1.0/users/${id}/oauth2PermissionGrants`), [])) raw.grants.push({ id: x.id, app: x.clientId, person: x.principalId ?? id, scope: x.scope ?? '' });
  });
  if (listed.length > board.length) notes.push(`${n(listed.length)} names are on your board or were seen by the hunts. Which groups they are in, and which apps they allowed, was read for the first ${CAPS.board}.`);
  notes.push('Which apps people allowed to read their mail or files was looked up for the names on the board only. What an administrator allowed an app to do for everyone who signs in to it wasn’t read.');

  await roleDefs(api, raw);
  await lookUp(api, raw, [...raw.roles.filter((r) => r.eligible).map((r) => r.principalId), ...[...raw.groups.values()].flatMap((m) => [...m.members, ...m.owners]), ...[...raw.apps.values()].flatMap((a) => [...a.owners, ...a.spOwners]), ...raw.grants.flatMap((x) => [x.app, x.person ?? '']), ...board.map((e) => e.ref)]);
}

/** The laptops and phones that are registered to one person. Read when that person is pressed, so it costs one call and never the whole tenant. */
export async function readDevices(api: Api, id: string) {
  if (state.api !== api || state.big || state.devices?.has(id)) return;
  const put = (v: Device[] | string) => { if (state.api === api) set({ ...state, devices: new Map(state.devices).set(id, v) }); };
  put('');
  try {
    const l = await mixed((u) => list<{ id: string; displayName?: string; registrationDateTime?: string; accountEnabled?: boolean }>(api, 'graph', u, 200), `/v1.0/users/${id}/registeredDevices?$select=id,displayName,registrationDateTime,accountEnabled`);
    put(l.map((d) => ({ id: d.id, name: d.displayName ?? 'A device with no name', start: d.registrationDateTime, off: d.accountEnabled === false })).sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')));
  } catch (e) {
    put(explain(e) || 'Microsoft refused the read.');
  }
}

/** Reads the tenant and keeps the picture until the next reading. The rights come first, so there is something to look at early. */
export async function readReach(api: Api) {
  if (state.api === api && state.busy) return;
  const mine = () => state.api === api, say: Say = (busy) => { if (mine()) set({ ...state, busy }); }, cuts = cutMark(getCase()), old = state.api === api ? state.cuts : undefined;
  set({ api, graph: state.api === api ? state.graph : undefined, part: state.api === api ? state.part : undefined, busy: 'Reading the subscriptions', cuts: old, devices: state.api === api ? state.devices : undefined });
  try {
    const raw = await rights(api, say), first = make(raw);
    if (!mine()) return;
    const whole = !!state.graph && !state.part;
    set({ api, graph: whole ? state.graph : first, part: !whole, busy: 'Reading who can sign in as each name', cuts: whole ? old : cuts, devices: state.devices });
    await ways(api, raw, first, say);
    if (mine()) set({ api, graph: make(raw), cuts });
  } catch (e) {
    if (mine()) set({ api, graph: state.graph, part: state.part, error: explain(e), cuts: state.cuts, devices: state.devices });
  }
}
