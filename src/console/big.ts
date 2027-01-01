import type { Case, Finding, Mark, Row, Step, Table } from './types';
import { rowStore } from './case';
import { isIp } from './clues';

// ---------- a whole result, kept in columns ----------
/** Every text of a column is kept once, and a row holds its number. That is what keeps sorting, filtering and grouping quick with 100,000 rows. */
export interface Big {
  cols: string[];
  n: number;
  codes: Uint32Array<ArrayBuffer>[];
  dict: string[][];
  /** the column holds numbers, so it sorts as numbers */
  num: boolean[];
  /** the text in the cell is the same as in the logs, so a filter on it can go into the query */
  plain: boolean[];
  /** when the hunt ran that this belongs to */
  at: string;
  /** there are more rows at Microsoft than these */
  more?: boolean;
  /** the filters that went into the query, in words */
  asked?: string[];
}
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
/** What a cell shows */
export const show = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (Array.isArray(v)) return v.map(show).filter(Boolean).join(', ');
  if (typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${show(x)}`).join(', ');
  const s = String(v);
  if (ISO.test(s)) return s.slice(0, 19).replace('T', ' ');
  if (/^\s*[[{]/.test(s)) try { return show(JSON.parse(s)); } catch {}
  return s;
};
export function pack(t: Table, at = '', more = !!t.cut): Big {
  const n = t.rows.length, out: Big = { cols: t.cols, n, codes: [], dict: [], num: [], plain: [], at, more };
  for (const c of t.cols) {
    const codes = new Uint32Array(n), dict: string[] = [], byText = new Map<string, number>(), seen = new Map<unknown, number>();
    let num = true, plain = true;
    for (let i = 0; i < n; i++) {
      const v = t.rows[i][c];
      let k = typeof v === 'object' && v !== null ? undefined : seen.get(v);
      if (k === undefined) {
        const s = show(v);
        if (s && typeof v !== 'number') num = false;
        if (s && !(typeof v === 'string' ? s === v : Number.isInteger(v))) plain = false;
        k = byText.get(s);
        if (k === undefined) byText.set(s, (k = dict.length)), dict.push(s);
        if (typeof v !== 'object' || v === null) seen.set(v, k);
      }
      codes[i] = k;
    }
    out.codes.push(codes); out.dict.push(dict); out.num.push(num && dict.some(Boolean)); out.plain.push(plain);
  }
  return out;
}
export const val = (b: Big, c: number, i: number) => b.dict[c][b.codes[c][i]];
const ranks = new WeakMap<Big, Uint32Array[]>();
/** The place of each text of a column in its order */
export function rankOf(b: Big, c: number): Uint32Array {
  let all = ranks.get(b);
  if (!all) ranks.set(b, (all = []));
  if (all[c]) return all[c];
  const d = b.dict[c], o = d.map((_, i) => i), r = new Uint32Array(d.length);
  if (b.num[c]) o.sort((x, y) => (d[x] === '' ? -Infinity : Number(d[x])) - (d[y] === '' ? -Infinity : Number(d[y]))); else o.sort((x, y) => (d[x] < d[y] ? -1 : d[x] > d[y] ? 1 : 0));
  o.forEach((x, i) => (r[x] = i));
  return (all[c] = r);
}

// ---------- where the rows live: this page, and this browser's storage for a real case ----------
const mem = new Map<string, Big>(), subs = new Set<() => void>();
let version = 0;
const keyOf = (c: Case, f: Pick<Finding, 'hunt' | 'src'>) => `${c.id}:${f.hunt}:${f.src}`;
const tell = () => { version++; subs.forEach((g) => g()); };
export const onRows = (g: () => void) => (subs.add(g), () => void subs.delete(g));
export const rowsVersion = () => version;
/** Results as long as the ones in the case itself don't need a place of their own */
export const SHORT = 100;
export function keepRows(c: Case, f: Finding, t: Table) {
  const k = keyOf(c, f);
  for (const x of mem.keys()) if (!x.startsWith(c.id + ':')) mem.delete(x); // another tenant's rows
  if (t.rows.length > SHORT) { const b = pack(t, f.at); mem.set(k, b); if (!c.demo) void rowStore.put(k, b); }
  else if (mem.delete(k) || !c.demo) { if (!c.demo) void rowStore.drop(k); }
  tell();
}
/** Rows that were asked for with filters stand in for the result while this page is open. The result itself stays as it was stored. */
export const showRows = (c: Case, f: Pick<Finding, 'hunt' | 'src'>, b: Big, store = false) => { mem.set(keyOf(c, f), b); if (store && !c.demo) void rowStore.put(keyOf(c, f), b); tell(); };
const short = new WeakMap<Table, Big>();
const fromCase = (f: Finding): Big | undefined => {
  if (!f.table?.rows.length) return;
  let b = short.get(f.table);
  if (!b) short.set(f.table, (b = pack(f.table, f.at, f.table.cut || f.n > f.table.rows.length)));
  return b;
};
/** What is at hand right now: every row of this run, or the first 100 that the case holds */
export const rowsOf = (c: Case, f: Finding): Big | undefined => { const b = mem.get(keyOf(c, f)); return b && b.at === f.at ? b : fromCase(f); };
export const isWhole = (c: Case, f: Finding) => f.n <= SHORT || mem.get(keyOf(c, f))?.at === f.at;
/** Fetches the rest of the rows from this browser's storage. False when they aren't there, such as in a case from a colleague. */
export async function loadRows(c: Case, f: Finding, fresh = false): Promise<boolean> {
  if (!fresh && isWhole(c, f)) return true;
  if (c.demo) return false;
  const b = await rowStore.get<Big>(keyOf(c, f));
  if (b?.at !== f.at || !Array.isArray(b.cols)) return false;
  mem.set(keyOf(c, f), b); tell();
  return true;
}
export const forgetRows = () => { mem.clear(); tell(); };

// ---------- what the columns mean ----------
export interface Roles { time: number; end: number; plane: number; op: number; out: number; who: number[]; target: number[]; ip: number[] }
const WHO = /^(Identity|ObjectId|AccountObjectId|Caller|CallerObjectId|AccountUpn|UserPrincipalName|UserId|ServicePrincipalName|ServicePrincipalId|Actor|ActorName|InitiatedBy|Account|AccountName|ManagedIdentity|ActingManagedIdentity|AppDisplayName|IdentityName|User|Application)$/i;
const TARGET = /^(Target|TargetName|Targets|ResourceId|_ResourceId|Resource|ResourceList|Resources|Vault|VaultList|Vaults|Affected|Host|DeviceName|Device|Computer|MachineList|Entity|Url|RequestUri|Uri|Path)$/i;
const OP = [/^Operation$/i, /^OperationName(Value)?$/i, /^ActionType$/i, /^Action$/i, /^ActivityName$/i, /^Operations$/i, /^Kinds$/i, /^What$/i, /^Evidence$/i, /^Command(Line)?$/i, /^Process$/i];
const TIME = [/^TimeGenerated$/i, /^Timestamp$/i, /^EventTime$/i, /^FirstSeen$/i, /^TimestampUtc$/i, /^(First|Start)\w*$/i, /Time$/i], END = /^Last(Seen|SeenUtc)?$/i;
const DATE = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/;
const roleCache = new WeakMap<Big, Roles>();
export function rolesOf(b: Big): Roles {
  const old = roleCache.get(b);
  if (old) return old;
  const some = (c: number) => b.dict[c].find(Boolean) ?? '', first = (l: RegExp[], ok = (_: number) => true) => { for (const r of l) { const i = b.cols.findIndex((x, k) => r.test(x) && ok(k)); if (i >= 0) return i; } return -1; };
  const date = (c: number) => DATE.test(some(c)), all = (r: RegExp) => b.cols.flatMap((x, i) => (r.test(x) ? [i] : []));
  // a result with "first seen" and "last seen" is a summary, and both belong to it
  const from = b.cols.findIndex((x, i) => /^FirstSeen$/i.test(x) && date(i)), end = b.cols.findIndex((x, i) => END.test(x) && date(i));
  const r: Roles = {
    time: end >= 0 && from >= 0 ? from : first(TIME, date), end, plane: first([/^Plane$/i, /^Source$/i, /^AttackPhase$/i]), op: first(OP), out: first([/^Outcome$/i, /^Outcomes$/i, /^Result(Type)?$/i, /^ActivityStatus(Value)?$/i, /^Status(es)?$/i]), who: all(WHO), target: all(TARGET),
    ip: b.cols.flatMap((x, i) => (/ip|addr|indicator|source/i.test(x) && !/description|principal/i.test(x) && b.dict[i].slice(0, 400).some((v) => v.split(', ').some(isIp)) ? [i] : [])),
  };
  roleCache.set(b, r);
  return r;
}
export const timeOf = (b: Big, i: number, c = rolesOf(b).time) => (c < 0 ? NaN : Date.parse(val(b, c, i).slice(0, 19).replace(' ', 'T') + 'Z'));
const times = new WeakMap<Big, Float64Array>();
/** The time of every row, in milliseconds */
export function timesOf(b: Big): Float64Array {
  let t = times.get(b);
  if (!t) { const c = rolesOf(b).time, d = c < 0 ? [] : b.dict[c].map((v) => Date.parse(v.slice(0, 19).replace(' ', 'T') + 'Z')); times.set(b, (t = Float64Array.from({ length: b.n }, (_, i) => (c < 0 ? NaN : d[b.codes[c][i]])))); }
  return t;
}

// ---------- one row, known again wherever it turns up ----------
const hash = (s: string) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); };
const sigs = new WeakMap<Big, string[]>();
/** An event that two hunts found is one event, so it is known by its time, what was done, to what, from where and how it ended. A row without those is known by everything in it. */
export function sigsOf(b: Big): string[] {
  let l = sigs.get(b);
  if (!l) {
    const r = rolesOf(b), event = r.time >= 0 && r.end < 0 && r.op >= 0 && r.target.length > 0, use = event ? [r.time, r.op, r.target[0], ...r.ip.slice(0, 1), ...(r.out >= 0 ? [r.out] : [])] : b.cols.map((_, i) => i), head = event ? '' : b.cols.join() + '|';
    sigs.set(b, (l = Array.from({ length: b.n }, (_, i) => hash(head + use.map((c) => val(b, c, i)).join('|')))));
  }
  return l;
}

// ---------- IOCs ----------
/** Says which IOC stands in a text. An address, a hash and an account have to be there whole, a domain also covers what is under it, and anything else can be a part of the text. */
export interface Watch { n: number; find: (text: string) => string | undefined }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function watch(list: { v: string; part?: boolean }[]): Watch {
  const whole = new Map<string, string>(), parts = new Map<string, string>(), nets: [number, number, string][] = [];
  const num = (ip: string) => ip.split('.').reduce((a, x) => a * 256 + Number(x), 0);
  for (const { v: x, part } of list) {
    const v = x.trim(), k = v.toLowerCase(), net = /^(\d+\.\d+\.\d+\.\d+)\/(\d+)$/.exec(k);
    if (net) { const size = 2 ** (32 - Number(net[2])); nets.push([Math.floor(num(net[1]) / size), size, v]); }
    else if (part && k.length >= 4) parts.set(k, v); else if (k) whole.set(k, v);
  }
  const re = parts.size ? new RegExp(`(?<![a-z0-9])(?:${[...parts.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})`, 'i') : null;
  const one = (t: string): string | undefined => {
    const hit = whole.get(t);
    if (hit) return hit;
    const host = t.replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/^.*@(?=[^@]+$)/, ''), bare = host.replace(/^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)(?::\d+)?$/, '$1').replace(/^([^:]+):\d+$/, '$1');
    for (let h = bare; h; ) { const x = whole.get(h); if (x) return x; if (/^[\d.]+$/.test(h)) break; const dot = h.indexOf('.'); if (dot < 0) break; h = h.slice(dot + 1); if (!h.includes('.')) break; }
    if (nets.length && /^\d+\.\d+\.\d+\.\d+$/.test(bare)) { const n = num(bare); for (const [base, size, v] of nets) if (Math.floor(n / size) === base) return v; }
  };
  return { n: whole.size + parts.size + nets.length, find: (text) => { if (!text) return; for (const t of text.toLowerCase().split(/[\s,;"'()[\]{}<>|=\\]+/)) { const x = t && one(t); if (x) return x; } const m = re?.exec(text); return m ? parts.get(m[0].toLowerCase()) : undefined; } };
}
/** For every row: 1 has an IOC of the attacker, 2 has a known one */
export function flag(b: Big, mine: Watch, known?: Watch): Uint8Array {
  const out = new Uint8Array(b.n);
  for (let c = 0; c < b.cols.length; c++) {
    let any = 0;
    const d = Uint8Array.from(b.dict[c], (v) => { const x = (mine.n && mine.find(v) ? 1 : 0) | (known?.n && known.find(v) ? 2 : 0); any |= x; return x; });
    if (any) { const k = b.codes[c]; for (let i = 0; i < b.n; i++) out[i] |= d[k[i]]; }
  }
  return out;
}

// ---------- filter, sort, group ----------
export type Op = 'has' | 'not' | 'is' | 'starts';
export const OPS: Record<Op, string> = { has: 'contains', not: 'doesn’t contain', is: 'is exactly', starts: 'starts with' };
export interface Filter { op?: Op; text?: string; vals?: Set<string>; no?: Set<string> }
export const passes = (f: Filter, v: string) => {
  if ((f.vals && !f.vals.has(v)) || f.no?.has(v)) return false;
  if (!f.text) return true;
  const a = v.toLowerCase(), b = f.text.toLowerCase();
  return f.op === 'not' ? !a.includes(b) : f.op === 'is' ? a === b : f.op === 'starts' ? a.startsWith(b) : a.includes(b);
};
export type Just = 'att' | 'known' | Mark | 'line';
export interface Ask { filters: Map<number, Filter>; time?: [number, number]; just: Set<Just>; q: string }
/** What a row has to do with the attacker: the flags of its IOCs, its mark (1 malicious, 2 suspicious), and whether it is on the timeline */
export interface Notes { fl: Uint8Array; mk: Uint8Array; on: Uint8Array }
export const fits = (x: Notes, i: number, l: Set<Just>) => (l.has('att') && !!(x.fl[i] & 1)) || (l.has('known') && !!(x.fl[i] & 2)) || (l.has('mal') && x.mk[i] === 1) || (l.has('sus') && x.mk[i] === 2) || (l.has('line') && !!x.on[i]);
export function matching(b: Big, a: Ask, x: Notes, skip = -1): Int32Array {
  const pass = [...a.filters].filter(([c]) => c !== skip).map(([c, f]) => [b.codes[c], Uint8Array.from(b.dict[c], (v) => (passes(f, v) ? 1 : 0))] as const), q = a.q.trim().toLowerCase();
  const text = q ? b.dict.map((d, c) => [b.codes[c], Uint8Array.from(d, (v) => (v.toLowerCase().includes(q) ? 1 : 0))] as const) : null, t = a.time ? timesOf(b) : null, [from, to] = a.time ?? [0, 0], out = new Int32Array(b.n);
  let k = 0;
  rows: for (let i = 0; i < b.n; i++) {
    for (const [codes, ok] of pass) if (!ok[codes[i]]) continue rows;
    if (t && !(t[i] >= from && t[i] < to)) continue;
    if (a.just.size && !fits(x, i, a.just)) continue;
    if (text && !text.some(([codes, ok]) => ok[codes[i]])) continue;
    out[k++] = i;
  }
  return out.slice(0, k);
}
export type Sort = { c: number; d: 1 | -1 };
export function sorted(b: Big, rows: Int32Array, by: Sort[]): Int32Array {
  if (!by.length) return rows;
  const l = by.map((s) => [b.codes[s.c], rankOf(b, s.c), s.d] as const);
  return rows.slice().sort((x, y) => { for (const [codes, r, d] of l) { const p = r[codes[x]] - r[codes[y]]; if (p) return p * d; } return x - y; });
}
/** A column to group by. Times can be grouped by day or by hour */
export type Key = number | 'day' | 'hour';
export interface Group { key: string; by: Key; level: number; label: string; rows: number[]; kids?: Group[] }
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const weekday = (t: number) => DAYS[new Date(t).getUTCDay()], day = (t: number) => `${new Date(t).getUTCDate()} ${MONTHS[new Date(t).getUTCMonth()]}`, hm = (t: number) => new Date(t).toISOString().slice(11, 16), stamp = (t: number) => `${day(t)} ${hm(t)}`;
export const span = (a: number, b: number) => (Math.floor(a / 6e4) === Math.floor(b / 6e4) ? stamp(a) : `${stamp(a)} to ${day(a) === day(b) ? hm(b) : stamp(b)}`);
export const SIZE = { day: 864e5, hour: 36e5 } as const;
export function split(b: Big, rows: ArrayLike<number>, by: Key[], sort: Sort[], level = 0, path = ''): Group[] {
  const g = by[level], size = typeof g === 'string' ? SIZE[g] : 0, t = size ? timesOf(b) : null, m = new Map<number, number[]>();
  for (let j = 0; j < rows.length; j++) { const i = rows[j], k = t ? Math.floor(t[i] / size) : b.codes[g as number][i]; let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(i); }
  const rank = t ? null : rankOf(b, g as number), s = sort.find((x) => x.c === g || (t && x.c === rolesOf(b).time)), out = [...m].map(([k, l]) => {
    const label = t ? (Number.isNaN(k) ? '(no time)' : g === 'day' ? `${weekday(k * size)} ${day(k * size)}` : `${day(k * size)}, ${hm(k * size)} to ${hm((k + 1) * size)}`) : b.dict[g as number][k] || '(empty)';
    return { rank: rank ? rank[k] : k, g: { key: `${path}/${g}:${t ? k : b.dict[g as number][k]}`, by: g, level, label, rows: l } as Group };
  });
  return out.sort((x, y) => (s ? (x.rank - y.rank) * s.d : t ? x.rank - y.rank : y.g.rows.length - x.g.rows.length)).map((x) => x.g);
}
export const ends = (b: Big, rows: ArrayLike<number>): [number, number] => { const t = timesOf(b); let a = Infinity, z = -Infinity; for (let j = 0; j < rows.length; j++) { const x = t[rows[j]]; if (x < a) a = x; if (x > z) z = x; } return [a, z]; };

// ---------- the same filters, inside the query ----------
const lit = (s: string) => JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`), col = (c: string) => `tostring([${lit(c)}])`;
const TAKE = /\|\s*take\s+(\d+)\s*;?\s*$/;
export const takeOf = (q: string) => Number(TAKE.exec(q.trimEnd())?.[1]) || undefined;
/** Turns what can be said in the query language into lines of it. What can't stays a filter of the table. */
export function asKql(b: Big, a: Ask, mine: string[]): { lines: string[]; left: boolean } {
  const lines: string[] = [], r = rolesOf(b);
  let left = [...a.just].some((j) => j !== 'att') || (a.just.size > 1 && a.just.has('att'));
  if (a.just.size === 1 && a.just.has('att') && mine.length) lines.push(`| where tostring(pack_all()) has_any (dynamic([${mine.slice(0, 1000).map(lit).join(', ')}]))`);
  if (a.time) lines.push(`| where todatetime([${lit(b.cols[r.time])}]) >= datetime(${new Date(a.time[0]).toISOString()}) and todatetime([${lit(b.cols[r.time])}]) < datetime(${new Date(a.time[1]).toISOString()})`);
  for (const [c, f] of a.filters) {
    const x = col(b.cols[c]);
    if (!b.plain[c]) { left = true; continue; }
    if (f.vals) { if (f.vals.size > 500) left = true; else lines.push(`| where ${x} in (${[...f.vals].map(lit).join(', ') || '""'})`); }
    if (f.no?.size) lines.push(`| where ${x} !in (${[...f.no].slice(0, 500).map(lit).join(', ')})`);
    if (f.text) lines.push(`| where ${x} ${{ has: 'contains', not: '!contains', is: '=~', starts: 'startswith' }[f.op ?? 'has']} ${lit(f.text)}`);
  }
  if (a.q.trim()) lines.push(`| where tostring(pack_all()) contains ${lit(a.q.trim())}`);
  return { lines, left };
}
/** The same query, with other limits and more filters. One without a limit at its end gets the filters only. */
export function widen(q: string, most: number, lines: string[] = []): string {
  const body = q.trimEnd(), m = TAKE.exec(body), add = lines.length ? '\n' + lines.join('\n') : '';
  if (!m) return lines.length ? `${body.replace(/;\s*$/, '')}${add}\n| take ${most}` : q;
  return `${body.slice(0, m.index).trimEnd()}${add}\n| take ${Math.max(most, Number(m[1]))}`;
}

// ---------- CSV ----------
/** A spreadsheet runs a cell that begins like a formula, also behind a space or a tab, or written with the wide signs of an Asian keyboard. */
export const cell = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""').replace(/^(?=\s*[=+\-@\uff1d\uff0b\uff0d\uff20]|[\t\r\n])/, "'")}"`;
export const rowsCsv = (b: Big, rows: ArrayLike<number>, x: Notes) => [[...b.cols, 'Attacker IOC', 'Mark'].map(cell).join(','), ...Array.from(rows, (i) => [...b.cols.map((_, c) => val(b, c, i)), x.fl[i] & 1 ? 'Yes' : '', x.mk[i] === 1 ? 'Malicious' : x.mk[i] === 2 ? 'Suspicious' : ''].map(cell).join(','))].join('\r\n');

/** Marks and timeline of the case, laid over one result */
export function notesOf(b: Big, c: Pick<Case, 'marks' | 'steps'>, fl: Uint8Array): Notes {
  const mk = new Uint8Array(b.n), on = new Uint8Array(b.n), m = c.marks ?? {}, steps = onTimeline(c.steps);
  if (c.marks || steps.size) { const s = sigsOf(b); for (let i = 0; i < b.n; i++) { const k = Object.hasOwn(m, s[i]) ? m[s[i]] : undefined; mk[i] = k === 'mal' ? 1 : k === 'sus' ? 2 : 0; on[i] = steps.has(s[i]) ? 1 : 0; } }
  return { fl, mk, on };
}
const lines = new WeakMap<Step[], Set<string>>(), NONE = new Set<string>();
/** Which rows are on the timeline already, so the same event found by two hunts counts once */
export function onTimeline(l?: Step[]): Set<string> {
  if (!l?.length) return NONE;
  let s = lines.get(l);
  if (!s) lines.set(l, (s = new Set(l.flatMap((x) => x.rows))));
  return s;
}
export type { Row };
