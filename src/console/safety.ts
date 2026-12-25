import type { Call, Change } from './types';

/**
 * The last check before anything is sent. It sits in front of the network, not in the interface,
 * so a mistake in a screen or a plan can't get around it.
 */
export class Blocked extends Error {
  override name = 'Blocked';
}
const READS: RegExp[] = [
  /^\/providers\/Microsoft\.ResourceGraph\/resources\?/i,
  /^\/v1\.0\/directoryObjects\/getByIds$/i,
  /^\/v1\.0\/directoryObjects\/[^/]+\/getMemberGroups$/i,
  /^\/v1\.0\/security\/runHuntingQuery$/i,
];
const G = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', SUB = `/subscriptions/${G}`, RG = `${SUB}/resourceGroups/[^/]+/providers`;
const only = (...keys: string[]) => (b: unknown) => !!b && typeof b === 'object' && Object.keys(b).every((k) => keys.includes(k));
const emptied = (b: unknown) => only('keyCredentials')(b) && Array.isArray((b as { keyCredentials: unknown[] }).keyCredentials) && !(b as { keyCredentials: unknown[] }).keyCredentials.length;
/** Every change this console knows how to make. Anything else is refused, wherever it comes from. There is nothing in here that deletes a resource, a person or an app, or that reads a secret. */
const WRITES: [Call['plane'], string, string, ((b: unknown) => boolean)?][] = [
  ['graph', 'PATCH', `/users/${G}`, only('accountEnabled')], ['graph', 'POST', `/users/${G}/revokeSignInSessions`],
  ['graph', 'PATCH', `/servicePrincipals/${G}`, (b) => only('accountEnabled')(b) || emptied(b)], ['graph', 'PATCH', `/applications/${G}`, emptied], ['graph', 'POST', `/(?:servicePrincipals|applications)/${G}/removePassword`, only('keyId')],
  ['graph', 'DELETE|POST', `/servicePrincipals/${G}/appRoleAssignments(?:/[^/]+)?`], ['graph', 'DELETE|POST', `/applications/${G}/federatedIdentityCredentials(?:/[^/]+)?`], ['graph', 'DELETE|POST', '/oauth2PermissionGrants(?:/[^/]+)?'],
  ['graph', 'DELETE|POST', '/roleManagement/directory/roleAssignments(?:/[^/]+)?'], ['graph', 'POST', '/roleManagement/directory/roleEligibilityScheduleRequests'],
  ['graph', 'POST|PATCH', `/identity/conditionalAccess/policies(?:/${G})?`], ['graph', 'PATCH', '/policies/(?:authorizationPolicy|crossTenantAccessPolicy/default)'], ['graph', 'POST', '/\\$batch'],
  ['arm', 'PUT|DELETE', `(?:/.+)?/providers/Microsoft\\.Authorization/roleAssignments/${G}`], ['arm', 'PUT|DELETE', `${SUB}/providers/Microsoft\\.Authorization/locks/ir-[^/]+`],
  ['arm', 'PATCH', `${RG}/Microsoft\\.KeyVault/vaults/[^/]+`, only('properties')], ['arm', 'PUT', `${RG}/Microsoft\\.KeyVault/vaults/[^/]+/accessPolicies/(?:add|remove)`],
  ['arm', 'PATCH', `${RG}/Microsoft\\.Storage/storageAccounts/[^/]+`, only('properties')], ['arm', 'POST', `${RG}/Microsoft\\.Storage/storageAccounts/[^/]+/(?:regenerateKey|revokeUserDelegationKeys)`],
  ['arm', 'PUT', `${RG}/Microsoft\\.Network/networkSecurityGroups/ir-isolate-[^/]+`], ['arm', 'PUT', `${RG}/Microsoft\\.Network/networkInterfaces/[^/]+`],
  ['arm', 'PATCH', `${RG}/Microsoft\\.(?:Compute/virtualMachines|Compute/virtualMachineScaleSets|Web/sites)/[^/]+`, only('identity')], ['arm', 'POST', `${RG}/Microsoft\\.ManagedIdentity/userAssignedIdentities/[^/]+/revokeTokens`], ['arm', 'DELETE|PUT', `${RG}/Microsoft\\.ManagedIdentity/userAssignedIdentities/[^/]+/federatedIdentityCredentials/[^/]+`, (b) => b === undefined || only('properties')(b)],
  ['arm', 'POST', `${RG}/Microsoft\\.Compute/virtualMachines/[^/]+/(?:deallocate|start)`], ['arm', 'DELETE', `${RG}/Microsoft\\.Compute/virtualMachines/[^/]+/runCommands/[^/]+`],
  ['arm', 'POST', `${RG}/Microsoft\\.Web/sites/[^/]+(?:/slots/[^/]+)?/(?:stop|start|newpassword)`], ['arm', 'PUT', `${RG}/Microsoft\\.Web/sites/[^/]+(?:/slots/[^/]+)?/basicPublishingCredentialsPolicies/(?:scm|ftp)`],
];
const RULES = WRITES.map(([plane, m, u, body]) => ({ plane, m: new Set(m.split('|')), u: new RegExp(`^${plane === 'graph' ? '/v1\\.0' : ''}${u}$`, 'i'), body }));
export const isKnown = (c: Call) => { const path = c.u.split('?')[0]; return !/\/\.\.?(\/|$)|%2f|\\/i.test(path) && RULES.some((r) => r.plane === c.plane && r.m.has(c.m) && r.u.test(path) && (!r.body || r.body(c.b))); };
export const isRead = (c: Call) => c.m === 'GET' || (c.m === 'POST' && READS.some((r) => r.test(c.u)));

const state = { armed: false, until: 0, protect: new Map<string, string>() };
const MINUTES = 30;
export const arm = () => ((state.armed = true), (state.until = Date.now() + MINUTES * 60_000));
export const disarm = () => void (state.armed = false);
export const isArmed = () => state.armed && Date.now() < state.until;
export const armedFor = () => (isArmed() ? state.until - Date.now() : 0);
/** Accounts that must never be cut: the person at the keyboard, this app, and the emergency accounts. */
export const protect = (list: { id: string; name: string }[]) => void (state.protect = new Map(list.filter((x) => x.id).map((x) => [x.id.toLowerCase(), x.name])));
export const isProtected = (id?: string) => (id ? state.protect.get(id.toLowerCase()) : undefined);

export function guard(c: Call, who?: string) {
  if (isRead(c)) return;
  if (!isArmed()) throw new Blocked('Changes are locked. Unlock them first.');
  const batch = c.u === '/v1.0/$batch' ? ((c.b as { requests?: { url: string; method: string }[] })?.requests ?? []) : [], inner = batch.map((r) => r.url);
  if (!isKnown(c) || !batch.every((r) => r.method === 'POST' && /^\/users\/[0-9a-f-]{36}\/revokeSignInSessions$/i.test(r.url))) throw new Blocked('This isn’t a change that the console makes, so it was not sent.');
  const parts = new Set([c.u, ...inner].flatMap((u) => u.toLowerCase().split('?')[0].split('/')));
  const name = isProtected(who) ?? [...state.protect].find(([id]) => parts.has(id))?.[1];
  if (name) throw new Blocked(`${name} is protected, so this was not sent.`);
}
/** Takes protected identities out of a plan and says so. */
export function withoutProtected(changes: Change[]): { changes: Change[]; kept: string[] } {
  const kept = new Set<string>();
  const out = changes.filter((c) => {
    const n = isProtected(c.who);
    if (n) kept.add(n);
    return !n;
  });
  return { changes: out, kept: [...kept] };
}
