import { useSyncExternalStore } from 'react';
import { HUNTS } from './hunts';
import type { Case, Cut, Entity, EventKind, Finding, LogEvent, Me, Verdict } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const now = () => new Date().toISOString();

// ---------- storage: this browser only, with a fallback to memory where storage is refused ----------
const DB = 'huntagents', STORE = 'case';
const db = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
async function idb<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const d = await db();
    return await new Promise<T>((ok, no) => {
      const r = f(d.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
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

let current: Case | null = null, timer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
export const getCase = () => current;
export const useCase = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), getCase, () => null);
const tell = () => subs.forEach((f) => f());
/** A practice case is never saved, so practicing can't replace the real case that is open in this browser. */
const save = () => {
  if (current?.demo) return;
  const c = current;
  clearTimeout(timer);
  timer = setTimeout(() => void idb<unknown>('readwrite', (s) => (c ? s.put(JSON.stringify(c), 'open') : s.delete('open')) as IDBRequest<unknown>), 250);
};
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
  const raw = await idb<string>('readonly', (s) => s.get('open') as IDBRequest<string>);
  try {
    const c = raw ? (JSON.parse(raw) as Case) : null;
    if (c?.v === 1 && !current) { current = fullIds(c); tell(); }
    return current;
  } catch {
    return null;
  }
}
/** Puts the practice case away and brings back the real one, if there is one. */
export async function leavePractice() {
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
export const log = (k: EventKind, t: string, more: Partial<LogEvent> = {}) => edit((c) => ({ log: [...c.log, { id: uid(), at: now(), k, t, who, ...more }] }));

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
