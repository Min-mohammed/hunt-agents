import { ApiError, explain, get, list, subNames, type Api } from './api';
import { readIdentities } from './identities';
import type { Case, Change, Check, Cut, Entity, Kind, Row } from './types';

/** What an action works out before anything happens. The reader approves this, not a promise. */
export interface Plan { t: string; feels: string; lands: string; leaves?: string; warn?: string[]; changes: Change[] }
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
export const azureRoles = (api: Api, ids: string[]) =>
  api.rg<RoleRow>(`authorizationresources
| where type =~ 'microsoft.authorization/roleassignments'
| where tostring(properties.principalId) in~ (${ids.map((i) => `'${i}'`).join(', ')})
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
export async function groupsOf(api: Api, id: string): Promise<{ id: string; displayName: string }[]> {
  const ids = await soft(api.send<{ value: string[] }>({ plane: 'graph', m: 'POST', u: `/v1.0/directoryObjects/${id}/getMemberGroups`, b: { securityEnabledOnly: false } }).then((r) => r.body.value), []);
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
/** Says it early when roles sit above the subscriptions and this account has no rights up there. */
async function outOfReach(api: Api, rows: RoleRow[]): Promise<string[]> {
  const high = rows.filter((r) => above(r.scope)), mine = high.length ? await soft(myReach(api, true), []) : [], far = high.filter((r) => !mine.some((m) => m === '/' || m === r.scope.toLowerCase())).length;
  return far ? [`${far === 1 ? 'One of these roles sits' : `${far} of these roles sit`} above the subscriptions, where your account has no rights. A Global Administrator can switch that on: Entra ID, Properties, “Access management for Azure resources”. Then press “Read it again”.`] : [];
}
const azure: Action = {
  id: 'azure', kinds: ['user', 'app', 'mi'], phase: 2, t: 'Remove every Azure role', auto: true, page: ['s1', 'strip'],
  async plan(api, e) {
    const groups = await groupsOf(api, e.ref), rows = await azureRoles(api, [e.ref, ...groups.map((g) => g.id)]);
    const seen = new Set<string>(), changes: Change[] = [];
    for (const r of rows) {
      if (seen.has(r.id.toLowerCase())) continue;
      seen.add(r.id.toLowerCase());
      const g = groups.find((x) => x.id === r.principalId), role = await roleName(api, r.role);
      changes.push(dropRole(r, g ? `${role} on ${place(r.scope)}, held by the group ${g.displayName}. Everyone in the group loses it` : `${role} on ${place(r.scope)}`, { off: !!g }));
    }
    const viaGroup = changes.filter((c) => c.off).length;
    return {
      t: `Remove ${e.name}'s Azure roles`, changes,
      feels: e.kind === 'user' ? 'This person can’t work in Azure any more.' : `Everything that runs as ${e.name} loses its access to Azure.`,
      lands: 'Up to 10 minutes. This also stops tokens that were already stolen.',
      leaves: 'Vaults with their own access list, and secrets already copied.',
      warn: [...(await outOfReach(api, rows)), ...(viaGroup ? [`${viaGroup === 1 ? 'One of these roles comes from a group and is' : `${viaGroup} of these roles come from groups and are`} switched off below. For a managed identity, taking it out of the group isn’t enough, because the group sits inside its token for up to a day.`] : [])],
    };
  },
  async check(api, e, cut) {
    const known = new Set(cut.changes.map((c) => c.id.toLowerCase())), [old, now] = await Promise.all([
      Promise.all(doneIds(cut).map(async (c) => ({ t: c.t, ok: await gone(api, 'arm', c.call.u) }))),
      azureRoles(api, [e.ref]).then((l) => l.filter((r) => !known.has(last(r.id).toLowerCase()))),
    ]);
    const fresh = await Promise.all(now.map(async (r) => `${await roleName(api, r.role)} on ${place(r.scope)}`));
    return [...old, { t: 'No new Azure role has appeared', ok: !fresh.length, d: fresh.length ? fresh.join(', ') : undefined }];
  },
};

// ---------- shared: vault access policies ----------
interface Policy { tenantId: string; objectId: string; applicationId?: string; permissions: Record<string, string[]> }
export interface VaultRow extends Row { id: string; name: string; policy: Policy }
export const vaultPolicies = (api: Api) =>
  api.rg<VaultRow>(`resources
| where type =~ 'microsoft.keyvault/vaults'
| mv-expand policy = properties.accessPolicies
| where isnotnull(policy)
| project id, name, policy`);
const mayDo = (p: Policy) => Object.entries(p.permissions ?? {}).filter(([, v]) => v?.length).map(([k, v]) => `${k}: ${v.join(', ')}`).join('; ');
export const vaultAccess = (api: Api, id: string) =>
  api.rg<VaultRow>(`resources
| where type =~ 'microsoft.keyvault/vaults'
| mv-expand policy = properties.accessPolicies
| where tostring(policy.objectId) =~ '${id}'
| project id, name, policy`);
const vaults: Action = {
  id: 'vaults', kinds: ['user', 'app', 'mi'], phase: 2, t: 'Take it off every vault’s access list', auto: true, page: ['s1', 'strip'],
  async plan(api, e) {
    const rows = await vaultAccess(api, e.ref);
    return {
      t: `Take ${e.name} off vault access lists`,
      changes: rows.map((r) => {
        const b = { properties: { accessPolicies: [r.policy] } };
        return { id: r.name, who: e.ref, t: `Key vault ${r.name}`, was: mayDo(r.policy) || 'On the list', now: 'Not on the list', call: { plane: 'arm', m: 'PUT', u: `${r.id}/accessPolicies/remove?api-version=${V.kv}`, b }, undo: [{ plane: 'arm', m: 'PUT', u: `${r.id}/accessPolicies/add?api-version=${V.kv}`, b }] };
      }),
      feels: `Everything that reads these vaults as ${e.name}.`, lands: 'A few minutes', leaves: 'Secrets already copied. Replace those afterwards.',
    };
  },
  check: async (api, e, cut) => Promise.all(doneIds(cut).map(async (c) => {
    const v = await get<{ properties: { accessPolicies?: Policy[] } }>(api, 'arm', c.call.u.replace('/accessPolicies/remove', ''));
    return { t: c.t, ok: !v.properties.accessPolicies?.some((p) => p.objectId.toLowerCase() === e.ref.toLowerCase()) };
  })).then(async (l) => {
    const more = (await vaultAccess(api, e.ref)).filter((r) => !cut.changes.some((c) => c.id === r.name));
    return [...l, { t: 'It isn’t on any other vault’s list', ok: !more.length, d: more.length ? more.map((r) => r.name).join(', ') : undefined }];
  }),
};

// ---------- shared: Entra roles ----------
export interface DirRole { id: string; principalId: string; roleDefinitionId: string; directoryScopeId: string; roleDefinition?: { displayName: string } }
const dirScope = (r: DirRole) => (r.directoryScopeId === '/' ? '' : ` on ${r.directoryScopeId}`), dirBody = (r: DirRole) => ({ principalId: r.principalId, roleDefinitionId: r.roleDefinitionId, directoryScopeId: r.directoryScopeId });
export const dropDirRole = (r: DirRole, t = `${r.roleDefinition?.displayName ?? 'Role'}${dirScope(r)}`): Change => ({ id: r.id, who: r.principalId, t, was: 'Active', now: 'Removed', call: { plane: 'graph', m: 'DELETE', u: `/v1.0/roleManagement/directory/roleAssignments/${r.id}` }, undo: [{ plane: 'graph', m: 'POST', u: '/v1.0/roleManagement/directory/roleAssignments', b: dirBody(r) }] });
const directory: Action = {
  id: 'directory', kinds: ['user', 'app', 'mi'], phase: 2, t: 'Remove every Entra administrator role', auto: true, page: ['s12', 'roles'],
  async plan(api, e) {
    const f = `$filter=${q(`principalId eq '${e.ref}'`)}&$expand=roleDefinition`;
    const [active, eligible] = await Promise.all([
      list<DirRole>(api, 'graph', `/v1.0/roleManagement/directory/roleAssignments?${f}`),
      soft(list<DirRole>(api, 'graph', `/v1.0/roleManagement/directory/roleEligibilityScheduleInstances?${f}`), []),
    ]);
    return {
      t: `Remove ${e.name}'s administrator roles`,
      changes: [
        ...active.map((r) => dropDirRole(r)),
        ...eligible.map((r): Change => ({ id: 'e-' + r.id, who: e.ref, t: `${r.roleDefinition?.displayName ?? 'Role'}${dirScope(r)}, which it can switch on`, was: 'Eligible', now: 'Removed', call: { plane: 'graph', m: 'POST', u: '/v1.0/roleManagement/directory/roleEligibilityScheduleRequests', b: { action: 'adminRemove', justification: 'Incident response', ...dirBody(r) } }, undo: [{ plane: 'graph', m: 'POST', u: '/v1.0/roleManagement/directory/roleEligibilityScheduleRequests', b: { action: 'adminAssign', justification: 'Restored after incident response', ...dirBody(r), scheduleInfo: { startDateTime: new Date().toISOString(), expiration: { type: 'noExpiration' } } } }] })),
      ],
      feels: 'Whoever administers the tenant with this identity.', lands: 'Minutes', leaves: 'Tokens that already carry the role, for up to an hour or so. Disable the identity as well.',
    };
  },
  async check(api, e) {
    const left = await list<DirRole>(api, 'graph', `/v1.0/roleManagement/directory/roleAssignments?$filter=${q(`principalId eq '${e.ref}'`)}`);
    return [{ t: 'No active administrator role left', ok: !left.length, d: left.length ? `${left.length} still there` : undefined }];
  },
};

// ---------- users ----------
const userStop: Action = {
  id: 'user-stop', seq: true, kinds: ['user'], phase: 1, t: 'Disable the account and end its sessions', auto: true, page: ['s11', 'disable'],
  async plan(api, e) {
    const u = await get<{ accountEnabled: boolean; onPremisesSyncEnabled?: boolean; userPrincipalName: string; signInSessionsValidFromDateTime?: string }>(api, 'graph', `/v1.0/users/${e.ref}?$select=id,userPrincipalName,accountEnabled,onPremisesSyncEnabled,signInSessionsValidFromDateTime`);
    const flip = (accountEnabled: boolean) => ({ plane: 'graph' as const, m: 'PATCH' as const, u: `/v1.0/users/${e.ref}`, b: { accountEnabled } });
    return {
      t: `Lock out ${e.name}`,
      changes: [
        ...(u.accountEnabled ? [{ id: 'off', who: e.ref, t: `Account ${u.userPrincipalName}`, was: 'Enabled', now: 'Disabled', call: flip(false), undo: [flip(true)] }] : []),
        { id: 'sessions', always: true, who: e.ref, t: 'Browser cookies and refresh tokens', was: 'Valid', now: 'Refused', call: { plane: 'graph', m: 'POST', u: `/v1.0/users/${e.ref}/revokeSignInSessions` } },
      ],
      feels: `${e.name} is signed out everywhere and can’t come back.`, lands: 'Minutes in Outlook, Teams and Microsoft Graph. Up to an hour or so elsewhere.', leaves: 'Azure access through a token that is already out, so remove the Azure roles too.',
      warn: [...(u.onPremisesSyncEnabled ? ['This account comes from Active Directory. Disable it there as well, or the next sync can turn it back on.'] : []), 'Before you ever switch it back on, remove the sign-in methods and devices the attacker added.'],
    };
  },
  async check(api, e, cut) {
    const u = await get<{ accountEnabled: boolean; signInSessionsValidFromDateTime?: string }>(api, 'graph', `/v1.0/users/${e.ref}?$select=id,accountEnabled,signInSessionsValidFromDateTime`);
    return [{ t: 'The account is disabled', ok: !u.accountEnabled }, { t: 'Older sessions are refused', ok: u.signInSessionsValidFromDateTime ? Date.parse(u.signInSessionsValidFromDateTime) >= Date.parse(cut.ran ?? '') - 120_000 : null }];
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
    return { t: `Withdraw the apps ${e.name} allowed`, changes: g.map((x) => ({ id: x.id, t: `${n.get(x.clientId) ?? 'An app'}: ${x.scope.trim()}`, was: 'Allowed', now: 'Withdrawn', call: { plane: 'graph', m: 'DELETE', u: `/v1.0/oauth2PermissionGrants/${q(x.id)}` }, undo: grantUndo(x) })), feels: `Apps that act for ${e.name} stop working for this person.`, lands: 'About an hour, when their tokens run out' };
  },
  async check(api, e, cut) {
    const left = (await list<Grant>(api, 'graph', `/v1.0/users/${e.ref}/oauth2PermissionGrants`)).filter((x) => !spared(cut, x.id));
    return [{ t: 'No app is allowed any more', ok: !left.length, d: left.length ? `${left.length} still there` : undefined }];
  },
};

// ---------- apps ----------
interface Sp { id: string; appId: string; displayName: string; accountEnabled: boolean; servicePrincipalType: string; appOwnerOrganizationId?: string; passwordCredentials: Cred[]; keyCredentials: Cred[] }
interface Cred { keyId: string; displayName?: string; startDateTime?: string; endDateTime?: string }
interface App { id: string; appId: string; displayName: string; signInAudience: string; passwordCredentials: Cred[]; keyCredentials: Cred[] }
const spOf = (api: Api, id: string) => get<Sp>(api, 'graph', `/v1.0/servicePrincipals/${id}?$select=id,appId,displayName,accountEnabled,servicePrincipalType,appOwnerOrganizationId,passwordCredentials,keyCredentials`);
const appOf = async (api: Api, appId?: string) => (appId ? (await list<App>(api, 'graph', `/v1.0/applications?$filter=${q(`appId eq '${appId}'`)}&$select=id,appId,displayName,signInAudience,passwordCredentials,keyCredentials`))[0] : undefined);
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
      feels: `${e.name} can’t read mail, files, users or whatever else it was allowed to.`, lands: 'When its current tokens run out, about an hour', leaves: 'Permissions inside tokens that are already out.',
    };
  },
  async check(api, e, cut) {
    const left = [...(await list<AppRole>(api, 'graph', `/v1.0/servicePrincipals/${e.ref}/appRoleAssignments`)), ...(await list<Grant>(api, 'graph', `/v1.0/servicePrincipals/${e.ref}/oauth2PermissionGrants`))].filter((x) => !spared(cut, x.id));
    return [{ t: 'No permission is left', ok: !left.length, d: left.length ? `${left.length} still there` : undefined }];
  },
};
interface Fic { id: string; name: string; issuer: string; subject: string; audiences: string[]; description?: string }
const until = (c: Cred) => (c.endDateTime ? `, valid until ${c.endDateTime.slice(0, 10)}` : '');
const appCreds: Action = {
  id: 'app-creds', seq: true, kinds: ['app'], phase: 5, t: 'Delete its secrets, certificates and trusts', auto: true, page: ['s2', 'creds'],
  async plan(api, e) {
    const sp = await spOf(api, e.ref), app = await appOf(api, sp.appId), fics = app ? await soft(list<Fic>(api, 'graph', `/v1.0/applications/${app.id}/federatedIdentityCredentials`), []) : [];
    const secrets = (base: string, l: Cred[], where: string): Change[] => l.map((c) => ({ id: c.keyId, who: e.ref, t: `Secret ${c.displayName || c.keyId.slice(0, 8)}${where}${until(c)}`, was: 'Works', now: 'Deleted', call: { plane: 'graph', m: 'POST', u: `${base}/removePassword`, b: { keyId: c.keyId } } }));
    const certs = (base: string, l: Cred[], where: string): Change[] => (l.length ? [{ id: 'certs' + where, who: e.ref, t: `${l.length} certificate${l.length > 1 ? 's' : ''}${where}`, was: l.map((c) => c.displayName || c.keyId.slice(0, 8)).join(', '), now: 'Deleted', call: { plane: 'graph', m: 'PATCH', u: base, b: { keyCredentials: [] } } }] : []);
    return {
      t: `Delete every way ${e.name} can sign in`,
      changes: [
        ...(app ? [...secrets(`/v1.0/applications/${app.id}`, app.passwordCredentials, ''), ...certs(`/v1.0/applications/${app.id}`, app.keyCredentials, '')] : []),
        ...secrets(`/v1.0/servicePrincipals/${sp.id}`, sp.passwordCredentials, ' on the enterprise app'), ...certs(`/v1.0/servicePrincipals/${sp.id}`, sp.keyCredentials, ' on the enterprise app'),
        ...fics.map((f): Change => ({ id: f.id, who: e.ref, t: `Trust ${f.name}: ${f.subject}`, was: f.issuer, now: 'Deleted', call: { plane: 'graph', m: 'DELETE', u: `/v1.0/applications/${app!.id}/federatedIdentityCredentials/${f.id}` }, undo: [{ plane: 'graph', m: 'POST', u: `/v1.0/applications/${app!.id}/federatedIdentityCredentials`, b: { name: f.name, issuer: f.issuer, subject: f.subject, audiences: f.audiences, ...(f.description ? { description: f.description } : {}) } }] })),
      ],
      feels: 'Every script, server and pipeline that signs in as this app. Each one needs a new credential.', lands: 'New sign-ins stop in minutes', leaves: 'Tokens that are already out. Disable the app too.',
      warn: ['Deleted secrets and certificates can’t be brought back. The list is saved in the case.', ...(app ? [] : ['This app is registered in another tenant, so its owner has to delete the credentials there.'])],
    };
  },
  async check(api, e, cut) {
    const sp = await spOf(api, e.ref), app = await appOf(api, sp.appId), fics = app ? await soft(list<Fic>(api, 'graph', `/v1.0/applications/${app.id}/federatedIdentityCredentials`), []) : [];
    const left = [...sp.passwordCredentials, ...(app?.passwordCredentials ?? [])].filter((x) => !spared(cut, x.keyId)).length + sp.keyCredentials.length + (app?.keyCredentials.length ?? 0) + fics.filter((x) => !spared(cut, x.id)).length;
    return [{ t: 'No secret, certificate or trust is left', ok: !left, d: left ? `${left} still there` : undefined }];
  },
};

// ---------- managed identities ----------
interface Host extends Row { id: string; name: string; type: string; identity: { type: string; userAssignedIdentities?: Record<string, unknown> } }
const PATCHABLE: Record<string, string> = { 'microsoft.compute/virtualmachines': V.vm, 'microsoft.compute/virtualmachinescalesets': V.vm, 'microsoft.web/sites': V.web };
const miId = (e: Entity) => e.facts.find(([k]) => k === 'Resource')?.[1];
const hostsOf = (api: Api, id: string, rid: string) =>
  api.rg<Host>(`resources
| where isnotnull(identity.userAssignedIdentities)
| where tostring(identity.userAssignedIdentities) contains '${id}' or tostring(identity.userAssignedIdentities) contains '${last(rid)}'
| project id, name, type, identity`).then((l) => l.filter((h) => Object.keys(h.identity.userAssignedIdentities ?? {}).some((x) => x.toLowerCase() === rid.toLowerCase())));
const miDetach: Action = {
  id: 'mi-detach', seq: true, kinds: ['mi'], phase: 4, t: 'Detach it from machines and apps', auto: true, page: ['s1', 'mint'],
  async plan(api, e) {
    const rid = miId(e), own = !rid || !/userAssignedIdentities/i.test(rid), changes: Change[] = [], warn: string[] = [];
    if (own) warn.push('This is the machine’s own identity. Switching it off deletes it for good, and Azure keeps honoring its tokens until they run out. Remove its roles instead.');
    else {
      const hosts = await hostsOf(api, e.ref, rid);
      for (const h of hosts) {
        const keys = Object.keys(h.identity.userAssignedIdentities ?? {}), mine = keys.find((x) => x.toLowerCase() === rid.toLowerCase()), v = PATCHABLE[h.type.toLowerCase()];
        if (!mine) continue;
        if (!v) { warn.push(`${h.name} (${h.type.split('/').pop()}) also uses it. Detach it there by hand.`); continue; }
        const sys = /SystemAssigned/i.test(h.identity.type), type = keys.length > 1 ? h.identity.type : sys ? 'SystemAssigned' : 'None', u = `${h.id}?api-version=${v}`;
        changes.push({ id: h.name, t: `${h.name} in ${h.id.split('/')[4]}`, was: 'Can ask for its tokens', now: 'Detached', call: { plane: 'arm', m: 'PATCH', u, b: { identity: { type, ...(type.includes('UserAssigned') ? { userAssignedIdentities: { [mine]: null } } : {}) } } }, undo: [{ plane: 'arm', m: 'PATCH', u, b: { identity: { type: h.identity.type, userAssignedIdentities: { [mine]: {} } } } }] });
      }
      changes.push({ id: 'revoke', always: true, t: 'Ask Azure to revoke tokens issued so far (preview)', was: 'Valid for about a day', now: 'Revoked, if the preview does what it says', call: { plane: 'arm', m: 'POST', u: `${rid}/revokeTokens?api-version=2023-07-31-preview` } });
    }
    return { t: `Stop new tokens for ${e.name}`, changes, warn, feels: 'The workloads on these machines and apps lose their Azure sign-in.', lands: 'Minutes, for new tokens', leaves: 'Tokens that are already out live for about 24 hours. Only removing roles stops those.' };
  },
  async check(api, e, cut) {
    const rid = miId(e), on = (h: Host | undefined) => Object.keys(h?.identity?.userAssignedIdentities ?? {}).some((x) => x.toLowerCase() === rid?.toLowerCase());
    const old = await Promise.all(doneIds(cut).filter((c) => c.id !== 'revoke').map(async (c) => ({ t: c.t, ok: !on(await get<Host>(api, 'arm', c.call.u)) })));
    const more = rid && /userAssignedIdentities/i.test(rid) ? (await hostsOf(api, e.ref, rid)).filter((h) => !cut.changes.some((c) => c.id === h.name)) : [];
    return [...old, { t: 'It isn’t attached anywhere else', ok: !more.length, d: more.length ? more.map((h) => h.name).join(', ') : undefined }];
  },
};

interface MiTrust { id: string; name: string; properties: { issuer: string; subject: string; audiences: string[] } }
const trusts = (api: Api, rid: string) => list<MiTrust>(api, 'arm', `${rid}/federatedIdentityCredentials?api-version=${V.mi}`);
const miTrusts: Action = {
  id: 'mi-trusts', seq: true, kinds: ['mi'], phase: 4, t: 'Delete its federated trusts', auto: true, page: ['s6', 'identity'],
  async plan(api, e) {
    const rid = miId(e), l = rid && /userAssignedIdentities/i.test(rid) ? await trusts(api, rid) : [];
    return {
      t: `Stop outsiders signing in as ${e.name}`,
      changes: l.map((f): Change => { const u = `${rid}/federatedIdentityCredentials/${q(f.name)}?api-version=${V.mi}`, { issuer, subject, audiences } = f.properties; return { id: f.name, who: e.ref, t: `Trust ${f.name}: ${subject}`, was: issuer, now: 'Deleted', call: { plane: 'arm', m: 'DELETE', u }, undo: [{ plane: 'arm', m: 'PUT', u, b: { properties: { issuer, subject, audiences } } }] }; }),
      feels: 'Kubernetes workloads and pipelines that sign in as this identity.', lands: 'Minutes', leaves: 'Tokens that are already out. Remove its roles in the same window.',
      warn: l.length ? ['A trust lets something outside Azure get tokens for this identity, without a machine and without a secret. Check whether you know each one.'] : undefined,
    };
  },
  async check(api, e, cut) {
    const rid = miId(e), left = rid && /userAssignedIdentities/i.test(rid) ? (await trusts(api, rid)).filter((f) => !spared(cut, f.name)) : [];
    return [{ t: 'No federated trust is left', ok: !left.length, d: left.length ? left.map((f) => f.name).join(', ') : undefined }];
  },
};

// ---------- vaults and storage ----------
const vaultClose: Action = {
  id: 'vault-close', kinds: ['vault'], phase: 3, t: 'Close the vault to the internet', auto: true, page: ['s1', 'network'],
  async plan(api, e) {
    const u = `${e.ref}?api-version=${V.kv}`, p = (await get<{ properties: { publicNetworkAccess?: string; networkAcls?: { bypass?: string; defaultAction?: string; ipRules?: { value: string }[]; virtualNetworkRules?: { id: string }[] }; enabledForTemplateDeployment?: boolean } }>(api, 'arm', u)).properties;
    const a = p.networkAcls, rules = { ipRules: a?.ipRules ?? [], virtualNetworkRules: a?.virtualNetworkRules ?? [] }, open = p.publicNetworkAccess?.toLowerCase() !== 'disabled' || a?.bypass !== 'None';
    return {
      t: `Close the vault ${e.name}`,
      changes: open ? [{ id: 'net', t: `Key vault ${e.name}`, was: p.publicNetworkAccess?.toLowerCase() === 'disabled' ? 'Closed, but trusted Microsoft services get in' : a?.defaultAction === 'Deny' ? `Open to ${rules.ipRules.length} addresses and ${rules.virtualNetworkRules.length} networks` : 'Open to the whole internet', now: 'Private endpoints only',
        call: { plane: 'arm', m: 'PATCH', u, b: { properties: { publicNetworkAccess: 'Disabled', networkAcls: { bypass: 'None', defaultAction: 'Deny', ...rules }, enabledForTemplateDeployment: false } } },
        undo: [{ plane: 'arm', m: 'PATCH', u, b: { properties: { publicNetworkAccess: p.publicNetworkAccess ?? 'Enabled', networkAcls: { bypass: a?.bypass ?? 'AzureServices', defaultAction: a?.defaultAction ?? 'Allow', ...rules }, enabledForTemplateDeployment: p.enabledForTemplateDeployment ?? false } } }] }] : [],
      feels: 'Every app that reads it without a private endpoint, and you.', lands: 'About a minute', leaves: 'Calls from inside your own network, such as a server the attacker still controls.',
    };
  },
  async check(api, e) {
    const p = (await get<{ properties: { publicNetworkAccess?: string } }>(api, 'arm', `${e.ref}?api-version=${V.kv}`)).properties;
    return [{ t: 'Public access is off', ok: p.publicNetworkAccess?.toLowerCase() === 'disabled' }];
  },
};
interface Storage { properties: { publicNetworkAccess?: string; allowBlobPublicAccess?: boolean; allowSharedKeyAccess?: boolean; networkAcls?: { bypass?: string; defaultAction: string; ipRules?: { value: string }[]; virtualNetworkRules?: { id: string }[] } } }
const storageClose: Action = {
  id: 'storage-close', kinds: ['storage'], phase: 3, t: 'Close the storage account to the internet', auto: true, page: ['s7', 'network'],
  async plan(api, e) {
    const u = `${e.ref}?api-version=${V.st}`, p = (await get<Storage>(api, 'arm', u)).properties, a = p.networkAcls, rules = { ipRules: a?.ipRules ?? [], virtualNetworkRules: a?.virtualNetworkRules ?? [] };
    return {
      t: `Close the storage account ${e.name}`,
      changes: p.publicNetworkAccess === 'Disabled' ? [] : [{ id: 'net', t: `Storage account ${e.name}`, was: a?.defaultAction === 'Deny' ? `Open to ${rules.ipRules.length} addresses and ${rules.virtualNetworkRules.length} networks` : 'Open to the whole internet', now: 'Private endpoints only',
        call: { plane: 'arm', m: 'PATCH', u, b: { properties: { publicNetworkAccess: 'Disabled', allowBlobPublicAccess: false, networkAcls: { bypass: 'None', defaultAction: 'Deny', ...rules } } } },
        undo: [{ plane: 'arm', m: 'PATCH', u, b: { properties: { publicNetworkAccess: p.publicNetworkAccess ?? 'Enabled', allowBlobPublicAccess: p.allowBlobPublicAccess ?? false, networkAcls: { bypass: a?.bypass ?? 'AzureServices', defaultAction: a?.defaultAction ?? 'Allow', ...rules } } } }] }],
      feels: 'Every app and person that uses it without a private endpoint.', lands: 'About a minute', leaves: 'Calls from inside your own network.',
    };
  },
  check: async (api, e) => [{ t: 'Public access is off', ok: (await get<Storage>(api, 'arm', `${e.ref}?api-version=${V.st}`)).properties.publicNetworkAccess === 'Disabled' }],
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
  check: async (api, e) => [{ t: 'Key-signed requests are refused', ok: (await get<Storage>(api, 'arm', `${e.ref}?api-version=${V.st}`)).properties.allowSharedKeyAccess === false }],
};

// ---------- machines and web apps ----------
interface Vm { location: string; properties: { networkProfile?: { networkInterfaces?: { id: string }[] } } }
const vmFence: Action = {
  id: 'vm-fence', seq: true, kinds: ['vm'], phase: 3, t: 'Cut the machine off the network', auto: true, page: ['s18', 'isolate'],
  async plan(api, e) {
    const vm = await get<Vm>(api, 'arm', `${e.ref}?api-version=${V.vm}`), rg = e.ref.split('/').slice(0, 5).join('/'), nsg = `${rg}/providers/Microsoft.Network/networkSecurityGroups/ir-isolate-${e.name}`.slice(0, 400);
    const deny = (direction: string) => ({ name: `ir-deny-${direction.toLowerCase()}`, properties: { priority: 200, direction, access: 'Deny', protocol: '*', sourceAddressPrefix: '*', sourcePortRange: '*', destinationAddressPrefix: '*', destinationPortRange: '*' } });
    const changes: Change[] = [{ id: 'nsg', always: true, t: 'New rule set that denies all traffic, in and out', was: 'Not there', now: 'Ready', call: { plane: 'arm', m: 'PUT', u: `${nsg}?api-version=${V.net}`, b: { location: vm.location, properties: { securityRules: [deny('Inbound'), deny('Outbound')] } } }, undo: [] }];
    for (const n of vm.properties.networkProfile?.networkInterfaces ?? []) {
      const u = `${n.id}?api-version=${V.net}`, nic = await get<{ location: string; tags?: unknown; properties: Record<string, unknown> & { networkSecurityGroup?: { id: string } } }>(api, 'arm', u);
      if (/\/ir-isolate-/i.test(nic.properties.networkSecurityGroup?.id ?? '')) continue; // already cut off
      const put = (id?: string) => ({ plane: 'arm' as const, m: 'PUT' as const, u, b: { location: nic.location, ...(nic.tags ? { tags: nic.tags } : {}), properties: { ...nic.properties, networkSecurityGroup: id ? { id } : undefined } } });
      changes.push({ id: last(n.id), t: `Network card ${last(n.id)}`, was: nic.properties.networkSecurityGroup ? `Rules from ${last(nic.properties.networkSecurityGroup.id)}` : 'No rules of its own', now: 'All traffic denied', call: put(nsg), undo: [put(nic.properties.networkSecurityGroup?.id)] });
    }
    return { t: `Cut ${e.name} off the network`, changes, feels: 'Everything the machine serves.', lands: 'Minutes', leaves: 'Connections that are already open, and the metadata service. The machine can still ask for tokens, so detach its identity or remove the identity’s roles.', warn: ['If Defender for Endpoint is on the machine, isolate it there instead. That keeps the sensor connected, and this doesn’t.'] };
  },
  check: async (api, _e, cut) => Promise.all(doneIds(cut).filter((c) => c.id !== 'nsg').map(async (c) => ({ t: c.t, ok: /\/ir-isolate-/.test((await get<{ properties: { networkSecurityGroup?: { id: string } } }>(api, 'arm', c.call.u)).properties.networkSecurityGroup?.id ?? '') }))),
};
interface RunCommand { id: string; name: string; location: string; properties: Record<string, unknown> & { source?: { script?: string }; provisioningState?: string } }
const vmScripts: Action = {
  id: 'vm-scripts', kinds: ['vm'], phase: 4, t: 'Delete run commands left on the machine', auto: true, page: ['s1', 'mint'],
  async plan(api, e) {
    const l = await list<RunCommand>(api, 'arm', `${e.ref}/runCommands?api-version=${V.vm}`);
    return { t: `Delete run commands on ${e.name}`, changes: l.map((r) => ({ id: r.name, t: `Run command ${r.name}`, was: (r.properties.source?.script ?? 'A stored script').replace(/\s+/g, ' ').slice(0, 140), now: 'Deleted', call: { plane: 'arm', m: 'DELETE', u: `${r.id}?api-version=${V.vm}` } })), feels: 'Nobody, unless your own tools use managed run commands.', lands: 'Minutes', leaves: 'Whatever the scripts already did.', warn: l.length ? ['The text of each script is saved in the case before it is deleted.'] : undefined };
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
    return { t: `Shut down ${e.name}`, changes: on ? [{ id: 'off', t: `Virtual machine ${e.name}`, was: 'Running', now: 'Stopped', call: { plane: 'arm', m: 'POST', u: `${e.ref}/deallocate?api-version=${V.vm}` }, undo: [{ plane: 'arm', m: 'POST', u: `${e.ref}/start?api-version=${V.vm}` }] }] : [], feels: 'Everything the machine serves.', lands: 'A few minutes', leaves: 'Its managed identity token, if someone took it.', warn: ['Memory is lost. If you may need it as evidence, capture it first.'] };
  },
  check: async (api, e) => [{ t: 'The machine is stopped', ok: !!(await get<{ statuses?: { code: string }[] }>(api, 'arm', `${e.ref}/instanceView?api-version=${V.vm}`)).statuses?.some((x) => /deallocated/i.test(x.code)) }],
};
const webStop: Action = {
  id: 'web-stop', seq: true, kinds: ['webapp'], phase: 6, t: 'Stop the app and its publishing passwords', auto: true, page: ['s4', 'access'],
  async plan(api, e) {
    const slots = await soft(list<{ id: string; name: string; properties: { state: string } }>(api, 'arm', `${e.ref}/slots?api-version=${V.web}`), []), me = await get<{ properties: { state: string } }>(api, 'arm', `${e.ref}?api-version=${V.web}`), changes: Change[] = [];
    for (const s of [{ id: e.ref, name: e.name, state: me.properties.state }, ...slots.map((x) => ({ id: x.id, name: x.name, state: x.properties.state }))]) {
      const post = (a: string) => ({ plane: 'arm' as const, m: 'POST' as const, u: `${s.id}/${a}?api-version=${V.web}` });
      if (s.state === 'Running') changes.push({ id: s.name + '-stop', t: s.name, was: 'Running', now: 'Stopped', call: post('stop'), undo: [post('start')] });
      for (const [p, t] of [['scm', 'Kudu and Git'], ['ftp', 'FTP']] as const) {
        const u = `${s.id}/basicPublishingCredentialsPolicies/${p}?api-version=${V.web}`, on = (await soft(get<{ properties: { allow: boolean } }>(api, 'arm', u), { properties: { allow: true } })).properties.allow, set = (allow: boolean) => ({ plane: 'arm' as const, m: 'PUT' as const, u, b: { properties: { allow } } });
        if (on) changes.push({ id: `${s.name}-${p}`, t: `${t} sign-in with a password on ${s.name}`, was: 'Allowed', now: 'Refused', call: set(false), undo: [set(true)] });
      }
      changes.push({ id: s.name + '-pw', always: true, t: `Publishing password of ${s.name}`, was: 'Known to the attacker', now: 'Replaced', call: post('newpassword') });
    }
    return { t: `Stop the app ${e.name}`, changes, feels: `Everyone who uses ${e.name}, and pipelines that deploy with a publishing profile.`, lands: 'About a minute', leaves: 'Secrets in its settings, and its managed identity token.', warn: ['The old publishing password can’t be brought back. Pipelines need the new one.'] };
  },
  async check(api, e) {
    return [{ t: 'The app is stopped', ok: (await get<{ properties: { state: string } }>(api, 'arm', `${e.ref}?api-version=${V.web}`)).properties.state === 'Stopped' }, { t: 'Password sign-in to Kudu is refused', ok: (await get<{ properties: { allow: boolean } }>(api, 'arm', `${e.ref}/basicPublishingCredentialsPolicies/scm?api-version=${V.web}`)).properties.allow === false }];
  },
};

export const ACTIONS: Action[] = [userStop, appStop, azure, vaults, directory, appGrants, vaultClose, storageClose, vmFence, miTrusts, miDetach, vmScripts, userGrants, appCreds, storageKeys, webStop, vmStop];
/** The same cut for several targets, in one line */
export const MANY: Record<string, (n: number) => string> = {
  'user-stop': (n) => `Lock out ${n} people`, 'app-stop': (n) => `Disable ${n} apps`, azure: (n) => `Remove the Azure roles of ${n} names`, vaults: (n) => `Take ${n} names off vault access lists`, directory: (n) => `Remove the administrator roles of ${n} names`,
  'app-grants': (n) => `Remove the API permissions of ${n} names`, 'vault-close': (n) => `Close ${n} vaults`, 'storage-close': (n) => `Close ${n} storage accounts`, 'vm-fence': (n) => `Cut ${n} machines off the network`, 'mi-detach': (n) => `Stop new tokens for ${n} identities`, 'mi-trusts': (n) => `Stop outsiders signing in as ${n} identities`,
  'vm-scripts': (n) => `Delete run commands on ${n} machines`, 'user-grants': (n) => `Withdraw the apps that ${n} people allowed`, 'app-creds': (n) => `Delete every way ${n} apps can sign in`, 'storage-keys': (n) => `Replace the keys of ${n} storage accounts`,
  'web-stop': (n) => `Stop ${n} web apps`, 'vm-stop': (n) => `Shut down ${n} machines`,
};
export const actionById = Object.fromEntries(ACTIONS.map((a) => [a.id, a])) as Record<string, Action>;

// ---------- whole-tenant switches ----------
export interface Switch { id: string; k: string; t: string; d: string; feels: string; page: [string, string?]; plan(api: Api, c: Case): Promise<Plan>; check(api: Api, c: Case, cut: Cut): Promise<Check[]> }
const CA = '/v1.0/identity/conditionalAccess/policies', XT = '/v1.0/policies/crossTenantAccessPolicy', AZ = '/v1.0/policies/authorizationPolicy';
const SYNC_ROLE = 'd29b2b05-8046-44ba-8758-1e26182fcf32';
const keepers = (api: Api, c: Case) => [...new Set([api.me.id, ...c.emergency.map((x) => x.id)])];
interface CaPolicy { id: string; displayName: string; state: string; conditions: { users: { excludeUsers?: string[] } } }
export const SWITCHES: Switch[] = [
  {
    id: 'k1', k: 'K1', t: 'Block every sign-in', d: 'Nobody can sign in except you and the emergency accounts.', feels: 'The whole organization', page: ['k1', 'block'],
    async plan(api, c) {
      const keep = keepers(api, c);
      return {
        t: 'Block every sign-in', feels: 'Everyone. Mail, Teams, Azure and every app that signs in with Entra ID.', lands: 'New sign-ins stop within minutes. Sign everyone out too, or open sessions go on.', leaves: 'Apps and managed identities, which don’t sign in as people.',
        warn: [`Kept out of the block: ${[api.me.upn, ...c.emergency.map((x) => x.name)].join(', ')}, and the directory sync account.`],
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
      const keep = new Set(keepers(api, c)), all = (await list<{ id: string }>(api, 'graph', '/v1.0/users?$filter=accountEnabled eq true&$select=id&$top=999', 10_000)).filter((u) => !keep.has(u.id)), changes: Change[] = [];
      for (let i = 0; i < all.length; i += 20) {
        const part = all.slice(i, i + 20);
        changes.push({ id: `b${i / 20}`, t: `People ${i + 1} to ${i + part.length}`, was: 'Signed in', now: 'Signed out', call: { plane: 'graph', m: 'POST', u: '/v1.0/$batch', b: { requests: part.map((u, n) => ({ id: String(n), method: 'POST', url: `/users/${u.id}/revokeSignInSessions`, headers: { 'Content-Type': 'application/json' }, body: {} })) } } });
      }
      return { t: `Sign out ${all.length.toLocaleString('en')} people`, changes, feels: 'Everyone has to sign in again.', lands: 'Minutes in Microsoft 365. Up to an hour or so elsewhere.', leaves: 'Anyone who still knows a password and passes MFA. Block sign-ins first.', warn: all.length >= 10_000 ? ['Your tenant has more people than this can do from a browser. Use the script on the K2 page.'] : undefined };
    },
    async check(_api, _c, cut) {
      const n = cut.changes.filter((x) => cut.results[x.id]?.s === 'done').length;
      return [{ t: 'Every group of people was signed out', ok: n === cut.changes.length, d: n === cut.changes.length ? undefined : `${cut.changes.length - n} groups failed` }];
    },
  },
  {
    id: 'k4', k: 'K4', t: 'Freeze new apps and approvals', d: 'People can’t approve apps, register apps or invite guests.', feels: 'People who add apps', page: ['k4', 'freeze'],
    async plan(api) {
      const p = await get<{ allowInvitesFrom: string; defaultUserRolePermissions: Record<string, unknown> & { allowedToCreateApps: boolean; permissionGrantPoliciesAssigned: string[] } }>(api, 'graph', AZ), d = p.defaultUserRolePermissions;
      const own = d.permissionGrantPoliciesAssigned.filter((x) => !/^ManagePermissionGrantsForSelf\./.test(x));
      return {
        t: 'Freeze new apps and approvals', feels: 'People can’t add apps until you lift it.', lands: 'Minutes', leaves: 'Administrators, and apps that are already approved.',
        changes: [{ id: 'freeze', t: 'What ordinary users may do', was: [d.permissionGrantPoliciesAssigned.length > own.length && 'approve apps', d.allowedToCreateApps && 'register apps', p.allowInvitesFrom !== 'none' && 'invite guests'].filter(Boolean).join(', ') || 'Nothing', now: 'None of these', call: { plane: 'graph', m: 'PATCH', u: AZ, b: { allowInvitesFrom: 'none', defaultUserRolePermissions: { allowedToCreateApps: false, permissionGrantPoliciesAssigned: own } } }, undo: [{ plane: 'graph', m: 'PATCH', u: AZ, b: { allowInvitesFrom: p.allowInvitesFrom, defaultUserRolePermissions: { allowedToCreateApps: d.allowedToCreateApps, permissionGrantPoliciesAssigned: d.permissionGrantPoliciesAssigned } } }] }],
      };
    },
    async check(api) {
      const p = await get<{ allowInvitesFrom: string; defaultUserRolePermissions: { allowedToCreateApps: boolean; permissionGrantPoliciesAssigned: string[] } }>(api, 'graph', AZ), d = p.defaultUserRolePermissions;
      return [{ t: 'People can’t approve or register apps', ok: !d.allowedToCreateApps && !d.permissionGrantPoliciesAssigned.some((x) => /ForSelf/.test(x)) }, { t: 'Nobody can invite guests', ok: p.allowInvitesFrom === 'none' }];
    },
  },
  {
    id: 'k5', k: 'K5', t: 'Cut every managed identity off', d: 'Takes away everything a stolen machine token opens: Azure roles, vault access, administrator roles and Microsoft Graph permissions.', feels: 'Everything that signs in with one', page: ['k5', 'strip'],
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
        t: `Cut ${hit} managed ${hit === 1 ? 'identity' : 'identities'} off`, changes, feels: 'Every machine, app and pipeline that reaches Azure with a managed identity.', lands: 'Up to 10 minutes. This also stops tokens that were already stolen.', leaves: 'Storage keys, SAS links and secrets already copied. Apps that sign in with a secret or a certificate.',
        warn: [
          'Backups, policy remediation, Kubernetes clusters and pipelines often sign in with a managed identity too. Mark the ones you must keep as fine on the Managed identities page first.',
          ...(fine.length ? [`Left alone, because you marked ${fine.length === 1 ? 'it' : 'them'} as fine: ${fine.map((e) => e.name).join(', ')}.`] : []),
          ...(await outOfReach(api, raw.roles)),
          ...(held ? [`${held === 1 ? 'One more role comes from a group and is' : `${held} more roles come from groups and are`} left out, because everyone in those groups would lose them. Cut those identities by name to decide about each group.`] : []),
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
        { t: 'No vault lets them in', ok: !still.length, d: still.length ? still.join('; ') : undefined },
        { t: 'No administrator role or Microsoft Graph permission is left', ok: !left, d: left ? `${left} still there` : undefined },
      ];
    },
  },
  {
    id: 'k9', k: 'K9', t: 'Shut out other tenants', d: 'Guests can’t come in, and your people can’t go out as guests.', feels: 'Partners and guests', page: ['k9', 'xtap'],
    async plan(api) {
      const KEYS = ['b2bCollaborationInbound', 'b2bCollaborationOutbound', 'b2bDirectConnectInbound', 'b2bDirectConnectOutbound'] as const, was = await get<Record<string, unknown>>(api, 'graph', `${XT}/default`), partners = await list<{ tenantId: string }>(api, 'graph', `${XT}/partners`);
      const block = { usersAndGroups: { accessType: 'blocked', targets: [{ target: 'AllUsers', targetType: 'user' }] }, applications: { accessType: 'blocked', targets: [{ target: 'AllApplications', targetType: 'application' }] } };
      return {
        t: 'Shut out other tenants', feels: 'Guests and partners, and your people in partner tenants.', lands: 'Minutes for new sign-ins', leaves: 'Guests who are already signed in, and service providers with delegated access.',
        warn: partners.length ? [`${partners.length} partner tenants have rules of their own, which this doesn’t change. Use the script on the K9 page for those.`] : undefined,
        changes: [{ id: 'default', t: 'Default rule for other tenants', was: 'Allowed', now: 'Blocked, in and out', call: { plane: 'graph', m: 'PATCH', u: `${XT}/default`, b: Object.fromEntries(KEYS.map((k) => [k, block])) }, undo: [{ plane: 'graph', m: 'PATCH', u: `${XT}/default`, b: Object.fromEntries(KEYS.filter((k) => was[k]).map((k) => [k, was[k]])) }] }],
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
      return { t: `Stop deletion in ${subs.length} subscription${subs.length === 1 ? '' : 's'}`, feels: 'Anyone or anything that deletes Azure resources, including clean-up jobs.', lands: 'Minutes', leaves: 'Data inside the resources. Blobs, secrets and rows can still be deleted.', warn: ['Remove roles before you pull this. A delete lock also stops the removal of roles.'], changes: subs.map((s) => { const u = `/subscriptions/${s.subscriptionId}/providers/Microsoft.Authorization/locks/ir-no-delete?api-version=2020-05-01`; return { id: s.subscriptionId, t: s.displayName, was: 'No lock from us', now: 'Nothing can be deleted', call: { plane: 'arm', m: 'PUT', u, b: { properties: { level: 'CanNotDelete', notes: 'Incident response. Ask the response team before you remove it.' } } }, undo: [{ plane: 'arm', m: 'DELETE', u }] }; }) };
    },
    check: async (api, _c, cut) => Promise.all(doneIds(cut).map(async (c) => ({ t: c.t, ok: !(await gone(api, 'arm', c.call.u)) }))),
  },
];
export const switchById = Object.fromEntries(SWITCHES.map((s) => [s.id, s])) as Record<string, Switch>;
export { explain };
