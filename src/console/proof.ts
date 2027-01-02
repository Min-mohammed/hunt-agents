import { ACTIONS, actionById, azureRoles, groupsOf, roleName, place, type Action, type Plan } from './actions';
import { ApiError, explain, get, list, subNames, type Api } from './api';
import { byHand } from './byhand';
import { edit, getCase, log, now, putFinding } from './case';
import { deviceIfAny, whereIs } from './devices';
import { inScope, look } from './engine';
import { HUNTS, findSources, runHunt, type Sources } from './hunts';
import { pool } from './pool';
import { kindName } from './report';
import type { Case, Change, Cut, Entity, Finding, Proof, ProofLine, ProofState } from './types';

/**
 * “Is it contained?” Reads the tenant afresh and asks what every compromised name can still do.
 * It doesn't look at what the console sent, so it answers the same for cuts that were made by hand, with a script or by somebody else.
 * It sends nothing but reads. Whatever it couldn't read is said, and never counts as closed.
 */
const MIN = 60_000, HOUR = 60 * MIN;
/** An Azure role can go on working for this long after it was removed */
const LANDS = 10 * MIN;
const utc = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;
/** What a line says when the thing is closed, and when it is still open */
const SAYS: Record<string, [string, string, string]> = {
  'user-stop': ['The account is disabled', 'The account can still sign in', 'The account'],
  'app-stop': ['The app is disabled', 'The app can still sign in', 'The app'],
  azure: ['No Azure role is left', 'It still has Azure roles', 'Azure roles'],
  vaults: ['No vault has it on its access list', 'Vaults still let it in through their access list', 'Vault access lists'],
  directory: ['No administrator role is left', 'It is still an administrator, or can become one', 'Administrator roles'],
  'app-grants': ['No permission on Microsoft 365 or another API is left', 'It still has permissions on Microsoft 365 or other APIs', 'Permissions on Microsoft 365 and other APIs'],
  'user-grants': ['No app is allowed by this person any more', 'Apps that this person allowed can still act for them', 'Apps that this person allowed'],
  'app-creds': ['No secret, certificate or trust is left', 'It still has secrets, certificates or trusts', 'Secrets, certificates and trusts'],
  'mi-detach': ['It isn’t attached to any machine or app', 'Machines or apps can still ask for its tokens', 'Where it is attached'],
  'mi-trusts': ['Nothing outside Azure is trusted to sign in as it', 'Something outside Azure can still sign in as it', 'Who outside Azure is trusted to sign in as it'],
  'vault-close': ['The vault is closed to the internet', 'The vault is still open to the internet or to trusted Microsoft services', 'The vault’s network settings'],
  'storage-close': ['The storage account is closed to the internet', 'The storage account is still open to the internet or to other Azure services', 'The storage account’s network settings'],
  'device-isolate': ['The device is isolated in Defender for Endpoint', 'The device isn’t isolated in Defender for Endpoint', 'Whether the device is isolated in Defender for Endpoint'],
  'vm-fence': ['The machine is cut off the network', 'The machine isn’t cut off by this console’s network rule', 'The machine’s network rules'],
  'vm-scripts': ['No run command is left on the machine', 'Run commands are still stored on the machine', 'Run commands on the machine'],
  'web-stop': ['The app is stopped, and refuses publishing passwords', 'The app still runs, or accepts publishing passwords', 'Whether the app runs'],
};
/** These find their targets through the list of all resources. Without a subscription, that list is empty and proves nothing. */
const NEEDS_AZURE = new Set(['azure', 'vaults', 'mi-detach']);
const some = (l: string[], n = 6) => `${l.slice(0, n).join('; ')}${l.length > n ? `; and ${l.length - n} more` : ''}`;
const is404 = (e: unknown) => e instanceof ApiError && e.status === 404;

/** The list of all Azure resources runs a few minutes behind. So whatever it shows as open is asked for directly before it is called open. */
async function still(api: Api, x: Change): Promise<boolean> {
  const { call } = x;
  if (call.plane !== 'arm') return true;
  try {
    if (/\/roleAssignments\/[^/]+$/i.test(call.u.split('?')[0])) { await get(api, 'arm', call.u); return true; }
    if (/\/accessPolicies\/remove\?/i.test(call.u)) {
      const ids = (call.b as { properties: { accessPolicies: { objectId: string }[] } }).properties.accessPolicies.map((p) => p.objectId.toLowerCase());
      const v = await get<{ properties: { accessPolicies?: { objectId: string }[] } }>(api, 'arm', call.u.replace('/accessPolicies/remove', ''));
      return !!v.properties.accessPolicies?.some((p) => ids.includes(p.objectId.toLowerCase()));
    }
    const undo = (x.undo?.[0]?.b as { identity?: { userAssignedIdentities?: Record<string, unknown> } } | undefined)?.identity?.userAssignedIdentities;
    if (undo) {
      const h = await get<{ identity?: { userAssignedIdentities?: Record<string, unknown> } }>(api, 'arm', call.u), has = Object.keys(h.identity?.userAssignedIdentities ?? {}).map((k) => k.toLowerCase());
      return Object.keys(undo).some((k) => has.includes(k.toLowerCase()));
    }
  } catch (e) { return !is404(e); }
  return true;
}
type Out = Omit<ProofLine, 'at' | 'target'>;
async function oneAction(api: Api, e: Entity, a: Action, c: Case, since: string, subs: number): Promise<Out[]> {
  const id = `${a.id}:${e.id}`, [shut, open, what] = SAYS[a.id];
  if (NEEDS_AZURE.has(a.id) && !subs) return [{ id, s: 'blind', t: what, d: 'You can’t see any subscription, so nobody looked' }];
  if (a.id === 'mi-detach' && !/userAssignedIdentities/i.test(e.facts.find(([k]) => k === 'Resource')?.[1] ?? '')) return [{ id, s: 'shut', t: 'It belongs to one machine or app, and can’t be detached', d: 'That machine can go on asking for tokens. The lines about its rights say what such a token opens' }];
  let p: Plan;
  try { p = await a.plan(api, e, c); } catch (err) {
    if (is404(err) && ['user', 'app', 'mi'].includes(e.kind)) return [{ id, s: 'shut', t: 'It no longer exists', d: a.id === 'user-stop' ? 'A deleted account can be restored for 30 days' : undefined }];
    return [{ id, s: 'blind', t: what, d: is404(err) ? 'It wasn’t found. It was deleted, or your account can’t see where it is' : explain(err) }];
  }
  const changes = p.changes.filter((x) => !x.always), left: string[] = [];
  await pool(changes, 4, async (x) => { if (await still(api, x)) left.push(x.t.replace(/\. Everyone in the group loses it$/, '')); });
  left.sort();
  left.push(...(p.hand ?? []));
  const gaps = p.gaps ?? [], out: Out[] = [];
  // a machine that is shut down can't be reached either
  const off = a.id === 'vm-fence' && left.length ? await actionById['vm-stop'].check(api, e, {} as Cut).catch(() => []) : [];
  if (off.length && off.every((x) => x.ok)) return [{ id, s: 'shut', t: 'The machine is shut down' }];
  if (a.id === 'vm-fence' && left.length) {
    const d = await deviceIfAny(api, e, c.entities.filter((x) => x.verdict === 'confirmed')).catch(() => undefined), at = d?.on ? await whereIs(api, d).catch(() => undefined) : undefined;
    if (at?.s === 'on') return [{ id, s: 'shut', t: 'The machine is isolated in Defender for Endpoint' }];
  }
  if (left.length) out.push({ id, s: 'open', t: open, d: a.id === 'vm-fence' ? `${some(left)}. If it is isolated by a rule of your own, this can’t see it. Look there, and say so below` : `${some(left)}${left.some((x) => /(held by|through) the group /.test(x)) ? '. Take it out of the group, or take the right from the group' : ''}` });
  else if (!gaps.length) out.push({ id, s: 'shut', t: shut });
  if (gaps.length) out.push({ id: `${id}:gap`, s: 'blind', t: left.length ? `${what}: there may be more` : what, d: gaps.join('. ') });
  if (a.id === 'user-stop' && p.changes.some((x) => x.id === 'sessions')) {
    const from = (await get<{ signInSessionsValidFromDateTime?: string }>(api, 'graph', `/v1.0/users/${e.ref}?$select=id,signInSessionsValidFromDateTime`)).signInSessionsValidFromDateTime, ok = from ? Date.parse(from) >= Date.parse(since) - 2 * MIN : null;
    out.push({ id: `sessions:${e.id}`, s: ok ? 'shut' : ok === null ? 'blind' : 'open', t: ok ? 'Sessions from before the cut are refused' : ok === null ? 'Sessions from before the cut' : 'Sessions from before the cut were never ended', d: from ? `Only sign-ins after ${utc(from)} count` : 'Microsoft didn’t say from when on sign-ins count' });
  }
  return out;
}
/** Azure roles that a person can switch on by themselves. The console has no cut for them, and they undo all the others. */
async function azureEligible(api: Api, e: Entity, subs: { id: string; name: string }[]): Promise<Out[]> {
  const id = `azure-pim:${e.id}`, t = 'No Azure role is left that this person can switch on (PIM)', what = 'Azure roles that this person can switch on (PIM)', found: string[] = [], blind: string[] = [];
  if (!subs.length) return [{ id, s: 'blind', t: what, d: 'You can’t see any subscription, so nobody looked' }];
  const notes: string[] = [], who = new Set([e.ref, ...(await groupsOf(api, e.ref, notes)).map((g) => g.id)].map((x) => x.toLowerCase()));
  await pool(subs, 4, async (s) => {
    try {
      const l = await list<{ properties?: { principalId?: string; roleDefinitionId?: string; scope?: string } }>(api, 'arm', `/subscriptions/${s.id}/providers/Microsoft.Authorization/roleEligibilityScheduleInstances?api-version=2020-10-01`, 5000);
      for (const { properties: p } of l) if (p?.principalId && who.has(p.principalId.toLowerCase())) { const x = `${await roleName(api, p.roleDefinitionId ?? '')} on ${place(p.scope ?? '')}`; if (!found.includes(x)) found.push(x); }
    } catch (err) { if (!/licen[sc]e|premium/i.test(explain(err))) blind.push(s.name); }
  });
  if (notes.length) blind.push('its groups');
  return [...(found.length ? [{ id, s: 'open' as const, t: 'This person can still switch on Azure roles (PIM)', d: some(found.sort()) }] : blind.length ? [] : [{ id, s: 'shut' as const, t }]), ...(blind.length ? [{ id: `${id}:gap`, s: 'blind' as const, t: what, d: `Couldn’t be read for ${some(blind.sort())}` }] : [])];
}
/** The keys of a storage account: a stolen one is dead when keys are refused, or when both were made after the cut */
async function storageKeys(api: Api, e: Entity, c: Case, since: string): Promise<Out[]> {
  const id = `storage-keys:${e.id}`, t = 'A key that was stolen before the cut is refused', cut = c.cuts.find((k) => k.id === id), sas = cut?.state !== 'undone' ? cut?.results.delegation : undefined;
  const links: Out = sas?.s === 'done' ? { id: `sas:${e.id}`, s: 'shut', t: 'SAS links signed with a user’s identity were revoked', d: `Azure accepted that at ${utc(sas.at ?? '')}. It can’t be read back` } : { id: `sas:${e.id}`, s: 'blind', t: 'SAS links signed with a user’s identity', d: 'Azure doesn’t say. Such a link lives for up to 7 days unless somebody revokes the user delegation keys' };
  try {
    const p = (await get<{ properties: { allowSharedKeyAccess?: boolean; keyCreationTime?: Record<string, string | null> | null } }>(api, 'arm', `${e.ref}?api-version=2023-05-01`)).properties, at = ['key1', 'key2'].map((k) => p.keyCreationTime?.[k]), fresh = at.every((x) => x && Date.parse(x) >= Date.parse(since) - 2 * MIN);
    if (p.allowSharedKeyAccess === false) return [{ id, s: 'shut', t, d: fresh ? 'Keys are refused, and both were replaced' : 'Every key is refused. Replace both before you accept keys again' }, links];
    if (fresh) return [{ id, s: 'shut', t, d: 'Both keys were made after the cut' }, links];
    return [at.some((x) => !x) ? { id, s: 'blind', t: 'Whether its keys were replaced', d: 'Keys are accepted, and the account doesn’t say when each was made' } : { id, s: 'open', t: 'A key from before the cut still works', d: some(['key1', 'key2'].filter((_, i) => Date.parse(at[i]!) < Date.parse(since) - 2 * MIN).map((k) => `${k} is older than the cut`)) }, links];
  } catch (err) { return [{ id, s: 'blind', t: 'Whether its keys were replaced', d: explain(err) }, links]; }
}
async function oneName(api: Api, e: Entity, c: Case, since: string, subs: { id: string; name: string }[]): Promise<ProofLine[]> {
  const acts = ACTIONS.filter((a) => a.kinds.includes(e.kind) && SAYS[a.id] && !(a.id === 'device-isolate' && e.kind === 'vm')), out: Out[][] = Array.from({ length: acts.length }, () => []);
  await pool(acts.map((a, i) => ({ a, i })), 4, async ({ a, i }) => { out[i] = await oneAction(api, e, a, c, since, subs.length).catch((err): Out[] => [{ id: `${a.id}:${e.id}`, s: 'blind', t: SAYS[a.id][2], d: explain(err) }]); });
  if (e.kind === 'user') out.push(await azureEligible(api, e, subs).catch((err): Out[] => [{ id: `azure-pim:${e.id}`, s: 'blind', t: 'Azure roles that this person can switch on (PIM)', d: explain(err) }]));
  if (e.kind === 'storage') out.push(await storageKeys(api, e, c, since));
  if (!acts.length) out.push([{ id: `none:${e.id}`, s: 'blind', t: `The console can’t check this ${kindName(e.kind)}`, d: 'Check it by hand with the playbook’s page for that service' }]);
  const seen = new Set<string>();
  // “It no longer exists” once is enough
  return out.flat().filter((l) => l.t !== 'It no longer exists' || (!seen.has(l.t) && !!seen.add(l.t))).map((l) => ({ ...l, at: 'names', target: e.id }));
}

/** From when on the last cut had landed. Without cuts of the console, the time that somebody typed in */
export function lastCut(c: Case, since: string): string {
  const at = c.cuts.filter((k) => k.ran && k.state !== 'undone').flatMap((k) => Object.values(k.results).filter((r) => r.s === 'done' && r.at).map((r) => r.at!));
  return [since, ...at].sort().at(-1)!;
}
const seenAt = (r: Record<string, unknown>) => Date.parse(String(r.LastSeen ?? r.TimeGenerated ?? r.Timestamp ?? ''));
const LOGS: Record<string, [string, string, string]> = {
  'after-cut': ['The logs show nothing that they were still allowed to do', 'The logs show something that was still allowed', 'What they did after the cut'],
  'undo-azure': ['Nobody else changed Azure in a way that opens something again', 'Somebody made changes in Azure that can open something again', 'Changes in Azure that undo a cut'],
  'undo-entra': ['Nobody else changed Entra ID in a way that opens something again', 'Somebody made changes in Entra ID that can open something again', 'Changes in Entra ID that undo a cut'],
  'still-signing-in': ['Nobody signed in after the block', 'People signed in after the block', 'Sign-ins after the block'],
  'log-gap': ['The Azure activity log has no hole of more than three hours', 'The Azure activity log went quiet for a while', 'Holes in the Azure activity log'],
};
/** What the results of one hunt say. A source that couldn't look, or saw only a part, is said beside what the other one found. */
export function readLog(id: string, l: Finding[], landed: string): ProofLine[] {
  const [good, bad, what] = LOGS[id], name = (f: Finding) => (f.src === 'sentinel' ? 'Sentinel' : 'Defender XDR'), out: ProofLine[] = [], hits = l.filter((f) => f.state === 'hit'), at = 'logs' as const;
  const rows = hits.flatMap((f) => (f.table?.rows ?? []).map((r) => ({ r, f }))), cut = hits.some((f) => f.table?.cut);
  if (id === 'after-cut') {
    const of = (o: string) => rows.filter(({ r }) => r.Outcome === o), late = of('Allowed').filter(({ r }) => !(seenAt(r) <= Date.parse(landed) + LANDS)), early = of('Allowed').length - late.length, odd = rows.filter(({ r }) => r.Outcome !== 'Allowed' && r.Outcome !== 'Refused').length, refused = of('Refused').length;
    const planes = [...new Set(late.map(({ r }) => String(r.Plane ?? 'an unknown place')))];
    if (late.length) out.push({ id: `log:${id}`, at, s: 'open', t: bad, d: `${late.length} ${late.length === 1 ? 'row' : 'rows'} in ${some(planes)}, the last at ${utc(new Date(Math.max(...late.map(({ r }) => seenAt(r) || 0))).toISOString())}` });
    if (early || odd || cut) out.push({ id: `log:${id}:look`, at, s: 'look', t: 'Some of what they tried after the cut needs a look', d: [early && `${early} allowed before the last cut had landed`, odd && `${odd} failed or not finished, without a clear refusal`, cut && 'there are more rows than the console keeps'].filter(Boolean).join('; ') });
    if (!out.length && l.some((f) => f.state === 'hit' || f.state === 'none')) out.push({ id: `log:${id}`, at, s: 'shut', t: good, d: refused ? `They tried, and were refused: ${refused} ${refused === 1 ? 'row' : 'rows'}` : undefined });
  } else if (hits.length) {
    const last = Math.max(...rows.map(({ r }) => seenAt(r) || 0));
    out.push({ id: `log:${id}`, at, s: 'look', t: bad, d: `${hits.map((f) => `${f.n} ${f.n === 1 ? 'row' : 'rows'} in ${name(f)}`).join(' and ')}${last > 0 ? `, the last at ${utc(new Date(last).toISOString())}` : ''}. ${id === 'log-gap' ? 'For those hours, nobody knows' : 'Colleagues who helped with the cuts show up here too'}` });
  } else if (l.some((f) => f.state === 'none')) out.push({ id: `log:${id}`, at, s: 'shut', t: good });
  const why = [...l.filter((f) => f.state === 'blind' || f.state === 'error').map((f) => `${name(f)}: ${f.note ?? 'no reason given'}`), ...l.filter((f) => (f.state === 'none' || f.state === 'hit') && f.note).map((f) => `${name(f)}: ${f.note}`)];
  if (!l.length) why.push('Neither Sentinel nor Defender XDR can be searched here');
  if (why.length) out.push({ id: `log:${id}:gap`, at, s: 'blind', t: out.length ? `${what}: only part of the logs` : what, d: why.join(' ') });
  return out;
}
/** Hunts that a result can be read from, on the sources that have them */
async function readLogs(api: Api, src: Sources, c: Case, landed: string, step: () => void): Promise<ProofLine[]> {
  const ids = logHunts(c), out: ProofLine[][] = ids.map(() => []), stopped: ProofLine[] = [];
  // the window starts shortly before the cut and ends now, whatever the hunts are set to
  const near: Case = { ...c, from: new Date(Date.parse(c.cutAt!) - 6 * HOUR).toISOString(), to: new Date(Date.now() + HOUR).toISOString() };
  // a log that stopped looks like a log in which nothing happened
  if (src.use) {
    const t = 'Whether the logs still arrive';
    try {
      const got = new Set((await api.logs(src.use, 'Usage | where TimeGenerated > ago(1d) | distinct DataType', 'fresh')).rows.map((r) => String(r.DataType))), dry = ['AzureActivity', 'AuditLogs'].filter((x) => !got.has(x) && (src.tables.has(x) || src.unread));
      stopped.push(dry.length ? { id: 'log:fresh', at: 'logs', s: 'blind', t, d: `${dry.join(' and ')} had no row in the last day. Nothing found there means nothing` } : { id: 'log:fresh', at: 'logs', s: 'shut', t: 'The logs of Azure and Entra ID still arrive' });
    } catch (e) { stopped.push({ id: 'log:fresh', at: 'logs', s: 'blind', t, d: explain(e) }); }
  }
  await pool(ids.map((id, i) => ({ id, i })), 3, async ({ id, i }) => {
    const l: Finding[] = [];
    for (const side of ['sentinel', 'defender'] as const) {
      if (!(side === 'sentinel' ? src.use && HUNTS[id].s : src.defender && HUNTS[id].x)) continue;
      const f = await runHunt(api, near, src, id, side), old = getCase()?.findings.find((x) => x.hunt === id && x.src === side);
      l.push(f);
      putFinding({ ...f, verdict: old && old.n === f.n ? old.verdict : undefined });
    }
    out[i] = readLog(id, l, landed);
    step();
  });
  return [...out.flat(), ...stopped];
}
const logHunts = (c: Case) => ['after-cut', 'undo-azure', 'undo-entra', ...(c.cuts.some((k) => k.action === 'switch:k1' && k.ran && k.state !== 'undone') ? ['still-signing-in'] : []), 'log-gap'];

/** Which kinds of stolen token could still be alive. A managed identity's lives for about a day, and nobody can end it early. */
export function hold(c: Case, since: string): { until: string; mi: boolean } {
  const mi = c.entities.some((e) => inScope(e) && e.kind === 'mi') || c.cuts.some((k) => k.action === 'switch:k5' && k.ran && k.state !== 'undone');
  return { mi, until: new Date(Date.parse(lastCut(c, since)) + (mi ? 25 * HOUR : 90 * MIN)).toISOString() };
}
const PEOPLE: [string, string, string][] = [
  ['replay', 'A token taken before the cut was refused after it', 'The only direct proof. Take a token of a test account with the same rights before you cut, and try it again afterwards'],
  ['way-in', 'The way they got in is closed', 'Such as the leaked secret, the unpatched server or the stolen laptop'],
  ['traces', 'Somebody looked for what they left behind', 'New accounts, apps, trusts, rules, tasks and web shells'],
  ['beyond', 'Everything outside this tenant was checked too', 'Such as Active Directory, other clouds, GitHub, and what the stolen secrets open'],
];
/** The page of the playbook that shows how, for each question that only a person can answer */
export const HOW: Record<string, [string, string?]> = { replay: ['prove', 'replay-a-token-you-took-before-the-cut'], 'way-in': ['recover'], traces: ['sweep'], beyond: ['prove', 'exit-criteria'] };
function people(c: Case): ProofLine[] {
  const jobs = byHand(c), done = new Set(c.tasks.filter((t) => t.done).map((t) => t.id)), left = jobs.filter((j) => !done.has(j.id));
  return [
    ...(jobs.length ? [{ id: 'people:jobs', at: 'people' as const, s: left.length ? 'ask' as const : 'shut' as const, t: left.length ? `${left.length} of ${jobs.length} tasks for people are still open` : `All ${jobs.length} tasks for people are ticked off`, d: left.length ? some(left.map((j) => j.t), 4) : undefined }] : []),
    ...PEOPLE.map(([id, t, d]): ProofLine => ({ id: `people:${id}`, at: 'people', s: 'ask', t, d })),
  ];
}
/** Changes when a name is added, decided or cut, so an old check can't be taken for a new one. */
export const stamp = (c: Case) => JSON.stringify([c.entities.filter((e) => e.kind !== 'ip' && (inScope(e) || e.verdict === 'suspected')).map((e) => `${e.id}=${inScope(e)}`).sort(), c.cutAt ?? '', c.cuts.filter((k) => k.ran).map((k) => `${k.id}@${k.ran}:${k.state === 'undone'}:${Object.values(k.results).map((r) => r.at ?? '').sort().at(-1) ?? ''}`).sort()]);

export async function checkContainment(api: Api, had: Sources | null, onStep?: (done: number, all: number) => void): Promise<Proof> {
  const c = getCase()!, since = c.cutAt!, of = stamp(c), names = c.entities.filter((e) => inScope(e) && e.kind !== 'ip'), open = c.entities.filter((e) => e.verdict === 'suspected' && !e.caution && e.kind !== 'ip'), wide = c.cuts.filter((k) => k.action.startsWith('switch:') && k.ran && k.state !== 'undone');
  const all = names.length + wide.length + logHunts(c).length + 1;
  let n = 0;
  const step = () => onStep?.(++n, all);
  onStep?.(0, all);
  let blindSubs = '';
  const subs = await list<{ subscriptionId: string; displayName: string; state: string }>(api, 'arm', '/subscriptions?api-version=2022-12-01').then((l) => l.filter((s) => s.state !== 'Deleted').map((s) => (subNames.set(s.subscriptionId.toLowerCase(), s.displayName), { id: s.subscriptionId, name: s.displayName })), (e) => ((blindSubs = explain(e)), []));
  step();
  const byName: ProofLine[][] = names.map(() => []), bySwitch: ProofLine[] = [];
  await pool(names.map((e, i) => ({ e, i })), 3, async ({ e, i }) => { byName[i] = await oneName(api, e, c, since, subs); step(); });
  await pool(wide, 2, async (k) => {
    const l = await look(api, k).catch((e) => [{ t: '', ok: null, d: explain(e) }]), bad = l.filter((x) => x.ok === false), dim = l.filter((x) => x.ok === null), say = (x: typeof l) => some(x.map((y) => [y.t && `Not so: ${y.t}`, y.d].filter(Boolean).join('. ')));
    bySwitch.push({ id: k.id, at: 'names', s: bad.length ? 'open' : dim.length ? 'blind' : 'shut', t: `${k.t}: ${bad.length ? 'no longer holds' : dim.length ? 'couldn’t be read back' : 'still in place'}`, d: bad.length ? say(bad) : dim.length ? dim.map((x) => x.d).filter(Boolean).join('. ') : undefined });
    step();
  });
  const src = had ?? (await findSources(api)), landed = lastCut(c, since), logs = await readLogs(api, src, c, landed, step);
  const h = hold(c, since), at = now();
  const lines: ProofLine[] = [
    ...(open.length ? [{ id: 'suspects', at: 'names' as const, s: 'open' as const, t: `${open.length} ${open.length === 1 ? 'name on the board is' : 'names on the board are'} still undecided`, d: `${some(open.map((e) => e.name))}. Say whether each one is compromised or fine` }] : []),
    ...(blindSubs ? [{ id: 'subs', at: 'names' as const, s: 'blind' as const, t: 'The list of your subscriptions', d: blindSubs }] : []),
    ...byName.flat(), ...bySwitch.sort((a, b) => a.id.localeCompare(b.id)), ...logs,
    at >= h.until ? { id: 'hold', at: 'time', s: 'shut', t: 'Tokens stolen before the last cut have run out', d: `That was at ${utc(h.until)}, ${h.mi ? '25 hours, because of the managed identities' : '90 minutes'} after the last cut. A token lifetime policy of your own can make it a day` } : { id: 'hold', at: 'time', s: 'wait', until: h.until, t: `Tokens stolen before the last cut can live until ${utc(h.until)}`, d: `${h.mi ? '25 hours after the last cut, because a managed identity’s token lives for about a day' : '90 minutes after the last cut'}. Check again after that` },
    ...people(c),
  ];
  const p: Proof = { at, who: api.me.name, since, of, subs: subs.map((s) => s.name), logs: [...(src.use ? [`Sentinel (${src.use.name})`] : []), ...(src.defender ? ['Defender XDR'] : [])], lines };
  if (getCase()?.id !== c.id) return p; // somebody opened another case in the meantime
  edit(() => ({ proof: p }));
  const v = verdict(getCase()!)!;
  log('check', `Containment check: ${v.t}`, { d: v.d, bad: v.level === 'open' });
  return p;
}

// ---------- what it adds up to ----------
const sig = (l: ProofLine) => `${l.s}|${l.t}|${l.d ?? ''}`;
/** Waiting can't be argued away */
export const answerable = (l: ProofLine) => l.s !== 'shut' && l.s !== 'wait' && l.id !== 'people:jobs' && l.id !== 'suspects';
export const answerTo = (c: Case, l: ProofLine) => { const a = c.answers?.[l.id]; return a && answerable(l) && a.sig === sig(l) ? a : undefined; };
export function answer(l: ProofLine, why: string, who: string) {
  const w = why.trim().slice(0, 500);
  if (!w || !answerable(l)) return;
  edit((c) => ({ answers: { ...c.answers, [l.id]: { sig: sig(l), why: w, who, at: now() } } }));
  log('note', `Containment check, settled by hand: ${name(getCase()!, l)}${l.t}`, { d: w });
}
export function unanswer(l: ProofLine) {
  edit((c) => { const { [l.id]: _, ...rest } = c.answers ?? {}; return { answers: rest }; });
  log('note', `Containment check, open again: ${name(getCase()!, l)}${l.t}`);
}
const name = (c: Case, l: ProofLine) => { const e = c.entities.find((x) => x.id === l.target); return e ? `${e.name}: ` : ''; };
/** The tasks for people are ticked elsewhere, so that line is read from the case and not from the check */
export const linesOf = (c: Case): ProofLine[] => { const j = people(c).filter((l) => l.id === 'people:jobs'); return (c.proof?.lines ?? []).flatMap((l) => (l.id === 'people:jobs' ? j : [l])); };
export type Level = 'old' | 'open' | 'look' | 'rest' | 'done';
export interface Verdict { level: Level; t: string; d: string; left: Record<ProofState, number> }
export function verdict(c: Case, at = Date.now()): Verdict | undefined {
  const p = c.proof;
  if (!p) return undefined;
  const left = { shut: 0, open: 0, look: 0, blind: 0, ask: 0, wait: 0 };
  for (const l of linesOf(c)) if (!answerTo(c, l)) left[l.s]++;
  const n = (k: ProofState, one: string, many: string) => (left[k] ? [`${left[k]} ${left[k] === 1 ? one : many}`] : []), over = linesOf(c).some((l) => l.s === 'wait' && Date.parse(l.until ?? '') <= at);
  const rest = [...n('look', 'result in the logs needs a look', 'results in the logs need a look'), ...n('blind', 'thing couldn’t be read', 'things couldn’t be read'), ...n('ask', 'thing only a person can confirm', 'things only a person can confirm'), ...n('wait', 'waiting time isn’t over', 'waiting times aren’t over')], more = rest.length ? ` Also to settle: ${rest.join(', ')}.` : '';
  if (p.of !== stamp(c)) return { level: 'old', left, t: 'Something changed since the last check', d: 'A name or a cut was added or changed. Check again before you tell anyone that it’s contained.' };
  if (left.open) return { level: 'open', left, t: 'Not contained yet', d: `${left.open} ${left.open === 1 ? 'thing is' : 'things are'} still open.${more}` };
  if (over) return { level: 'old', left, t: 'The waiting time is over', d: 'Old tokens have run out. Check once more, so that the logs cover the whole wait.' };
  if (left.look) return { level: 'look', left, t: 'Nothing is known to be open, but the logs need a look', d: `${rest.join(', ')}.` };
  if (rest.length) return { level: 'rest', left, t: 'No way in was found. It isn’t proven yet', d: `Still to settle: ${rest.join(', ')}.` };
  const said = linesOf(c).filter((l) => l.s !== 'ask' && answerTo(c, l)).length;
  return { level: 'done', left, t: 'Contained, as far as this check can see', d: `Everything that was read is closed, the waiting time is over, and people confirmed the rest.${said ? ` ${said} ${said === 1 ? 'line was' : 'lines were'} settled by hand, with a reason.` : ''}` };
}

// ---------- for the customer ----------
export const GROUPS: [ProofLine['at'], string, string][] = [['names', 'What the attacker’s names can still do', 'Read afresh from Microsoft, whoever made the cuts.'], ['logs', 'What the logs show since the cut', 'Logs can arrive many minutes late, some later still.'], ['time', 'Old tokens', 'Some stolen tokens can’t be ended. They have to run out.'], ['people', 'What only a person can confirm', 'No console can see these. Write down how you know.']];
export const WORD: Record<ProofState, string> = { shut: 'Closed', open: 'Open', look: 'Needs a look', blind: 'Couldn’t be read', ask: 'To be confirmed', wait: 'Waiting' };
/** The word at the end of a line. “Closed” fits a way in, not a search */
export const word = (l: ProofLine) => (l.s === 'shut' && l.at !== 'names' ? { logs: l.id === 'log:fresh' ? 'Yes' : 'Nothing found', time: 'Over', people: 'Done' }[l.at] : WORD[l.s]);
export const LIMITS = ['It covers the names on this case’s list. An account that nobody noticed isn’t on it.', 'It covers only what the person who ran it may see. A subscription that isn’t listed here wasn’t checked.', 'It shows the state at the time above, not what happens afterwards.', 'It can’t say what was copied before the cut. Secrets that were read have to be replaced.'];
const esc = (s: string) => s.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
export const target = (c: Case, l: ProofLine) => c.entities.find((e) => e.id === l.target);
/** A page of its own that a customer can open, print or save as PDF. It loads nothing and runs nothing. */
export function proofHtml(c: Case): string {
  const p = c.proof!, v = verdict(c)!, tone = { old: '#8a5a00', open: '#a52a14', look: '#8a5a00', rest: '#8a5a00', done: '#1c6b45' }[v.level];
  const row = (l: ProofLine, i: number, all: ProofLine[]) => { const a = answerTo(c, l), e = all[i - 1]?.target === l.target ? undefined : target(c, l); return `<tr><td>${e ? `<b>${esc(e.name)}</b><br><small>${esc(kindName(e.kind))}</small>` : ''}</td><td>${esc(l.t)}${l.d ? `<br><small>${esc(l.d)}</small>` : ''}${a ? `<br><small><b>${esc(a.who)}, ${utc(a.at)}:</b> ${esc(a.why)}</small>` : ''}</td><td class="${a ? 'said' : l.s}">${a ? (l.s === 'ask' ? 'Confirmed by a person' : `${word(l)}, settled by a person`) : word(l)}</td></tr>`; };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(`Containment check: ${c.tenantName}`)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;color:#1a1a1a;background:#fff;max-width:60rem;margin:2.5rem auto;padding:0 1.25rem}h1{font-size:1.6rem;margin:0}h2{font-size:1.15rem;margin:2rem 0 .25rem}p{margin:.4rem 0}small{color:#555}.v{border:2px solid ${tone};border-radius:10px;padding:1rem 1.25rem;margin:1.25rem 0}.v b{font-size:1.25rem;color:${tone}}table{width:100%;border-collapse:collapse;margin-top:.5rem}td{border-top:1px solid #ddd;padding:.5rem .75rem .5rem 0;vertical-align:top;overflow-wrap:anywhere}td:first-child{width:27%}td:last-child{width:9.5rem;font-weight:600}.shut,.said{color:#1c6b45}.open{color:#a52a14}.look,.blind,.ask,.wait{color:#8a5a00}.sign td{height:3rem;width:auto!important;font-weight:400}@media print{body{margin:0;max-width:none}tr{break-inside:avoid}}</style></head>
<body><h1>Containment check</h1><p>${esc(c.name)}, ${esc(c.tenantName)}</p>${c.demo ? '<p><b>Practice case with made-up data.</b></p>' : ''}
<div class="v"><b>${esc(v.t)}</b><p>${esc(v.d)}</p></div>
<p>Checked at ${utc(p.at)} by ${esc(p.who)}. Access was cut from ${utc(p.since)}.</p>
<p>Subscriptions that were read: ${p.subs.length ? esc(p.subs.join(', ')) : 'none'}. Logs that were searched: ${p.logs.length ? esc(p.logs.join(', ')) : 'none'}.</p>
${GROUPS.map(([k, t, d]) => { const l = linesOf(c).filter((x) => x.at === k); return l.length ? `<h2>${esc(t)}</h2><small>${esc(d)}</small><table>${l.map(row).join('')}</table>` : ''; }).join('\n')}
<h2>What this check doesn’t say</h2><ul>${LIMITS.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
<h2>Signed by two people</h2><table class="sign"><tr><td>Name</td><td>Signature</td><td>Date</td></tr><tr><td>Name</td><td>Signature</td><td>Date</td></tr></table>
</body></html>`;
}
