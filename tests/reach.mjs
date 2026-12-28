// “Who can reach what”, without a browser: reading the rights, what each name opens, who can get to it, routes and the fewest cuts. On the practice tenant, then on made-up cases, one per trap.
import { createServer } from 'vite';
const v = await createServer({ configFile: false, root: import.meta.dirname + '/..', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, define: { __OFFLINE__: 'true', __CONSOLE__: 'true', __AI_HOSTS__: '[]' }, resolve: { alias: { '#pages': import.meta.dirname + '/../src/pages.offline.ts' } } });
const [{ DemoApi, DEMO_ME }, C, S, R, RR, P, BIG] = await Promise.all(['demo', 'case', 'safety', 'reach', 'reach-read', 'api', 'reach-big'].map((x) => v.ssrLoadModule(`/src/console/${x}.ts`)));
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const G = (i) => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`, SUB = G(1), DEV = G(2), DANA = G(232), APP = '33333333-aaaa-4aaa-8aaa-000000000003', MI = '44444444-aaaa-4aaa-8aaa-000000000004', KIM = G(235), LEE = G(233);
const protect = () => S.protect([{ id: DEMO_ME.id, name: 'Your own account (you@contoso.com)' }, { id: G(1001), name: 'The emergency account emergency1' }, { id: G(1002), name: 'The emergency account emergency2' }]);
const ent = (kind, ref, name, verdict = 'confirmed') => ({ id: `${kind}:${ref.toLowerCase()}`, kind, ref, name, facts: [], verdict, why: [], added: '' });
/** Reads a tenant and hands back the picture. Every call it sends is checked to be a read. */
async function read(api, entities = []) {
  C.setCase({ ...C.newCase(DEMO_ME, true), entities }); protect(); RR.dropReach();
  const send = api.send.bind(api), sent = [];
  api.send = (c, who) => { sent.push(c); if (!S.isRead(c)) throw new Error(`not a read: ${c.m} ${c.u}`); return send(c, who); };
  await RR.readReach(api);
  api.send = send;
  const s = RR.getReach();
  return { g: s.graph, s, sent };
}
const by = (g, name, kind) => [...g.nodes.values()].find((x) => x.name === name && (!kind || x.kind === kind));
const names = (g, ids) => [...ids].map((i) => g.nodes.get(i)?.name ?? i);
const way = (g, from, to) => { const a = by(g, from), b = by(g, to) ?? g.nodes.get(to); return R.wayTo(R.opens(g, a.id), a.id, b.id); };

console.log('\nwhat a role allows');
{
  const j = (name, perms, custom = false) => R.judge({ name, custom, perms });
  const owner = j('Owner', [{ actions: ['*'], notActions: [] }]), contributor = j('Contributor', [{ actions: ['*'], notActions: ['Microsoft.Authorization/*/Delete', 'Microsoft.Authorization/*/Write', 'Microsoft.Authorization/elevateAccess/Action'] }]), reader = j('Reader', [{ actions: ['*/read'], notActions: [] }]);
  ok(owner.all && owner.grant && contributor.all && !contributor.grant, 'Owner changes everything and gives out roles, Contributor changes everything and doesn’t', [owner, contributor]);
  ok(R.onlyLooks(reader) && reader.read && !reader.pull && !reader.write, 'Reader only looks', reader);
  ok(j('Reader', [{ Actions: ['*'], NotActions: [] }], true).all && !j('x', [{ Actions: ['Microsoft.Compute/*'], NotActions: ['microsoft.compute/virtualmachines/runcommand/action', 'Microsoft.Compute/virtualMachines/runCommands/write', 'Microsoft.Compute/virtualMachines/extensions/write', 'Microsoft.Compute/virtualMachineScaleSets/*'] }], true).vm, 'the lists are read whatever their capitals, and what a role leaves out counts');
  const trap = j('Support Reader', [{ actions: ['*/read', 'Microsoft.Compute/virtualMachines/runCommand/action'], notActions: [] }], true);
  ok(trap.vm && !R.onlyLooks(trap), 'a role made here that is called a reader and runs commands is not a reader', trap);
  const odd = j('Widget Tuner', [{ actions: ['Contoso.Widgets/tune/action'], notActions: [] }], true);
  ok(odd.write && !R.onlyLooks(odd) && !odd.all && !odd.vm, 'a role made here that nobody can judge counts as some rights, never as harmless', odd);
  ok(j('Key Vault Secrets User', [{ actions: [], dataActions: ['Microsoft.KeyVault/vaults/secrets/getSecret/action'] }]).secrets && j('Storage Blob Data Reader', [{ actions: [], dataActions: ['Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read'] }]).blobs, 'rights on the data itself are read too');
  ok(j('Virtual Machine Contributor', []).other && j('Owner', []).grant && j('Key Vault Administrator', []).secrets && R.onlyLooks(j('Reader', [])) && !R.onlyLooks(j('A role that couldn’t be read', [], true)), 'a role whose list couldn’t be read is judged by its name, and one without a known name is some rights');
  ok(j('Network Contributor', [{ actions: ['Microsoft.Network/*', 'Microsoft.Authorization/*/read'], notActions: [] }]).other, 'one of Microsoft’s roles that changes something this page has no rule for still counts as changing Azure');
}

console.log('\nthe practice tenant');
const api = new DemoApi(0), snap = () => JSON.stringify({ ...api.w, locks: [...api.w.locks] }), before = snap();
const { g, s, sent } = await read(api, [ent('user', DANA, 'dana.reyes@contoso.com'), ent('app', APP, 'contoso-deploy')]);
ok(g && !s.error && !s.part && !s.busy, 'the tenant is read to the end', s.error);
ok(snap() === before && sent.length > 20 && sent.every((c) => c.m === 'GET' || /getByIds$|getMemberGroups$/.test(c.u)), 'reading changed nothing, and sent nothing but reads', sent.length);
ok(g.notes.length === 1 && /for the names on the board only/.test(g.notes[0]), 'the only note is the one about what was left out on purpose', g.notes);
ok(g.rest.people === api.w.users.length && g.nodes.size < 70, 'it reads rights, not people: the picture holds who has a right, and says how many people there are', [g.rest, g.nodes.size]);
const lvl = (name, kind) => by(g, name, kind)?.level;
ok(['Dana Reyes', 'Kim Lund', 'x9k2/tools', 'contoso/app'].every((x) => lvl(x) === 'tenant') && lvl('contoso-deploy', 'app') === 'tenant', 'whoever can sign in as an app that takes over the tenant can take it over too', ['Dana Reyes', 'Kim Lund', 'x9k2/tools', 'contoso/app'].map((x) => lvl(x)));
ok(lvl('svc-monitor') === 'azure' && lvl('id-app') === 'azure' && lvl('backup-agent') === 'secrets' && lvl('id-legacy') === 'read' && lvl('Pat Moreau') === 'data' && by(g, 'Pat Moreau').guest, 'levels: changes Azure, reads secrets, only looks, reaches data, and a guest is marked', ['svc-monitor', 'id-app', 'backup-agent', 'id-legacy', 'Pat Moreau'].map((x) => lvl(x)));
ok(by(g, 'Kim Lund').rank > by(g, 'Dana Reyes').rank && by(g, 'contoso-deploy', 'app').rank > by(g, 'Dana Reyes').rank, 'a name that holds the right itself stands above one that needs a step in between');
ok(by(g, 'You').kept && !R.cuttable(by(g, 'You')) && R.cuttable(by(g, 'Dana Reyes')) && !R.cuttable(by(g, 'x9k2/tools')), 'your own account is never offered for a cut, and neither is something the console can’t cut');
const danaWay = way(g, 'Dana Reyes', 'tenant');
ok(danaWay.length === 2 && /Owns it/.test(danaWay[0].d) && danaWay[1].p === 'all' && /add a password to any app/.test(danaWay[1].d), 'the way from Dana to the tenant is told step by step', danaWay.map((e) => e.d));
const idApp = by(g, 'id-app'), opened = R.opens(g, idApp.id), open = (name) => opened.get(by(g, name).id);
ok(open('kv-app-prod')?.p === 'secrets' && !open('kv-app-prod').e.derived && open('kv-hr-prod')?.p === 'secrets' && open('kv-pay-prod')?.p === 'secrets' && open('stappprod')?.p === 'data', 'id-app opens the vaults and the storage account', ['kv-app-prod', 'kv-hr-prod', 'kv-pay-prod', 'stappprod'].map((x) => open(x)?.e.d));
ok(open('Contoso Production')?.e.part === 'resource group rg-app' && /Can change everything in resource group rg-app/.test(open('Contoso Production').e.d), 'and it can change one part of the subscription, which is said', open('Contoso Production')?.e.d);
const hr = R.into(g, by(g, 'kv-hr-prod').id), depth = (name) => hr.get(by(g, name).id)?.depth;
ok(depth('id-app') === 1 && depth('backup-agent') === 1 && depth('contoso-deploy') === 1 && depth('vm-web01') === 2 && depth('x9k2/tools') === 2 && depth('Dana Reyes') === 2 && depth('Lee Wong') === 4, 'who can get to the HR vault: by name, through a machine, through a repository and through a group', names(g, hr.keys()));
ok(hr.get(by(g, 'contoso-deploy', 'app').id).e.derived && /put itself on its access list/.test(hr.get(by(g, 'contoso-deploy', 'app').id).e.d), 'whoever can change a vault that keeps its own list can put itself on it');
ok(way(g, 'contoso-deploy', 'kv-app-prod').length > 1 && /give itself a role/.test(way(g, 'svc-monitor', 'kv-app-prod')[0].d), 'a vault without a list of its own opens to an Owner, and to a Contributor only through something else', way(g, 'contoso-deploy', 'kv-app-prod').map((e) => e.d));
const desk = by(g, 'helpdesk-tier2'), deskEdge = g.out.get(desk.id)[0];
ok(deskEdge.p === 'change' && /a role made here/.test(deskEdge.x) && /run commands on machines in resource group rg-app/.test(deskEdge.d) && lvl('Lee Wong') === 'azure', 'the role that is called a reader is shown for what it does', deskEdge);
ok(/^helpdesk-tier2 > vm-(web01|web02|batch01) > (id-app|backup-agent) > kv-pay-prod$/.test(way(g, 'Lee Wong', 'kv-pay-prod').map((e) => g.nodes.get(e.t).name).join(' > ')) && way(g, 'Lee Wong', 'kv-pay-prod')[1].derived, 'so a helpdesk person reaches the payroll secrets in four steps: the group, a machine, the identity it runs as, the vault', way(g, 'Lee Wong', 'kv-pay-prod').map((e) => g.nodes.get(e.t).name));
ok((g.out.get(LEE) ?? []).some((e) => /Owns the group/.test(e.d)), 'the owner of a group that holds rights is named');
const omar = R.opens(g, by(g, 'Omar Haddad').id);
ok(['Contoso Production', 'Contoso Development'].every((x) => omar.get(by(g, x).id)?.e.via === 'the management group mg-contoso'), 'a role on a management group reaches every subscription below it', [...omar.values()].filter((h) => g.nodes.get(h.id).kind === 'sub').map((h) => h.e.x));
ok(g.out.get(by(g, 'Amy Lin').id)[0].soft === 'eligible' && R.opens(g, DANA).get('m365:files')?.e.soft === 'eligible', 'roles that can be switched on are in the picture, and marked');
ok(by(g, 'backup-agent').of === 'vm-batch01, virtual machine' && (g.out.get(by(g, 'vm-batch01').id) ?? []).some((e) => e.t === by(g, 'backup-agent').id) && by(g, 'enforce-tags').of && !g.nodes.has(by(g, 'enforce-tags').rid), 'an identity of one machine is tied to that machine, and one of a policy to nothing that runs code');
ok(by(g, 'contoso-deploy', 'app').creds.n === 3 && by(g, 'contoso-deploy', 'app').creds.fresh === 2, 'passwords on an app are counted, new ones apart', by(g, 'contoso-deploy', 'app').creds);
const fab = by(g, 'Fabrikam Reports');
ok(fab?.foreign && g.out.get(fab.id)[0].t === `m365:of:${DANA}` && /mail of Dana Reyes, who allowed it/.test(g.out.get(fab.id)[0].d), 'an app from another tenant that a person on the board allowed to read their mail is shown', fab);

console.log('\nsigns, routes and the fewest cuts');
const signs = R.signsOf(g, C.getCase());
ok(R.hot(signs.get(DANA)) && R.hot(signs.get(APP.toLowerCase())) && !R.hot(signs.get(KIM)) && signs.size === 2, 'what is confirmed on the board is marked in the picture', [...signs]);
const toTenant = R.routesTo(g, 'tenant', signs), kinds = (k) => toTenant.routes.filter((r) => r.kind === k), text = (r) => r.steps.map((x) => g.nodes.get(x.id)?.name ?? x.id).join(' > ');
ok(kinds('attacker').length === 3 && kinds('attacker').every((r) => r.steps.some((x) => x.id === APP.toLowerCase())) && ['Dana Reyes', 'x9k2/tools', 'contoso/app'].every((x) => kinds('attacker').some((r) => text(r).startsWith(x))), 'the attacker has three routes to the tenant, all through contoso-deploy', toTenant.routes.map((r) => `${r.kind}: ${text(r)}`));
ok(kinds('expected').length === 1 && text(kinds('expected')[0]) === 'Kim Lund > Contoso (practice)' && !kinds('open').length, 'the administrator who holds the role is expected, not a route');
const cut = R.fewestCuts(g, 'tenant', signs);
ok(cut.cuts.join() === APP.toLowerCase() && cut.left === 0 && !R.routesTo(g, 'tenant', signs, new Set(cut.cuts)).routes.some((r) => r.kind === 'attacker'), 'one cut closes all three', names(g, cut.cuts));
ok(R.levelOf(R.opens(g, DANA, new Set(cut.cuts)))[0] === 'data' && !R.opens(g, DANA, new Set(cut.cuts)).has('tenant'), 'and after it, Dana no longer reaches the tenant');
{
  const c = C.getCase(); C.setCase({ ...c, findings: [{ hunt: 'kv-bulk', src: 's', state: 'hit', n: 3, names: [{ kind: 'mi', ref: MI, name: 'id-app' }], table: { cols: ['x'], rows: [{ x: `caller ${G(67)} did it` }] } }, { hunt: 'kv-reads', src: 's', state: 'hit', n: 1, verdict: 'harmless', names: [{ kind: 'user', ref: KIM, name: 'admin.kim@contoso.com' }] }, { hunt: 'ioc-sweep', src: 's', state: 'none', n: 0, names: [{ kind: 'user', ref: LEE, name: 'lee' }] }] });
  const s2 = R.signsOf(g, C.getCase());
  ok(R.hot(s2.get(MI)) && s2.get(MI).hunts.join() === 'kv-bulk' && R.hot(s2.get(G(66))) && !s2.has(KIM) && !s2.has(LEE), 'a name the hunts saw counts too, also when it only stands in a row by its app ID. A result marked harmless doesn’t', [...s2]);
  const pay = R.routesTo(g, by(g, 'kv-pay-prod').id, s2), mine = pay.routes.filter((r) => r.kind === 'attacker');
  const has = (kind, re) => pay.routes.some((r) => r.kind === kind && re.test(text(r)));
  ok(mine.length === 8 && has('attacker', /^svc-monitor > kv-pay-prod$/) && has('attacker', /^x9k2\/tools > id-app > kv-pay-prod$/) && has('attacker', /^app-portal > id-app > kv-pay-prod$/) && has('attacker', /^Dana Reyes > contoso-deploy > kv-pay-prod$/), 'routes to the payroll vault: eight have a name on them that the attacker holds', mine.map(text));
  const crowd = mine.find((r) => r.steps[0].n === 3);
  ok(crowd && crowd.steps[0].kind === 'user' && crowd.steps[0].names.join() === 'Lee Wong,Tom Ruiz,Nina Berg' && /> helpdesk-tier2 > vm-web0[12] > id-app > kv-pay-prod$/.test(text(crowd)), 'the three members of a group are one step, not three routes', crowd?.steps[0]);
  ok(has('open', /^Omar Haddad > cloud-platform > kv-pay-prod$/) && has('open', /helpdesk-tier2 > vm-batch01 > backup-agent > kv-pay-prod$/) && has('expected', /^You > kv-pay-prod$/) && has('expected', /^enforce-tags > kv-pay-prod$/) && pay.routes.length === 14, 'the others stand open with nobody seen on them, or belong to a name that holds the right itself', pay.routes.map((r) => `${r.kind}: ${text(r)}`).slice(5));
  const c2 = R.fewestCuts(g, by(g, 'kv-pay-prod').id, s2), after = R.routesTo(g, by(g, 'kv-pay-prod').id, s2, new Set(c2.cuts)).routes.filter((r) => r.kind === 'attacker');
  ok(c2.cuts.length <= 3 && c2.cuts.every((i) => R.cuttable(g.nodes.get(i))) && after.length === c2.left, 'the fewest cuts name only what the console can cut, and say how many routes stay open', [names(g, c2.cuts), c2.left, after.map(text)]);
  C.setCase(c);
}
{
  const cleared = R.signsOf(g, { ...C.getCase(), entities: [ent('user', DANA, 'dana', 'cleared'), ent('app', APP, 'contoso-deploy', 'suspected')] });
  ok(!R.hot(cleared.get(DANA)) && R.hot(cleared.get(APP.toLowerCase())) && R.routesTo(g, 'tenant', cleared).routes.filter((r) => r.kind === 'attacker').length === 3, 'a cleared name is not the attacker’s, a suspect is');
  ok(R.routesTo(g, 'tenant', new Map()).routes.every((r) => r.kind !== 'attacker') && R.fewestCuts(g, 'tenant', new Map()).cuts.length === 0, 'with nobody on the board there is no attacker’s route, and nothing to cut');
}

console.log('\ntraps');
{
  // a storage account that refuses keys
  const a = new DemoApi(0); a.w.res.find((r) => r.name === 'stdata3').properties.allowSharedKeyAccess = false;
  const { g: h } = await read(a), st = by(h, 'stdata3'), who = R.into(h, st.id);
  ok(!who.get(APP.toLowerCase())?.e || who.get(APP.toLowerCase()).depth > 1 || !/keys/.test(who.get(APP.toLowerCase()).e.d), 'a Contributor doesn’t open a storage account that refuses keys', who.get(APP.toLowerCase()));
  ok(/give itself a role/.test(who.get(G(66)).e.d), 'an Owner still does, by giving itself a role');
}
{
  // an administrator role limited to one unit, one limited to one app, a permission for selected sites
  const a = new DemoApi(0); a.w.dir.push({ id: 'dr-au', principalId: G(300), roleDefinitionId: '62e90394-69f5-4237-9190-012177145e10', directoryScopeId: '/administrativeUnits/au-1' }, { id: 'dr-app', principalId: G(301), roleDefinitionId: '158c047a-c907-4556-b7ef-446551a6b5f7', directoryScopeId: `/${G(66)}` });
  a.w.sps.find((x) => x.id === G(500)).appRoles.push({ id: G(514), value: 'Sites.Selected' }, { id: G(515), value: 'Sites.FullControl.All' }); a.w.appRoles.push({ id: 'ar-s', principalId: G(66), resourceId: G(500), resourceDisplayName: 'Microsoft Graph', appRoleId: G(514) }, { id: 'ar-f', principalId: G(70), resourceId: G(500), resourceDisplayName: 'Microsoft Graph', appRoleId: G(515) });
  const { g: h } = await read(a);
  ok(by(h, 'Amy Lin').level !== 'tenant' && h.out.get(G(300)).some((e) => e.p === 'some' && /limited to/.test(e.x)), 'an administrator role limited to one unit doesn’t count for the whole tenant', h.out.get(G(300)));
  ok(h.out.get(G(301)).some((e) => e.p === 'be' && e.t === G(66) && /for this app only/.test(e.x)) && by(h, 'Ivy Chen').level === 'azure', 'one limited to a single app lets its holder sign in as that app', h.out.get(G(301)));
  ok(h.out.get(G(66)).some((e) => /picked for it/.test(e.d) && e.p === 'some') && h.out.get(G(70)).some((e) => e.t === 'm365:files' && /Can read and write files/.test(e.s)), 'a permission for selected sites isn’t every file. One for all sites is');
}
{
  // Resource Graph doesn’t describe the roles: they are read one by one, and judged by name
  const a = new DemoApi(0), rg = a.rg.bind(a); a.rg = async (k) => (/roledefinitions/.test(k) ? [] : rg(k));
  const { g: h, sent: l } = await read(a);
  ok(l.some((c) => /roleDefinitions\/8e3af657/.test(c.u)) && by(h, 'svc-monitor').level === 'azure' && by(h, 'id-legacy').level === 'read' && /Owner on/.test(h.out.get(G(66))[0].x), 'when the list of what roles allow can’t be read, each role is asked for by itself', h.out.get(G(66))[0]);
  ok(by(h, 'helpdesk-tier2').level === 'azure' && /a role made here/.test(h.out.get(by(h, 'helpdesk-tier2').id)[0].x), 'and the role made here is still judged by what it allows', by(h, 'helpdesk-tier2'));
  // Microsoft answers with a name and nothing else: then nobody knows what the role allows
  const d = new DemoApi(0), rg3 = d.rg.bind(d), send0 = d.send.bind(d); d.rg = async (k) => (/roledefinitions/.test(k) ? [] : rg3(k)); d.send = async (c, w) => { const r = await send0(c, w); return /roleDefinitions\//.test(c.u) ? { ...r, body: { properties: { roleName: r.body.properties.roleName } } } : r; };
  ok((await read(d)).g.nodes.get(G(4101)).level === 'some', 'a role that comes back as a name alone is some rights, whatever it is called');
  // and when not even that works
  const b = new DemoApi(0), rg2 = b.rg.bind(b), send = b.send.bind(b); b.rg = async (k) => (/roledefinitions/.test(k) ? [] : rg2(k)); b.send = async (c, w) => { if (/roleDefinitions\//.test(c.u)) throw new P.ApiError(403, 'AuthorizationFailed', 'no'); return send(c, w); };
  const { g: h2 } = await read(b);
  ok(h2.notes.some((x) => /Azure roles couldn’t be read by name.*some rights/.test(x)) && by(h2, 'id-legacy').level === 'some' && by(h2, 'svc-monitor').level === 'some', 'a role that can’t be read at all is said, and counts as some rights', h2.notes);
}
{
  // reads that Microsoft refuses
  const a = new DemoApi(0), send = a.send.bind(a); a.send = async (c, w) => { if (/appRoleAssignedTo|roleEligibilityScheduleInstances|transitiveMembers|federatedIdentityCredentials|\$count/.test(c.u)) throw new P.ApiError(403, 'Authorization_RequestDenied', 'Insufficient privileges to complete the operation.'); return send(c, w); };
  const { g: h, s: st } = await read(a), t = h.notes.join('\n');
  ok(h && !st.error && /App permissions couldn’t be read/.test(t) && /Administrator roles that can be switched on couldn’t be read/.test(t) && /For some groups, the members or owners couldn’t be read/.test(t) && /For some apps, the owners, passwords or trusts couldn’t be read/.test(t) && /trusts of \d+ shared managed identit/.test(t) && /Azure roles that can be switched on in Contoso/.test(t), 'a refused read leaves a note, and the rest of the picture stands', h.notes);
  ok(h.rest.people === undefined && by(h, 'contoso-deploy', 'app').level === 'tenant' && by(h, 'Dana Reyes').level === 'tenant', 'what was read is still there', h.rest);
  // a tenant without the licence for roles that are switched on has nothing to miss
  const b = new DemoApi(0), send2 = b.send.bind(b); b.send = async (c, w) => { if (/roleEligibilityScheduleInstances/.test(c.u)) throw new P.ApiError(400, 'AadPremiumLicenseRequired', 'The tenant needs to have Microsoft Entra ID P2 or Microsoft Entra ID Governance license.'); return send2(c, w); };
  ok(!(await read(b)).g.notes.some((x) => /switched on/.test(x)), 'a tenant without the licence for roles that are switched on gets no note about them');
  // a lost session stops the reading, and says so
  const c = new DemoApi(0), send3 = c.send.bind(c); let calls = 0; c.send = async (x, w) => { if (++calls > 12) throw new P.SignInNeeded('Microsoft wants you to sign in again. Nothing was changed.'); return send3(x, w); };
  const lost = await read(c);
  ok(/sign in again/.test(lost.s.error) && !lost.s.busy, 'when the session ends halfway, the page says so and stops', lost.s);
}
{
  // a right on a management group with nothing below it that this account can read, and a holder that no longer exists
  const a = new DemoApi(0); a.w.ras.push({ id: `/providers/Microsoft.Management/managementGroups/mg-other/providers/Microsoft.Authorization/roleAssignments/${G(6990)}`, properties: { roleDefinitionId: `/x/8e3af657-a8ff-443c-a75c-2fe8c4bcb635`, principalId: G(301), principalType: 'User', scope: '/providers/Microsoft.Management/managementGroups/mg-other' } }, { id: `/subscriptions/${SUB}/providers/Microsoft.Authorization/roleAssignments/${G(6991)}`, properties: { roleDefinitionId: `/x/8e3af657-a8ff-443c-a75c-2fe8c4bcb635`, principalId: G(9999), principalType: 'User', scope: `/subscriptions/${SUB}` } });
  const { g: h } = await read(a);
  ok(h.notes.some((x) => /1 Azure role sits on a management group with no subscription below it/.test(x)) && h.notes.some((x) => /1 name that holds a right no longer exists/.test(x)), 'both are said on the page', h.notes);
}
{
  // a big group: the first members by name, the group itself for the rest, and the names on the board looked up one by one
  const a = new DemoApi(0), many = Array.from({ length: 76 }, (_, i) => G(2000 + i)); a.w.groups.push({ '@odata.type': '#microsoft.graph.group', id: G(4200), displayName: 'all-engineers', members: many });
  a.w.ras.push({ id: `/subscriptions/${DEV}/providers/Microsoft.Authorization/roleAssignments/${G(6992)}`, properties: { roleDefinitionId: `/x/b24988ac-6180-42a0-ab88-20f7382dd24c`, principalId: G(4200), principalType: 'Group', scope: `/subscriptions/${DEV}` } });
  const cap = RR.CAPS.members; RR.CAPS.members = 20;
  const graph = a.graph.bind(a); a.graph = (c, path, q) => { const r = graph(c, path, q); return /transitiveMembers$/.test(path) && r.value.length > 20 ? { '@odata.count': r.value.length, value: r.value.slice(0, 20), '@odata.nextLink': 'https://graph.microsoft.com/v1.0/next' } : r; };
  const { g: h } = await read(a, [ent('user', G(2070), 'employee71@contoso.com')]);
  RR.CAPS.members = cap;
  const grp = by(h, 'all-engineers');
  ok(grp.members === 76 && grp.more && h.inc.get(grp.id).length === 21 && h.notes.some((x) => /all-engineers has more than 20 members/.test(x)), 'a big group stands in the picture with its first members, and the page says so', [grp, h.inc.get(grp.id).length]);
  ok(h.nodes.get(G(2070))?.level === 'azure' && !h.nodes.has(G(2060)), 'a name on the board is looked up in every group it is in, so it isn’t missed among the members that weren’t read');
}

{
  // a name that holds a subscription and is also on the list of a vault in it
  const { g: h } = await read(new DemoApi(0)), S = { all: 6, be: 5, change: 4, secrets: 3, data: 2, some: 1, look: 0 }, hidden = [];
  let direct = 0;
  for (const x of h.nodes.values()) {
    const own = (h.out.get(x.id) ?? []).filter((e) => !e.derived && S[e.p] > 1 && ['vault', 'storage'].includes(h.nodes.get(e.t)?.kind));
    if (!own.length) continue;
    const hits = R.opens(h, x.id);
    for (const e of own) { direct++; const hit = hits.get(e.t); if (!hit || (hit.e.derived && S[hit.p] <= S[e.p])) hidden.push(`${x.name} > ${h.nodes.get(e.t).name}`); }
  }
  ok(direct > 5 && !hidden.length, 'a right that names a vault or a storage account is never hidden behind the same right through its subscription', { direct, hidden: hidden.slice(0, 6) });
  const app = R.opens(h, APP.toLowerCase()), listed = [...app.values()].filter((x) => h.nodes.get(x.id)?.kind === 'vault' && !x.e.derived).map((x) => h.nodes.get(x.id).name).sort();
  ok(listed.length > 0 && by(h, 'contoso-deploy').level === 'tenant', 'so the picture of contoso-deploy names the vaults that list it', listed);
}

console.log('\na very large tenant');
{
  // made up: 300 subscriptions, 24,000 roles, 6,000 people, 3,000 machines with an identity each. The model has to stay quick
  const { raw, hot } = BIG.bigTenant(), roles = raw.roles;
  let t = Date.now(); const big = R.build(raw, () => undefined, ''); const built = Date.now() - t;
  ok(built < 4000 && big.nodes.size > 20000, `the picture of ${big.nodes.size.toLocaleString('en')} names and ${roles.length.toLocaleString('en')} roles is built in ${built} ms`, built);
  const hotOnes = new Map(hot);
  t = Date.now(); const r = R.routesTo(big, 'tenant', hotOnes), cuts = R.fewestCuts(big, 'tenant', hotOnes), took = Date.now() - t;
  ok(took < 1500 && r.routes.some((x) => x.kind === 'attacker') && r.routes.some((x) => x.steps[0].n > 1) && cuts.cuts.length >= 1, `routes to the tenant and the fewest cuts take ${took} ms, and a crowd is one step`, [took, r.routes.length, cuts]);
  t = Date.now(); const o = R.opens(big, G(500001)), i = R.into(big, [...big.nodes.values()].find((x) => x.kind === 'vault').id), took2 = Date.now() - t;
  ok(took2 < 1500 && o.size > 1000 && i.size > 10, `what a group with rights on 150 subscriptions opens (${o.size.toLocaleString('en')} names), and who can get to one vault, take ${took2} ms`, took2);
  ok(big.nodes.get(G(200003)).level === 'azure' && big.nodes.get(G(200001)).level !== 'none' && big.nodes.get(G(200000)).level === 'tenant', 'and the levels are right');
}
{
  // the reader on a tenant with too many names: those who only look are left out, and the page says so
  const a = new DemoApi(0), cap = RR.CAPS.names; RR.CAPS.names = 12;
  const { g: h } = await read(a);
  RR.CAPS.names = cap;
  ok(h.notes.some((x) => /holds? rights that only look.*left out of the picture/.test(x)) && !by(h, 'id-legacy') && by(h, 'id-app').level === 'azure' && by(h, 'Dana Reyes').level === 'tenant', 'on a tenant with too many names, those who only look are left out, and the page says so', h.notes);
  const b = new DemoApi(0), cap2 = RR.CAPS.targets; RR.CAPS.targets = 5;
  const { g: h2 } = await read(b);
  RR.CAPS.targets = cap2;
  ok(h2.notes.some((x) => /13 key vaults and storage accounts. Only those that somebody holds a right on by name/.test(x)) && by(h2, 'kv-hr-prod') && !by(h2, 'kv-finance-3') && R.into(h2, by(h2, 'kv-hr-prod').id).get(APP.toLowerCase()), 'with too many vaults and storage accounts, only those with a right on them by name are listed, and a vault whose setting wasn’t read still opens to whoever can change it', h2.notes);
}

console.log('\nan app with many owners');
{
  // Microsoft hands back 20 owners at most along with an app, and says nothing when there are more
  const a = new DemoApi(0), app = a.w.apps.find((x) => x.displayName === 'contoso-deploy'), crowd = a.w.users.filter((u) => !app.owners.includes(u.id)).slice(0, 24).map((u) => u.id);
  app.owners = [...crowd, ...app.owners];
  const { g: h, sent } = await read(a), dep = by(h, 'contoso-deploy'), own = (h.inc.get(dep.id) ?? []).filter((e) => /^Owner of the app registration/.test(e.x));
  ok(own.length === 25 && own.some((e) => e.f === DANA.toLowerCase()) && sent.some((c) => /\/applications\/[^/]+\/owners/.test(c.u)), 'all 25 owners of an app are in the picture, also the one that comes after the first 20', [own.length, sent.filter((c) => /owners/.test(c.u)).map((c) => c.u.slice(0, 80))]);
  const { sent: calm } = await read(new DemoApi(0));
  ok(!calm.some((c) => /\/applications\/[^/]+\/owners/.test(c.u)), 'an app with few owners costs no call more');
  const many = new DemoApi(0), app2 = many.w.apps.find((x) => x.displayName === 'contoso-deploy');
  for (let i = 0; i < 230; i++) { const u = { '@odata.type': '#microsoft.graph.user', id: G(9000 + i), displayName: `Owner ${i}`, userPrincipalName: `owner${i}@contoso.com`, accountEnabled: true }; many.w.users.push(u); app2.owners.push(u.id); }
  const { g: big2 } = await read(many);
  ok(big2.notes.some((x) => /One app has more than 200 owners\. Only the first 200 are in the picture/.test(x)), 'and past 200 owners the page says that it stopped', big2.notes);
}

console.log('\na board with many names');
{
  // the groups and approvals of the names on the board are read one name at a time, so there is a limit, and the page has to say when it stops there
  const a = new DemoApi(0), many = a.w.users.slice(0, 45).map((u) => ent('user', u.id, u.userPrincipalName, 'suspected'));
  const { g: h, sent } = await read(a, many), asked = sent.filter((c) => /\/getMemberGroups$/.test(c.u)).length;
  ok(many.length === 45 && asked === RR.CAPS.board && h.notes.some((x) => /^45 names are on your board or were seen by the hunts\. Which groups they are in, and which apps they allowed, was read for the first 40\.$/.test(x)), 'with more names on the board than are looked up one by one, the page says where it stopped', [many.length, asked, h.notes.filter((x) => /board/.test(x))]);
  ok(!g.notes.some((x) => /names are on your board/.test(x)), 'and with a few names it says nothing of the kind');
}

console.log('\nMicrosoft’s own apps');
{
  // Microsoft runs some apps in every tenant, and a few of them hold a role there. Blocking one stops the service behind it
  const MS1 = 'f8cdef31-a31e-4b4a-93e4-5f571e91255a', MS2 = '72f988bf-86f1-41af-91ab-2d7cd011db47', three = [G(233), G(306), G(307)];
  const a = new DemoApi(0), svc = a.w.sps.find((x) => x.displayName === 'svc-monitor');
  svc.appOwnerOrganizationId = MS1;
  const { g: h, sent } = await read(a, [ent('user', DANA, 'dana@contoso.com')]), m = by(h, 'svc-monitor');
  ok(m?.ms && m.foreign && m.what === 'Microsoft’s own app' && m.level === 'azure' && !m.creds, 'an app of Microsoft’s that holds a role is named as Microsoft’s own, with what it opens', m);
  ok(!R.cuttable(m) && R.cuttable(by(h, 'contoso-deploy')) && !sent.some((c) => /\/applications\?/.test(c.u) && c.u.includes(svc.appId)), 'the console has no cut for it, and its registration isn’t looked for in this tenant');
  ok(by(h, 'Fabrikam Reports').foreign && !by(h, 'Fabrikam Reports').ms && !by(h, 'contoso-deploy').ms, 'an app from some other tenant isn’t taken for Microsoft’s, and neither is one of your own');
  // three people own it, and it can take over the tenant: the single name that all their routes run over is the one that must not be cut
  const b = new DemoApi(0), sp2 = b.w.sps.find((x) => x.displayName === 'svc-monitor');
  Object.assign(sp2, { appOwnerOrganizationId: MS2, owners: b.w.users.filter((u) => three.includes(u.id)), passwordCredentials: [{ keyId: G(7777), displayName: 'added here', startDateTime: new Date(Date.now() - 36e5).toISOString() }] });
  b.w.dir.push({ id: 'dr-ms', principalId: sp2.id, roleDefinitionId: '62e90394-69f5-4237-9190-012177145e10', directoryScopeId: '/' });
  const { g: k } = await read(b, three.map((id) => ent('user', id, id))), m2 = by(k, 'svc-monitor'), s3 = R.signsOf(k, C.getCase());
  const bad = R.routesTo(k, 'tenant', s3).routes.filter((r) => r.kind === 'attacker'), cut = R.fewestCuts(k, 'tenant', s3);
  ok(m2.ms && m2.level === 'tenant' && m2.creds?.n === 1 && m2.creds.fresh === 1 && (k.inc.get(m2.id) ?? []).filter((e) => /^Owner of the enterprise app/.test(e.x)).length === 3, 'a password that somebody put on it here is in the picture, and so are its owners here', [m2.creds, (k.inc.get(m2.id) ?? []).map((e) => e.x)]);
  ok(bad.length > 0 && bad.every((r) => r.steps.some((x) => x.id === m2.id)) && !cut.cuts.includes(m2.id) && cut.left === 0 && cut.cuts.every((i) => three.includes(i)) && !R.routesTo(k, 'tenant', s3, new Set(cut.cuts)).routes.some((r) => r.kind === 'attacker'), 'the fewest cuts close every route over it without cutting it', [bad.length, names(k, cut.cuts), cut.left]);
  // in Microsoft's own tenant, its apps are its own
  const c3 = new DemoApi(0), home = c3.w.sps.find((x) => x.displayName === 'svc-monitor');
  home.appOwnerOrganizationId = DEMO_ME.tenant;
  ok(!by((await read(c3)).g, 'svc-monitor').ms, 'an app that belongs to the tenant being read is never Microsoft’s own');
}

console.log('\nafter a cut');
{
  const cut = (id, state, ran) => ({ id, action: 'x', target: 'app:x', t: '', feels: '', lands: '', changes: [], on: true, state, results: {}, checks: [], planned: '', ran });
  const base = C.newCase(DEMO_ME, true), at = '2026-01-01T00:00:00Z';
  ok(RR.cutMark(null) === '' && RR.cutMark(base) === '' && RR.cutMark({ ...base, cuts: [cut('a', 'ready')] }) === '', 'a cut that was only planned doesn’t make the picture old');
  const ran = RR.cutMark({ ...base, cuts: [cut('a', 'done', at)] }), back = RR.cutMark({ ...base, cuts: [cut('a', 'undone', at)] });
  ok(ran && back && ran !== back && RR.cutMark({ ...base, cuts: [cut('a', 'partly', at)] }) === ran && RR.cutMark({ ...base, cuts: [cut('a', 'running', at)] }) !== ran, 'a cut that ran makes it old, and so does taking it back', [ran, back]);
  C.setCase({ ...C.newCase(DEMO_ME, true), cuts: [cut('a', 'done', at)] }); protect(); RR.dropReach();
  await RR.readReach(new DemoApi(0));
  ok(RR.getReach().graph && RR.getReach().cuts === RR.cutMark(C.getCase()), 'a reading remembers which cuts had run when it began', RR.getReach().cuts);
  C.edit((c) => ({ cuts: c.cuts.map((k) => ({ ...k, state: 'undone' })) }));
  ok(RR.getReach().cuts !== RR.cutMark(C.getCase()), 'so the page can tell when one was taken back since');
}

console.log('\nthe devices of a person');
{
  const a = new DemoApi(0), dana = DANA.toLowerCase(), kim = KIM.toLowerCase(), lee = LEE.toLowerCase(), of = (id) => RR.getReach().devices?.get(id);
  await read(a);
  ok(!RR.getReach().devices, 'reading the tenant reads nobody’s devices');
  const send = a.send.bind(a), sent = [];
  a.send = (c, w) => { sent.push(c); return send(c, w); };
  await RR.readDevices(a, dana);
  const l = of(dana);
  ok(Array.isArray(l) && l.length === 2 && l[0].name === 'DESKTOP-7Q2X' && Date.now() - Date.parse(l[0].start) < 864e5 && l[1].name === 'DANA-LAPTOP' && !l[0].off, 'the devices registered to a person are read when that person is pressed, the newest first', l);
  ok(sent.length === 1 && S.isRead(sent[0]) && /\/users\/[^/]+\/registeredDevices/.test(sent[0].u), 'that costs one call, and it is a read', sent.map((c) => `${c.m} ${c.u}`));
  await RR.readDevices(a, dana);
  ok(sent.length === 1, 'and it is not asked a second time');
  await RR.readDevices(a, kim);
  ok(Array.isArray(of(kim)) && of(kim).length === 0, 'somebody with no device gets an empty list', of(kim));
  a.send = async (c, w) => { if (/registeredDevices/.test(c.u)) throw new P.ApiError(403, 'Authorization_RequestDenied', 'Insufficient privileges to complete the operation.'); return send(c, w); };
  await RR.readDevices(a, lee);
  ok(typeof of(lee) === 'string' && /Insufficient privileges/.test(of(lee)) && Array.isArray(of(dana)), 'a refusal is kept with its reason, and the others stay', of(lee));
  a.send = send;
  await RR.readReach(a);
  ok(RR.getReach().graph && !RR.getReach().devices, 'a new reading of the tenant forgets them, so they are read afresh');
  RR.showBig(a);
  await RR.readDevices(a, dana);
  ok(!RR.getReach().devices, 'nothing is read on the made-up very large tenant');
}

console.log('\nas Microsoft answers');
{
  // Microsoft hands back a person by ID with a few fields only, and whether the sign-in is blocked isn't among them. The practice tenant is kinder than that, so here it is made to answer the same way
  const real = (a) => { const send = a.send.bind(a); a.send = async (c, w) => { const r = await send(c, w); if (/getByIds$/.test(c.u)) for (const x of r.body.value) if (/user$/.test(x['@odata.type'] ?? '')) delete x.accountEnabled; return r; }; return a; };
  const block = (a, ...ids) => { for (const u of a.w.users) if (ids.includes(u.id)) u.accountEnabled = false; return a; };
  const asked = (sent) => sent.filter((c) => /\/users\?/.test(c.u) && /accountEnabled eq false/.test(decodeURIComponent(c.u)));
  const { g: h, sent } = await read(real(block(new DemoApi(0), KIM, LEE)));
  ok(by(h, 'Kim Lund').off && by(h, 'Kim Lund').what === 'Person, sign-in blocked' && by(h, 'Lee Wong').off, 'a person whose sign-in is blocked is marked, though Microsoft leaves that out when it hands back a person by ID', [by(h, 'Kim Lund'), by(h, 'Lee Wong')].map((x) => [x.name, x.what, x.off]));
  ok(!by(h, 'Dana Reyes').off && !by(h, 'Amy Lin').off && by(h, 'Dana Reyes').what === 'Person' && by(h, 'Pat Moreau').what === 'Guest from outside', 'and nobody else is');
  ok(asked(sent).length === 1 && /\$select=id(&|$)/.test(asked(sent)[0].u) && !h.notes.some((x) => /blocked/.test(x)), 'that costs one call, which asks for IDs only', asked(sent).map((c) => c.u));
  // without the list, the page says so, and marks only whom another answer named as blocked
  const no = real(block(new DemoApi(0), KIM, LEE)), send = no.send.bind(no);
  no.send = async (c, w) => { if (/\/users\?/.test(c.u) && /accountEnabled/.test(decodeURIComponent(c.u))) throw new P.ApiError(403, 'Authorization_RequestDenied', 'Insufficient privileges to complete the operation.'); return send(c, w); };
  const { g: h2 } = await read(no);
  ok(h2.notes.some((x) => /^The list of people whose sign-in is blocked couldn’t be read\./.test(x)) && by(h2, 'Lee Wong').off && !by(h2, 'Kim Lund').off && by(h2, 'Kim Lund').level === by(h, 'Kim Lund').level, 'when that list is refused, the page says so and keeps the rest of the picture', [h2.notes.filter((x) => /blocked/.test(x)), by(h2, 'Lee Wong').off, by(h2, 'Kim Lund').off]);
  // a tenant with more blocked people than the page lists
  const huge = real(block(new DemoApi(0), KIM, LEE)), send3 = huge.send.bind(huge);
  huge.send = async (c, w) => (/\/users\?/.test(c.u) && /accountEnabled eq false/.test(decodeURIComponent(c.u)) ? { body: { value: Array.from({ length: RR.CAPS.most + 1 }, (_, i) => ({ id: G(500000 + i) })) }, status: 200, rid: '' } : send3(c, w));
  const { g: h3 } = await read(huge);
  ok(h3.notes.some((x) => /^More than 20,000 people in this tenant have their sign-in blocked\. The first 20,000 are marked as blocked here, so a name can be blocked without this page saying so\.$/.test(x)) && by(h3, 'Lee Wong').off && !by(h3, 'Kim Lund').off, 'past 20,000 blocked people the page says that it stopped', h3.notes.filter((x) => /blocked/.test(x)));

  // a list of members or owners holds people, apps and groups. If Microsoft refuses the fields that only one kind has, the page asks for the list in full
  const strict = new DemoApi(0), send4 = strict.send.bind(strict), refused = [], again = [];
  strict.send = async (c, w) => {
    const mixed = /\/(transitiveMembers|owners|registeredDevices)(\?|$)/.test(c.u) && !/\/(applications|servicePrincipals)\/[^/]+\?/.test(c.u);
    if (mixed && /\$select=/.test(c.u)) { refused.push(c.u); throw new P.ApiError(400, 'BadRequest', 'Could not find a property named \'appOwnerOrganizationId\' on type \'microsoft.graph.directoryObject\'.'); }
    if (mixed) again.push(c.u);
    return send4(c, w);
  };
  const { g: plain } = await read(new DemoApi(0)), { g: h4 } = await read(strict), ops = [...h4.nodes.values()].filter((x) => x.kind === 'group' && x.members);
  const lines = (x) => [...x.out.values()].flat().map((e) => `${e.f}|${e.t}|${e.s}`).sort().join('\n'), people = (x) => [...x.nodes.values()].map((y) => `${y.id}|${y.name}|${y.what}|${y.level}`).sort().join('\n');
  ok(refused.length > 0 && again.length === refused.length && again.every((u) => !/\$select/.test(u)) && again.some((u) => /transitiveMembers\?\$count=true&\$top=100$/.test(u)) && again.some((u) => /\/owners$/.test(u)), 'a list that Microsoft refuses with named fields is asked for again in full', [refused.length, again.slice(0, 3)]);
  ok(ops.length > 0 && by(h4, 'Lee Wong') && by(h4, 'Omar Haddad') && lines(h4) === lines(plain) && people(h4) === people(plain) && lines(plain).length > 2000 && !h4.notes.some((x) => /couldn’t be read/.test(x)), 'and the picture is the same as without the refusal: every name and every line', [h4.nodes.size, plain.nodes.size, lines(h4).length, lines(plain).length, h4.notes]);
  await RR.readDevices(strict, DANA.toLowerCase());
  const devs = RR.getReach().devices?.get(DANA.toLowerCase());
  ok(Array.isArray(devs) && devs.length === 2 && devs[0].name === 'DESKTOP-7Q2X', 'a person’s devices are read the same way', devs);
  const down = new DemoApi(0), send5 = down.send.bind(down);
  down.send = async (c, w) => { if (/\/transitiveMembers/.test(c.u)) throw new P.ApiError(400, 'BadRequest', 'Unsupported query.'); return send5(c, w); };
  const { g: h5 } = await read(down);
  ok(h5.notes.some((x) => /^For some groups, the members or owners couldn’t be read/.test(x)), 'a list that is refused both ways still leaves its note', h5.notes);

  // the same for what comes along with an answer: the name of a role, the owners of an app. Without it, an answer has neither
  const bare = new DemoApi(0), send6 = bare.send.bind(bare), no6 = [], own6 = [];
  bare.send = async (c, w) => {
    if (/\$expand=/.test(c.u)) { no6.push(c.u); throw new P.ApiError(400, 'BadRequest', 'This request can’t expand that.'); }
    const r = await send6(c, w);
    if (/\/roleManagement\/directory\/roleAssignments(\?|$)/.test(c.u)) for (const x of r.body.value ?? []) delete x.roleDefinition;
    if (/\/v1\.0\/servicePrincipals\/[^/?]+\?/.test(c.u)) delete r.body.owners;
    if (/\/v1\.0\/applications\?/.test(c.u)) for (const x of r.body.value ?? []) delete x.owners;
    if (/\/(applications|servicePrincipals)\/[^/]+\/owners(\?|$)/.test(c.u)) own6.push(c.u);
    return r;
  };
  const { g: h6 } = await read(bare);
  ok(no6.some((u) => /roleAssignments\?\$expand=roleDefinition$/.test(u)) && no6.some((u) => /\/servicePrincipals\/[^/]+\?.*\$expand=owners/.test(u)) && no6.some((u) => /\/applications\?.*\$expand=owners/.test(u)) && own6.some((u) => /\/applications\//.test(u)) && own6.some((u) => /\/servicePrincipals\//.test(u)), 'when Microsoft won’t send the name of a role or the owners of an app along, they are asked for on their own', [no6.length, own6.length]);
  ok(lines(h6) === lines(plain) && people(h6) === people(plain) && by(h6, 'Dana Reyes').level === 'tenant' && !h6.notes.some((x) => /couldn’t be read/.test(x)), 'and the picture is the same again: every name and every line', [h6.nodes.size, plain.nodes.size, lines(h6).length, lines(plain).length, h6.notes]);

  // Microsoft's query engine refuses “kind” as the name of a new column. It was run there: see the queries in reach-read.ts
  const q = new DemoApi(0), rg = q.rg.bind(q), kql = [];
  q.rg = (k) => { kql.push(k); return rg(k); };
  await read(q);
  ok(kql.length >= 9 && !kql.some((k) => /(^|[\s,|(])kind\s*=(?!=)/.test(k.replace(/join\s+kind\s*=/gi, 'join'))), 'no query names a new column “kind”, which Microsoft’s query engine refuses', kql.filter((k) => /kind\s*=/.test(k)));
}

console.log(`\n${n - bad} of ${n} passed`);
await v.close();
process.exit(bad ? 1 : 0);
