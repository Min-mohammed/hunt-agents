import kqlJson from '../gen/kql.json';
import { ApiError, NoAnswer, explain, type Api } from './api';
import { widen, takeOf } from './big';
import { FROM_IP } from './from-ip';
import { isGuid, isIp, kindOf, type Who } from './clues';
import type { Case, Finding, Kind, Row, Table, Workspace } from './types';

export interface HuntDef { t: string; cat: string; m: string; look: string; noise: string; next: string; s: string | null; x: string | null; pages: string[] }
export const HUNTS: Record<string, HuntDef> = { ...(kqlJson as Record<string, HuntDef>), 'from-ip': FROM_IP };
/** Hunts of the console that have no page in the playbook */
export const OWN_HUNTS = new Set(['from-ip']);
/** The first pass: what an attacker like this tends to leave behind. Everyday work shows up in some of them too. webshell-exec lists every server whose web application starts a shell, also on purpose. So a hit is worth a look, and proves nothing yet. */
export const QUICK = ['ioc-sweep', 'kv-bulk', 'kv-scripted', 'run-fanout', 'mint-ops', 'token-many-ips', 'sp-new-source', 'sp-fail-success', 'cred-and-role', 'app-self-change', 'rbac-changes', 'elevate-access', 'trust-changes', 'spray-success', 'session-replay', 'device-code', 'list-keys', 'publish-creds', 'mass-delete', 'webshell-exec', 'webshell-write', 'footholds', 'tunnel-tools', 'imds-host'];
/** These need to know who you suspect, or when you cut. They run after the board has names on it. */
export const NEEDS: Record<string, 'suspects' | 'cut'> = { 'kv-reads': 'suspects', 'hold-end': 'suspects', 'graph-suspects': 'suspects', 'from-ip': 'suspects', footprint: 'suspects', 'client-timeline': 'suspects', 'after-cut': 'cut', 'undo-azure': 'cut', 'undo-entra': 'cut', 'still-signing-in': 'cut' };

export interface Sources { ws: Workspace[]; use?: Workspace; tables: Set<string>; defender: boolean; notes: string[]; /** why the list of tables couldn't be read. Then nobody knows what is collected */ unread?: string }
interface WsRow extends Row { id: string; name: string; guid: string }
/** A search changes nothing, so when no answer came it can simply run again */
export const whyNot = (e: unknown) => (e instanceof NoAnswer ? `${e.message}. Run it again.` : explain(e));
export async function findSources(api: Api): Promise<Sources> {
  const notes: string[] = [];
  let unread: string | undefined;
  const ws = await api.rg<WsRow>(`resources | where type =~ 'microsoft.operationalinsights/workspaces' | project id, name, guid = tostring(properties.customerId)`).catch((e) => (notes.push(`Workspaces: ${whyNot(e)}`), []));
  const sentinel = await api.rg<{ name: string }>(`resources | where type =~ 'microsoft.operationsmanagement/solutions' and name startswith 'SecurityInsights(' | project name`).catch(() => []);
  const has = new Set(sentinel.map((s) => s.name.slice(17, -1).toLowerCase())), use = ws.find((w) => has.has(w.name.toLowerCase())) ?? ws[0];
  const tables = use ? await tablesIn(api, use, notes).catch((e) => (notes.push(tablesUnread(use, (unread = whyNot(e)))), new Set<string>())) : new Set<string>();
  if (!ws.length && !notes.length) notes.push('No Log Analytics workspace in the subscriptions you can see.');
  const defender = await api.xdr('print ready = 1', 'probe').then(() => true, (e) => (notes.push(`Defender XDR: ${whyNot(e)}`), false));
  return { ws, use, tables, defender, notes, unread };
}
export const tablesUnread = (w: Workspace, why: string) => `${w.name}: the list of its tables couldn’t be read, so every hunt is tried. ${why}`;
export const tablesIn = async (api: Api, w: Workspace, notes: string[] = []) => { const t = await api.logs(w, 'Usage | where TimeGenerated > ago(31d) | distinct DataType', 'tables'); if (t.via) notes.push(viaGraph(w)); return new Set(t.rows.map((r) => String(r.DataType))); };

const ZERO = '00000000-0000-0000-0000-000000000000';
const kql = (iso: string) => iso.slice(0, 19).replace('T', ' ');
/** Puts the case into a query. Only values that look exactly like an ID, an address or an account name get in. */
export function fill(q: string, c: Case, api: Api): string {
  const on = c.entities.filter((e) => e.verdict !== 'cleared'), ids = (k: Kind) => on.filter((e) => e.kind === k && isGuid(e.ref)).map((e) => e.ref);
  const v: Record<string, string[]> = {
    SP_ID: ids('app'), MI_ID: ids('mi'), USER_ID: ids('user'), APP_ID: on.map((e) => e.appId ?? '').filter(isGuid),
    USER_UPN: on.filter((e) => e.kind === 'user' && /^[\w.+'-]+@[\w.-]+$/.test(e.name)).map((e) => e.name.replace(/'/g, '')),
    ATTACKER_IP: on.filter((e) => e.kind === 'ip' && isIp(e.ref)).map((e) => e.ref), KNOWN_EGRESS_IP: [], RESPONDER_ID: [api.me.id], TENANT_ID: [api.me.tenant],
    HUNT_START: [kql(c.from)], HUNT_END: [kql(c.to)], CUT_TIME: [kql(c.cutAt ?? c.to)],
  };
  const none: Record<string, string> = { USER_UPN: 'nobody@invalid', ATTACKER_IP: '192.0.2.255', KNOWN_EGRESS_IP: '192.0.2.254' };
  return q
    .replace(/dynamic\(\[[^\]]*\]\)/g, (list) => list.replace(/"\{\{(\w+)\}\}"/g, (_, k: string) => (v[k]?.length ? v[k] : [none[k] ?? ZERO]).map((x) => `"${x}"`).join(', ')))
    .replace(/\{\{(\w+)\}\}/g, (_, k: string) => v[k]?.[0] ?? none[k] ?? ZERO);
}
/** Every table that any of the hunts reads, taken from the header each query carries */
const header = (q: string) => (/^\/\/ PLATFORM: [^(\n]*\(([^)]*)\)/m.exec(q)?.[1] ?? '').split(/,\s*/).map((x) => x.trim()).filter((x) => /^[A-Z][A-Za-z0-9_]{4,}$/.test(x) && x !== 'preview');
const TABLES = [...new Set(Object.values(HUNTS).flatMap((h) => [h.s, h.x].flatMap((q) => (q ? header(q) : []))))].filter((t) => !['Graph', 'Azure', 'Event'].includes(t));
export const tablesOf = (q: string) => { const body = q.replace(/^\s*\/\/.*$/gm, ''); return [...TABLES.filter((t) => new RegExp(`\\b${t}\\b`).test(body)), ...(/(?:^|\()\s*Event\s*(?:$|\|)/m.test(body) ? ['Event'] : [])]; };

const asList = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.flatMap(asList);
  if (typeof v === 'string') { if (/^\s*[[{]/.test(v)) try { return asList(JSON.parse(v)); } catch {} return [v]; }
  return v && typeof v === 'object' ? Object.values(v).flatMap(asList) : [];
};
/** Names of people, apps, addresses and resources in a result, so nobody has to copy them by hand. */
export function namesIn(t: Table): Finding['names'] {
  const out = new Map<string, Finding['names'][number]>();
  const add = (kind: Kind, ref: string, name = ref) => { const k = kind + ref.toLowerCase(); if (!out.has(k) || out.get(k)!.name === out.get(k)!.ref) out.set(k, { kind, ref, name }); };
  for (const r of t.rows) {
    const subs = new Set([...JSON.stringify(r).matchAll(/\/subscriptions\/([0-9a-f-]{36})/gi)].map((m) => m[1].toLowerCase()));
    const label = String(r.ServicePrincipalName ?? r.AppDisplayName ?? r.IdentityName ?? r.ManagedIdentity ?? r.Application ?? '');
    for (const [col, raw] of Object.entries(r)) {
      for (const v of asList(raw).slice(0, 30)) {
        if (/ip|addr|source|client/i.test(col) && isIp(v) && !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|169\.254\.|::1)/.test(v)) add('ip', v);
        else if (/^[\w.+'-]+@[\w-]+\.[\w.-]+$/.test(v)) add('user', v);
        else if (isGuid(v) && !subs.has(v.toLowerCase()) && /object|principal|serviceprincipal|actorid|oid|managedidentity|accountid/i.test(col) && !/tenant|resourceid|request|correlation|session/i.test(col)) add('app', v, label || v);
        else if (/^\/subscriptions\/[^/]+\/resourcegroups\//i.test(v)) { const s = v.split('/'); if (s.length >= 9) add(kindOf(`${s[6]}/${s[7]}`), s.slice(0, 9).join('/'), s[8]); }
      }
    }
  }
  return [...out.values()].slice(0, 40);
}
/** Every ID in a result, whatever its column is called. Which of them are people or apps, only the directory knows. IDs of resources, requests and tenants aren't asked about. */
export const idsIn = (t: Table): string[] => [...new Set(t.rows.flatMap((r) => Object.entries(r).flatMap(([col, v]) => (/resource|target|tenant|request|correlation|session|subscription|workspace/i.test(col) ? [] : asList(v).filter(isGuid).map((x) => x.toLowerCase())))))];
export type Offer = Finding['names'][number] & { /** every ID and name that the result has for it */ refs: string[]; ms?: boolean };
/** The names to choose from, each one once, although a result can show the same account by its ID, its client ID and its sign-in name. */
export function offer(names: Finding['names'], who: Map<string, Who>): Offer[] {
  const out = new Map<string, Offer>(), people = new Map([...who.values()].filter((w) => w.kind === 'user').map((w) => [w.name.toLowerCase(), w]));
  const add = (w: Who, ref: string) => { const k = `${w.kind}:${w.ref.toLowerCase()}`, x = out.get(k) ?? { ...w, refs: [w.ref] }; if (!x.refs.includes(ref)) x.refs.push(ref); out.set(k, x); };
  for (const n of names) add(who.get(n.ref.toLowerCase()) ?? (n.kind === 'user' ? people.get(n.ref.toLowerCase()) : undefined) ?? n, n.ref);
  for (const [id, w] of who) if (!w.ms) add(w, id);
  return [...out.values()];
}
/** From when on a query reads. Some compare the window with the days before it, and those must not be cut off. */
export const reads = (q: string, from: string) => new Date(Date.parse(from) - Math.max(0, ...[...q.replace(/^\s*\/\/.*$/gm, '').replace(/"[^"\n]*"|'[^'\n]*'/g, '').matchAll(/[=(-]\s*(\d{1,3})([dh])\b/g)].map((m) => Number(m[1]) * (m[2] === 'd' ? 24 : 1))) * 36e5).toISOString();
export const viaGraph = (w: Workspace) => `Microsoft Graph answered this, because the browser couldn’t use the Log Analytics API. If Graph can’t open the workspace ${w.name}, it reads your primary workspace instead and doesn’t say so. Check in the portal that the rows are from ${w.name}.`;
const KEEP = 30 * 864e5;
const MAX = 100;
/** How many rows a hunt may bring back. The ones that list every event get all that Defender XDR gives for one query. Log Analytics would give 500,000, but the browser has to hold them. */
export const MOST = 100_000, OFTEN = 10_000;
const mostOf = (q: string) => ((takeOf(q) ?? 0) >= 1000 ? MOST : OFTEN);
const TOO_BIG = /size|too (large|many|big)|limit|exceed|memory|E_QUERY_RESULT_SET|E_RUNAWAY|truncat/i, NO_TABLE = /resolve (table|scalar|column|entity)|SEM0100|SEM0104|could not be found/i;
/** Asks for many rows, and for as many as the query was written for when that is too much for Microsoft. */
async function asMuch<T extends Table>(ask: (q: string) => Promise<T>, q: string, most: number, lines: string[] = []): Promise<T> {
  const wide = widen(q, most, lines), less = widen(q, takeOf(q) ?? OFTEN, lines);
  try { return await ask(wide); } catch (e) { if (wide === less || !(e instanceof ApiError) || NO_TABLE.test(e.message) || !TOO_BIG.test(`${e.code} ${e.message}`)) throw e; return { ...(await ask(less)), cut: true }; }
}
/** More rows of one result, or those that fit the filters of the table. */
export async function askMore(api: Api, c: Case, src: Sources, id: string, side: 'sentinel' | 'defender', lines: string[]): Promise<Table> {
  const q = fill((side === 'sentinel' ? HUNTS[id].s : HUNTS[id].x)!, c, api), start = reads(q, c.from), old = Date.now() - Date.parse(start) > KEEP, span = old ? `${start}/${Date.now() > Date.parse(c.to) ? new Date().toISOString() : c.to}` : undefined;
  const t = await asMuch((k) => (side === 'sentinel' ? api.logs(src.use!, k, id, span) : api.xdr(k, id, span)), q, MOST, lines);
  return { ...t, cut: t.cut || t.rows.length >= MOST };
}
export const CUT_SHORT = 'The query was cut short before it found anything, so this doesn’t say that nothing is there. Pick a shorter window and run it again.';
export async function runHunt(api: Api, c: Case, src: Sources, id: string, side: 'sentinel' | 'defender', all?: (f: Finding, t: Table) => void): Promise<Finding> {
  const h = HUNTS[id], raw = side === 'sentinel' ? h.s : h.x, base = { hunt: id, src: side, n: 0, names: [], at: new Date().toISOString() } as const;
  if (!raw) return { ...base, names: [], state: 'blind', note: 'There is no version of this hunt for this source.' };
  const need = tablesOf(raw), missing = side === 'sentinel' && !src.unread ? need.filter((t) => !src.tables.has(t)) : [];
  if (side === 'sentinel' && need.length && missing.length === need.length) return { ...base, names: [], state: 'blind', note: `Your workspace doesn’t collect ${missing.join(' or ')}.` };
  try {
    const start = reads(raw, c.from), old = Date.now() - Date.parse(start) > KEEP, span = old ? `${start}/${Date.now() > Date.parse(c.to) ? new Date().toISOString() : c.to}` : undefined;
    const t: Table & { via?: 'graph' } = await asMuch<Table & { via?: 'graph' }>((q) => (side === 'sentinel' ? api.logs(src.use!, q, id, span) : api.xdr(q, id, span)), fill(raw, c, api), mostOf(raw));
    if (t.cut && !t.rows.length) return { ...base, names: [], state: 'error', note: CUT_SHORT };
    // Defender XDR normally keeps 30 days. When the days to compare with are gone, a new address no longer stands out
    const short = side === 'defender' && old && /Baseline/.test(raw) && start !== new Date(c.from).toISOString() ? 'This hunt compares your window with the days before it, and Defender XDR normally keeps only 30 days. So known things can look new, and new ones can be missed. Pick a window that starts less than two weeks ago.' : '';
    if (short && !t.rows.length && /AppHasBaseline == "Yes"/.test(raw)) return { ...base, names: [], state: 'blind', note: short };
    const note = [missing.length ? `Only part of the picture: ${missing.join(' and ')} ${missing.length > 1 ? 'aren’t' : 'isn’t'} collected.` : '', short, t.via ? viaGraph(src.use!) : ''].filter(Boolean).join(' ') || undefined;
    const f: Finding = { ...base, state: t.rows.length ? 'hit' : 'none', n: t.rows.length, table: { cols: t.cols, rows: t.rows.slice(0, MAX), cut: t.cut || t.rows.length > MAX }, note, names: namesIn(t.rows.length > OFTEN ? { ...t, rows: t.rows.slice(0, OFTEN) } : t) };
    all?.(f, { ...t, cut: t.cut || t.rows.length >= Math.max(mostOf(raw), takeOf(raw) ?? 0) });
    return f;
  } catch (e) {
    if (e instanceof ApiError && NO_TABLE.test(e.message)) return { ...base, names: [], state: 'blind', note: 'The table behind this hunt doesn’t exist here.' };
    return { ...base, names: [], state: 'error', note: whyNot(e) };
  }
}
/** “Nothing found” is only as good as what was searched, so the notes about that belong to it, and so does a source that couldn't look. */
export const foundNothing = (l: (Pick<Finding, 'state' | 'note'> & Partial<Pick<Finding, 'src'>>)[], t = 'Nothing found here.') => [t, ...new Set(l.flatMap((f) => (f.state === 'none' ? (f.note ? [f.note] : []) : f.src && f.state !== 'hit' ? [`${f.src === 'sentinel' ? 'Sentinel' : 'Defender XDR'} couldn’t look: ${f.note ?? 'no reason given.'}`] : [])))].join(' ');
export const inOrder = (api: Api, src: Sources, ids: string[]) =>
  ids.flatMap((id) => [...(src.use && HUNTS[id].s ? [{ id, side: 'sentinel' as const }] : []), ...(src.defender && HUNTS[id].x ? [{ id, side: 'defender' as const }] : [])]);
