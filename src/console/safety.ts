import { NOTE, ruleEnds } from './isolate';
import type { Call, Change } from './types';

/**
 * The last check before anything is sent. It sits in front of the network, not in the interface,
 * so a mistake in a screen or a plan can't get around it.
 */
export class Blocked extends Error {
  override name = 'Blocked';
}
/**
 * What is checked has to be what is sent. The browser resolves "..", also written as %2e%2e or with a tab in it, turns "\" into "/" and drops what follows a "#".
 * So a name in an address may not be only dots and spaces, and may not hold a sign that divides an address, also not encoded.
 */
const straight = (c: Call): boolean => {
  if (c.h || typeof c.u !== 'string' || !c.u.startsWith('/') || /[\\#\u0000-\u001f\u007f]/.test(c.u)) return false; // a change carries no headers of its own, because one could alter what it does
  try { return c.u.split('?')[0].slice(1).split('/').map(decodeURIComponent).every((x) => !/^[.\s]*$/.test(x) && !/[\\/?#%\u0000-\u001f\u007f]/.test(x)); } catch { return false; }
};
/** Behind the question mark, a change carries the version of Azure's interface and nothing else. */
const plain = (c: Call) => { const i = c.u.indexOf('?'); return i < 0 || (c.plane === 'arm' && /^\?api-version=[\w-]+$/.test(c.u.slice(i))); };
/** Microsoft may not care how a key is spelled, so contents that say something twice, as "action" and as "Action", are refused: only one of them was checked. */
const once = (b: unknown): boolean => !b || typeof b !== 'object' || (new Set(Object.keys(b).map((k) => k.toLowerCase())).size === Object.keys(b).length && Object.values(b).every(once));
const READS: RegExp[] = [
  /^\/providers\/Microsoft\.ResourceGraph\/resources\?/i,
  /^\/v1\.0\/directoryObjects\/getByIds$/i,
  /^\/v1\.0\/directoryObjects\/[^/?]+\/getMemberGroups$/i,
  /^\/v1\.0\/security\/runHuntingQuery$/i,
];
const G = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', SUB = `/subscriptions/${G}`, RG = `${SUB}/resourceGroups/[^/]+/providers`;
const SIGN_OUT = new RegExp(`^/users/${G}/revokeSignInSessions$`, 'i');
const only = (...keys: string[]) => (b: unknown) => !!b && typeof b === 'object' && Object.keys(b).every((k) => keys.includes(k));
const emptied = (b: unknown) => only('keyCredentials')(b) && Array.isArray((b as { keyCredentials: unknown[] }).keyCredentials) && !(b as { keyCredentials: unknown[] }).keyCredentials.length;
const props = (...keys: string[]) => (b: unknown) => only('properties')(b) && only(...keys)((b as { properties: unknown }).properties);
/** A batch holds sign-outs, written the way K2 writes them, and nothing else. */
const signOuts = (b: unknown) => {
  const l = only('requests')(b) ? (b as { requests?: unknown }).requests : undefined;
  return Array.isArray(l) && l.length > 0 && l.every((r) => only('id', 'method', 'url', 'headers', 'body')(r) && r.method === 'POST' && typeof r.url === 'string' && SIGN_OUT.test(r.url) && (r.headers === undefined || (only('Content-Type')(r.headers) && r.headers['Content-Type'] === 'application/json')) && (r.body === undefined || only()(r.body)));
};
/** The one policy K1 makes, which has to leave somebody out, and switching a policy off again */
const caBody = (b: unknown) => {
  const p = b as { displayName?: string; state?: string; conditions?: { users?: { includeUsers?: string[]; excludeUsers?: string[] } }; grantControls?: { builtInControls?: string[] } };
  if (only('state')(b)) return p.state === 'disabled';
  return only('displayName', 'state', 'conditions', 'grantControls')(b) && /^IR-01 /.test(p.displayName ?? '') && p.conditions?.users?.includeUsers?.join() === 'All' && !!p.conditions.users.excludeUsers?.length && p.grantControls?.builtInControls?.join() === 'block';
};
/**
 * Every change this console knows how to make. Anything else is refused, wherever it comes from.
 * There is nothing in here that deletes a person, an app, a machine or stored data, that resets a person's password, or that asks for a secret.
 * Azure answers regenerateKey with the new storage keys. The console doesn't keep or show them.
 * This checks the kind of request. An undo gives rights back and opens networks again, so the gate can't tell a good grant from a bad one: it doesn't judge who gets a role or whom a trust names.
 */
const WRITES: [Call['plane'], string, string, ((b: unknown) => boolean)?][] = [
  ['graph', 'PATCH', `/users/${G}`, only('accountEnabled')], ['graph', 'POST', `/users/${G}/revokeSignInSessions`],
  ['graph', 'PATCH', `/servicePrincipals/${G}`, (b) => only('accountEnabled')(b) || emptied(b)], ['graph', 'PATCH', `/applications/${G}`, emptied], ['graph', 'POST', `/(?:servicePrincipals|applications)/${G}/removePassword`, only('keyId')],
  ['graph', 'DELETE|POST', `/servicePrincipals/${G}/appRoleAssignments(?:/[^/]+)?`], ['graph', 'DELETE|POST', `/applications/${G}/federatedIdentityCredentials(?:/[^/]+)?`, (b) => b === undefined || only('name', 'issuer', 'subject', 'audiences', 'description')(b)], ['graph', 'DELETE|POST', '/oauth2PermissionGrants(?:/[^/]+)?'],
  ['graph', 'DELETE|POST', '/roleManagement/directory/roleAssignments(?:/[^/]+)?'], ['graph', 'POST', '/roleManagement/directory/roleEligibilityScheduleRequests', (b) => ['adminRemove', 'adminAssign'].includes((b as { action?: string } | undefined)?.action ?? '')],
  ['graph', 'POST|PATCH', `/identity/conditionalAccess/policies(?:/${G})?`, caBody], ['graph', 'PATCH', '/policies/(?:authorizationPolicy|crossTenantAccessPolicy/default)'], ['graph', 'POST', '/\\$batch', signOuts],
  ['graph', 'POST', '/security/rules/detectionRules', (b) => ruleEnds(b) !== undefined],
  ['mde', 'POST', '/machines/[0-9a-f]{40}/isolate', (b) => only('Comment', 'IsolationType')(b) && (b as { Comment: unknown }).Comment === NOTE.on && (b as { IsolationType: unknown }).IsolationType === 'Full'], ['mde', 'POST', '/machines/[0-9a-f]{40}/unisolate', (b) => only('Comment')(b) && (b as { Comment: unknown }).Comment === NOTE.off],
  ['arm', 'PUT|DELETE', `(?:/.+)?/providers/Microsoft\\.Authorization/roleAssignments/${G}`], ['arm', 'PUT|DELETE', `${SUB}/providers/Microsoft\\.Authorization/locks/ir-[^/]+`],
  ['arm', 'PATCH', `${RG}/Microsoft\\.KeyVault/vaults/[^/]+`, props('publicNetworkAccess', 'networkAcls', 'enabledForTemplateDeployment')], ['arm', 'PUT', `${RG}/Microsoft\\.KeyVault/vaults/[^/]+/accessPolicies/(?:add|remove)`],
  ['arm', 'PATCH', `${RG}/Microsoft\\.Storage/storageAccounts/[^/]+`, props('publicNetworkAccess', 'allowBlobPublicAccess', 'allowSharedKeyAccess', 'networkAcls')], ['arm', 'POST', `${RG}/Microsoft\\.Storage/storageAccounts/[^/]+/(?:regenerateKey|revokeUserDelegationKeys)`],
  ['arm', 'PUT', `${RG}/Microsoft\\.Network/networkSecurityGroups/ir-isolate-[^/]+`], ['arm', 'PUT', `${RG}/Microsoft\\.Network/networkInterfaces/[^/]+`],
  ['arm', 'PATCH', `${RG}/Microsoft\\.(?:Compute/virtualMachines|Compute/virtualMachineScaleSets|Web/sites)/[^/]+`, only('identity')], ['arm', 'POST', `${RG}/Microsoft\\.ManagedIdentity/userAssignedIdentities/[^/]+/revokeTokens`], ['arm', 'DELETE|PUT', `${RG}/Microsoft\\.ManagedIdentity/userAssignedIdentities/[^/]+/federatedIdentityCredentials/[^/]+`, (b) => b === undefined || only('properties')(b)],
  ['arm', 'POST', `${RG}/Microsoft\\.Compute/virtualMachines/[^/]+/(?:deallocate|start)`], ['arm', 'DELETE', `${RG}/Microsoft\\.Compute/virtualMachines/[^/]+/runCommands/[^/]+`],
  ['arm', 'POST', `${RG}/Microsoft\\.Web/sites/[^/]+(?:/slots/[^/]+)?/(?:stop|start|newpassword)`], ['arm', 'PUT', `${RG}/Microsoft\\.Web/sites/[^/]+(?:/slots/[^/]+)?/basicPublishingCredentialsPolicies/(?:scm|ftp)`],
];
const RULES = WRITES.map(([plane, m, u, body]) => ({ plane, m: new Set(m.split('|')), u: new RegExp(`^${plane === 'graph' ? '/v1\\.0' : plane === 'mde' ? '/api' : ''}${u}$`, 'i'), body }));
export const isKnown = (c: Call) => { if (!straight(c) || !plain(c) || !once(c.b)) return false; const path = c.u.split('?')[0]; return RULES.some((r) => r.plane === c.plane && r.m.has(c.m) && r.u.test(path) && (!r.body || r.body(c.b))); };
/** The address is put right behind Microsoft's host name, so without a "/" in front it could name another host. */
export const isRead = (c: Call) => (c.m === 'GET' && c.u.startsWith('/') && (!c.h || only('ConsistencyLevel')(c.h))) || (c.m === 'POST' && straight(c) && READS.some((r) => r.test(c.u)));

const state = { armed: false, until: 0, protect: new Map<string, { name: string; app?: boolean }>() };
const MINUTES = 30;
export const arm = () => ((state.armed = true), (state.until = Date.now() + MINUTES * 60_000));
export const disarm = () => void (state.armed = false);
export const isArmed = () => state.armed && Date.now() < state.until;
export const armedFor = () => (isArmed() ? state.until - Date.now() : 0);
/** Accounts that must never be cut: the person at the keyboard, this app, and the emergency accounts. `app` marks the one that isn't a person. */
export const protect = (list: { id: string; name: string; app?: boolean }[]) => void (state.protect = new Map(list.filter((x) => x.id).map(({ id, name, app }) => [id.toLowerCase(), { name, app }])));
export const isProtected = (id?: string) => (id ? state.protect.get(id.toLowerCase())?.name : undefined);

/** With a body, these give something to somebody, or put the rule for other tenants back as it was. An undo needs them, also for a protected account, so their bodies aren't searched. Neither is a network card, which is written back whole, with tags that can name its owner. */
const GIVES = /\/(?:roleAssignments(?:\/[^/]+)?|appRoleAssignments|oauth2PermissionGrants|accessPolicies\/add|federatedIdentityCredentials(?:\/[^/]+)?|crossTenantAccessPolicy\/default|networkInterfaces\/[^/]+)$/i;
const RULE = /\/conditionalAccess\/policies(?:\/[^/]+)?$/i;
/** The part of a body in which a protected account has no business. A sign-in rule names the accounts it leaves out, and that is fine. */
const body = (c: Call, path: string): string => {
  if (c.b === undefined || GIVES.test(path) || (/\/roleEligibilityScheduleRequests$/i.test(path) && (c.b as { action?: string }).action === 'adminAssign')) return '';
  return JSON.stringify(c.b, (k, v) => (k === 'excludeUsers' && RULE.test(path) ? undefined : v)).toLowerCase();
};
/** A sign-in rule blocks everyone it doesn't leave out, so it has to leave out every protected person */
const shutOut = (c: Call, path: string): string | undefined => {
  const users = RULE.test(path) ? (c.b as { conditions?: { users?: { excludeUsers?: string[] } } } | undefined)?.conditions?.users : undefined, out = users?.excludeUsers?.map((x) => x.toLowerCase()) ?? [];
  return users && [...state.protect].find(([id, x]) => !x.app && !out.includes(id))?.[1].name;
};
export function guard(c: Call, who?: string) {
  if (isRead(c)) return;
  if (!isArmed()) throw new Blocked('Changes are locked. Unlock them first.');
  if (!isKnown(c)) throw new Blocked('This isn’t a change that the console makes, so it was not sent.');
  const path = c.u.split('?')[0], parts = new Set(path.toLowerCase().split('/')), text = body(c, path);
  // giving something back to a protected account, or switching it on again, names it in the address
  const back = (c.m === 'POST' && GIVES.test(path)) || (c.m === 'PATCH' && (c.b as { accountEnabled?: unknown } | undefined)?.accountEnabled === true);
  const name = isProtected(who) ?? [...state.protect].find(([id]) => (!back && parts.has(id)) || text.includes(id))?.[1].name;
  if (name) throw new Blocked(`${name} is protected, so this was not sent.`);
  const ends = ruleEnds(c.b);
  if (ends !== undefined && ends - Date.now() < 3600_000) throw new Blocked('This plan is too old, and the rule in it would find nothing. Nothing was sent. “Read it again” or “Try again” plans it anew.');
  const left = shutOut(c, path);
  if (left) throw new Blocked(`${left} isn’t left out of this block, so it was not sent. “Try again” plans it anew.`);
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
