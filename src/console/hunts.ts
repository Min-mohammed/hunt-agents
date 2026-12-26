import kqlJson from '../gen/kql.json';
import { ApiError, explain, type Api } from './api';
import { isGuid, isIp, kindOf } from './clues';
import type { Case, Finding, Kind, Row, Table, Workspace } from './types';

export interface HuntDef { t: string; cat: string; m: string; look: string; noise: string; next: string; s: string | null; x: string | null; pages: string[] }
export const HUNTS = kqlJson as Record<string, HuntDef>;
/** The first pass. Each of these is rare in a healthy tenant, so a hit is worth a look. */
export const QUICK = ['ioc-sweep', 'kv-bulk', 'kv-scripted', 'run-fanout', 'mint-ops', 'token-many-ips', 'sp-new-source', 'sp-fail-success', 'cred-and-role', 'app-self-change', 'rbac-changes', 'elevate-access', 'trust-changes', 'spray-success', 'session-replay', 'device-code', 'list-keys', 'publish-creds', 'mass-delete', 'webshell-exec', 'webshell-write', 'footholds', 'tunnel-tools', 'imds-host'];
/** These need to know who you suspect, or when you cut. They run after the board has names on it. */
export const NEEDS: Record<string, 'suspects' | 'cut'> = { 'kv-reads': 'suspects', 'hold-end': 'suspects', 'graph-suspects': 'suspects', footprint: 'suspects', 'client-timeline': 'suspects', 'after-cut': 'cut', 'undo-azure': 'cut', 'undo-entra': 'cut', 'still-signing-in': 'cut' };

export interface Sources { ws: Workspace[]; use?: Workspace; tables: Set<string>; defender: boolean; notes: string[] }
interface WsRow extends Row { id: string; name: string; guid: string }
export async function findSources(api: Api): Promise<Sources> {
  const notes: string[] = [];
  const ws = await api.rg<WsRow>(`resources | where type =~ 'microsoft.operationalinsights/workspaces' | project id, name, guid = tostring(properties.customerId)`).catch((e) => (notes.push(`Workspaces: ${explain(e)}`), []));
  const sentinel = await api.rg<{ name: string }>(`resources | where type =~ 'microsoft.operationsmanagement/solutions' and name startswith 'SecurityInsights(' | project name`).catch(() => []);
  const has = new Set(sentinel.map((s) => s.name.slice(17, -1).toLowerCase())), use = ws.find((w) => has.has(w.name.toLowerCase())) ?? ws[0];
  const tables = use ? await tablesIn(api, use).catch((e) => (notes.push(`${use.name}: ${explain(e)}`), new Set<string>())) : new Set<string>();
  if (!ws.length && !notes.length) notes.push('No Log Analytics workspace in the subscriptions you can see.');
  const defender = await api.xdr('print ready = 1', 'probe').then(() => true, (e) => (notes.push(`Defender XDR: ${explain(e)}`), false));
  return { ws, use, tables, defender, notes };
}
export const tablesIn = async (api: Api, w: Workspace) => new Set((await api.logs(w, 'Usage | where TimeGenerated > ago(31d) | distinct DataType', 'tables')).rows.map((r) => String(r.DataType)));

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
const MAX = 100;
export async function runHunt(api: Api, c: Case, src: Sources, id: string, side: 'sentinel' | 'defender'): Promise<Finding> {
  const h = HUNTS[id], raw = side === 'sentinel' ? h.s : h.x, base = { hunt: id, src: side, n: 0, names: [], at: new Date().toISOString() } as const;
  if (!raw) return { ...base, names: [], state: 'blind', note: 'There is no version of this hunt for this source.' };
  const need = tablesOf(raw), missing = side === 'sentinel' ? need.filter((t) => !src.tables.has(t)) : [];
  if (side === 'sentinel' && need.length && missing.length === need.length) return { ...base, names: [], state: 'blind', note: `Your workspace doesn’t collect ${missing.join(' or ')}.` };
  try {
    const span = Date.now() - Date.parse(c.from) > 30 * 864e5 ? `${c.from}/${c.to}` : undefined;
    const t = side === 'sentinel' ? await api.logs(src.use!, fill(raw, c, api), id, span) : await api.xdr(fill(raw, c, api), id, span);
    const note = missing.length ? `Only part of the picture: ${missing.join(' and ')} ${missing.length > 1 ? 'aren’t' : 'isn’t'} collected.` : undefined;
    return { ...base, state: t.rows.length ? 'hit' : 'none', n: t.rows.length, table: { cols: t.cols, rows: t.rows.slice(0, MAX), cut: t.cut || t.rows.length > MAX }, note, names: namesIn(t) };
  } catch (e) {
    if (e instanceof ApiError && /resolve (table|scalar|column|entity)|SEM0100|SEM0104|could not be found/i.test(e.message)) return { ...base, names: [], state: 'blind', note: 'The table behind this hunt doesn’t exist here.' };
    return { ...base, names: [], state: 'error', note: explain(e) };
  }
}
export const inOrder = (api: Api, src: Sources, ids: string[]) =>
  ids.flatMap((id) => [...(src.use && HUNTS[id].s ? [{ id, side: 'sentinel' as const }] : []), ...(src.defender && HUNTS[id].x ? [{ id, side: 'defender' as const }] : [])]);
