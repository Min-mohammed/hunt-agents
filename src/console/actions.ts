import { ApiError, explain, get, list, subNames, type Api } from './api';
import { isGuid } from './clues';
import { deviceIfAny, deviceOf, whereIs, type Device } from './devices';
import { readIdentities } from './identities';
import { byRule, isolate, release } from './isolate';
import type { Call, Case, Change, Check, Cut, Entity, Kind, Row } from './types';

/** What an action works out before anything happens. The reader approves this, not a promise. */
export interface Plan { t: string; feels: string; lands: string; leaves?: string; warn?: string[]; changes: Change[]; /** what couldn’t be read, so nobody knows whether it is still open */ gaps?: string[]; /** what was found open and has no change here, because it has to be closed by hand */ hand?: string[]; /** not suggested this time, because another cut does the same and better */ pass?: boolean }
export interface Action {
  id: string;
  kinds: Kind[];
  /** 1 evict, 2 strip rights, 3 close the network, 4 stop new tokens, 5 replace secrets, 6 stop machines */
  phase: 1 | 2 | 3 | 4 | 5 | 6;
  t: string;
  /** suggested as soon as something is confirmed as the attacker's */
  auto: boolean;
  /** the changes depend on each other, so they go one at a time */
  seq?: boolean;
  /** page and step in the playbook */
  page: [string, string?];
  plan(api: Api, e: Entity, c: Case): Promise<Plan>;
  check(api: Api, e: Entity, cut: Cut): Promise<Check[]>;
}
export const PHASES = ['', 'Throw them out', 'Take rights away', 'Close the network', 'Stop new tokens', 'Change secrets', 'Stop machines'];

const q = encodeURIComponent;
const last = (id: string) => id.split('/').pop() ?? id;
const V = { ra: '2022-04-01', kv: '2023-07-01', st: '2023-05-01', vm: '2024-07-01', net: '2024-05-01', web: '2023-12-01', mi: '2023-01-31' };
const soft = async <T>(p: Promise<T>, other: T): Promise<T> => p.catch((e) => { if (e instanceof ApiError && [400, 403, 404].includes(e.status)) return other; throw e; });
/** Like soft, but says so in the plan when Microsoft refuses the read, so that nobody takes a gap for a clean result. A tenant without the PIM licence has nothing to miss. */
const softly = <T>(notes: string[], what: string, p: Promise<T>, other: T): Promise<T> => p.catch((e) => {
  if (!(e instanceof ApiError) || ![400, 403, 404].includes(e.status)) throw e;
  if (e.status !== 404 && !/licen[sc]e|premium/i.test(`${e.code} ${e.message}`)) notes.push(`${what} couldn’t be read, so they are missing from this plan. ${explain(e)}`);
  return other;
});
const gone = async (api: Api, plane: 'graph' | 'arm', u: string): Promise<boolean> => {
  try { await get(api, plane, u); return false; } catch (e) { if (e instanceof ApiError && e.status === 404) return true; throw e; }
};
/** "/subscriptions/…/resourceGroups/rg-app/providers/X/vaults/kv" → "kv in rg-app" */
export function place(scope: string): string {
  const s = scope.split('/').filter(Boolean);
  if (!s.length) return 'the whole tenant';
  if (/managementGroups/i.test(scope)) return `management group ${s.at(-1)}`;
  if (s.length === 2) return `subscription ${subNames.get(s[1].toLowerCase()) ?? `${s[1].slice(0, 8)}…`}`;
  if (s.length === 4) return `resource group ${s[3]}`;
  return `${s.at(-1)} in ${s[3]}`;
}
const spared = (cut: Cut, id: string) => cut.changes.some((c) => c.off && c.id.toLowerCase() === id.toLowerCase());
const doneIds = (cut: Cut) => cut.changes.filter((c) => ['done', 'gone', 'unknown'].includes(cut.results[c.id]?.s));

// ---------- shared: Azure roles ----------
export interface RoleRow extends Row { id: string; principalId: string; scope: string; role: string; properties: Record<string, unknown> }
const roleNames = new Map<string, string>();
export async function roleName(api: Api, id: string) {
  const g = last(id);
  if (!roleNames.has(g)) roleNames.set(g, await soft(get<{ properties: { roleName: string } }>(api, 'arm', `/providers/Microsoft.Authorization/roleDefinitions/${g}?api-version=${V.ra}`).then((r) => r.properties.roleName), 'Custom role'));
  return roleNames.get(g)!;
}
/** IDs for a query. A case file can hold anything in place of one, and a sign too many would change what the query asks. So it stops here, and never comes back as “nothing found”. */
const idList = (ids: string[]) => {
  const odd = ids.find((i) => !isGuid(i));
  if (odd !== undefined) throw new Error(`“${String(odd).slice(0, 60)}” isn’t an object ID, so nothing was looked up. Take this name off the board and add it again.`);
  return ids.map((i) => `'${i}'`).join(', ');
};
export const azureRoles = async (api: Api, ids: string[]) =>
  api.rg<RoleRow>(`authorizationresources
| where type =~ 'microsoft.authorization/roleassignments'
| where tostring(properties.principalId) in~ (${idList(ids)})
| project id, principalId = tostring(properties.principalId), scope = tostring(properties.scope), role = tostring(properties.roleDefinitionId), properties`);
/** Roles set at the root or on a management group can be removed only by somebody with rights up there, which most responders lack until they elevate. */
export const above = (scope: string) => scope === '/' || /^\/providers\/Microsoft\.Management\/managementGroups\//i.test(scope);
const reach = new WeakMap<Api, Promise<string[]>>();
export const myReach = (api: Api, fresh = false): Promise<string[]> => {
  if (fresh || !reach.has(api)) reach.set(api, (async () => {
    const rows = await azureRoles(api, [api.me.id, ...(await groupsOf(api, api.me.id)).map((g) => g.id)]);
    return rows.filter((r) => above(r.scope) && ['8e3af657-a8ff-443c-a75c-2fe8c4bcb635', '18d7d88d-d35e-4fb5-a5c3-7773c20a72d9'].includes(last(r.role).toLowerCase())).map((r) => r.scope.toLowerCase());
  })());
  return reach.get(api)!;
};
export async function groupsOf(api: Api, id: string, notes: string[] = []): Promise<{ id: string; displayName: string }[]> {
  const ids = await softly(notes, 'Its groups, and the rights that come from them,', api.send<{ value: string[] }>({ plane: 'graph', m: 'POST', u: `/v1.0/directoryObjects/${id}/getMemberGroups`, b: { securityEnabledOnly: false } }).then((r) => r.body.value), []);
  if (!ids.length) return [];
  const r = await api.send<{ value: { id: string; displayName: string }[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: ids.slice(0, 1000), types: ['group'] } });
  return r.body.value;
}
/** Takes one Azure role assignment away, and knows how to give exactly that one back. */
export const dropRole = (r: RoleRow, t: string, more: Partial<Change> = {}): Change => {
  const p = r.properties;
  return {
    id: last(r.id), who: r.principalId, t, was: 'Assigned', now: 'Removed',
    call: { plane: 'arm', m: 'DELETE', u: `${r.id}?api-version=${V.ra}` },
    undo: [{ plane: 'arm', m: 'PUT', u: `${r.id}?api-version=${V.ra}`, b: { properties: { roleDefinitionId: p.roleDefinitionId, principalId: p.principalId, principalType: p.principalType, ...(p.condition ? { condition: p.condition, conditionVersion: p.conditionVersion } : {}), ...(p.description ? { description: p.description } : {}) } } }],
    ...more,
  };
};
/** A role or an entry that a group holds. A line that was left switched off is still open, and that is no surprise, so it isn't counted as something that came back. */
const viaGroups = (cut: Cut, t: string, l: { id: string; t: string }[], notes: string[]): Check => {
  const left = l.filter((x) => spared(cut, x.id)), other = l.filter((x) => !spared(cut, x.id)), say = (x: { t: string }[]) => x.map((y) => y.t).join(', ');
  const d = [other.length && `${say(other)}. Take it out of the group`, left.length && `Still open, because you left it switched off: ${say(left)}`, ...notes].filter(Boolean).join('. ');
  return { t, ok: other.length ? false : left.length || notes.length ? null : true, d: d || undefined };
};
/** Switching a group's line on takes the right from everyone in it. Says so when that includes the person at the keyboard or an emergency account. */
const usToo = async (api: Api, c: Case, held: { id: string; name: string }[]): Promise<string[]> => {
  const by = new Map(held.map((g) => [g.id.toLowerCase(), g.name])), out: string[] = [];
  if (!by.size) return out;
  for (const x of [{ id: api.me.id, name: '' }, ...c.emergency.filter((e) => e.id !== api.me.id)]) {
    const notes: string[] = [], mine = [...new Set((await groupsOf(api, x.id, notes)).flatMap((g) => by.get(g.id.toLowerCase()) ?? []))];
    if (notes.length) out.push(`Couldn’t check whether ${x.name || 'your own account'} is in one of these groups. Look before you switch on a line that a group holds.`);
    if (mine.length) out.push(`${x.name ? `${x.name} is` : 'You are'} in the group ${mine.join(', ')}. Switching on a line that this group holds takes the access from ${x.name ? 'that account' : 'you'} too, and you may not be able to undo it.`);
  }
  return out;
};
const NO_END = 'Undo gives a role back without an end date. If PIM had switched one on for a limited time, note its end date first and set it again after an undo.';
/** Microsoft names one case where ten minutes isn't enough: data access from a role on a management group */
const azureLands = (rows: RoleRow[]) => (rows.some((r) => above(r.scope)) ? ' Data access that comes from a role on a management group can take several hours to stop.' : '');
/** Says it early when roles sit above the subscriptions and this account has no rights up there. */
async function outOfReach(api: Api, rows: RoleRow[]): Promise<string[]> {
  // Resource Graph returns such a role once for every subscription
  const high = [...new Map(rows.filter((r) => above(r.scope)).map((r) => [r.id.toLowerCase(), r])).values()], mine = high.length ? await soft(myReach(api, true), []) : [], far = high.filter((r) => !mine.some((m) => m === '/' || m === r.scope.toLowerCase())).length;
  return far ? [`${far === 1 ? 'One of these roles sits' : `${far} of these roles sit`} above the subscriptions, where your account has no rights. A Global Administrator can switch that on: Entra ID, Properties, “Access management for Azure resources”. Then press “Read it again”.`] : [];
}
const azure: Action = {
  id: 'azure', kinds: ['user', 'app', 'mi'], phase: 2, t: 'Remove every Azure role', auto: true, page: ['s1', 'strip'],
  async plan(api, e, c) {
    const notes: string[] = [], groups = await groupsOf(api, e.ref, notes), rows = await azureRoles(api, [e.ref, ...groups.map((g) => g.id)]);
    const seen = new Set<string>(), changes: Change[] = [];
    for (const r of rows) {
      if (seen.has(r.id.toLowerCase())) continue;
      seen.add(r.id.toLowerCase());
      const g = groups.find((x) => x.id === r.principalId), role = await roleName(api, r.role);
      changes.push(dropRole(r, g ? `${role} on ${place(r.scope)}, held by the group ${g.displayName}. Everyone in the group loses it` : `${role} on ${place(r.scope)}`, { off: !!g }));
    }
    const viaGroup = changes.filter((c) => c.off).length;
    return {
      t: `Remove ${e.name}'s Azure roles`, changes, gaps: notes,
      feels: e.kind === 'user' ? 'This person can’t work in Azure any more.' : `Everything that runs as ${e.name} loses its access to Azure.`,
      lands: `Up to 10 minutes. This also stops tokens that were already stolen.${azureLands(rows)}`,
      leaves: `Vaults with their own access list, and secrets already copied.${e.kind === 'user' ? ' Azure roles this person can switch on (PIM).' : ''}`,
      warn: [...(e.kind === 'user' ? ['Azure roles that this person can switch on through PIM aren’t read or removed here. Look them up in PIM, under Azure resources, and remove them by hand.'] : []), ...(changes.length ? [NO_END] : []), ...notes, ...(await outOfReach(api, rows)), ...(viaGroup ? [`${viaGroup === 1 ? 'One of these roles comes from a group and is' : `${viaGroup} of these roles come from groups and are`} switched off below. For a managed identity, taking it out of the group isn’t enough, because the group sits inside its token for up to a day.`] : []), ...(await usToo(api, c, groups.filter((g) => rows.some((r) => r.principalId === g.id)).map((g) => ({ id: g.id, name: g.displayName }))))],
    };
  },
  async check(api, e, cut) {
    const notes: string[] = [], groups = await groupsOf(api, e.ref, notes), known = new Set(cut.changes.map((c) => c.id.toLowerCase())), did = new Set(doneIds(cut).map((c) => c.id.toLowerCase())), [old, all] = await Promise.all([
      Promise.all(doneIds(cut).map(async (c) => ({ t: c.t, ok: await gone(api, 'arm', c.call.u) }))),
      azureRoles(api, [e.ref, ...groups.map((g) => g.id)]),
    ]);
    const name = async (r: RoleRow) => `${await roleName(api, r.role)} on ${place(r.scope)}`, of = (r: RoleRow) => groups.find((g) => g.id === r.principalId);
    const fresh = await Promise.all(all.filter((r) => !of(r) && !known.has(last(r.id).toLowerCase())).map(name));
    const via = await Promise.all([...new Map(all.filter((r) => of(r) && !did.has(last(r.id).toLowerCase())).map((r) => [r.id.toLowerCase(), r])).values()].map(async (r) => ({ id: last(r.id), t: `${await name(r)} through ${of(r)!.displayName}` })));
    return [viaGroups(cut, 'No group gives it an Azure role', via, notes), ...old, { t: 'No new Azure role has appeared', ok: !fresh.length, d: fresh.length ? fresh.join(', ') : undefined }];
  },
};

// ---------- shared: vault access policies ----------
interface Policy { tenantId: string; objectId: string; applicationId?: string; permissions: Record<string, string[]> }
export interface VaultRow extends Row { id: string; name: string; policy: Policy }
/** Without a limit of its own, Resource Graph stops at 128 entries of a list, and a vault can hold 1,024. */
export const vaultPolicies = (api: Api) =>
  api.rg<VaultRow>(`resources
| where type =~ 'microsoft.keyvault/vaults'
| mv-expand policy = properties.accessPolicies limit 2000
| where isnotnull(policy)
| project id, name, policy
| order by id asc, tostring(policy.objectId) asc`);
const mayDo = (p: Policy) => Object.entries(p.permissions ?? {}).filter(([, v]) => v?.length).map(([k, v]) => `${k}: ${v.join(', ')}`).join('; ');
export const vaultAccess = async (api: Api, ids: string[]) =>
  api.rg<VaultRow>(`resources
| where type =~ 'microsoft.keyvault/vaults'
| mv-expand policy = properties.accessPolicies limit 2000
| where tostring(policy.objectId) in~ (${idList(ids)})
| project id, name, policy
| order by id asc, tostring(policy.objectId) asc`);
const vaults: Action = {
  id: 'vaults', kinds: ['user', 'app', 'mi'], phase: 2, t: 'Take it off every vault’s access list', auto: true, page: ['s1', 'strip'],
  async plan(api, e, c) {
    const notes: string[] = [], groups = await groupsOf(api, e.ref, notes), rows = await vaultAccess(api, [e.ref, ...groups.map((g) => g.id)]);
    const via = (r: VaultRow) => groups.find((g) => g.id.toLowerCase() === r.policy.objectId.toLowerCase()), n = rows.filter(via).length;
    return {
      t: `Take ${e.name} off vault access lists`, gaps: notes,
      changes: rows.map((r) => {
        const b = { properties: { accessPolicies: [r.policy] } }, g = via(r);
        return { id: g ? `${r.name}-${g.id}` : r.name, who: r.policy.objectId, t: g ? `Key vault ${r.name}, through the group ${g.displayName}. Everyone in the group loses it` : `Key vault ${r.name}`, was: mayDo(r.policy) || 'On the list', now: 'Not on the list', call: { plane: 'arm', m: 'PUT', u: `${r.id}/accessPolicies/remove?api-version=${V.kv}`, b }, undo: [{ plane: 'arm', m: 'PUT', u: `${r.id}/accessPolicies/add?api-version=${V.kv}`, b }], ...(g ? { off: true } : {}) };
      }),
      feels: `Everything that reads these vaults as ${e.name}.`, lands: 'A few minutes', leaves: 'Secrets already copied. Replace those afterwards.',
      warn: [...notes, ...(n ? [`${n === 1 ? 'One vault lets it in through a group. That line is' : `${n} lines come from groups and are`} switched off below. Take it out of the group, or switch the line on.`] : []), ...(await usToo(api, c, groups.filter((g) => rows.some((r) => via(r) === g)).map((g) => ({ id: g.id, name: g.displayName }))))],
    };
  },
  check: async (api, e, cut) => {
    const old = await Promise.all(doneIds(cut).map(async (c) => {
      const cutOff = (c.call.b as { properties: { accessPolicies: Policy[] } }).properties.accessPolicies.map((p) => p.objectId.toLowerCase());
      const v = await get<{ properties: { accessPolicies?: Policy[] } }>(api, 'arm', c.call.u.replace('/accessPolicies/remove', ''));
      return { t: c.t, ok: !v.properties.accessPolicies?.some((p) => cutOff.includes(p.objectId.toLowerCase())) };
    }));
    const notes: string[] = [], groups = await groupsOf(api, e.ref, notes), did = new Set(doneIds(cut).map((c) => c.id.toLowerCase())), rows = await vaultAccess(api, [e.ref, ...groups.map((g) => g.id)]);
    const own = rows.filter((r) => r.policy.objectId.toLowerCase() === e.ref.toLowerCase() && !cut.changes.some((c) => c.id === r.name)), via = rows.filter((r) => r.policy.objectId.toLowerCase() !== e.ref.toLowerCase() && !did.has(`${r.name}-${r.policy.objectId}`.toLowerCase()));
    const name = (r: VaultRow) => `${r.name} through ${groups.find((g) => g.id.toLowerCase() === r.policy.objectId.toLowerCase())?.displayName ?? 'a group'}`;
    return [viaGroups(cut, 'No group it is in opens a vault through its access list', via.map((r) => ({ id: `${r.name}-${r.policy.objectId}`, t: name(r) })), notes), ...old,
      { t: 'It isn’t on any other vault’s list by name', ok: !own.length, d: own.length ? own.map((r) => r.name).join(', ') : undefined }];
  },
};

// ---------- shared: Entra roles ----------
export interface DirRole { id: string; principalId: string; roleDefinitionId: string; directoryScopeId: string; roleDefinition?: { displayName: string }; /** only on roles that can be switched on */ endDateTime?: string | null; memberType?: string }
const dirScope = (r: DirRole) => (r.directoryScopeId === '/' ? '' : ` on ${r.directoryScopeId}`), dirBody = (r: DirRole) => ({ principalId: r.principalId, roleDefinitionId: r.roleDefinitionId, directoryScopeId: r.directoryScopeId });
export const dropDirRole = (r: DirRole, t = `${r.roleDefinition?.displayName ?? 'Role'}${dirScope(r)}`): Change => ({ id: r.id, who: r.principalId, t, was: 'Active', now: 'Removed', call: { plane: 'graph', m: 'DELETE', u: `/v1.0/roleManagement/directory/roleAssignments/${r.id}` }, undo: [{ plane: 'graph', m: 'POST', u: '/v1.0/roleManagement/directory/roleAssignments', b: dirBody(r) }] });
/** Administrator roles that belong to the groups somebody is in. Microsoft lists those under the group, never under the person. */
const dirRolesOf = async (api: Api, groups: { id: string; displayName: string }[]) => {
  if (!groups.length) return [];
  const all = await list<DirRole>(api, 'graph', '/v1.0/roleManagement/directory/roleAssignments?$expand=roleDefinition', 20_000);
  return all.flatMap((r) => { const g = groups.find((x) => x.id.toLowerCase() === r.principalId.toLowerCase()); return g ? [{ r, g: g.displayName }] : []; });
};
const directory: Action = {
  id: 'directory', kinds: ['user', 'app', 'mi'], phase: 2, t: 'Remove every Entra administrator role', auto: true, page: ['s12', 'roles'],
  async plan(api, e, c) {
    const f = `$filter=${q(`principalId eq '${e.ref}'`)}&$expand=roleDefinition`, notes: string[] = [];
    const [active, all, held] = await Promise.all([
      list<DirRole>(api, 'graph', `/v1.0/roleManagement/directory/roleAssignments?${f}`),
      softly(notes, 'Roles it can switch on (PIM)', list<DirRole>(api, 'graph', `/v1.0/roleManagement/directory/roleEligibilityScheduleInstances?${f}`), []),
      groupsOf(api, e.ref, notes).then((g) => dirRolesOf(api, g)),
    ]);
    const direct = (r: DirRole) => !r.memberType || r.memberType === 'Direct', eligible = all.filter(direct), far = all.length - eligible.length;
    return {
      t: `Remove ${e.name}'s administrator roles`, gaps: notes, hand: far ? [`${far === 1 ? 'One administrator role' : `${far} administrator roles`} that it can switch on through a group or a wider scope`] : [],
      changes: [
        ...active.map((r) => dropDirRole(r)),
        ...held.map(({ r, g }): Change => ({ ...dropDirRole(r, `${r.roleDefinition?.displayName ?? 'Role'}${dirScope(r)}, held by the group ${g}. Everyone in the group loses it`), off: true })),
        ...eligible.map((r): Change => ({ id: 'e-' + r.id, who: e.ref, t: `${r.roleDefinition?.displayName ?? 'Role'}${dirScope(r)}, which it can switch on`, was: r.endDateTime ? `Eligible until ${r.endDateTime.slice(0, 10)}` : 'Eligible', now: 'Removed', call: { plane: 'graph', m: 'POST', u: '/v1.0/roleManagement/directory/roleEligibilityScheduleRequests', b: { action: 'adminRemove', justification: 'Incident response', ...dirBody(r) } }, undo: [{ plane: 'graph', m: 'POST', u: '/v1.0/roleManagement/directory/roleEligibilityScheduleRequests', b: { action: 'adminAssign', justification: 'Restored after incident response', ...dirBody(r), scheduleInfo: { startDateTime: new Date().toISOString(), expiration: r.endDateTime ? { type: 'afterDateTime', endDateTime: r.endDateTime } : { type: 'noExpiration' } } } }] })),
      ],
      feels: 'Whoever administers the tenant with this identity.', lands: 'Minutes', leaves: e.kind === 'mi' ? 'Tokens that already carry the role. A managed identity’s token can live for about 24 hours.' : 'Tokens that already carry the role, for up to an hour or so. Disable the identity as well.',
      warn: [
        ...(active.length ? [NO_END] : []), ...notes,
        ...(held.length ? [`${held.length === 1 ? 'One administrator role comes from a group and is' : `${held.length} administrator roles come from groups and are`} switched off below. Take it out of the group, or switch the line on. Until then it stays an administrator.`] : []),
        ...(await usToo(api, c, held.map(({ r, g }) => ({ id: r.principalId, name: g })))),
        ...(far ? [`${far === 1 ? 'One role' : `${far} roles`} it can switch on ${far === 1 ? 'comes' : 'come'} from a group or from a wider scope, and can’t be removed here. Take it out of the group, or remove the role in PIM.`] : []),
      ],
    };
  },
  async check(api, e, cut) {
    const f = `$filter=${q(`principalId eq '${e.ref}'`)}`, notes: string[] = [], missed: string[] = [];
    const [left, can, held] = await Promise.all([
      list<DirRole>(api, 'graph', `/v1.0/roleManagement/directory/roleAssignments?${f}`),
      softly(notes, 'Roles it can switch on (PIM)', list<DirRole>(api, 'graph', `/v1.0/roleManagement/directory/roleEligibilityScheduleInstances?${f}`), []),
      groupsOf(api, e.ref, missed).then((g) => dirRolesOf(api, g)),
    ]);
    return [
      { t: 'No active administrator role of its own left', ok: !left.length, d: left.length ? `${left.length} still there` : undefined },
      { t: 'No administrator role left that it can switch on', ok: can.length ? false : notes.length ? null : true, d: can.length ? `${can.length} still there` : notes[0] },
      viaGroups(cut, 'No group makes it an administrator', held.map(({ r, g }) => ({ id: r.id, t: `${r.roleDefinition?.displayName ?? 'A role'} through ${g}` })), missed),
    ];
  },
};

// ---------- users ----------
const userStop: Action = {
  id: 'user-stop', seq: true, kinds: ['user'], phase: 1, t: 'Disable the account and end its sessions', auto: true, page: ['s11', 'disable'],
  async plan(api, e) {
    const u = await get<{ accountEnabled: boolean; onPremisesSyncEnabled?: boolean; userPrincipalName: string; signInSessionsValidFromDateTime?: string }>(api, 'graph', `/v1.0/users/${e.ref}?$select=id,userPrincipalName,accountEnabled,onPremisesSyncEnabled,signInSessionsValidFromDateTime`);
    const flip = (accountEnabled: boolean) => ({ plane: 'graph' as const, m: 'PATCH' as const, u: `/v1.0/users/${e.ref}`, b: { accountEnabled } });
    const guest = /#EXT#/i.test(u.userPrincipalName); // signs in through another tenant, whose sessions this one can't end
    return {
      t: `Lock out ${e.name}`, gaps: u.onPremisesSyncEnabled ? ['The account comes from Active Directory, which can’t be read from here. If it is still on there, the next sync can turn it back on here'] : [],
      changes: [
        ...(u.accountEnabled ? [{ id: 'off', who: e.ref, t: `Account ${u.userPrincipalName}`, was: 'Enabled', now: 'Disabled', call: flip(false), undo: [flip(true)] }] : []),
        ...(guest ? [] : [{ id: 'sessions', always: true, who: e.ref, t: 'Browser cookies and refresh tokens', was: 'Valid', now: 'Refused', call: { plane: 'graph' as const, m: 'POST' as const, u: `/v1.0/users/${e.ref}/revokeSignInSessions` } }]),
      ],
      feels: guest ? `${e.name} can’t sign in to this tenant any more.` : `${e.name} is signed out everywhere and can’t come back.`, lands: 'Minutes in Outlook, Teams and Microsoft Graph. Up to an hour or so elsewhere.', leaves: 'Azure access through a token that is already out, so remove the Azure roles too.',
      warn: [...(guest ? ['This is an outside account. Its sessions belong to its home tenant and can’t be ended from here, so only disabling it counts.'] : []), ...(u.onPremisesSyncEnabled ? ['This account comes from Active Directory. Disable it there as well, or the next sync can turn it back on.'] : []), 'Before you ever switch it back on, remove the sign-in methods and devices the attacker added.'],
    };
  },
  async check(api, e, cut) {
    const u = await get<{ accountEnabled: boolean; signInSessionsValidFromDateTime?: string }>(api, 'graph', `/v1.0/users/${e.ref}?$select=id,accountEnabled,signInSessionsValidFromDateTime`);
    return [{ t: 'The account is disabled', ok: !u.accountEnabled }, ...(!cut.changes.some((c) => c.id === 'sessions') ? [] : [{ t: 'Older sessions are refused', ok: u.signInSessionsValidFromDateTime ? Date.parse(u.signInSessionsValidFromDateTime) >= Date.parse(cut.ran ?? '') - 120_000 : null }])];
  },
};
interface Grant { id: string; clientId: string; consentType: string; principalId?: string; resourceId: string; scope: string }
const grantUndo = (g: Grant): Change['undo'] => [{ plane: 'graph', m: 'POST', u: '/v1.0/oauth2PermissionGrants', b: { clientId: g.clientId, consentType: g.consentType, ...(g.principalId ? { principalId: g.principalId } : {}), resourceId: g.resourceId, scope: g.scope } }];
const names = async (api: Api, ids: string[]) => {
  if (!ids.length) return new Map<string, string>();
  const r = await soft(api.send<{ value: { id: string; displayName: string }[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: [...new Set(ids)].slice(0, 1000), types: ['servicePrincipal', 'user'] } }).then((x) => x.body.value), []);
  return new Map(r.map((x) => [x.id, x.displayName]));
};
const userGrants: Action = {
  id: 'user-grants', kinds: ['user'], phase: 4, t: 'Withdraw apps this person allowed', auto: true, page: ['s11', 'grants'],
  async plan(api, e) {
    const g = await list<Grant>(api, 'graph', `/v1.0/users/${e.ref}/oauth2PermissionGrants`), n = await names(api, g.map((x) => x.clientId));
    return { t: `Withdraw the apps ${e.name} allowed`, changes: g.map((x) => ({ id: x.id, who: e.ref, t: `${n.get(x.clientId) ?? 'An app'}: ${x.scope.trim()}`, was: 'Allowed', now: 'Withdrawn', call: { plane: 'graph', m: 'DELETE', u: `/v1.0/oauth2PermissionGrants/${q(x.id)}` }, undo: grantUndo(x) })), feels: `Apps that act for ${e.name} stop working for this person.`, lands: 'About an hour, when their tokens run out', leaves: 'Apps that an administrator approved for everyone. They can still act for this person, so cut those apps by name.' };
  },
  async check(api, e, cut) {
    const left = (await list<Grant>(api, 'graph', `/v1.0/users/${e.ref}/oauth2PermissionGrants`)).filter((x) => !spared(cut, x.id));
    return [{ t: 'No app is allowed by this person any more', ok: !left.length, d: left.length ? `${left.length} still there` : undefined }];
  },
};

// ---------- apps ----------
interface Sp { id: string; appId: string; displayName: string; accountEnabled: boolean; servicePrincipalType: string; preferredSingleSignOnMode?: string | null; appOwnerOrganizationId?: string; passwordCredentials: Cred[]; keyCredentials: Cred[] }
interface Cred { keyId: string; usage?: string; displayName?: string; startDateTime?: string; endDateTime?: string }
interface App { id: string; appId: string; displayName: string; signInAudience: string; servicePrincipalLockConfiguration?: { isEnabled?: boolean } | null; passwordCredentials: Cred[]; keyCredentials: Cred[] }
const spOf = (api: Api, id: string) => get<Sp>(api, 'graph', `/v1.0/servicePrincipals/${id}?$select=id,appId,displayName,accountEnabled,servicePrincipalType,appOwnerOrganizationId,passwordCredentials,keyCredentials`);
const appOf = async (api: Api, appId?: string) => (appId ? (await list<App>(api, 'graph', `/v1.0/applications?$filter=${q(`appId eq '${appId}'`)}&$select=id,appId,displayName,signInAudience,servicePrincipalLockConfiguration,passwordCredentials,keyCredentials`))[0] : undefined);
const appStop: Action = {
  id: 'app-stop', kinds: ['app'], phase: 1, t: 'Disable the app', auto: true, page: ['s2', 'disable'],
  async plan(api, e) {
    const sp = await spOf(api, e.ref), flip = (accountEnabled: boolean) => ({ plane: 'graph' as const, m: 'PATCH' as const, u: `/v1.0/servicePrincipals/${e.ref}`, b: { accountEnabled } });
    return {
      t: `Disable the app ${e.name}`, changes: sp.accountEnabled ? [{ id: 'off', who: e.ref, t: `App ${sp.displayName}`, was: 'Enabled', now: 'Disabled', call: flip(false), undo: [flip(true)] }] : [],
      feels: `Everything that signs in as ${e.name}, and every person who signs in to it.`, lands: 'New sign-ins stop in minutes', leaves: 'Tokens that are already out, for up to an hour or so. Remove its roles in the same window.',
    };
  },
  check: async (api, e) => [{ t: 'The app is disabled', ok: !(await spOf(api, e.ref)).accountEnabled }],
};
export interface AppRole { id: string; resourceId: string; resourceDisplayName: string; appRoleId: string; principalId: string }
export const dropAppRole = (r: AppRole, t: string): Change => ({ id: r.id, who: r.principalId, t, was: 'Granted', now: 'Removed', call: { plane: 'graph', m: 'DELETE', u: `/v1.0/servicePrincipals/${r.principalId}/appRoleAssignments/${q(r.id)}` }, undo: [{ plane: 'graph', m: 'POST', u: `/v1.0/servicePrincipals/${r.principalId}/appRoleAssignments`, b: { principalId: r.principalId, resourceId: r.resourceId, appRoleId: r.appRoleId } }] });
const appGrants: Action = {
  id: 'app-grants', kinds: ['app', 'mi'], phase: 2, t: 'Remove its permissions on Microsoft 365 and other APIs', auto: true, page: ['s2', 'strip'],
  async plan(api, e) {
    const [roles, grants] = await Promise.all([list<AppRole>(api, 'graph', `/v1.0/servicePrincipals/${e.ref}/appRoleAssignments`), list<Grant>(api, 'graph', `/v1.0/servicePrincipals/${e.ref}/oauth2PermissionGrants`)]);
    const value = new Map<string, string>();
    for (const r of new Set(roles.map((x) => x.resourceId))) (await soft(get<{ appRoles: { id: string; value: string }[] }>(api, 'graph', `/v1.0/servicePrincipals/${r}?$select=id,appRoles`), { appRoles: [] })).appRoles?.forEach((a) => value.set(a.id, a.value));
    const n = await names(api, grants.map((g) => g.resourceId));
    return {
      t: `Remove ${e.name}'s API permissions`,
      changes: [
        ...roles.map((r) => dropAppRole(r, `${value.get(r.appRoleId) ?? 'A permission'} on ${r.resourceDisplayName}`)),
        ...grants.map((g): Change => ({ id: g.id, who: e.ref, t: `${g.scope.trim()} on ${n.get(g.resourceId) ?? 'an API'}, for ${g.consentType === 'AllPrincipals' ? 'everyone' : 'one person'}`, was: 'Granted', now: 'Removed', call: { plane: 'graph', m: 'DELETE', u: `/v1.0/oauth2PermissionGrants/${q(g.id)}` }, undo: grantUndo(g) })),
      ],
      feels: `${e.name} can’t read mail, files, users or whatever else it was allowed to.`, lands: e.kind === 'mi' ? 'When its current tokens run out, up to about 24 hours' : 'When its current tokens run out, about an hour', leaves: 'Permissions inside tokens that are already out.',
    };
  },
  async check(api, e, cut) {
    const left = [...(await list<AppRole>(api, 'graph', `/v1.0/servicePrincipals/${e.ref}/appRoleAssignments`)), ...(await list<Grant>(api, 'graph', `/v1.0/servicePrincipals/${e.ref}/oauth2PermissionGrants`))].filter((x) => !spared(cut, x.id));
    return [{ t: 'No permission is left', ok: !left.length, d: left.length ? `${left.length} still there` : undefined }];
  },
};
interface Fic { id: string; name: string; issuer: string; /** missing when the trust matches a pattern instead of one name */ subject?: string | null; audiences: string[]; description?: string }
const NO_SUBJECT = 'a pattern that isn’t shown here', FLEXIBLE = 'A trust in this list matches a pattern instead of one name. The console can’t read the pattern, so it can’t put that trust back. Note it down first.';
const until = (c: Cred) => (c.endDateTime ? `, valid until ${c.endDateTime.slice(0, 10)}` : '');
const appCreds: Action = {
  id: 'app-creds', seq: true, kinds: ['app'], phase: 5, t: 'Delete its secrets, certificates and trusts', auto: true, page: ['s2', 'creds'],
  async plan(api, e) {
    const notes: string[] = [], sp = await spOf(api, e.ref), app = await appOf(api, sp.appId), fics = app ? await softly(notes, 'Its federated trusts', list<Fic>(api, 'graph', `/v1.0/applications/${app.id}/federatedIdentityCredentials`), []) : [];
    const saml = sp.keyCredentials.some((c) => c.usage === 'Sign'), locked = app?.servicePrincipalLockConfiguration?.isEnabled && sp.passwordCredentials.length + sp.keyCredentials.length > 0;
    const secrets = (base: string, l: Cred[], where: string): Change[] => l.map((c) => ({ id: c.keyId, who: e.ref, t: `Secret ${c.displayName || c.keyId.slice(0, 8)}${where}${until(c)}`, was: 'Works', now: 'Deleted', call: { plane: 'graph', m: 'POST', u: `${base}/removePassword`, b: { keyId: c.keyId } } }));
    const certs = (base: string, l: Cred[], where: string): Change[] => (l.length ? [{ id: 'certs' + where, who: e.ref, t: `${l.length} certificate${l.length > 1 ? 's' : ''}${where}`, was: l.map((c) => `${c.displayName || c.keyId.slice(0, 8)}${c.usage === 'Sign' ? ' (signing certificate)' : ''}`).join(', '), now: 'Deleted', call: { plane: 'graph', m: 'PATCH', u: base, b: { keyCredentials: [] } } }] : []);
    return {
      t: `Delete every way ${e.name} can sign in`, gaps: [...notes, ...(app ? [] : ['The app is registered in another tenant, so its own secrets can’t be read from here'])],
      changes: [
        ...(app ? [...secrets(`/v1.0/applications/${app.id}`, app.passwordCredentials, ''), ...certs(`/v1.0/applications/${app.id}`, app.keyCredentials, '')] : []),
        ...secrets(`/v1.0/servicePrincipals/${sp.id}`, sp.passwordCredentials, ' on the enterprise app'), ...certs(`/v1.0/servicePrincipals/${sp.id}`, sp.keyCredentials, ' on the enterprise app'),
        ...fics.map((f): Change => ({ id: f.id, who: e.ref, t: `Trust ${f.name}: ${f.subject ?? NO_SUBJECT}`, was: f.issuer, now: 'Deleted', call: { plane: 'graph', m: 'DELETE', u: `/v1.0/applications/${app!.id}/federatedIdentityCredentials/${f.id}` }, undo: f.subject ? [{ plane: 'graph', m: 'POST', u: `/v1.0/applications/${app!.id}/federatedIdentityCredentials`, b: { name: f.name, issuer: f.issuer, subject: f.subject, audiences: f.audiences, ...(f.description ? { description: f.description } : {}) } }] : undefined })),
      ],
      feels: `Every script, server and pipeline that signs in as this app. Each one needs a new credential.${saml ? ' Everyone who signs in to it with single sign-on.' : ''}`, lands: 'New sign-ins stop in minutes', leaves: 'Tokens that are already out. Disable the app too.',
      warn: ['Deleted secrets and certificates can’t be brought back. The list is saved in the case.', ...notes,
        ...(saml ? ['This includes the certificate that signs people in to the app (SAML). Single sign-on to it stays broken, even after you enable the app again, until you make a new certificate and give it to the app’s vendor.'] : []),
        ...(locked ? ['The app instance property lock is on for this app. If Microsoft refuses the changes on the enterprise app, switch the lock off in the app registration and try again.'] : []),
        ...(fics.some((f) => !f.subject) ? [FLEXIBLE] : []), ...(app ? [] : ['This app is registered in another tenant, so its owner has to delete the credentials there.'])],
    };
  },
  async check(api, e, cut) {
    const notes: string[] = [], sp = await spOf(api, e.ref), app = await appOf(api, sp.appId), fics = app ? await softly(notes, 'Its federated trusts', list<Fic>(api, 'graph', `/v1.0/applications/${app.id}/federatedIdentityCredentials`), []) : [];
    const left = [...sp.passwordCredentials, ...(app?.passwordCredentials ?? [])].filter((x) => !spared(cut, x.keyId)).length + sp.keyCredentials.length + (app?.keyCredentials.length ?? 0) + fics.filter((x) => !spared(cut, x.id)).length;
    return [{ t: 'No secret, certificate or trust is listed any more', ok: left ? false : notes.length ? null : true, d: left ? `${left} still there` : notes[0] }];
  },
};

// ---------- managed identities ----------
interface Host extends Row { id: string; name: string; type: string; identity: { type: string; userAssignedIdentities?: Record<string, unknown> } }
const PATCHABLE: Record<string, string> = { 'microsoft.compute/virtualmachines': V.vm, 'microsoft.compute/virtualmachinescalesets': V.vm, 'microsoft.web/sites': V.web };
const SCALE_SET = /\/virtualMachineScaleSets(\/|$)/i;
const miId = (e: Entity) => e.facts.find(([k]) => k === 'Resource')?.[1];
const hostsOf = async (api: Api, id: string, rid: string) =>
  api.rg<Host>(`resources
| where isnotnull(identity.userAssignedIdentities)
| where tostring(identity.userAssignedIdentities) contains ${idList([id])} or tostring(identity.userAssignedIdentities) contains '${last(rid).replace(/['\\\s]/g, '')}'
| project id, name, type, identity`).then((l) => l.filter((h) => Object.keys(h.identity.userAssignedIdentities ?? {}).some((x) => x.toLowerCase() === rid.toLowerCase())));
const miDetach: Action = {
  id: 'mi-detach', seq: true, kinds: ['mi'], phase: 4, t: 'Detach it from machines and apps', auto: true, page: ['s1', 'mint'],
  async plan(api, e) {
    const rid = miId(e), own = !rid || !/userAssignedIdentities/i.test(rid), changes: Change[] = [], warn: string[] = [], hand: string[] = [];
    if (own) warn.push('This is the machine’s own identity. Switching it off deletes it for good, and Azure keeps honoring its tokens until they run out. Remove its roles instead.');
    else {
      const hosts = await hostsOf(api, e.ref, rid);
      for (const h of hosts) {
        const keys = Object.keys(h.identity.userAssignedIdentities ?? {}), mine = keys.find((x) => x.toLowerCase() === rid.toLowerCase()), v = PATCHABLE[h.type.toLowerCase()];
        if (!mine) continue;
        if (!v) { warn.push(`${h.name} (${h.type.split('/').pop()}) also uses it. Detach it there by hand.`); hand.push(`${h.name} (${h.type.split('/').pop()})`); continue; }
        const sys = /SystemAssigned/i.test(h.identity.type), type = keys.length > 1 ? h.identity.type : sys ? 'SystemAssigned' : 'None', u = `${h.id}?api-version=${v}`;
        if (SCALE_SET.test(h.type)) warn.push(`${h.name} is a scale set. With manual upgrades, machines that are already running don’t follow until you update them: az vmss update-instances. That also brings them everything else in the scale set’s settings, and can restart them. If the attacker changed the image or added an extension, it spreads that to every machine you update. So check those settings and save evidence first. Then update them, and check on one of them that it can’t get a token. Removing the identity’s roles doesn’t depend on any of this.`);
        changes.push({ id: h.id.toLowerCase(), t: `${h.name} in ${h.id.split('/')[4]}`, was: 'Can ask for its tokens', now: 'Detached', call: { plane: 'arm', m: 'PATCH', u, b: { identity: { type, ...(type.includes('UserAssigned') ? { userAssignedIdentities: { [mine]: null } } : {}) } } }, undo: [{ plane: 'arm', m: 'PATCH', u, b: { identity: { type: h.identity.type, userAssignedIdentities: { [mine]: {} } } } }] });
      }
      changes.push({ id: 'revoke', always: true, t: 'Ask Azure to revoke tokens issued so far (preview)', was: 'Valid for about a day', now: 'Revoked, if the preview does what it says', call: { plane: 'arm', m: 'POST', u: `${rid}/revokeTokens?api-version=2023-07-31-preview` } });
    }
    return { t: `Stop new tokens for ${e.name}`, changes, warn, hand, feels: 'The workloads on these machines and apps lose their Azure sign-in.', lands: 'Minutes, for new tokens', leaves: 'Tokens that are already out live for about 24 hours. Only removing roles stops those.' };
  },
  async check(api, e, cut) {
    const rid = miId(e), on = (h: Host | undefined) => Object.keys(h?.identity?.userAssignedIdentities ?? {}).some((x) => x.toLowerCase() === rid?.toLowerCase());
    const old = await Promise.all(doneIds(cut).filter((c) => c.id !== 'revoke').map(async (c) => ({ t: SCALE_SET.test(c.call.u.split('?')[0]) ? `${c.t}, in the scale set’s settings. Machines that are already running aren’t checked` : c.t, ok: !on(await get<Host>(api, 'arm', c.call.u)) })));
    const more = rid && /userAssignedIdentities/i.test(rid) ? (await hostsOf(api, e.ref, rid)).filter((h) => !cut.changes.some((c) => c.call.u.split('?')[0].toLowerCase() === h.id.toLowerCase())) : [];
    return [...old, { t: 'It isn’t attached anywhere else', ok: !more.length, d: more.length ? more.map((h) => h.name).join(', ') : undefined }];
  },
};

interface MiTrust { id: string; name: string; properties: { issuer: string; subject?: string | null; audiences: string[] } }
const trusts = (api: Api, rid: string) => list<MiTrust>(api, 'arm', `${rid}/federatedIdentityCredentials?api-version=${V.mi}`);
const miTrusts: Action = {
  id: 'mi-trusts', seq: true, kinds: ['mi'], phase: 4, t: 'Delete its federated trusts', auto: true, page: ['s6', 'identity'],
  async plan(api, e) {
    const rid = miId(e), l = rid && /userAssignedIdentities/i.test(rid) ? await trusts(api, rid) : [];
    return {
      t: `Stop outsiders signing in as ${e.name}`,
      changes: l.map((f): Change => { const u = `${rid}/federatedIdentityCredentials/${q(f.name)}?api-version=${V.mi}`, { issuer, subject, audiences } = f.properties; return { id: f.name, who: e.ref, t: `Trust ${f.name}: ${subject ?? NO_SUBJECT}`, was: issuer, now: 'Deleted', call: { plane: 'arm', m: 'DELETE', u }, undo: subject ? [{ plane: 'arm', m: 'PUT', u, b: { properties: { issuer, subject, audiences } } }] : undefined }; }),
      feels: 'Kubernetes workloads and pipelines that sign in as this identity.', lands: 'Minutes', leaves: 'Tokens that are already out. Remove its roles in the same window.',
      warn: l.length ? ['A trust lets something outside Azure get tokens for this identity, without a machine and without a secret. Check whether you know each one.', ...(l.some((f) => !f.properties.subject) ? [FLEXIBLE] : [])] : undefined,
    };
  },
  async check(api, e, cut) {
    const rid = miId(e), left = rid && /userAssignedIdentities/i.test(rid) ? (await trusts(api, rid)).filter((f) => !spared(cut, f.name)) : [];
    return [{ t: 'No federated trust is listed any more', ok: !left.length, d: left.length ? left.map((f) => f.name).join(', ') : undefined }];
  },
};

// ---------- vaults and storage ----------
const vaultClose: Action = {
  id: 'vault-close', kinds: ['vault'], phase: 3, t: 'Close the vault to the internet', auto: true, page: ['s1', 'network'],
  async plan(api, e) {
    const u = `${e.ref}?api-version=${V.kv}`, p = (await get<{ properties: { publicNetworkAccess?: string; networkAcls?: { bypass?: string; defaultAction?: string; ipRules?: { value: string }[]; virtualNetworkRules?: { id: string }[] }; enabledForTemplateDeployment?: boolean } }>(api, 'arm', u)).properties;
    const a = p.networkAcls, rules = { ipRules: a?.ipRules ?? [], virtualNetworkRules: a?.virtualNetworkRules ?? [] }, open = p.publicNetworkAccess?.toLowerCase() !== 'disabled' || a?.bypass !== 'None' || !!p.enabledForTemplateDeployment;
    return {
      t: `Close the vault ${e.name}`,
      changes: open ? [{ id: 'net', t: `Key vault ${e.name}`, was: p.publicNetworkAccess?.toLowerCase() === 'disabled' ? (a?.bypass !== 'None' ? 'Closed, but trusted Microsoft services get in' : 'Closed, but template deployments may read secrets') : a?.defaultAction === 'Deny' ? `Open to ${rules.ipRules.length} addresses and ${rules.virtualNetworkRules.length} networks` : 'Open to the whole internet', now: 'Private endpoints only',
        call: { plane: 'arm', m: 'PATCH', u, b: { properties: { publicNetworkAccess: 'Disabled', networkAcls: { bypass: 'None', defaultAction: 'Deny', ...rules }, enabledForTemplateDeployment: false } } },
        undo: [{ plane: 'arm', m: 'PATCH', u, b: { properties: { publicNetworkAccess: p.publicNetworkAccess ?? 'Enabled', networkAcls: { bypass: a?.bypass ?? 'AzureServices', defaultAction: a?.defaultAction ?? 'Allow', ...rules }, enabledForTemplateDeployment: p.enabledForTemplateDeployment ?? false } } }] }] : [],
      feels: 'Every app that reads it without a private endpoint, and you.', lands: 'About a minute', leaves: 'Calls from inside your own network, such as a server the attacker still controls.',
    };
  },
  async check(api, e) {
    const p = (await get<{ properties: { publicNetworkAccess?: string; networkAcls?: { bypass?: string }; enabledForTemplateDeployment?: boolean } }>(api, 'arm', `${e.ref}?api-version=${V.kv}`)).properties;
    return [{ t: 'Public access is off', ok: p.publicNetworkAccess?.toLowerCase() === 'disabled' }, { t: 'Trusted Microsoft services don’t get past it', ok: p.networkAcls?.bypass === 'None' }, { t: 'Template deployments can’t read its secrets', ok: !p.enabledForTemplateDeployment }];
  },
};
interface Storage { properties: { keyCreationTime?: Record<string, string | null> | null; publicNetworkAccess?: string; allowBlobPublicAccess?: boolean; allowSharedKeyAccess?: boolean; networkAcls?: { bypass?: string; defaultAction: string; ipRules?: { value: string }[]; virtualNetworkRules?: { id: string }[]; /** single Azure resources that are let in, whatever the public setting says */ resourceAccessRules?: { tenantId?: string; resourceId?: string }[] } } }
const storageClose: Action = {
  id: 'storage-close', kinds: ['storage'], phase: 3, t: 'Close the storage account to the internet', auto: true, page: ['s7', 'network'],
  async plan(api, e) {
    const u = `${e.ref}?api-version=${V.st}`, p = (await get<Storage>(api, 'arm', u)).properties, a = p.networkAcls, rules = { ipRules: a?.ipRules ?? [], virtualNetworkRules: a?.virtualNetworkRules ?? [] }, single = a?.resourceAccessRules ?? [], shut = p.publicNetworkAccess === 'Disabled';
    return {
      t: `Close the storage account ${e.name}`,
      changes: shut && a?.bypass === 'None' && !single.length ? [] : [{ id: 'net', t: `Storage account ${e.name}`, was: shut ? `Closed, but ${[a?.bypass !== 'None' && 'trusted Microsoft services', single.length && `${single.length} single Azure resource${single.length === 1 ? '' : 's'}`].filter(Boolean).join(' and ')} may get in` : a?.defaultAction === 'Deny' ? `Open to ${rules.ipRules.length} addresses and ${rules.virtualNetworkRules.length} networks` : 'Open to the whole internet', now: 'Private endpoints only',
        call: { plane: 'arm', m: 'PATCH', u, b: { properties: { publicNetworkAccess: 'Disabled', allowBlobPublicAccess: false, networkAcls: { bypass: 'None', defaultAction: 'Deny', ...rules, resourceAccessRules: [] } } } },
        undo: [{ plane: 'arm', m: 'PATCH', u, b: { properties: { publicNetworkAccess: p.publicNetworkAccess ?? 'Enabled', allowBlobPublicAccess: p.allowBlobPublicAccess ?? false, networkAcls: { bypass: a?.bypass ?? 'AzureServices', defaultAction: a?.defaultAction ?? 'Allow', ...rules, ...(single.length ? { resourceAccessRules: single } : {}) } } } }] }],
      feels: 'Every app and person that uses it without a private endpoint.', lands: 'About a minute', leaves: 'Calls from inside your own network.',
      warn: typeof p.allowBlobPublicAccess !== 'boolean' && !(shut && a?.bypass === 'None' && !single.length) ? ['This account never said whether anonymous access is allowed. Undo leaves it switched off. Switch it on by hand if something needs it.'] : undefined,
    };
  },
  async check(api, e) {
    const p = (await get<Storage>(api, 'arm', `${e.ref}?api-version=${V.st}`)).properties, a = p.networkAcls;
    return [{ t: 'Public access is off', ok: p.publicNetworkAccess === 'Disabled' }, { t: 'Trusted Microsoft services don’t get past it', ok: a?.bypass === 'None' }, { t: 'No single Azure resource is let in', ok: !a?.resourceAccessRules?.length }];
  },
};
const storageKeys: Action = {
  id: 'storage-keys', seq: true, kinds: ['storage'], phase: 5, t: 'Refuse and replace its keys', auto: true, page: ['s7', 'sharedkey'],
  async plan(api, e) {
    const u = `${e.ref}?api-version=${V.st}`, on = (await get<Storage>(api, 'arm', u)).properties.allowSharedKeyAccess !== false, key = (k: string): Change => ({ id: k, always: true, t: `Access key ${k.slice(-1)}`, was: 'Known to the attacker', now: 'Replaced', call: { plane: 'arm', m: 'POST', u: `${e.ref}/regenerateKey?api-version=${V.st}`, b: { keyName: k } } });
    const flip = (allowSharedKeyAccess: boolean) => ({ plane: 'arm' as const, m: 'PATCH' as const, u, b: { properties: { allowSharedKeyAccess } } });
    return {
      t: `Replace the keys of ${e.name}`,
      changes: [...(on ? [{ id: 'shared', t: 'Requests signed with a key', was: 'Accepted', now: 'Refused', call: flip(false), undo: [flip(true)] }] : []), key('key1'), key('key2'), { id: 'delegation', always: true, t: 'SAS links signed with a user’s identity', was: 'Valid until they expire', now: 'Revoked', call: { plane: 'arm', m: 'POST', u: `${e.ref}/revokeUserDelegationKeys?api-version=${V.st}` } }],
      feels: 'Every app that uses a key, a connection string or a SAS link for this account.', lands: 'Keys at once. SAS links after a short delay.', leaves: 'Anything already downloaded.',
      warn: ['Old keys can’t be brought back. Remove the attacker’s rights first, or they simply read the new ones.'],
    };
  },
  async check(api, e, cut) {
    const p = (await get<Storage>(api, 'arm', `${e.ref}?api-version=${V.st}`)).properties, times = p.keyCreationTime;
    // the account says when each key was made, so nobody has to read a key
    const keys = doneIds(cut).filter((c) => /^key[12]$/.test(c.id)).map((c): Check => ({ t: `${c.t} was made after the cut`, ok: times?.[c.id] ? Date.parse(times[c.id]!) >= Date.parse(cut.ran ?? '') - 120_000 : null, d: times?.[c.id] ? undefined : 'The account doesn’t say when it was made' }));
    return [{ t: 'Key-signed requests are refused', ok: p.allowSharedKeyAccess === false }, ...keys];
  },
};

// ---------- machines and web apps ----------
const PORTAL = 'https://security.microsoft.com/machines/';
const mine = (api: Api, d: Device) => d.users.includes(api.me.upn.split('@')[0].toLowerCase());
const deviceIsolate: Action = {
  id: 'device-isolate', kinds: ['device', 'vm'], phase: 3, t: 'Isolate it in Defender for Endpoint', auto: true, page: ['x2', 'isolate'],
  async plan(api, e, c) {
    const peers = c.entities.filter((x) => x.verdict === 'confirmed' || x.caution), t = `Isolate ${e.name} in Defender`, none = (w: string, gaps?: string[]): Plan => ({ t, feels: '', lands: '', changes: [], warn: [w], gaps });
    // a virtual machine without Defender has another cut, so a tenant that doesn't have it isn't an error there
    const d = await (e.kind === 'vm' ? deviceIfAny(api, e, peers) : deviceOf(api, e, peers));
    if (!d) return none(e.kind === 'vm' ? 'Defender for Endpoint doesn’t know this machine, so its network card is closed instead.' : 'Defender hasn’t heard from it in 30 days, so it can’t be isolated from there.', e.kind === 'vm' ? undefined : ['Defender hasn’t heard from it in 30 days']);
    if (!d.on) return none('Defender for Endpoint only saw this device from others and doesn’t run on it, so it can’t be isolated. Use “Contain device” in the Defender portal, or move its port to a network that leads nowhere.', ['Defender for Endpoint doesn’t run on it']);
    const door = await api.door(), at = await whereIs(api, d);
    if (at.s === 'on') return none('It is isolated already.');
    if (at.s === 'going') return none('Somebody has ordered it already, and the device hasn’t answered yet.', ['It was ordered, and the device hasn’t answered yet']);
    if (door.way === 'none') throw new Error(`${door.why} Until then, isolate it on its page in the Defender portal: ${PORTAL}${d.id}`);
    const rule = door.way === 'rule', call = rule ? byRule(d.id) : isolate(d.id), risky = d.dc || mine(api, d);
    return {
      t, feels: 'Everybody who uses this device, and everything it serves. Only Defender still reaches it.', lands: d.awake ? (rule ? 'Some minutes. Microsoft runs the rule once it is saved' : 'A minute or two') : 'When the device is back online. Defender tries for three days',
      leaves: 'What already runs on the device goes on running, and passwords and tokens that were on it still work elsewhere. Isolation ends by itself after seven days. A device that sends everything through a VPN tunnel can’t reach Defender either once it is isolated.',
      changes: [{ id: 'isolate', t: `${d.name}${d.os ? `, ${d.os}` : ''}`, was: at.s === 'leaving' ? 'About to be released' : 'On the network', now: 'Isolated. Only Defender reaches it', call, ...(rule ? {} : { undo: [release(d.id)] }), ...(risky ? { off: true } : {}) }],
      warn: [
        ...(d.dc ? ['This is a domain controller, so it is switched off in this plan. Don’t isolate the last clean one: nobody could sign in any more.'] : []),
        ...(mine(api, d) ? ['You are signed in on this device, so it is switched off in this plan. Isolate it, and this console goes dark.'] : []),
        ...(!risky && /server|linux|ubuntu|redhat|debian/i.test(d.os + d.type) ? ['Don’t isolate the backup server or a Hyper-V host. Every machine on a Hyper-V host goes dark with it.'] : []),
        ...(d.awake ? [] : ['The device isn’t talking to Defender right now.']),
        ...(rule ? [`Defender’s own interface ${door.why ? `refused this console. ${door.why}` : 'doesn’t answer a browser here.'} So this makes a detection rule in Microsoft Graph that finds this one device and isolates it. It also makes an alert, and stops working after 20 hours. Release the device on its page in the Defender portal: ${PORTAL}${d.id}`] : []),
      ],
    };
  },
  async check(api, e, cut) {
    const t = 'The device is isolated', d = await deviceOf(api, e, [], 15_000), sent = doneIds(cut).find((x) => x.id === 'isolate');
    if (!d) return [{ t, ok: null, d: 'Defender hasn’t heard from it in 30 days' }];
    const at = await whereIs(api, d);
    if (at.s === 'on') return [{ t, ok: true, d: at.d }];
    if (at.s === 'going') return [{ t, ok: null, soon: true, d: d.awake ? 'The order is out, and the device hasn’t confirmed it yet' : 'The device is offline. Defender tries for three days' }];
    // the table that stands in for Defender's own answer is some hours behind
    if ((await api.door()).way !== 'api') return [{ t, ok: null, d: sent?.call.plane === 'graph' ? `The rule was saved. Whether the device took it shows here hours later, and at once on its page in the Defender portal: ${PORTAL}${d.id}` : `Look on its page in the Defender portal: ${PORTAL}${d.id}` }];
    return [{ t, ok: false, d: at.s === 'leaving' ? 'Somebody has ordered its release' : at.d }];
  },
};
interface Vm { location: string; properties: { networkProfile?: { networkInterfaces?: { id: string }[] } } }
const vmFence: Action = {
  id: 'vm-fence', seq: true, kinds: ['vm'], phase: 3, t: 'Cut the machine off the network', auto: true, page: ['s18', 'isolate'],
  async plan(api, e, c) {
    const d = await deviceIfAny(api, e, c.entities.filter((x) => x.verdict === 'confirmed' || x.caution)), better = !!d?.on && d.awake;
    const vm = await get<Vm>(api, 'arm', `${e.ref}?api-version=${V.vm}`), rg = e.ref.split('/').slice(0, 5).join('/'), nsg = `${rg}/providers/Microsoft.Network/networkSecurityGroups/ir-isolate-${e.name}`.slice(0, 400);
    const deny = (direction: string) => ({ name: `ir-deny-${direction.toLowerCase()}`, properties: { priority: 200, direction, access: 'Deny', protocol: '*', sourceAddressPrefix: '*', sourcePortRange: '*', destinationAddressPrefix: '*', destinationPortRange: '*' } });
    const changes: Change[] = [{ id: 'nsg', always: true, t: 'New rule set that denies all traffic, in and out', was: 'Not there', now: 'Ready', call: { plane: 'arm', m: 'PUT', u: `${nsg}?api-version=${V.net}`, b: { location: vm.location, properties: { securityRules: [deny('Inbound'), deny('Outbound')] } } }, undo: [] }];
    for (const n of vm.properties.networkProfile?.networkInterfaces ?? []) {
      const u = `${n.id}?api-version=${V.net}`, nic = await get<{ location: string; tags?: unknown; extendedLocation?: unknown; properties: Record<string, unknown> & { networkSecurityGroup?: { id: string } } }>(api, 'arm', u);
      if (/\/ir-isolate-/i.test(nic.properties.networkSecurityGroup?.id ?? '')) continue; // already cut off
      const put = (id?: string) => ({ plane: 'arm' as const, m: 'PUT' as const, u, b: { location: nic.location, ...(nic.tags ? { tags: nic.tags } : {}), ...(nic.extendedLocation ? { extendedLocation: nic.extendedLocation } : {}), properties: { ...nic.properties, networkSecurityGroup: id ? { id } : undefined } } });
      changes.push({ id: n.id.toLowerCase(), t: `Network card ${last(n.id)}`, was: nic.properties.networkSecurityGroup ? `Rules from ${last(nic.properties.networkSecurityGroup.id)}` : 'No rules of its own', now: 'All traffic denied', call: put(nsg), undo: [put(nic.properties.networkSecurityGroup?.id)] });
    }
    return { t: `Cut ${e.name} off the network`, pass: better, changes, feels: 'Everything the machine serves.', lands: 'Minutes', leaves: 'Connections that are already open, DNS, and the metadata service. The machine can still ask for tokens, so detach its identity or remove the identity’s roles. Azure closes DNS and the metadata service only through rules of their own, for the service tags AzurePlatformDNS and AzurePlatformIMDS, which this doesn’t add.', warn: [...(changes.length > 1 ? ['This writes each network card back as it was when this plan was made, and so does the undo. Changes that somebody made to the card in between, such as a removed public address, are lost.', 'If a network card is refused because the new rule set isn’t ready yet, press “Try again”.'] : []), better ? 'Defender for Endpoint runs on this machine, so it is isolated there instead, and this is left alone. That ends open connections as well, and keeps the sensor connected. This would cut the sensor off too, and the order to isolate might never arrive.' : 'If Defender for Endpoint is on the machine, isolate it there instead. That keeps the sensor connected, and this doesn’t.'] };
  },
  check: async (api, _e, cut) => Promise.all(doneIds(cut).filter((c) => c.id !== 'nsg').map(async (c) => ({ t: c.t, ok: /\/ir-isolate-/.test((await get<{ properties: { networkSecurityGroup?: { id: string } } }>(api, 'arm', c.call.u)).properties.networkSecurityGroup?.id ?? '') }))),
};
/** A link can carry its own key. The case keeps the address and drops the signature. */
const unsigned = (x: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'string' && /uri$/i.test(k) ? v.replace(/([?&]sig=)[^&]*/gi, '$1removed') : k === 'source' && v ? unsigned(v as Record<string, unknown>) : v]));
interface RunCommand { id: string; name: string; location: string; properties: Record<string, unknown> & { source?: { script?: string; scriptUri?: string; commandId?: string }; provisioningState?: string } }
const short = ({ properties: { source: s } }: RunCommand) => { const t = (s?.script ?? (s?.scriptUri ? `A script from ${s.scriptUri.split('?')[0]}` : s?.commandId ? `Azure’s own script ${s.commandId}` : 'A stored script')).replace(/\s+/g, ' '); return t.length > 140 ? `${t.slice(0, 140)}…` : t; };
const vmScripts: Action = {
  id: 'vm-scripts', kinds: ['vm'], phase: 4, t: 'Delete run commands left on the machine', auto: true, page: ['s1', 'mint'],
  async plan(api, e) {
    const l = await list<RunCommand>(api, 'arm', `${e.ref}/runCommands?api-version=${V.vm}`);
    return { t: `Delete run commands on ${e.name}`, changes: l.map((r) => ({ id: r.name, t: `Run command ${r.name}`, was: short(r), saved: unsigned(r.properties), now: 'Deleted', call: { plane: 'arm', m: 'DELETE', u: `${r.id}?api-version=${V.vm}` } })), feels: 'Nobody, unless your own tools use managed run commands.', lands: 'Minutes', leaves: 'Whatever the scripts already did.', warn: l.length ? ['The list shows the start of each script. The case file keeps all of it, under “saved”, with everything else Azure returned about the command except the signature in links. Scripts can hold passwords, so look after that file.'] : undefined };
  },
  async check(api, e, cut) {
    const left = (await list<RunCommand>(api, 'arm', `${e.ref}/runCommands?api-version=${V.vm}`)).filter((r) => !spared(cut, r.name));
    return [{ t: 'No run command is left on the machine', ok: !left.length, d: left.length ? left.map((r) => r.name).join(', ') : undefined }];
  },
};
const vmStop: Action = {
  id: 'vm-stop', kinds: ['vm'], phase: 6, t: 'Shut the machine down', auto: false, page: ['k7', 'compute'],
  async plan(api, e) {
    const s = await get<{ statuses?: { code: string }[] }>(api, 'arm', `${e.ref}/instanceView?api-version=${V.vm}`), on = s.statuses?.some((x) => /running/i.test(x.code));
    return { t: `Shut down ${e.name}`, changes: on ? [{ id: 'off', t: `Virtual machine ${e.name}`, was: 'Running', now: 'Stopped', call: { plane: 'arm', m: 'POST', u: `${e.ref}/deallocate?api-version=${V.vm}` }, undo: [{ plane: 'arm', m: 'POST', u: `${e.ref}/start?api-version=${V.vm}` }] }] : [], feels: 'Everything the machine serves.', lands: 'A few minutes', leaves: 'Its managed identity token, if someone took it.', warn: ['Memory is lost. If you may need it as evidence, capture it first.', 'A public address that isn’t static can be a different one after you start the machine again.'] };
  },
  check: async (api, e) => [{ t: 'The machine is stopped', ok: !!(await get<{ statuses?: { code: string }[] }>(api, 'arm', `${e.ref}/instanceView?api-version=${V.vm}`)).statuses?.some((x) => /deallocated/i.test(x.code)) }],
};
const webStop: Action = {
  id: 'web-stop', seq: true, kinds: ['webapp'], phase: 6, t: 'Stop the app and its publishing passwords', auto: false, page: ['s4', 'access'],
  async plan(api, e) {
    const notes: string[] = [], slots = await softly(notes, 'Its slots', list<{ id: string; name: string; properties: { state: string } }>(api, 'arm', `${e.ref}/slots?api-version=${V.web}`), []), me = await get<{ properties: { state: string } }>(api, 'arm', `${e.ref}?api-version=${V.web}`), changes: Change[] = [];
    for (const s of [{ id: e.ref, name: e.name, state: me.properties.state }, ...slots.map((x) => ({ id: x.id, name: x.name, state: x.properties.state }))]) {
      const post = (a: string) => ({ plane: 'arm' as const, m: 'POST' as const, u: `${s.id}/${a}?api-version=${V.web}` });
      if (s.state === 'Running') changes.push({ id: s.name + '-stop', t: s.name, was: 'Running', now: 'Stopped', call: post('stop'), undo: [post('start')] });
      for (const [p, t] of [['scm', 'Kudu and Git'], ['ftp', 'FTP']] as const) {
        const u = `${s.id}/basicPublishingCredentialsPolicies/${p}?api-version=${V.web}`, on = (await soft(get<{ properties: { allow: boolean } }>(api, 'arm', u), { properties: { allow: true } })).properties.allow, set = (allow: boolean) => ({ plane: 'arm' as const, m: 'PUT' as const, u, b: { properties: { allow } } });
        if (on) changes.push({ id: `${s.name}-${p}`, t: `${t} sign-in with a password on ${s.name}`, was: 'Allowed', now: 'Refused', call: set(false), undo: [set(true)] });
      }
      changes.push({ id: s.name + '-pw', always: true, t: `Publishing password of ${s.name}`, was: 'Known to the attacker', now: 'Replaced', call: post('newpassword') });
    }
    return { t: `Stop the app ${e.name}`, changes, gaps: notes, feels: `Everyone who uses ${e.name}, and pipelines that deploy with a publishing profile.`, lands: 'About a minute', leaves: 'Secrets in its settings, and its managed identity token. Kudu can keep running while the app is stopped, for anyone with an Azure role on the app, so remove those roles too.', warn: [...notes, 'The old publishing password can’t be brought back. Pipelines need the new one.'] };
  },
  async check(api, e, cut) {
    const notes: string[] = [], slots = await softly(notes, 'Its slots', list<{ id: string; name: string }>(api, 'arm', `${e.ref}/slots?api-version=${V.web}`), []), l: Check[] = [];
    for (const s of [{ id: e.ref, name: e.name }, ...slots]) {
      if (!spared(cut, `${s.name}-stop`)) l.push({ t: `${s.name} is stopped`, ok: (await get<{ properties: { state: string } }>(api, 'arm', `${s.id}?api-version=${V.web}`)).properties.state === 'Stopped' });
      for (const [p, t] of [['scm', 'Kudu and Git'], ['ftp', 'FTP']]) if (!spared(cut, `${s.name}-${p}`)) l.push({ t: `Password sign-in to ${t} is refused on ${s.name}`, ok: (await get<{ properties: { allow: boolean } }>(api, 'arm', `${s.id}/basicPublishingCredentialsPolicies/${p}?api-version=${V.web}`)).properties.allow === false });
    }
    return [...l, ...notes.map((d): Check => ({ t: 'Its slots were checked too', ok: null, d }))];
  },
};

export const ACTIONS: Action[] = [userStop, appStop, azure, vaults, directory, appGrants, vaultClose, storageClose, deviceIsolate, vmFence, miTrusts, miDetach, vmScripts, userGrants, appCreds, storageKeys, webStop, vmStop];
/** The same cut for several targets, in one line */
export const MANY: Record<string, (n: number) => string> = {
  'user-stop': (n) => `Lock out ${n} people`, 'app-stop': (n) => `Disable ${n} apps`, azure: (n) => `Remove the Azure roles of ${n} names`, vaults: (n) => `Take ${n} names off vault access lists`, directory: (n) => `Remove the administrator roles of ${n} names`,
  'app-grants': (n) => `Remove the API permissions of ${n} names`, 'vault-close': (n) => `Close ${n} vaults`, 'storage-close': (n) => `Close ${n} storage accounts`, 'device-isolate': (n) => `Isolate ${n} devices in Defender`, 'vm-fence': (n) => `Cut ${n} machines off the network`, 'mi-detach': (n) => `Stop new tokens for ${n} identities`, 'mi-trusts': (n) => `Stop outsiders signing in as ${n} identities`,
  'vm-scripts': (n) => `Delete run commands on ${n} machines`, 'user-grants': (n) => `Withdraw the apps that ${n} people allowed`, 'app-creds': (n) => `Delete every way ${n} apps can sign in`, 'storage-keys': (n) => `Replace the keys of ${n} storage accounts`,
  'web-stop': (n) => `Stop ${n} web apps`, 'vm-stop': (n) => `Shut down ${n} machines`,
};
export const actionById = Object.fromEntries(ACTIONS.map((a) => [a.id, a])) as Record<string, Action>;

// ---------- whole-tenant switches ----------
export interface Switch { id: string; k: string; t: string; d: string; feels: string; page: [string, string?]; plan(api: Api, c: Case): Promise<Plan>; check(api: Api, c: Case, cut: Cut): Promise<Check[]> }
const CA = '/v1.0/identity/conditionalAccess/policies', XT = '/v1.0/policies/crossTenantAccessPolicy', AZ = '/v1.0/policies/authorizationPolicy';
const SELF = /^ManagePermissionGrantsForSelf\./i; // Microsoft's documentation has it with a small and with a capital letter
const SYNC_ROLE = 'd29b2b05-8046-44ba-8758-1e26182fcf32';
const keepers = (api: Api, c: Case) => [...new Set([api.me.id, ...c.emergency.map((x) => x.id)])];
interface CaPolicy { id: string; displayName: string; state: string; conditions: { users: { includeUsers?: string[]; excludeUsers?: string[]; excludeGroups?: string[]; excludeRoles?: string[]; excludeGuestsOrExternalUsers?: unknown }; applications?: { includeApplications?: string[]; excludeApplications?: string[]; applicationFilter?: unknown }; clientAppTypes?: string[] } & Record<string, unknown>; grantControls?: { builtInControls?: string[] } | null }
const BLOCK = 'IR-01 Block all user sign-ins';
/** The request that makes K1's policy. Sent twice, it makes two. */
export const makesBlock = (c: Call) => c.plane === 'graph' && c.m === 'POST' && c.u === CA;
export const blockOff = (id: string): Call => ({ plane: 'graph', m: 'PATCH', u: `${CA}/${id}`, b: { state: 'disabled' } });
/** Every policy of ours that is on now: the ones with K1's name, and others from the playbook's K1 page */
export async function blocksOn(api: Api): Promise<{ k1: CaPolicy[]; other: CaPolicy[] }> {
  const on = (await list<CaPolicy>(api, 'graph', CA)).filter((p) => p.state === 'enabled' && p.displayName.startsWith('IR-01'));
  return { k1: on.filter((p) => p.displayName === BLOCK), other: on.filter((p) => p.displayName !== BLOCK) };
}
/** Whether a policy blocks exactly what the request would block. One that leaves out somebody else, an app or a place has a hole, and doesn't count. */
export function sameBlock(p: CaPolicy, c: Call): boolean {
  const w = c.b as CaPolicy, { users: u, applications: a, clientAppTypes: t, ...rest } = p.conditions, set = (l?: string[]) => [...new Set((l ?? []).map((x) => x.toLowerCase()))].sort().join(), none = (x: unknown): boolean => x == null || (Array.isArray(x) && !x.length);
  return set(u.includeUsers) === 'all' && set(u.excludeUsers) === set(w.conditions.users.excludeUsers) && none(u.excludeGroups) && none(u.excludeGuestsOrExternalUsers) && (u.excludeRoles ?? []).every((r) => r === SYNC_ROLE)
    && set(a?.includeApplications) === 'all' && none(a?.excludeApplications) && none(a?.applicationFilter) && set(t) === 'all' && Object.entries(rest).every(([k, x]) => k.startsWith('@') || none(x)) && set(p.grantControls?.builtInControls) === 'block';
}
/** Microsoft takes 3,000 changes of one app in a tenant every two and a half minutes. Beyond this many people, that takes too much of the half hour for which changes stay unlocked. */
export const K2_MOST = 20_000;
const k2Minutes = (n: number) => Math.ceil((n / 3000) * 2.5);
export const SWITCHES: Switch[] = [
  {
    id: 'k1', k: 'K1', t: 'Block every sign-in', d: 'Nobody can sign in except you and the emergency accounts.', feels: 'The whole organization', page: ['k1', 'block'],
    async plan(api, c) {
      const keep = keepers(api, c), there = (await blocksOn(api).catch(() => undefined))?.k1.length, basic = await soft(get<{ isEnabled?: boolean }>(api, 'graph', '/v1.0/policies/identitySecurityDefaultsEnforcementPolicy'), {});
      return {
        t: 'Block every sign-in', feels: 'Everyone. Mail, Teams, Azure and every app that signs in with Entra ID.', lands: 'New sign-ins stop within minutes. Sign everyone out too, or open sessions go on.', leaves: 'Apps and managed identities, which don’t sign in as people.',
        warn: [...(there ? ['A policy with this name is on already. If it blocks the same, the console takes it over and doesn’t make a second one. Switching this off then switches that one off.'] : []), ...(basic.isEnabled ? ['Security defaults are on in this tenant. They have to be turned off before a policy like this one can be used. The K1 page has the command.'] : []), 'This needs Entra ID P1 or higher. Without that licence, use K3.', `Kept out of the block: ${[api.me.upn, ...c.emergency.map((x) => x.name)].join(', ')}, and the directory sync account.`],
        changes: [{ id: 'block', t: 'Conditional Access policy “IR-01 Block all user sign-ins”', was: 'Not there', now: 'On', call: { plane: 'graph', m: 'POST', u: CA, b: { displayName: 'IR-01 Block all user sign-ins', state: 'enabled', conditions: { clientAppTypes: ['all'], applications: { includeApplications: ['All'] }, users: { includeUsers: ['All'], excludeUsers: keep, excludeRoles: [SYNC_ROLE] } }, grantControls: { operator: 'OR', builtInControls: ['block'] } } }, undo: [{ plane: 'graph', m: 'PATCH', u: `${CA}/{id}`, b: { state: 'disabled' } }] }],
      };
    },
    async check(api, c) {
      const p = (await list<CaPolicy>(api, 'graph', CA)).filter((x) => x.displayName.startsWith('IR-01') && x.state === 'enabled'), keep = keepers(api, c);
      return [{ t: 'The block is on', ok: p.length > 0 }, { t: 'You and the emergency accounts are left out of it', ok: p.length > 0 && p.every((x) => keep.every((k) => x.conditions.users.excludeUsers?.includes(k))) }];
    },
  },
  {
    id: 'k2', k: 'K2', t: 'Sign everyone out', d: 'Ends every browser session and refresh token in the tenant.', feels: 'The whole organization', page: ['k2', 'revoke'],
    async plan(api, c) {
      // everyone or nobody: a switch that says “everyone” may not stop at some number of people
      const some = (n: string, m?: number): never => { throw new Error(`${n} people can sign in to this tenant, more than this can do from a browser. Microsoft takes 3,000 changes every two and a half minutes${m ? `, so it would take about ${m} minutes` : ''}, and changes lock again here after 30. Nobody was signed out. Use the script on the K2 page, which reaches everyone and starts with the administrators.`); };
      const n = await api.send<{ '@odata.count'?: number }>({ plane: 'graph', m: 'GET', u: '/v1.0/users?$count=true&$filter=accountEnabled eq true&$select=id&$top=1', h: { ConsistencyLevel: 'eventual' } }).then((r) => r.body['@odata.count'], () => undefined);
      if (n && n > K2_MOST) some(n.toLocaleString('en'), k2Minutes(n));
      const found = await list<{ id: string }>(api, 'graph', '/v1.0/users?$filter=accountEnabled eq true&$select=id&$top=999', K2_MOST + 1);
      if (found.length > K2_MOST) some(`More than ${K2_MOST.toLocaleString('en')}`);
      const keep = new Set(keepers(api, c)), all = found.filter((u) => !keep.has(u.id)), changes: Change[] = [];
      for (let i = 0; i < all.length; i += 20) {
        const part = all.slice(i, i + 20);
        changes.push({ id: `b${i / 20}`, t: `People ${i + 1} to ${i + part.length}`, was: 'Signed in', now: 'Signed out', call: { plane: 'graph', m: 'POST', u: '/v1.0/$batch', b: { requests: part.map((u, n) => ({ id: String(n), method: 'POST', url: `/users/${u.id}/revokeSignInSessions`, headers: { 'Content-Type': 'application/json' }, body: {} })) } } });
      }
      return { t: `Sign out ${all.length.toLocaleString('en')} people`, changes, feels: 'Everyone has to sign in again.', lands: 'Minutes in Microsoft 365. Up to an hour or so elsewhere.', leaves: 'Anyone who still knows a password and passes MFA. Block sign-ins first. Guests from other tenants are in the number above, but their sessions belong to their home tenant and go on. Block them with K9 or disable them.', warn: all.length > 3000 ? [`This takes about ${k2Minutes(all.length)} minutes, because Microsoft takes 3,000 changes every two and a half minutes. Keep this page open until it has finished. If changes lock again before that, unlock them and press “Try again”, and it goes on with the rest.`] : undefined };
    },
    async check(_api, _c, cut) {
      const n = cut.changes.filter((x) => cut.results[x.id]?.s === 'done').length;
      return [{ t: 'Microsoft accepted the sign-out for every group of people', ok: n === cut.changes.length, d: n === cut.changes.length ? undefined : `${cut.changes.length - n} of ${cut.changes.length} groups are missing` }];
    },
  },
  {
    id: 'k4', k: 'K4', t: 'Freeze new apps and approvals', d: 'People can’t approve apps, register apps or invite guests.', feels: 'People who add apps', page: ['k4', 'freeze'],
    async plan(api) {
      const p = await get<{ allowInvitesFrom: string; defaultUserRolePermissions: Record<string, unknown> & { allowedToCreateApps: boolean; permissionGrantPoliciesAssigned: string[] } }>(api, 'graph', AZ), d = p.defaultUserRolePermissions;
      const own = d.permissionGrantPoliciesAssigned.filter((x) => !SELF.test(x));
      return {
        t: 'Freeze new apps and approvals', feels: 'People can’t add apps, and nobody can invite guests, administrators included, until you lift it.', lands: 'Minutes', leaves: 'Administrators, who can still add and approve apps, and apps that are already approved.',
        changes: [{ id: 'freeze', t: 'What ordinary users may do', was: [d.permissionGrantPoliciesAssigned.length > own.length && 'approve apps', d.allowedToCreateApps && 'register apps', p.allowInvitesFrom !== 'none' && 'invite guests'].filter(Boolean).join(', ') || 'Nothing', now: 'None of these', call: { plane: 'graph', m: 'PATCH', u: AZ, b: { allowInvitesFrom: 'none', defaultUserRolePermissions: { allowedToCreateApps: false, permissionGrantPoliciesAssigned: own } } }, undo: [{ plane: 'graph', m: 'PATCH', u: AZ, b: { allowInvitesFrom: p.allowInvitesFrom, defaultUserRolePermissions: { allowedToCreateApps: d.allowedToCreateApps, permissionGrantPoliciesAssigned: d.permissionGrantPoliciesAssigned } } }] }],
      };
    },
    async check(api) {
      const p = await get<{ allowInvitesFrom: string; defaultUserRolePermissions: { allowedToCreateApps: boolean; permissionGrantPoliciesAssigned: string[] } }>(api, 'graph', AZ), d = p.defaultUserRolePermissions;
      return [{ t: 'People can’t approve or register apps', ok: !d.allowedToCreateApps && !d.permissionGrantPoliciesAssigned.some((x) => SELF.test(x)) }, { t: 'Nobody can invite guests', ok: p.allowInvitesFrom === 'none' }];
    },
  },
  {
    id: 'k5', k: 'K5', t: 'Cut every managed identity off', d: 'Takes away most of what a stolen machine token opens: Azure roles, vault access, administrator roles and Microsoft Graph permissions.', feels: 'Everything that signs in with one', page: ['k5', 'strip'],
    async plan(api, c) {
      const raw = await readIdentities(api, {}), fine = c.entities.filter((e) => e.kind === 'mi' && e.verdict === 'cleared'), on = (id: string) => !fine.some((e) => e.ref.toLowerCase() === id.toLowerCase()), name = (id: string) => raw.ids.get(id.toLowerCase())?.displayName ?? id, changes: Change[] = [];
      for (const r of raw.roles) if (on(r.principalId)) changes.push(dropRole(r, `${name(r.principalId)}: ${await roleName(api, r.role)} on ${place(r.scope)}`));
      const by = new Map<string, VaultRow[]>();
      for (const v of raw.policies) if (on(v.policy.objectId)) by.set(v.id, [...(by.get(v.id) ?? []), v]);
      for (const [id, l] of by) {
        const b = { properties: { accessPolicies: l.map((v) => v.policy) } };
        changes.push({ id: `vault-${l[0].name}`, t: `Key vault ${l[0].name}: ${l.map((v) => name(v.policy.objectId)).join(', ')}`, was: l.length === 1 ? mayDo(l[0].policy) || 'On the list' : `${l.length} identities on the list`, now: 'Not on the list', call: { plane: 'arm', m: 'PUT', u: `${id}/accessPolicies/remove?api-version=${V.kv}`, b }, undo: [{ plane: 'arm', m: 'PUT', u: `${id}/accessPolicies/add?api-version=${V.kv}`, b }] });
      }
      for (const r of raw.entra) if (on(r.principalId)) changes.push(dropDirRole(r, `${name(r.principalId)}: ${r.roleDefinition?.displayName ?? 'Role'}${dirScope(r)}`));
      for (const r of raw.api) if (on(r.principalId)) changes.push(dropAppRole(r, `${name(r.principalId)}: ${raw.apiNames.get(r.appRoleId) ?? 'A permission'} on ${r.resourceDisplayName}`));
      const hit = new Set([...raw.roles.map((r) => r.principalId), ...raw.policies.map((v) => v.policy.objectId), ...raw.entra.map((r) => r.principalId), ...raw.api.map((r) => r.principalId)].filter(on).map((x) => x.toLowerCase())).size;
      let held = 0;
      for (const g of raw.groups) if (g.members.some(on)) for (const r of g.roles) { held++; changes.push(dropRole(r, `${await roleName(api, r.role)} on ${place(r.scope)}, held by the group ${g.name} for ${g.members.filter(on).map(name).join(', ')}. Everyone in the group loses it`, { off: true })); }
      return {
        t: `Cut ${hit} managed ${hit === 1 ? 'identity' : 'identities'} off`, changes, feels: 'Every machine, app and pipeline that reaches Azure with a managed identity.', lands: `Azure roles: up to 10 minutes, also for tokens that were already stolen.${azureLands(raw.roles)} Administrator roles and Microsoft Graph permissions: only when the token runs out, up to about 24 hours.`, leaves: 'Storage keys, SAS links and secrets already copied. Permissions on other APIs, such as Exchange and SharePoint, and logins kept inside a database. Vault access and administrator roles that come from a group. Apps that sign in with a secret or a certificate.',
        warn: [
          'Backups, policy remediation, Kubernetes clusters and pipelines often sign in with a managed identity too. Mark the ones you must keep as fine on the Managed identities page first.',
          ...(fine.length ? [`Left alone, because you marked ${fine.length === 1 ? 'it' : 'them'} as fine: ${fine.map((e) => e.name).join(', ')}.`] : []),
          ...(await outOfReach(api, raw.roles)),
          ...(held ? [`${held === 1 ? 'One more role comes from a group and is' : `${held} more roles come from groups and are`} left out, because everyone in those groups would lose them. Cut those identities by name to decide about each group.`] : []),
          ...(await usToo(api, c, raw.groups.filter((g) => g.roles.length && g.members.some(on)))),
          ...raw.notes,
        ],
      };
    },
    async check(api, c, cut) {
      const raw = await readIdentities(api, {}), fine = c.entities.filter((e) => e.kind === 'mi' && e.verdict === 'cleared'), on = (id: string) => !fine.some((e) => e.ref.toLowerCase() === id.toLowerCase()), known = new Set(cut.changes.map((x) => x.id.toLowerCase())), did = doneIds(cut);
      // Resource Graph can lag behind, so what was removed is asked for directly. A sample is enough to notice that something put them back
      const roles = did.filter((x) => /\/roleAssignments\//i.test(x.call.u) && x.call.plane === 'arm'), some = roles.slice(0, 60), alive = (await Promise.all(some.map(async (x) => ((await gone(api, 'arm', x.call.u)) ? null : x.t)))).filter(Boolean);
      const lists = did.filter((x) => /accessPolicies\/remove/i.test(x.call.u)).slice(0, 60), still = (await Promise.all(lists.map(async (x) => { const want = new Set((x.call.b as { properties: { accessPolicies: Policy[] } }).properties.accessPolicies.map((p) => p.objectId.toLowerCase())), v = await get<{ properties: { accessPolicies?: Policy[] } }>(api, 'arm', x.call.u.replace('/accessPolicies/remove', '')); return v.properties.accessPolicies?.some((p) => want.has(p.objectId.toLowerCase())) ? x.t : null; }))).filter(Boolean);
      const fresh = raw.roles.filter((r) => on(r.principalId) && !known.has(last(r.id).toLowerCase())), left = [...raw.entra, ...raw.api].filter((r) => on(r.principalId)).length;
      return [
        { t: roles.length > some.length ? `${some.length} of ${roles.length} removed roles were read back, and they are gone` : 'The removed Azure roles are gone', ok: !alive.length, d: alive.length ? alive.slice(0, 5).join('; ') : undefined },
        { t: 'No managed identity has a new Azure role', ok: !fresh.length, d: fresh.length ? (await Promise.all(fresh.slice(0, 5).map(async (r) => `${raw.ids.get(r.principalId.toLowerCase())?.displayName}: ${await roleName(api, r.role)} on ${place(r.scope)}`))).join('; ') : undefined },
        { t: 'The vaults don’t list them by name any more', ok: !still.length, d: still.length ? still.join('; ') : undefined },
        { t: 'No administrator role or Microsoft Graph permission of their own is left', ok: !left, d: left ? `${left} still there` : undefined },
      ];
    },
  },
  {
    id: 'k9', k: 'K9', t: 'Shut out other tenants', d: 'Guests can’t come in, and your people can’t go out as guests.', feels: 'Partners and guests', page: ['k9', 'xtap'],
    async plan(api, c) {
      // a guest who pulls this shuts the door behind themselves, and can't come back to undo it
      for (const id of keepers(api, c)) { const u = await soft(get<{ userPrincipalName?: string }>(api, 'graph', `/v1.0/users/${id}?$select=id,userPrincipalName`), {}); if (/#EXT#/i.test(u.userPrincipalName ?? '')) throw new Error(`${u.userPrincipalName} is a guest here, and this switch would shut that account out. ${id === api.me.id ? 'Let somebody with an account of this tenant pull it.' : 'Name an emergency account that belongs to this tenant first.'}`); }
      const KEYS = ['b2bCollaborationInbound', 'b2bCollaborationOutbound', 'b2bDirectConnectInbound', 'b2bDirectConnectOutbound'] as const, was = await get<Record<string, unknown>>(api, 'graph', `${XT}/default`), partners = await list<{ tenantId: string }>(api, 'graph', `${XT}/partners`);
      const block = { usersAndGroups: { accessType: 'blocked', targets: [{ target: 'AllUsers', targetType: 'user' }] }, applications: { accessType: 'blocked', targets: [{ target: 'AllApplications', targetType: 'application' }] } };
      type Side = { accessType?: string; targets?: { target: string }[] };
      const state = (k: string) => { const l = [(was[k] as { usersAndGroups?: Side })?.usersAndGroups, (was[k] as { applications?: Side })?.applications], shut = l.filter((x) => x?.accessType === 'blocked'); return !shut.length ? 'allowed' : l.every((x) => x?.accessType === 'blocked' && x.targets?.some((t) => /^All(Users|Applications)$/i.test(t.target))) ? 'blocked' : 'partly blocked'; };
      return {
        t: 'Shut out other tenants', feels: 'Guests and partners, and your people in partner tenants.', lands: 'Minutes for new sign-ins', leaves: 'Guests who are already signed in, and service providers with delegated access.',
        warn: ['Outside responders who work here as guests are shut out too. Give them an account of this tenant first.', ...(partners.length ? [`${partners.length} partner tenants have rules of their own, which this doesn’t change. Use the script on the K9 page for those.`] : [])],
        changes: [{ id: 'default', t: 'Default rule for other tenants', was: `Guests in: ${state(KEYS[0])}. Your people out: ${state(KEYS[1])}. Direct connect in: ${state(KEYS[2])}, out: ${state(KEYS[3])}`, now: 'Blocked, in and out', call: { plane: 'graph', m: 'PATCH', u: `${XT}/default`, b: Object.fromEntries(KEYS.map((k) => [k, block])) }, undo: [{ plane: 'graph', m: 'PATCH', u: `${XT}/default`, b: Object.fromEntries(KEYS.filter((k) => was[k]).map((k) => [k, was[k]])) }] }],
      };
    },
    async check(api) {
      const d = await get<Record<string, { usersAndGroups?: { accessType: string } }>>(api, 'graph', `${XT}/default`);
      return [{ t: 'Guests are blocked by default', ok: d.b2bCollaborationInbound?.usersAndGroups?.accessType === 'blocked' }];
    },
  },
  {
    id: 'nodelete', k: 'S17', t: 'Stop deletion everywhere', d: 'A delete lock on every subscription you can reach.', feels: 'People and tools that delete things', page: ['s17', 'lock'],
    async plan(api) {
      const subs = (await list<{ subscriptionId: string; displayName: string; state: string }>(api, 'arm', '/subscriptions?api-version=2022-12-01')).filter((s) => s.state === 'Enabled');
      return { t: `Stop deletion in ${subs.length} subscription${subs.length === 1 ? '' : 's'}`, feels: 'Anyone or anything that deletes Azure resources, including clean-up jobs.', lands: 'Minutes', leaves: 'Data inside the resources. Blobs, secrets and rows can still be deleted. Anyone with Owner or User Access Administrator can take the lock off.', warn: ['Remove roles before you pull this. A delete lock also stops the removal of roles.', 'Delete run commands and federated trusts first as well. The lock covers everything inside a subscription, so it should refuse those deletions too.', 'Azure VM backups can fail while the lock is on, because old restore points can’t be cleaned up.'], changes: subs.map((s) => { const u = `/subscriptions/${s.subscriptionId}/providers/Microsoft.Authorization/locks/ir-no-delete?api-version=2020-05-01`; return { id: s.subscriptionId, t: s.displayName, was: 'No lock from us', now: 'Deletion is refused while the lock is there', call: { plane: 'arm', m: 'PUT', u, b: { properties: { level: 'CanNotDelete', notes: 'Incident response. Ask the response team before you remove it.' } } }, undo: [{ plane: 'arm', m: 'DELETE', u }] }; }) };
    },
    check: async (api, _c, cut) => Promise.all(doneIds(cut).map(async (c) => ({ t: c.t, ok: !(await gone(api, 'arm', c.call.u)) }))),
  },
];
export const switchById = Object.fromEntries(SWITCHES.map((s) => [s.id, s])) as Record<string, Switch>;
export { explain };
