import { ACTIONS, actionById, blockOff, blocksOn, makesBlock, sameBlock, switchById, type Plan } from './actions';
import { ApiError, NoAnswer, explain, type Answer, type Api } from './api';
import { edit, getCase, live, log, note, now, patchCut, putFinding, saveNow, settle } from './case';
import { HUNTS, runHunt, type Sources } from './hunts';
import { pool } from './pool';
import { guard, withoutProtected } from './safety';
import type { Call, Change, Check, Cut, Entity } from './types';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const say = (c: Call) => `${c.m} ${{ arm: 'management.azure.com', graph: 'graph.microsoft.com', mde: 'api.security.microsoft.com' }[c.plane]}${c.u}`;
export { live };
/** A change without an answer may have gone through, so it can be put back too. */
export const undoable = (c: Cut) => c.changes.filter((x) => x.undo?.length && ['done', 'unknown'].includes(c.results[x.id]?.s ?? ''));

function toCut(id: string, action: string, target: string, p: Plan, old?: Cut): Cut {
  const { changes, kept } = withoutProtected(p.changes);
  return { id, action, target, t: p.t, feels: p.feels, lands: p.lands, leaves: p.leaves, warn: [...(p.warn ?? []), ...kept.map((k) => `${k} is protected and was left out.`)], changes, on: old?.on ?? true, state: changes.length ? 'ready' : 'nothing', results: {}, checks: [], planned: now(), owner: old?.owner };
}
/** What gets a plan: everything confirmed, and whatever somebody picked to be cut as a precaution */
export const inScope = (e: Entity) => e.verdict === 'confirmed' || (!!e.caution && e.verdict !== 'cleared');
/** Reads the current state of everything confirmed and writes down what each cut would change. Sends nothing but reads. */
export async function makePlans(api: Api, onStep?: (done: number, all: number) => void): Promise<void> {
  const c = getCase();
  if (!c) return;
  const jobs = c.entities.filter(inScope).flatMap((e) => ACTIONS.filter((a) => a.kinds.includes(e.kind)).map((a) => ({ e, a })));
  const wanted = new Set(jobs.map(({ e, a }) => `${a.id}:${e.id}`));
  edit((x) => ({ cuts: x.cuts.filter((k) => k.ran || k.action.startsWith('switch') || wanted.has(k.id)) }));
  let n = 0;
  await pool(jobs, 4, async ({ e, a }) => {
    const id = `${a.id}:${e.id}`, old = getCase()?.cuts.find((k) => k.id === id);
    if (!old?.ran || old.state === 'undone') {
      let cut: Cut;
      try {
        const p = await a.plan(api, e, getCase()!);
        cut = toCut(id, a.id, e.id, p, old);
        if (!old) cut.on = a.auto && !p.pass;
      } catch (err) {
        cut = { id, action: a.id, target: e.id, t: `${a.t}: ${e.name}`, feels: '', lands: '', changes: [], on: false, state: 'failed', results: {}, checks: [], planned: now(), warn: [`Couldn’t read the current state. ${explain(err)}`] };
      }
      edit((x) => ({ cuts: [...x.cuts.filter((k) => k.id !== id), cut] }));
    }
    onStep?.(++n, jobs.length);
  });
}
export async function planSwitch(api: Api, sid: string): Promise<string> {
  const id = `switch:${sid}`, cut = toCut(id, id, 'tenant', await switchById[sid].plan(api, getCase()!));
  edit((x) => ({ cuts: [...x.cuts.filter((k) => k.id !== id), cut] }));
  return id;
}
export const phaseOf = (c: Cut) => (c.action.startsWith('switch') ? 0 : (actionById[c.action]?.phase ?? 9));

type Sent = Answer<{ id?: string; responses?: { status: number }[] }>;
const pause = (api: Api, s: number) => wait(api.kind === 'demo' ? s * 20 : s * 1000);
/** Makes K1's policy once. After a server error or a lost answer, it looks whether the policy is there before it asks a second time. */
async function sendBlock(api: Api, ch: Change): Promise<Sent & { had?: boolean }> {
  guard(ch.call, ch.who);
  const find = async () => (await blocksOn(api)).k1.find((p) => sameBlock(p, ch.call)), had = await find().catch(() => undefined);
  if (had) return { body: { id: had.id }, status: 200, rid: '', had: true };
  for (let n = 0; ; n++) {
    try { return await api.send(ch.call, ch.who); } catch (e) {
      if (!(e instanceof NoAnswer) && !(e instanceof ApiError && e.status >= 500)) throw e;
      let read = false;
      for (const s of [2, 5, 10]) {
        await pause(api, s);
        const made = await find().then((p) => ((read = true), p), () => undefined);
        if (made) return { body: { id: made.id }, status: 200, rid: e instanceof ApiError ? e.rid : '' };
      }
      if (n || !read) throw new NoAnswer(`Microsoft answered with an error, and the block ${read ? 'isn’t in the list of policies yet' : 'couldn’t be looked up'}`);
    }
  }
}
async function apply(api: Api, cut: Cut, ch: Change) {
  const before = getCase()?.cuts.find((c) => c.id === cut.id)?.results[ch.id]?.lost;
  const mark = (r: Cut['results'][string]) => patchCut(cut.id, (c) => ({ results: { ...c.results, [ch.id]: r } }));
  mark({ s: 'running' });
  await note(cut.id, ch.id); // written down before it is sent, so that a page that dies can say what it sent
  const end = (r: Cut['results'][string], d: string, more: { bad?: boolean; rid?: string } = {}) => { mark({ ...r, at: now() }); void note(cut.id, ch.id, log('change', ch.t, { d, call: say(ch.call), ...more })); };
  try {
    const a: Sent & { had?: boolean } = makesBlock(ch.call) ? await sendBlock(api, ch) : await api.send(ch.call, ch.who), bad = a.body?.responses?.filter((r) => r.status >= 400 && r.status !== 404).length ?? 0; // somebody who no longer exists can't be signed out
    if (bad) throw new ApiError(207, 'PartlyDone', `${bad} of ${a.body.responses!.length} people in this group couldn’t be signed out`, a.rid);
    end({ s: 'done', rid: a.rid, made: typeof a.body?.id === 'string' ? a.body.id : undefined }, a.had ? 'It was on already, so no second one was made' : `${ch.was ?? ''} → ${ch.now ?? 'Changed'}`, { rid: a.rid });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404 && ch.call.m === 'DELETE') {
      // an earlier try got no clear answer, so it was most likely ours, and undo has to bring it back
      const ours = e.again || before;
      return end({ s: ours ? 'done' : 'gone' }, ours ? `${ch.was ?? ''} → ${ch.now ?? 'Changed'}. An earlier try got no clear answer, and it is gone now` : 'It was already gone', { rid: e.rid });
    }
    const why = explain(e);
    const rid = e instanceof ApiError ? e.rid : undefined;
    end({ s: e instanceof NoAnswer ? 'unknown' : 'failed', e: why, rid, ...(before ? { lost: true } : {}) }, why, { bad: true, rid });
  }
}
/** Runs approved cuts as one window: everything in a phase at once, phases in order, then checks what landed. `sent` is called before the checks, which can take a while. */
export async function runCuts(api: Api, ids: string[], sent?: () => void): Promise<void> {
  const pick = () => getCase()!.cuts.filter((c) => ids.includes(c.id));
  edit((c) => ({ cutAt: c.cutAt ?? now() }));
  log('cut', `${ids.length} cut${ids.length === 1 ? '' : 's'} started`, { d: pick().map((c) => c.t).join('; ') });
  for (const phase of [...new Set(pick().map(phaseOf))].sort((a, b) => a - b))
    await pool(pick().filter((c) => phaseOf(c) === phase), 4, async (c) => {
      patchCut(c.id, { state: 'running', stopped: undefined, ran: now(), checks: [], results: Object.fromEntries(live(c).map((x) => [x.id, { s: 'waiting' as const }])) });
      await saveNow();
      await pool(live(c), actionById[c.action]?.seq ? 1 : 5, (x) => apply(api, c, x));
      patchCut(c.id, (x) => ({ state: settle(x) }));
    });
  sent?.();
  await pool(pick(), 4, (c) => verify(api, c.id));
}
/**
 * Reads the state again and cuts what is still there or has come back. What already worked is left alone,
 * and undo still leads back to the state before the first cut, so nothing that appeared later is ever given back.
 */
export async function retry(api: Api, id: string, sent?: () => void) {
  const c = getCase()!.cuts.find((x) => x.id === id)!, e = target(c), worked = (x: Change) => ['done', 'gone'].includes(c.results[x.id]?.s ?? '');
  const lost = (x: Change) => c.results[x.id]?.s === 'unknown' || !!c.results[x.id]?.lost;
  patchCut(id, { state: 'running', stopped: undefined, checks: [] });
  // K1 is planned anew only when it never went out, because an emergency account may have been named since. K5 always is, to find what came back
  const sw = c.action === 'switch:k5' || (c.action === 'switch:k1' && !live(c).some(worked)) ? switchById[c.action.slice(7)] : undefined;
  const plan = await (sw ? sw.plan(api, getCase()!) : e && !c.action.startsWith('switch:') ? actionById[c.action].plan(api, e, getCase()!) : Promise.resolve(null)).catch(() => null);
  let todo = live(c).filter((x) => !worked(x));
  if (plan) {
    const now = withoutProtected(plan.changes).changes.filter((x) => !c.changes.some((o) => o.id === x.id && o.off)), back = now.some((x) => !x.always && !x.off && (!c.changes.some((o) => o.id === x.id) || worked(x)));
    todo = now.filter((x) => (x.always ? back || !worked(x) : true)).map((x) => { const o = c.changes.find((y) => y.id === x.id); return !o ? { ...x, was: `${x.was ?? 'There'}, added after the cut`, undo: [] } : worked(o) ? { ...x, undo: o.undo, was: o.was } : x; });
    // a change that failed and isn't needed any more, because somebody else made it
    todo = todo.filter((x) => !x.off || !c.changes.some((o) => o.id === x.id));
  }
  const again = new Set(todo.map((x) => x.id)), kept = c.changes.filter((x) => !again.has(x.id)).map((x) => (worked(x) || x.off || !plan ? x : { ...x, gone: lost(x) ? ('done' as const) : ('gone' as const) })); // sent without an answer, and it shows now: that was us, so undo keeps it
  patchCut(id, { changes: [...kept.map((x) => { const { gone: _, ...y } = x as Change & { gone?: string }; return y; }), ...todo], results: Object.fromEntries([...kept.map((x) => [x.id, 'gone' in x ? { s: x.gone } : c.results[x.id]]), ...todo.filter((x) => !x.off).map((x) => [x.id, { s: 'waiting' as const, ...(lost(x) ? { lost: true } : {}) }])].filter(([, r]) => r)) });
  await saveNow();
  await pool(todo.filter((x) => !x.off), actionById[c.action]?.seq ? 1 : 5, (x) => apply(api, { ...c, id }, x));
  patchCut(id, (x) => ({ state: settle(x) }));
  sent?.();
  await verify(api, id);
}
const target = (c: Cut): Entity | undefined => getCase()?.entities.find((e) => e.id === c.target);
export async function look(api: Api, c: Cut): Promise<Check[]> {
  if (c.action.startsWith('switch:')) return switchById[c.action.slice(7)].check(api, getCase()!, c);
  const e = target(c);
  return e ? actionById[c.action].check(api, e, c) : [];
}
/** New keys and passwords can't be read back, so a check says nothing about them. */
const unseen = (x: Change) => !!x.always && !['sessions', 'nsg'].includes(x.id);
/** Reads the state back. A command that returned no error isn't proof, so this is what counts. */
export async function verify(api: Api, id: string, tries = [0, 3, 8, 15, 30]): Promise<boolean> {
  let checks: Check[] = [];
  for (const s of tries) {
    if (s) await wait(api.kind === 'demo' ? 400 : s * 1000);
    const c = getCase()?.cuts.find((x) => x.id === id);
    if (!c || c.state === 'failed' || c.state === 'undone') return false;
    checks = await look(api, c).catch((e) => [{ t: 'Couldn’t read the state back', ok: null, d: explain(e) }]);
    patchCut(id, { checks });
    // waiting helps when a change needs a moment to show. It doesn't help when a change was refused
    if (c.state !== 'done' || checks.every((x) => x.ok !== false && !x.soon)) break;
  }
  // an answer that got lost on the way doesn't matter any more once the change can be seen in the tenant: all of the cut, or this one by its name
  const all = checks.length > 0 && checks.every((x) => x.ok), own = new Set(checks.filter((x) => x.ok).map((x) => x.t));
  patchCut(id, (x) => {
    const seen = x.changes.filter((ch) => x.results[ch.id]?.s === 'unknown' && !unseen(ch) && (all || own.has(ch.t)));
    if (!seen.length) return {};
    const results = { ...x.results, ...Object.fromEntries(seen.map((ch) => [ch.id, { ...x.results[ch.id], s: 'done' as const, e: undefined }])) }, state = x.state === 'partly' ? settle({ ...x, results }) : x.state;
    return { results, state, ...(state === 'done' ? { stopped: undefined } : {}) };
  });
  const c = getCase()?.cuts.find((x) => x.id === id), held = checks.every((x) => x.ok !== false);
  if (c && checks.length) log('check', held ? `Checked: ${c.t}` : `Did not hold: ${c.t}`, { d: checks.map((x) => `${x.t}: ${x.ok ? 'yes' : x.ok === null ? 'can’t tell' : 'no'}`).join('; '), bad: !held });
  return held;
}
/** After a reload: a cut that went out but was never read back would say “Checking” for good. */
export const readBack = (api: Api) => pool((getCase()?.cuts ?? []).filter((c) => c.ran && !c.checks.length && (c.state === 'done' || c.state === 'partly')), 4, (c) => verify(api, c.id));
/** Giving back something that is there already, or deleting something that is gone, is what undo wanted. */
const isBack = (e: unknown, u: Call) => e instanceof ApiError && (u.m === 'DELETE' ? e.status === 404 : /\/(?:roleAssignments|appRoleAssignments|oauth2PermissionGrants|roleEligibilityScheduleRequests)\b/i.test(u.u) && /RoleAssignmentExists|assigned already exists|entry already exists|conflicting object/i.test(`${e.code} ${e.message}`));
/** Switches K1's policy off and reads back whether everybody can sign in again. */
async function undoBlock(api: Api, ch: Change, made?: string): Promise<{ left?: string; n: number; note?: Check }> {
  const at = made ?? /\/policies\/([0-9a-f-]{36})$/i.exec(ch.undo![0].u)?.[1], ids = at ? [at] : (await blocksOn(api)).k1.filter((p) => sameBlock(p, ch.call)).map((p) => p.id);
  for (const id of ids) await api.send(blockOff(id));
  for (const s of [0, 3, 8, 15]) {
    if (s) await pause(api, s);
    const on = await blocksOn(api).catch(() => undefined);
    if (!on) continue;
    if (!on.k1.length) return { n: 0, note: on.other.length ? { t: `The console’s block is off, but another policy is still on: ${on.other.map((p) => p.displayName).join(', ')}`, ok: false, d: 'The console didn’t make it. Look at it in the Entra admin center, under Conditional Access' } : undefined };
    if (s === 15 || !on.k1.some((p) => ids.includes(p.id))) return { n: on.k1.length, left: on.k1[0].id };
  }
  return { n: 0, note: { t: 'The block was switched off, but the list of policies couldn’t be read back', ok: null, d: 'Look in the Entra admin center, under Conditional Access, whether a policy that starts with IR-01 is still on' } };
}
export async function undo(api: Api, id: string): Promise<void> {
  const c = getCase()!.cuts.find((x) => x.id === id)!;
  let bad = 0;
  const notes: Check[] = [];
  await pool(undoable(c).reverse(), actionById[c.action]?.seq ? 1 : 5, async (ch) => {
    // the request as it goes out, with the ID of what the cut made. The timeline shows this one too
    const made = c.results[ch.id]?.made, real = ch.undo!.map((u) => (made ? { ...u, u: u.u.replace('{id}', () => made) } : u));
    try {
      if (makesBlock(ch.call)) {
        const b = await undoBlock(api, ch, made);
        if (b.left) {
          bad++;
          const e = `Still on. ${b.n === 1 ? 'A policy' : `${b.n} policies`} named “IR-01 Block all user sign-ins” still ${b.n === 1 ? 'blocks' : 'block'} everyone. Undo it again to switch ${b.n === 1 ? 'that one' : 'the next one'} off.`;
          patchCut(id, (x) => ({ results: { ...x.results, [ch.id]: { ...x.results[ch.id], s: 'done', made: b.left, e } } }));
          log('undo', ch.t, { d: e, bad: true, call: say(blockOff(b.left)) });
          return;
        }
        if (b.note) notes.push(b.note), log('undo', b.note.t, { d: b.note.d, bad: true });
      } else for (const u of real) await api.send(u).catch((e) => { if (!isBack(e, u)) throw e; });
      patchCut(id, (x) => ({ results: { ...x.results, [ch.id]: { s: 'waiting' } } }));
      log('undo', ch.t, { d: `${ch.now} → ${ch.was}`, call: say(real[0]) });
    } catch (e) {
      bad++;
      patchCut(id, (x) => ({ results: { ...x.results, [ch.id]: { ...x.results[ch.id], e: `Couldn’t undo: ${explain(e)}` } } }));
      log('undo', ch.t, { d: explain(e), bad: true, call: say(real[0]) });
    }
  });
  if (!bad) patchCut(id, { state: 'undone', stopped: undefined, checks: notes });
}

// ---------- standing guard ----------
export interface Guard { on: boolean; /** when everything could last be read */ last?: string; back: number; /** cuts and searches that the last round couldn't read, so nobody knows about them */ blind: number }
let guardState: Guard = { on: false, back: 0, blind: 0 }, timer: ReturnType<typeof setTimeout> | undefined, tick = 0;
const subs = new Set<() => void>();
export const getGuard = () => guardState;
export const onGuard = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const setGuard = (g: Partial<Guard>) => ((guardState = { ...guardState, ...g }), subs.forEach((f) => f()));
const WATCH = ['undo-azure', 'undo-entra', 'after-cut'];
/** After the cut: read every change back each minute, and ask the logs every few minutes whether somebody is undoing it. */
export async function patrol(api: Api, src: Sources | null): Promise<void> {
  let back = 0, blind = 0;
  const sides = (['sentinel', 'defender'] as const).filter((x) => (x === 'sentinel' ? src?.use : src?.defender));
  for (const c of getCase()?.cuts.filter((x) => x.state === 'done' || x.state === 'partly') ?? []) {
    const was = c.checks, is = await look(api, c).catch(() => (blind++, was));
    for (const k of is) if (k.ok === false) { back++; if (was.find((w) => w.t === k.t)?.ok !== false) log('watch', `It’s back: ${k.t}`, { d: c.t, bad: true }); }
    if (JSON.stringify(is) !== JSON.stringify(was)) patchCut(c.id, { checks: is });
  }
  if (src && tick++ % 3 === 0) for (const h of WATCH) for (const side of sides) {
    const f = await runHunt(api, getCase()!, src, h, side), old = getCase()!.findings.find((x) => x.hunt === h && x.src === side);
    if (f.state === 'hit' && f.n > (old?.n ?? 0)) log('watch', 'The logs show activity after the cut', { d: `${f.n} rows`, bad: true });
    if (f.state === 'error' && old?.state !== 'error') log('watch', `Couldn’t search the logs: ${HUNTS[h].t}`, { d: f.note, bad: true });
    putFinding({ ...f, verdict: old && f.n === old.n ? old.verdict : undefined });
  }
  // the logs are asked every third round, so a search that failed counts until the next one
  blind += getCase()?.findings.filter((f) => WATCH.includes(f.hunt) && sides.includes(f.src) && f.state === 'error').length ?? 0;
  setGuard({ ...(blind ? {} : { last: now() }), back, blind });
}
export function startGuard(api: Api, src: Sources | null, every = 60_000) {
  clearTimeout(timer);
  tick = 0;
  setGuard({ on: true });
  const go = async () => { await patrol(api, src).catch(() => setGuard({ blind: 1 })); if (guardState.on) timer = setTimeout(go, every); };
  void go();
}
export function stopGuard() {
  clearTimeout(timer);
  setGuard({ on: false });
}
