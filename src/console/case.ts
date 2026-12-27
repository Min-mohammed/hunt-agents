import { useSyncExternalStore } from 'react';
import { HUNTS } from './hunts';
import type { Case, Cut, Entity, EventKind, Finding, LogEvent, Me, Verdict } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const now = () => new Date().toISOString();

// ---------- storage: this browser only, with a fallback to memory where storage is refused ----------
const DB = 'huntagents', STORE = 'case';
let con: Promise<IDBDatabase> | undefined;
const db = () =>
  (con ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => { r.result.onclose = () => (con = undefined); r.result.onversionchange = () => { r.result.close(); con = undefined; }; ok(r.result); };
    r.onerror = () => no(r.error);
  }).catch((e) => { con = undefined; throw e; }));
/** Answers once the browser has really written it. Requests that `f` makes belong together: all of them count, or none. */
async function idb<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => () => T): Promise<T | undefined> {
  try {
    const d = await db();
    return await new Promise<T>((ok, no) => {
      const t = d.transaction(STORE, mode), out = f(t.objectStore(STORE));
      t.oncomplete = () => ok(out());
      t.onerror = t.onabort = () => no(t.error);
    });
  } catch {
    return undefined;
  }
}

/** Cases saved by older versions name hosts and network cards by a short name, which two of them can share. Their request has the full ID, so “Try again” finds its own changes and keeps their undo. */
const SHORT: Record<string, string> = { 'mi-detach': 'revoke', 'vm-fence': 'nsg' };
/** A hunt that this version doesn't know has no name or explanation to show, so its result is left out. */
export const fullIds = (c: Case): Case => ({ ...c, findings: c.findings.filter((f) => Object.hasOwn(HUNTS, f.hunt)), cuts: c.cuts.map((x) => ({ ...x, results: x.results ?? {}, checks: x.checks ?? [] })).map((k) => {
  const own = SHORT[k.action], id = (x: Cut['changes'][number]) => (!own || x.id === own || x.id.startsWith('/') ? x.id : x.call.u.split('?')[0].toLowerCase());
  return k.changes.every((x) => id(x) === x.id) ? k : { ...k, changes: k.changes.map((x) => ({ ...x, id: id(x) })), results: Object.fromEntries(k.changes.flatMap((x) => (k.results[x.id] ? [[id(x), k.results[x.id]]] : []))) };
}) });

// ---------- a run that was cut short ----------
export const live = (c: Cut) => c.changes.filter((x) => !x.off);
export const settle = (c: Cut): Cut['state'] => {
  const r = live(c).map((x) => c.results[x.id]?.s), ok = r.filter((s) => s === 'done' || s === 'gone').length;
  return ok === r.length ? 'done' : ok || r.includes('unknown') ? 'partly' : 'failed';
};
/** How far a cut got: sent, sent without an answer, refused, and never sent */
export const reached = (c: Cut) => { const n = { sent: 0, unknown: 0, failed: 0, left: 0 }; for (const x of live(c)) { const s = c.results[x.id]?.s; n[s === 'done' || s === 'gone' ? 'sent' : s === 'unknown' || s === 'failed' ? s : 'left']++; } return n; };
const LOST = 'The page closed before Microsoft’s answer arrived, so this may or may not have gone through.', OLD = 'The case file was saved while this was going out, so this may or may not have gone through.';
/** A saved copy that says “running” is from a page that is gone. Nobody is sending any more, so the cut says how far it got and can be finished or undone. In a file from somebody else, the rest may have gone out after it was saved. */
export function halted(k: Cut, file = false): Cut {
  if (k.state !== 'running') return k;
  const results = { ...k.results };
  for (const x of live(k)) { const s = results[x.id]?.s; if (s === 'running' || (file && (!s || s === 'waiting'))) results[x.id] = { ...results[x.id], s: 'unknown', e: file ? OLD : LOST }; }
  const state = settle({ ...k, results });
  return { ...k, results, state, stopped: state !== 'done' || undefined };
}
/** One change, written down by itself before it is sent and after its answer. The whole case can be many megabytes, too much to save for each of them. */
export interface Note { case: string; cut: string; ch: string; r: Cut['results'][string]; ev?: LogEvent }
/** The saved case, with what was written down after it was saved. */
export function recover(c: Case, notes: Note[]): Case {
  const mine = notes.filter((n) => n.case === c.id), log = [...c.log], known = new Set(log.map((e) => e.id));
  for (const { ev } of mine) if (ev && !known.has(ev.id)) log.push(ev);
  const cuts = c.cuts.map((k) => {
    const l = mine.filter((n) => n.cut === k.id && k.changes.some((x) => x.id === n.ch));
    const x = halted(l.length ? { ...k, state: 'running', ran: k.ran ?? l[0].r.at ?? now(), checks: [], results: { ...k.results, ...Object.fromEntries(l.map((n) => [n.ch, n.r])) } } : k);
    if (x.stopped && !k.stopped) { const n = reached(x); log.push({ id: uid(), at: now(), k: 'cut', t: `Interrupted: ${x.t}`, d: `The page closed while it was going out. ${n.sent} sent, ${n.unknown} unknown, ${n.failed} failed, ${n.left} not sent.`, who: 'Console', bad: true }); }
    return x;
  });
  return { ...c, cuts, log: log.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)) };
}

let current: Case | null = null, timer: ReturnType<typeof setTimeout> | undefined, waiting: { c: Case | null } | undefined, cost = 0;
const subs = new Set<() => void>();
export const getCase = () => current;
export const useCase = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), getCase, () => null);
const tell = () => subs.forEach((f) => f());
/** A practice case is never saved, so practicing can't replace the real case that is open in this browser. */
const save = () => {
  if (current?.demo) return;
  waiting = { c: current };
  // edits that keep coming don't push the save back, and a big case is saved less often
  timer ??= setTimeout(() => void flush(), Math.min(3000, Math.max(250, cost * 8)));
};
const RUN = 'run:', noted = new Set<string>();
/** Saves now what is waiting to be saved. The notes that the saved copy holds by then are thrown away with it. */
async function flush(): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  if (!waiting) return;
  const { c } = waiting, old = [...noted], t = Date.now(), text = c && JSON.stringify(c);
  waiting = undefined;
  noted.clear();
  const done = await idb('readwrite', (s) => { if (text) s.put(text, 'open'); else s.delete('open'); for (const k of old) s.delete(k); return () => true; });
  cost = Date.now() - t;
  if (!done) for (const k of old) noted.add(k);
}
let stuck = false;
/** Storage that doesn't answer must never hold up a cut, so it is waited for once, and not for long. */
const inTime = (p: Promise<unknown>): Promise<void> => { let over = false; const q = p.then(() => void (over = true)); return stuck ? Promise.resolve() : Promise.race([q, new Promise<void>((ok) => setTimeout(() => { if (!over) stuck = true; ok(); }, 1500))]); };
export const saveNow = () => inTime(flush());
export function note(cut: string, ch: string, ev?: LogEvent): Promise<void> {
  const c = current, r = c?.cuts.find((k) => k.id === cut)?.results[ch];
  if (!c || c.demo || !r) return Promise.resolve();
  const key = `${RUN}${c.id}:${cut}:${ch}`, n: Note = { case: c.id, cut, ch, r, ev };
  noted.add(key);
  return inTime(idb('readwrite', (s) => { s.put(JSON.stringify(n), key); return () => true; }));
}
if (typeof document !== 'undefined') {
  addEventListener('pagehide', () => void flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
}
export function setCase(c: Case | null) {
  current = c;
  tell();
  save();
}
/** Every change goes through here, so the screen and the saved copy never disagree. */
export function edit(f: (c: Case) => Partial<Case>) {
  if (current) setCase({ ...current, ...f(current) });
}
export async function loadCase(): Promise<Case | null> {
  const got = await idb('readonly', (s) => { const span = IDBKeyRange.bound(RUN, RUN + '\uffff'), c = s.get('open'), keys = s.getAllKeys(span), notes = s.getAll(span); return () => ({ raw: c.result as string | undefined, keys: keys.result as string[], notes: notes.result as string[] }); });
  try {
    const c = got?.raw ? (JSON.parse(got.raw) as Case) : null;
    if (c?.v === 1 && !current) {
      current = recover(fullIds(c), got!.notes.map((x) => JSON.parse(x) as Note));
      for (const k of got!.keys) noted.add(k); // the next save holds them, or they belong to a case that is gone
      tell();
    }
    return current;
  } catch {
    return null;
  }
}
/** Puts the practice case away and brings back the real one, if there is one. */
export async function leavePractice() {
  await flush();
  current = null;
  tell();
  await loadCase();
}
export const newCase = (me: Me, demo: boolean): Case => ({
  v: 1, id: uid(), name: demo ? 'Practice case' : 'New incident', opened: now(), demo, tenant: me.tenant, tenantName: me.tenantName, emergency: [], entities: [], findings: [], cuts: [], log: [], tasks: [],
  ...lastDays(7),
});
export function lastDays(days: number): Pick<Case, 'from' | 'to' | 'days'> {
  return { days, from: new Date(Date.now() - days * 864e5).toISOString(), to: new Date(Date.now() + 3600e3).toISOString() };
}

let who = 'You';
export const setWho = (n: string) => void (who = n);
export const log = (k: EventKind, t: string, more: Partial<LogEvent> = {}): LogEvent => { const e: LogEvent = { id: uid(), at: now(), k, t, who, ...more }; edit((c) => ({ log: [...c.log, e] })); return e; };

// ---------- the board ----------
export const entityId = (kind: string, ref: string) => `${kind}:${ref.toLowerCase()}`;
export function addEntity(e: Omit<Entity, 'id' | 'added' | 'why' | 'verdict' | 'facts'> & Partial<Pick<Entity, 'facts' | 'verdict'>>, why: string): string {
  const id = entityId(e.kind, e.ref);
  edit((c) => {
    const old = c.entities.find((x) => x.id === id);
    if (old) return { entities: c.entities.map((x) => (x.id === id ? { ...x, name: x.name === x.ref ? e.name : x.name, appId: x.appId ?? e.appId, facts: e.facts?.length ? e.facts : x.facts, verdict: e.verdict ?? x.verdict, why: x.why.includes(why) ? x.why : [...x.why, why] } : x)) };
    return { entities: [...c.entities, { verdict: 'suspected', facts: [], ...e, id, why: [why], added: now() }] };
  });
  return id;
}
export function setVerdict(id: string, verdict: Verdict) {
  const e = current?.entities.find((x) => x.id === id);
  if (!e || e.verdict === verdict) return;
  edit((c) => ({ entities: c.entities.map((x) => (x.id === id ? { ...x, verdict, ...(verdict === 'suspected' ? {} : { caution: undefined }) } : x)) }));
  log('board', `${e.name} is ${verdict === 'confirmed' ? 'confirmed as compromised' : verdict === 'cleared' ? 'cleared' : 'a suspect'}`);
}
export const patchEntity = (id: string, p: Partial<Entity>) => edit((c) => ({ entities: c.entities.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
export const removeEntity = (id: string) => edit((c) => ({ entities: c.entities.filter((x) => x.id !== id) }));
export const putFinding = (f: Finding) => edit((c) => ({ findings: [...c.findings.filter((x) => !(x.hunt === f.hunt && x.src === f.src)), f] }));
export const patchCut = (id: string, p: Partial<Cut> | ((c: Cut) => Partial<Cut>)) => edit((c) => ({ cuts: c.cuts.map((x) => (x.id === id ? { ...x, ...(typeof p === 'function' ? p(x) : p) } : x)) }));

/** Two responders can work on their own copies. Merging keeps the later decision and every log entry. */
export function mergeCase(a: Case, b: Case): Case {
  const by = <T,>(l: T[], m: T[], key: (x: T) => string, pick: (x: T, y: T) => T) => {
    const out = new Map(l.map((x) => [key(x), x]));
    for (const y of m) out.set(key(y), out.has(key(y)) ? pick(out.get(key(y))!, y) : y);
    return [...out.values()];
  };
  const rank = { cleared: 1, suspected: 0, confirmed: 2 } as const;
  return {
    ...a,
    opened: a.opened < b.opened ? a.opened : b.opened,
    cutAt: [a.cutAt, b.cutAt].filter(Boolean).sort()[0],
    emergency: by(a.emergency, b.emergency, (x) => x.id, (x) => x),
    entities: by(a.entities, b.entities, (x) => x.id, (x, y) => ({ ...x, verdict: rank[y.verdict] > rank[x.verdict] ? y.verdict : x.verdict, why: [...new Set([...x.why, ...y.why])], facts: x.facts.length ? x.facts : y.facts })),
    findings: by(a.findings, b.findings, (x) => x.hunt + x.src, (x, y) => (y.at > x.at ? { ...y, verdict: y.verdict ?? x.verdict } : { ...x, verdict: x.verdict ?? y.verdict })),
    cuts: by(a.cuts, b.cuts, (x) => x.action + x.target, (x, y) => ((y.ran ?? '') > (x.ran ?? '') ? y : x)),
    log: by(a.log, b.log, (x) => x.id, (x) => x).sort((x, y) => (x.at < y.at ? -1 : 1)),
    tasks: by(a.tasks, b.tasks, (x) => x.id, (x, y) => ({ ...x, done: x.done || y.done })),
  };
}
