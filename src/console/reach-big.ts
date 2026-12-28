import type { DirObj, Raw, RoleDef, RoleRead, Sign } from './reach';

/**
 * A made-up tenant that is very large: 300 subscriptions, 27,000 names, 24,000 roles.
 * Only for practice and for the tests, to show that the page “Who can reach what” stays usable and quick on a tenant of that size.
 * Nothing here is read from anywhere, and nothing can be cut.
 */
const G = (i: number) => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`;
const OWNER = '8e3af657-a8ff-443c-a75c-2fe8c4bcb635', CONTRIB = 'b24988ac-6180-42a0-ab88-20f7382dd24c', READER = 'acdd72a7-3385-48ef-bd42-f606fba81ae7';
export function bigTenant(): { raw: Raw; hot: [string, Sign][] } {
  const pad = (i: number, n = 4) => String(i).padStart(n, '0');
  const subs = Array.from({ length: 300 }, (_, i) => ({ id: G(100000 + i), name: `Landing zone ${pad(i + 1, 3)}`, chain: i % 2 ? ['mg-a', 'root'] : ['mg-b', 'root'] }));
  const objects = new Map<string, DirObj>(), roles: RoleRead[] = [], vaults: Raw['vaults'] = [], storage: Raw['storage'] = [], dir: Raw['dir'] = [], groups: Raw['groups'] = new Map();
  const defs = new Map<string, RoleDef>([[OWNER, { name: 'Owner', custom: false, perms: [{ actions: ['*'], notActions: [] }] }], [CONTRIB, { name: 'Contributor', custom: false, perms: [{ actions: ['*'], notActions: ['Microsoft.Authorization/*/Write', 'Microsoft.Authorization/*/Delete'] }] }], [READER, { name: 'Reader', custom: false, perms: [{ actions: ['*/read'], notActions: [] }] }]]);
  for (let i = 0; i < 6000; i++) objects.set(G(200000 + i), { id: G(200000 + i), type: 'user', name: `Person ${pad(i)}`, upn: `p${i}@big.example` });
  // every machine has an identity of its own
  for (let i = 0; i < 3000; i++) { const rid = `/subscriptions/${subs[i % 300].id}/resourceGroups/rg-${i % 7}/providers/Microsoft.Compute/virtualMachines/vm-${pad(i)}`; objects.set(G(300000 + i), { id: G(300000 + i), type: 'sp', name: `vm-${pad(i)}`, appId: G(400000 + i), spType: 'ManagedIdentity', alt: ['isExplicit=False', rid] }); }
  for (let i = 0; i < 40; i++) { objects.set(G(500000 + i), { id: G(500000 + i), type: 'group', name: `team-${pad(i + 1, 2)}` }); groups.set(G(500000 + i), { members: Array.from({ length: 100 }, (_, k) => G(200000 + ((i * 100 + k) % 6000))), owners: [], n: 400, more: true }); }
  let k = 0;
  const ra = (who: string, role: string, scope: string) => roles.push({ id: `${scope}/providers/microsoft.authorization/roleassignments/${G(600000 + k++)}`, principalId: who, scope, role: `/x/${role}` });
  for (let i = 0; i < 6000; i++) { ra(G(200000 + i), READER, `/subscriptions/${subs[i % 300].id}`); if (i % 3 === 0) ra(G(200000 + i), CONTRIB, `/subscriptions/${subs[(i * 7) % 300].id}/resourceGroups/rg-${i % 7}`); }
  for (let i = 0; i < 3000; i++) ra(G(300000 + i), i % 50 ? READER : OWNER, `/subscriptions/${subs[(i + 1) % 300].id}`);
  for (let i = 0; i < 40; i++) { ra(G(500000 + i), CONTRIB, `/providers/Microsoft.Management/managementGroups/${i % 2 ? 'mg-a' : 'mg-b'}`); ra(G(500000 + i), OWNER, `/subscriptions/${subs[i].id}`); }
  for (let i = 0; i < 9000; i++) ra(G(200000 + (i % 6000)), READER, `/subscriptions/${subs[(i * 13) % 300].id}/resourceGroups/rg-${i % 7}/providers/Microsoft.Storage/storageAccounts/st${pad(i)}`);
  for (let i = 0; i < 3000; i++) { const sub = subs[i % 300].id; vaults.push({ id: `/subscriptions/${sub}/resourceGroups/rg-${i % 7}/providers/Microsoft.KeyVault/vaults/kv-${pad(i)}`, name: `kv-${pad(i)}`, rbac: i % 2 === 0 }); storage.push({ id: `/subscriptions/${sub}/resourceGroups/rg-${i % 7}/providers/Microsoft.Storage/storageAccounts/s${pad(i)}`, name: `s${pad(i)}`, keys: true }); }
  for (let i = 0; i < 30; i++) dir.push({ id: `d${i}`, principalId: G(200000 + i * 11), role: i % 3 ? 'Global Reader' : 'Global Administrator', scope: '/' });
  const raw: Raw = { tenant: { id: 't', name: 'Very large (made up)' }, subs, defs, roles, dir, api: [], objects, groups, apps: new Map(), hosts: [], miFics: new Map(), vaults, policies: [], storage, grants: [], rest: { people: 120_000, apps: 9000 }, notes: ['Every group here has 400 members. The first 100 of each were read, as on a real tenant of this size.'], at: new Date().toISOString() };
  // one administrator that somebody confirmed, and one machine identity under suspicion
  return { raw, hot: [[G(200000), { state: 'confirmed', hunts: [] }], [G(300050), { state: 'suspected', hunts: [] }]] };
}
