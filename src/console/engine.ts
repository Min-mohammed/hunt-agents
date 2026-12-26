import { ACTIONS, actionById, switchById, type Plan } from './actions';
import { ApiError, NoAnswer, explain, type Api } from './api';
import { edit, getCase, log, now, patchCut, putFinding } from './case';
import { HUNTS, runHunt, type Sources } from './hunts';
import { pool } from './pool';
import { withoutProtected } from './safety';
import type { Call, Change, Check, Cut, Entity } from './types';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const say = (c: Call) => `${c.m} ${c.plane === 'arm' ? 'management.azure.com' : 'graph.microsoft.com'}${c.u}`;
export const live = (c: Cut) => c.changes.filter((x) => !x.off);
export const undoable = (c: Cut) => c.changes.filter((x) => x.undo?.length && c.results[x.id]?.s === 'done');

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
        cut = toCut(id, a.id, e.id, await a.plan(api, e, getCase()!), old);
        if (!old) cut.on = a.auto;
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

async function apply(api: Api, cut: Cut, ch: Change) {
  const mark = (r: Cut['results'][string]) => patchCut(cut.id, (c) => ({ results: { ...c.results, [ch.id]: r } }));
  mark({ s: 'running' });
  try {
    const a = await api.send<{ id?: string; responses?: { status: number }[] }>(ch.call, ch.who), bad = a.body?.responses?.filter((r) => r.status >= 400 && r.status !== 404).length ?? 0; // somebody who no longer exists can't be signed out
    if (bad) throw new ApiError(207, 'PartlyDone', `${bad} of ${a.body.responses!.length} people in this group couldn’t be signed out`, a.rid);
    mark({ s: 'done', at: now(), rid: a.rid, made: typeof a.body?.id === 'string' ? a.body.id : undefined });
    log('change', ch.t, { d: `${ch.was ?? ''} → ${ch.now ?? 'Changed'}`, call: say(ch.call), rid: a.rid });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404 && ch.call.m === 'DELETE') {
      mark({ s: 'gone', at: now() });
      return log('change', ch.t, { d: 'It was already gone', call: say(ch.call), rid: e.rid });
    }
    const why = explain(e);
    mark({ s: e instanceof NoAnswer ? 'unknown' : 'failed', e: why, at: now(), rid: e instanceof ApiError ? e.rid : undefined });
    log('change', ch.t, { d: why, bad: true, call: say(ch.call), rid: e instanceof ApiError ? e.rid : undefined });
  }
}
const settle = (c: Cut): Cut['state'] => {
  const r = live(c).map((x) => c.results[x.id]?.s), ok = r.filter((s) => s === 'done' || s === 'gone').length;
  return ok === r.length ? 'done' : ok || r.includes('unknown') ? 'partly' : 'failed';
};
/** Runs approved cuts as one window: everything in a phase at once, phases in order, then checks what landed. `sent` is called before the checks, which can take a while. */
export async function runCuts(api: Api, ids: string[], sent?: () => void): Promise<void> {
  const pick = () => getCase()!.cuts.filter((c) => ids.includes(c.id));
  edit((c) => ({ cutAt: c.cutAt ?? now() }));
  log('cut', `${ids.length} cut${ids.length === 1 ? '' : 's'} started`, { d: pick().map((c) => c.t).join('; ') });
  for (const phase of [...new Set(pick().map(phaseOf))].sort((a, b) => a - b))
    await pool(pick().filter((c) => phaseOf(c) === phase), 4, async (c) => {
      patchCut(c.id, { state: 'running', ran: now(), checks: [], results: Object.fromEntries(live(c).map((x) => [x.id, { s: 'waiting' as const }])) });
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
  patchCut(id, { state: 'running', checks: [] });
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
  const again = new Set(todo.map((x) => x.id)), kept = c.changes.filter((x) => !again.has(x.id)).map((x) => (worked(x) || x.off || !plan ? x : { ...x, gone: true }));
  patchCut(id, { changes: [...kept, ...todo], results: Object.fromEntries([...kept.map((x) => [x.id, 'gone' in x ? { s: 'gone' as const } : c.results[x.id]]), ...todo.filter((x) => !x.off).map((x) => [x.id, { s: 'waiting' as const }])].filter(([, r]) => r)) });
  await pool(todo.filter((x) => !x.off), actionById[c.action]?.seq ? 1 : 5, (x) => apply(api, { ...c, id }, x));
  patchCut(id, (x) => ({ state: settle(x) }));
  sent?.();
  await verify(api, id);
}
const target = (c: Cut): Entity | undefined => getCase()?.entities.find((e) => e.id === c.target);
async function look(api: Api, c: Cut): Promise<Check[]> {
  if (c.action.startsWith('switch:')) return switchById[c.action.slice(7)].check(api, getCase()!, c);
  const e = target(c);
  return e ? actionById[c.action].check(api, e, c) : [];
}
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
    if (c.state !== 'done' || checks.every((x) => x.ok !== false)) break;
  }
  // an answer that got lost on the way doesn't matter any more once the change can be seen in the tenant
  if (checks.length && checks.every((x) => x.ok)) patchCut(id, (x) => { const results = Object.fromEntries(Object.entries(x.results).map(([k, r]) => [k, r.s === 'unknown' ? { ...r, s: 'done' as const, e: undefined } : r])); return { results, ...(x.state === 'partly' ? { state: settle({ ...x, results }) } : {}) }; });
  const c = getCase()?.cuts.find((x) => x.id === id), held = checks.every((x) => x.ok !== false);
  if (c && checks.length) log('check', held ? `Checked: ${c.t}` : `Did not hold: ${c.t}`, { d: checks.map((x) => `${x.t}: ${x.ok ? 'yes' : x.ok === null ? 'can’t tell' : 'no'}`).join('; '), bad: !held });
  return held;
}
export async function undo(api: Api, id: string): Promise<void> {
  const c = getCase()!.cuts.find((x) => x.id === id)!;
  let bad = 0;
  await pool(undoable(c).reverse(), actionById[c.action]?.seq ? 1 : 5, async (ch) => {
    // the request as it goes out, with the ID of what the cut made. The timeline shows this one too
    const made = c.results[ch.id]?.made, real = ch.undo!.map((u) => (made ? { ...u, u: u.u.replace('{id}', () => made) } : u));
    try {
      for (const u of real) await api.send(u);
      patchCut(id, (x) => ({ results: { ...x.results, [ch.id]: { s: 'waiting' } } }));
      log('undo', ch.t, { d: `${ch.now} → ${ch.was}`, call: say(real[0]) });
    } catch (e) {
      bad++;
      patchCut(id, (x) => ({ results: { ...x.results, [ch.id]: { ...x.results[ch.id], e: `Couldn’t undo: ${explain(e)}` } } }));
      log('undo', ch.t, { d: explain(e), bad: true, call: say(real[0]) });
    }
  });
  if (!bad) patchCut(id, { state: 'undone', checks: [] });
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
