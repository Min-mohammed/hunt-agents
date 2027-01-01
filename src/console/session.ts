import { useSyncExternalStore } from 'react';
import { LiveApi, explain, get, list, type Api } from './api';
import { router } from '../router';
import { clearDetails } from '../state';
import { cameFrom, finishSignIn, loadSetup, returning, token } from './auth';
import { addEntity, edit, entityId, getCase, lastDays, leavePractice, loadCase, log, newCase, openCase, putFinding, setCase, setVerdict, setWho } from './case';
import { forgetRows, keepRows } from './big';
import { follow } from './clues';
import { DEMO_ME, DemoApi } from './demo';
import { readBack, stopGuard } from './engine';
import { findSources, inOrder, runHunt, tablesIn, tablesUnread, viaGraph, whyNot, type Sources } from './hunts';
import { identities, readIdentities, type Identity } from './identities';
import { pool } from './pool';
import { checkReady, type Can } from './ready';
import { disarm, protect } from './safety';
import type { Finding, Me, Verdict, Workspace } from './types';

export interface Session {
  api: Api | null;
  /** object ID of this console's own app, which no cut may name */
  own?: string;
  src: Sources | null;
  state: 'off' | 'connecting' | 'ready';
  error?: string;
  sweep?: { done: number; all: number; label: string };
  planning?: { done: number; all: number };
  cutting?: boolean;
  /** what the signed-in account may do here. Missing until it has been looked up */
  can?: Can[];
  /** every managed identity, once it has been read */
  mi?: { list: Identity[]; notes: string[]; at: string };
  miBusy?: boolean;
  miError?: string;
  /** the person has to sign in again, with the claims Microsoft asked for */
  lost?: { claims?: string };
}
let s: Session = { api: null, src: null, state: 'off' }, stop = false;
const subs = new Set<() => void>();
export const getSession = () => s;
export const useSession = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), getSession, getSession);
export const setSession = (p: Partial<Session>) => ((s = { ...s, ...p }), subs.forEach((f) => f()));

/** Why a name from a result can't be cut, in a few words. A result can show an account by its ID or by its sign-in name. */
export function offLimits(x: { ref: string; name: string }): string | undefined {
  const { api, own } = s, me = api?.me, is = (id?: string, name?: string) => (!!id && id.toLowerCase() === x.ref.toLowerCase()) || (!!name && [x.ref, x.name].some((v) => v.toLowerCase() === name.toLowerCase()));
  return is(me?.id, me?.upn) ? 'your own account' : is(own) ? 'this console' : getCase()?.emergency.some((e) => is(e.id, e.name)) ? 'emergency account' : undefined;
}
/** The person at the keyboard, the emergency accounts and this app itself are off limits for every cut. */
export function protectNow() {
  const { api, own } = s, me = api?.me, c = getCase();
  if (me) protect([{ id: me.id, name: `Your own account (${me.upn})` }, ...(own ? [{ id: own, name: 'This console', app: true }] : []), ...(c?.emergency.map((x) => ({ id: x.id, name: `The emergency account ${x.name}` })) ?? [])]);
}
export async function startDemo() {
  disarm();
  clearDetails();
  const api = new DemoApi();
  setWho('You');
  setCase({ ...newCase(DEMO_ME, true), emergency: [{ id: 'aaaaaaaa-0000-4000-8000-000000001001', name: 'emergency1@contoso.onmicrosoft.com' }, { id: 'aaaaaaaa-0000-4000-8000-000000001002', name: 'emergency2@contoso.onmicrosoft.com' }] });
  setSession({ api, own: undefined, src: null, state: 'ready', error: undefined, mi: undefined, miError: undefined });
  protectNow();
  log('case', 'Practice case opened', { d: 'Contoso is made up. Nothing here touches a real tenant.' });
  setSession({ src: await findSources(api) });
  void look().then(readMi);
}
/** Finds out early what this account can't do, so nobody learns it halfway through a cut. */
export async function look() {
  const { api } = s;
  if (!api) return;
  setSession({ can: undefined });
  const can = await checkReady(api).catch((e) => [{ t: 'Your rights couldn’t be read', ok: null, d: explain(e) }]);
  if (s.api === api) setSession({ can });
}
/** Reads every managed identity and what it opens. Only reads, and only a handful of requests, so it runs by itself after connecting. */
export async function readMi() {
  const { api } = s;
  if (!api || s.miBusy) return;
  setSession({ miBusy: true, miError: undefined });
  try {
    const raw = await readIdentities(api, { hosts: true }), list = await identities(api, raw);
    if (s.api === api) setSession({ mi: { list, notes: raw.notes, at: new Date().toISOString() } });
  } catch (e) { if (s.api === api) setSession({ miError: explain(e) }); }
  setSession({ miBusy: false });
}
/** Hunts in another workspace, for tenants that have several. */
export async function pickWorkspace(w: Workspace) {
  const { api, src } = s;
  if (!api || !src) return;
  let unread: string | undefined;
  // what was said about the workspace before doesn't hold for this one
  const old = src.use, notes = src.notes.filter((n) => !old || (n !== viaGraph(old) && !n.startsWith(`${old.name}: `)));
  const tables = await tablesIn(api, w, notes).catch((e) => (notes.push(tablesUnread(w, (unread = whyNot(e)))), new Set<string>()));
  setSession({ src: { ...src, use: w, tables, notes, unread } });
  log('hunt', `Hunting in the workspace ${w.name}`);
}
interface Org { id: string; displayName: string; verifiedDomains: { name: string; isDefault: boolean }[] }
/** Runs once when the page opens. Picks up a sign-in that Microsoft has just sent back, and the case that was open. */
export async function boot() {
  const back = returning();
  const open = await loadCase().catch(() => null);
  if (open?.demo) setCase(null);
  if (!back) return;
  setSession({ state: 'connecting' });
  try {
    const r = await finishSignIn();
    history.replaceState(null, '', location.pathname);
    void router.push(cameFrom());
    if (!r) return setSession({ state: 'off' });
    const me: Me = { id: r.account.localAccountId, upn: r.account.username, name: r.account.name ?? r.account.username, tenant: r.account.tenantId, tenantName: '', domain: '', appId: r.setup.client };
    const api = new LiveApi(me, r.setup.mode, token), org = (await list<Org>(api, 'graph', '/v1.0/organization?$select=id,displayName,verifiedDomains'))[0];
    const u = await get<{ id: string }>(api, 'graph', '/v1.0/me?$select=id');
    api.lost = (claims) => { if (!s.lost) setSession({ lost: { claims } }); };
    api.me = { ...me, id: u.id, tenantName: org.displayName, domain: org.verifiedDomains.find((d) => d.isDefault)?.name ?? org.displayName };
    setWho(me.name);
    disarm();
    const own = (await list<{ id: string }>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`appId eq '${me.appId}'`)}&$select=id`).catch(() => []))[0]?.id;
    if (getCase()?.tenant !== org.id) {
      // every tenant has its own case. The one that was open stays in this browser
      clearDetails();
      if (!(await openCase(org.id))) setCase(newCase({ ...api.me, tenant: org.id }, false));
    }
    setSession({ api, own, state: 'ready', error: undefined });
    protectNow();
    log('case', `${api.me.upn} connected to ${org.displayName}`, { d: r.setup.mode === 'hunt' ? 'Hunting only' : 'Hunting and containment' });
    if (!own) log('case', 'This console’s own app couldn’t be looked up', { d: `So it isn’t protected. Don’t cut the app with the ID ${me.appId}, or the console signs itself out.`, bad: true });
    void readBack(api);
    setSession({ src: await findSources(api) });
    void look().then(readMi);
  } catch (e) {
    history.replaceState(null, '', location.pathname);
    setSession({ state: 'off', error: explain(e) });
  }
}
export function disconnect() {
  stopGuard();
  disarm();
  setSession({ api: null, own: undefined, src: null, state: 'off', sweep: undefined, planning: undefined, can: undefined, lost: undefined, mi: undefined, miError: undefined });
  forgetRows();
  if (getCase()?.demo) clearDetails(), void leavePractice();
}
export const hasSetup = () => loadSetup();
export const stopSweep = () => void (stop = true);
export async function sweep(ids: string[], label: string) {
  if (!s.api || s.sweep) return;
  if (!s.src) {
    // pressed before the logs were found: wait for them instead of doing nothing
    setSession({ sweep: { done: 0, all: 0, label: 'Finding your logs' } });
    await new Promise<void>((ok) => { const f = () => { if (s.src || !s.api) { subs.delete(f); ok(); } }; subs.add(f); f(); });
    setSession({ sweep: undefined });
  }
  const { api, src } = s;
  if (!api || !src) return;
  const days = getCase()?.days;
  if (days) edit(() => lastDays(days)); // the window moves with the clock
  const jobs = inOrder(api, src, ids);
  if (!jobs.length) return log('hunt', `${label} couldn’t run`, { d: 'None of the logs that these hunts read can be searched here.' });
  stop = false;
  let done = 0;
  const got = new Map<string, Finding['state'][]>(), via = src.use && viaGraph(src.use);
  setSession({ sweep: { done, all: jobs.length, label } });
  log('hunt', `${label} started`, { d: `${ids.length} hunt${ids.length === 1 ? '' : 's'}, ${days ? `last ${days} day${days === 1 ? '' : 's'}` : 'custom window'}` });
  await pool(jobs, 4, async ({ id, side }) => {
    const old = getCase()?.findings.find((x) => x.hunt === id && x.src === side), f = await runHunt(api, getCase()!, src, id, side, (x, t) => { const c = getCase(); if (c) keepRows(c, x, t); });
    got.set(id, [...(got.get(id) ?? []), f.state]);
    // the way through Graph can also start halfway, and then the list of sources says so, once
    if (via && f.note?.includes(via) && s.src && !s.src.notes.includes(via)) setSession({ src: { ...s.src, notes: [...s.src.notes, via] } });
    if (getCase()) putFinding({ ...f, verdict: old && old.n === f.n ? old.verdict : undefined });
    setSession({ sweep: { done: ++done, all: jobs.length, label } });
  }, () => stop);
  // a hunt that couldn't look, or that was never reached, is not one that found nothing
  const all = [...new Set(ids)], hits = all.filter((id) => got.get(id)?.includes('hit')).length, late = stop ? all.filter((id) => !got.has(id) && jobs.some((j) => j.id === id)).length : 0, blind = all.filter((id) => !got.get(id)?.some((x) => x === 'hit' || x === 'none')).length - late;
  log('hunt', `${label} ${stop ? 'stopped' : 'finished'}`, { d: `${hits} of ${ids.length} hunts found something${blind ? `. ${blind} couldn’t look` : ''}${late ? `. ${late} didn’t run` : ''}` });
  setSession({ sweep: undefined });
}
/** The one way a verdict is set from a screen. Confirming a name also looks up what it leads to, once, and puts that on the board as a suspect. */
export async function decide(id: string, v: Verdict): Promise<void> {
  setVerdict(id, v);
  const { api } = s, e = getCase()?.entities.find((x) => x.id === id);
  if (v !== 'confirmed' || !api || !e || e.checked) return;
  edit((c) => ({ entities: c.entities.map((x) => (x.id === id ? { ...x, checked: new Date().toISOString() } : x)) }));
  const next = await follow(api, e).catch(() => []), fresh = next.filter((n) => !getCase()?.entities.some((x) => x.id === entityId(n.e.kind, n.e.ref)));
  for (const n of next) addEntity(n.e, n.why);
  if (fresh.length) log('board', `${e.name} leads to ${fresh.map((n) => n.e.name).join(', ')}`, { d: 'Added as suspects' });
}
export const setEmergency = (l: { id: string; name: string }[]) => (edit(() => ({ emergency: l })), protectNow());
