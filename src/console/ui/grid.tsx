import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type KeyboardEvent, type MouseEvent as Press, type PointerEvent as Pointer, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { copyText, download } from '../../copy';
import { router } from '../../router';
import { explain } from '../api';
import { AT_ONCE, MARK, addIocs, attackerIocs, dropIoc, knownIocs, mine, notes, setMarks, setPick, setSee, takeSee, type Known } from '../attacker';
import { OPS, SIZE, asKql, day, ends, fits, hm, isWhole, loadRows, matching, onRows, pack, passes, rolesOf, rowsCsv, rowsOf, rowsVersion, showRows, sigsOf, sorted, span, split, timesOf, val, weekday, type Ask, type Big, type Filter, type Group, type Just, type Key, type Notes, type Op, type Sort } from '../big';
import { useCase } from '../case';
import type { Who } from '../clues';
import { HUNTS, MOST, askMore } from '../hunts';
import { useSession } from '../session';
import type { Finding, Mark, Row, Table } from '../types';
import { plural } from './bits';
import { SendDialog } from './send';
import { useReadOnly } from './gate';
import './grid.css';

const nf = (n: number) => n.toLocaleString('en'), RH = 34, LOW = 30, CODE: Record<number, Mark> = { 1: 'mal', 2: 'sus' };
export const Tag = ({ m }: { m?: Mark }) => (m ? <span className={`tag ${m}`}>{MARK[m]}</span> : null);

// ---------- small things that float ----------
export interface Said { t: string; act?: string; go?: () => void }
/** One line at the bottom that says what happened, with the way back */
export function useToast() {
  const [x, set] = useState<Said | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((t: string, act?: string, go?: () => void) => { set({ t, act, go }); clearTimeout(timer.current); timer.current = setTimeout(() => set(null), act ? 9000 : 3600); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { say, toast: createPortal(<div className="hg" role="status">{x && <div className="toast"><span>{x.t}</span>{x.act ? <button type="button" onClick={() => { set(null); x.go!(); }}>{x.act}</button> : <i className="w-2" />}</div>}</div>, document.body) };
}
type At = { x: number; y: number; from?: HTMLElement | null };
/** A menu that opens at a button or at the mouse */
function Pop({ at, onClose, children, label }: { at: At; onClose: () => void; children: ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => { const b = box.current!; setPos({ left: Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, at.x)), top: Math.max(8, Math.min(innerHeight - b.offsetHeight - 8, at.y)) }); }, [at]);
  useEffect(() => {
    const out = (e: globalThis.PointerEvent) => { if (!box.current?.contains(e.target as Node) && !at.from?.contains(e.target as Node)) onClose(); }, esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); at.from?.focus(); } };
    addEventListener('pointerdown', out); addEventListener('keydown', esc, true);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc, true); };
  }, [at, onClose]);
  return createPortal(<div ref={box} className="hg pop" role="dialog" aria-label={label} style={pos}>{children}</div>, document.body);
}
const Item = ({ children, onClick, n }: { children: ReactNode; onClick: () => void; n?: number }) => <button type="button" className="it" onClick={onClick}>{n === undefined ? children : <span className="flex items-center justify-between gap-3"><span>{children}</span><small className="text-fd-muted-foreground">{nf(n)}</small></span>}</button>;

// ---------- rows over time ----------
const STEPS = [6e4, 3e5, 9e5, 36e5, 108e5, 216e5, 432e5, 864e5, 6048e5];
const Chart = memo(function Chart({ b, rows, x, known, time, onTime }: { b: Big; rows: Int32Array; x: Notes; known: boolean; time?: [number, number]; onTime: (t?: [number, number]) => void }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0), [drag, setDrag] = useState<[number, number] | null>(null), [tip, setTip] = useState<{ i: number; x: number } | null>(null);
  useLayoutEffect(() => { const ro = new ResizeObserver(() => setW(box.current?.clientWidth ?? 0)); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  const [from, to] = useMemo(() => { const t = timesOf(b); let a = Infinity, z = -Infinity; for (const y of t) { if (y < a) a = y; if (y > z) z = y; } return [a, z]; }, [b]);
  const size = STEPS.find((s) => (to - from) / s <= Math.max(24, Math.min(170, w / 6))) ?? STEPS.at(-1)!, start = Math.floor(from / size) * size, n = Math.floor((to - start) / size) + 1;
  const h = useMemo(() => { const t = timesOf(b), all = new Uint32Array(n), att = new Uint32Array(n), kn = new Uint32Array(n); for (const i of rows) { const k = Math.floor((t[i] - start) / size); if (k >= 0 && k < n) { all[k]++; if (x.fl[i] & 1) att[k]++; else if (known && x.fl[i] & 2) kn[k]++; } } return { all, att, kn }; }, [b, rows, x, known, n, start, size]);
  if (!(to > from)) return null;
  const H = 104, base = H - 20, bw = w / n, max = h.all.reduce((a, y) => Math.max(a, y), 1), y = (v: number) => (v / max) * (base - 4), at = (e: Pointer) => { const r = box.current!.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))); };
  const range = (a: number, z: number): [number, number] => [start + Math.min(a, z) * size, start + (Math.max(a, z) + 1) * size], z = drag ? range(...drag) : time, bars: ReactNode[] = [], marks: ReactNode[] = [], rect = (k: string, i: number, lo: number, hi: number, fill: string) => hi > lo && bars.push(<rect key={k + i} x={i * bw + Math.min(1, bw * 0.12)} y={base - hi} width={Math.max(1, bw - Math.min(2, bw * 0.24))} height={hi - lo} fill={fill} />);
  for (let i = 0; i < n; i++) { const a = h.att[i] ? Math.max(2, y(h.att[i])) : 0, k = h.kn[i] ? a + Math.max(3, y(h.kn[i])) : a; rect('o', i, k + (k ? 1 : 0), Math.max(y(h.all[i]), h.all[i] ? 1 : 0), 'var(--other)'); rect('a', i, 0, a, 'var(--attack)'); rect('k', i, a, k, 'var(--known)'); }
  const every = [3e5, 9e5, 36e5, 108e5, 216e5, 432e5, 864e5, 1728e5, 6048e5].find((s) => (to - start) / s <= w / 110) ?? 6048e5 * 4;
  for (let t = Math.ceil(start / every) * every; t < to; t += every) { const p = ((t - start) / size) * bw; if (p < w - 60) marks.push(<text key={t} x={p + 2} y={H - 4}>{every >= 864e5 ? `${weekday(t).slice(0, 3)} ${day(t)}` : t % 864e5 ? hm(t) : day(t)}</text>); }
  const sum = (l: Uint32Array, [a, e]: [number, number]) => { let s = 0; for (let k = Math.round((a - start) / size); k < Math.round((e - start) / size); k++) s += l[k] ?? 0; return s; }, t = tip && range(drag ? drag[0] : tip.i, tip.i);
  return (
    <div className="relative mt-4">
      <div className="legend"><span><i className="k att" />With the attacker’s IOCs</span>{known && <span><i className="k kn" />With known IOCs</span>}<span><i className="k oth" />Other rows</span><span className="hint">Drag across the bars to pick a time</span></div>
      <div ref={box} className="hist" onPointerDown={(e) => { if (e.button) return; const i = at(e); setDrag([i, i]); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { const i = at(e); setTip({ i, x: e.clientX - box.current!.getBoundingClientRect().left }); if (drag) setDrag([drag[0], i]); }} onPointerUp={() => { if (drag) { onTime(range(...drag)); setDrag(null); } }} onPointerCancel={() => { setDrag(null); setTip(null); }} onPointerLeave={() => !drag && setTip(null)}>
        {w > 0 && <svg viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`Rows over time, ${span(from, to)}. ${nf(sum(h.att, [start, start + n * size]))} of ${nf(rows.length)} have the attacker’s IOCs`}><line x1="0" x2={w} y1={base} y2={base} stroke="var(--color-fd-border)" />{bars}{marks}{z && <rect x={((z[0] - start) / size) * bw} y="0" width={Math.max(3, ((z[1] - z[0]) / size) * bw)} height={base} fill="var(--signal)" fillOpacity=".22" stroke="var(--signal-ink)" strokeWidth="1.5" />}</svg>}
      </div>
      {t && <div className="tip" style={{ top: '100%', left: Math.max(0, Math.min(w - 250, tip.x - 110)) }}><b>{span(t[0], t[1] - 1)}</b><br />{plural(sum(h.all, t), 'row')}, {nf(sum(h.att, t))} with the attacker’s IOCs</div>}
    </div>
  );
});

// ---------- the table ----------
interface S { filters: Map<number, Filter>; time?: [number, number]; just: Set<Just>; q: string; sort: Sort[]; group: Key[]; open: Set<string>; hide: Set<number>; noEmpty: boolean; order: number[]; known: boolean; att: boolean; full: boolean; only?: { t: string; sigs: Set<string> } }
type Menu = { at: At } & ({ k: 'col'; c: number } | { k: 'cell'; i: number; c: number } | { k: 'send' | 'cols' | 'iocs' });
const isGroup = (x: number | Group): x is Group => typeof x === 'object';
/** Every row of a result: sort, filter and group it like in Azure Data Explorer, see whose IOCs are in it, mark rows, send them to the timeline and take the names out. */
export function Grid({ f, who }: { f: Finding; who: Map<string, Who> }) {
  const c = useCase()!, s = useSession(), ro = useReadOnly(), version = useSyncExternalStore(onRows, rowsVersion, rowsVersion);
  const b = useMemo(() => rowsOf(c, f), [c.id, f, version]), { say, toast } = useToast(), [state, setLoad] = useState<'' | 'rows' | 'ask'>(''), [err, setErr] = useState(''), [lost, setLost] = useState(false);
  useEffect(() => { let on = true; if (!isWhole(c, f)) { setLoad('rows'); void loadRows(c, f).then((ok) => { if (on) { setLoad(''); setLost(!ok); } }); } return () => { on = false; }; }, [c.id, f]);
  const again = async (lines: string[], asked: string[] | undefined, ask?: Ask) => {
    setLoad('ask'); setErr('');
    try {
      let t: Table = await askMore(s.api!, c, s.src!, f.hunt, f.src, lines);
      // the practice tenant has no engine that could read a filter
      if (s.api!.kind === 'demo' && ask) { const all = pack(t), x = notes(all, c), rows = t.rows; t = { cols: t.cols, rows: Array.from(matching(all, ask, x), (i): Row => rows[i]) }; t.cut = t.rows.length > MOST; t.rows = t.rows.slice(0, MOST); }
      if (!t.rows.length) setErr('Microsoft has no row that fits these filters.'); else showRows(c, f, { ...pack(t, f.at), ...(asked ? { asked } : {}) }, !asked);
    } catch (e) { setErr(explain(e)); }
    setLoad('');
  };
  if (!b) return null;
  return (
    <div className="hg">
      <Sheet key={`${f.hunt}${f.src}${f.at}${b.cols.join()}`} b={b} f={f} who={who} ro={ro} say={say} busy={state} lost={lost} err={err} onAsk={s.api && s.src ? again : undefined} onBack={() => { setLoad('rows'); void loadRows(c, f, true).then((ok) => { setLoad(''); if (!ok) void again([], undefined); }); }} />
      {toast}
    </div>
  );
}
function Sheet({ b, f, who, ro, say, busy, lost, err, onAsk, onBack }: { b: Big; f: Finding; who: Map<string, Who>; ro: boolean; say: ReturnType<typeof useToast>['say']; busy: string; lost: boolean; err: string; onAsk?: (lines: string[], asked: string[] | undefined, ask?: Ask) => Promise<void>; onBack: () => void }) {
  const c = useCase()!, r = rolesOf(b), times = r.time >= 0 && ends(b, [0, b.n - 1]).every(Number.isFinite), see = takeSee(f.hunt);
  const [S, setS] = useState<S>(() => ({ filters: new Map(), just: new Set(), q: '', sort: [], group: [], open: new Set(), hide: new Set(), noEmpty: true, order: b.cols.map((_, i) => i), known: false, att: true, full: false, ...(see && see.src === f.src ? { only: { t: see.t, sigs: see.sigs } } : {}) })), set = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const [text, setText] = useState(''), [kn, setKn] = useState<Known>(), [sel, setSel] = useState<Set<number>>(new Set()), [cur, setCur] = useState(-1), [info, setInfo] = useState(-1), [menu, setMenu] = useState<Menu | null>(null), [send, setSend] = useState<number[] | null>(null), [moving, setMoving] = useState(-1);
  const sheet = useRef<HTMLDivElement>(null), anchor = useRef(-1), [top, setTop] = useState(0), [high, setHigh] = useState(600), width = useRef<number[]>(undefined), [, redraw] = useState(0);
  width.current ??= b.cols.map((t, k) => { let m = t.length + 6; const d = b.dict[k]; for (let i = 0; i < Math.min(d.length, 300); i++) m = Math.max(m, Math.min(60, d[i].length)); return Math.round(Math.min(480, Math.max(104, m * 7.9 + 24))); });
  const wide = width.current, x = notes(b, c, S.known ? kn?.w : undefined), m = mine(c);
  useEffect(() => { const t = setTimeout(() => S.q !== text && set({ q: text }), 140); return () => clearTimeout(t); }, [text]);
  useEffect(() => { if (see) setSee(undefined); }, []);
  useEffect(() => { setSel(new Set()); setInfo(-1); setCur(-1); }, [b]);
  const ask: Ask = { filters: S.filters, time: S.time, just: S.just, q: S.q }, filtered = S.filters.size > 0 || !!S.time || S.just.size > 0 || !!S.q.trim();
  const keep = useCallback((l: Int32Array) => { if (!S.only) return l; const sig = sigsOf(b); return l.filter((i) => S.only!.sigs.has(sig[i])); }, [b, S.only]);
  const view = useMemo(() => sorted(b, keep(matching(b, ask, x)), S.sort), [b, x, S.filters, S.time, S.just, S.q, S.sort, keep]);
  // the chart also shows what stands outside the chosen time
  const whole = useMemo(() => (S.time ? keep(matching(b, { ...ask, time: undefined }, x)) : view), [b, x, S.filters, S.just, S.q, S.time, keep, view]);
  const groups = useMemo(() => (S.group.length ? split(b, view, S.group, S.sort) : null), [b, view, S.group, S.sort]);
  const items = useMemo<ArrayLike<number | Group>>(() => {
    if (!groups) return view;
    const out: (number | Group)[] = [], add = (l: Group[]) => { for (const g of l) { out.push(g); if (S.open.has(g.key)) { if (g.level + 1 < S.group.length) add((g.kids ??= split(b, g.rows, S.group, S.sort, g.level + 1, g.key))); else for (const i of g.rows) out.push(i); } } };
    add(groups);
    return out;
  }, [groups, view, S.open]);
  const empty = useMemo(() => { const out = new Set<number>(); if (view.length) b.cols.forEach((_, k) => { const e = b.dict[k].indexOf(''); if (e >= 0 && view.every((i) => b.codes[k][i] === e)) out.add(k); }); return out; }, [b, view]);
  const cols = S.order.filter((k) => !S.hide.has(k) && !(S.noEmpty && empty.has(k)) && !S.group.includes(k)), low = b.n <= LOW && !groups;
  const count = useMemo(() => { const n = { att: 0, known: 0, mal: 0, sus: 0, line: 0 }; for (let i = 0; i < b.n; i++) { if (x.fl[i] & 1) n.att++; if (x.fl[i] & 2) n.known++; if (x.mk[i] === 1) n.mal++; else if (x.mk[i] === 2) n.sus++; if (x.on[i]) n.line++; } return n; }, [b, x]);
  // a row that the filters hide is no longer selected, so nothing unseen is marked or sent
  useEffect(() => { setSel((old) => { if (!old.size) return old; const l = new Set<number>(); for (const i of view) if (old.has(i)) l.add(i); return l.size === old.size ? old : l; }); }, [view]);
  useLayoutEffect(() => { const el = sheet.current!, ro = new ResizeObserver(() => setHigh(el.clientHeight)); ro.observe(el); return () => ro.disconnect(); }, []);
  // opens at the attacker's first row, so that it is seen without scrolling
  useLayoutEffect(() => { const el = sheet.current; if (!el || low) return; const k = !filtered && !groups && !S.only ? view.findIndex((i) => (x.fl[i] & 1) > 0) : 0; el.scrollTop = Math.max(0, k - 4) * RH; setTop(el.scrollTop); }, [b, S.filters, S.time, S.just, S.q, S.group, S.only, S.sort]);

  const look = useCallback((v: string) => { if (!v || v.indexOf('-') < 0 || !who.size) return v; return v.replace(/(^|[\s,])([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?=$|[\s,])/gi, (all, before: string, id: string) => { const w = who.get(id.toLowerCase()); return w ? `${before}${w.name} (${id})` : all; }); }, [who]);
  const picked = () => Array.from(view).filter((i) => sel.has(i)), rowsAt = (k: number) => { const y = items[k]; return isGroup(y) ? y.rows : [y]; };
  const pick = (rows: ArrayLike<number>, on: boolean) => setSel((old) => { const l = new Set(old); for (let j = 0; j < rows.length; j++) if (on) l.add(rows[j]); else l.delete(rows[j]); return l; });
  const filter = (k: number, y: Filter | null) => { const l = new Map(S.filters); if (y && (y.text || y.vals || y.no?.size)) l.set(k, y); else l.delete(k); set({ filters: l }); };
  const clear = () => { setText(''); set({ filters: new Map(), time: undefined, just: new Set(), q: '', only: undefined }); };
  const justIt = (k: Just) => { const l = new Set(S.just); if (!l.delete(k)) l.add(k); set({ just: l }); };
  const name = (k: Key) => (k === 'day' ? 'Day' : k === 'hour' ? 'Hour' : b.cols[k]), where = `${HUNTS[f.hunt].t}, ${f.src === 'sentinel' ? 'Sentinel' : 'Defender XDR'}`;
  const tooMany = (n: number) => { if (n <= AT_ONCE) return false; say(`${nf(AT_ONCE)} rows at once is the most. Filter first, or send fewer.`); return true; };
  const mark = (rows: number[], to?: Mark) => {
    if (tooMany(rows.length)) return;
    const sig = sigsOf(b), l = rows.map((i) => sig[i]), old = new Map<Mark | undefined, string[]>();
    rows.forEach((i, j) => { const o = CODE[x.mk[i]]; old.set(o, [...(old.get(o) ?? []), l[j]]); });
    setMarks(l, to, where);
    say(to ? `${plural(rows.length, 'row')} marked ${MARK[to].toLowerCase()}` : `Mark taken off ${plural(rows.length, 'row')}`, 'Undo', () => old.forEach((k, o) => setMarks(k, o, where)));
  };
  const toLine = (rows: ArrayLike<number>) => { if (!tooMany(rows.length)) setSend(Array.from(rows)); };
  const names = (rows?: number[]) => { const sig = sigsOf(b); setPick(rows ? { sigs: new Set(rows.map((i) => sig[i])), n: rows.length } : undefined); void router.push('/console/reached'); };
  const ioc = (l: string[]) => { const y = addIocs(l); if (y.length) say(`${y.length === 1 ? y[0] : `${y.length} IOCs`} added to the attacker’s IOCs`, 'Undo', () => y.forEach(dropIoc)); };
  const copy = (t: string, done: string) => void copyText(t).then(() => say(done), () => say('The browser didn’t allow copying here.'));
  const groupBy = (k: Key) => set({ group: [...S.group.filter((y) => y !== k), k], open: new Set() });
  const around = (i: number) => { const t = timesOf(b)[i]; setText(''); set({ filters: new Map(), just: new Set(), q: '', only: undefined, group: [], time: [t - 3e5, t + 3e5] }); };
  const showKnown = (on: boolean) => { const j = new Set(S.just); j.delete('known'); set({ known: on, ...(on ? {} : { just: j }) }); if (on && !kn) void knownIocs().then(setKn, () => say('The list of known IOCs couldn’t be read.')); };
  const iocIn = (i: number, k: number) => m.find(val(b, k, i)), knownIn = (i: number, k: number) => (S.known ? kn?.w.find(val(b, k, i)) : undefined);
  const at = (e: { currentTarget: HTMLElement }, right = false): At => { const q = e.currentTarget.getBoundingClientRect(); return { x: right ? q.right - 304 : q.left, y: q.bottom + 4, from: e.currentTarget }; };
  const open = (y: Menu) => setMenu((o) => (o && o.at.from && o.at.from === y.at.from ? null : y));

  const say_ = (fl: Filter) => { const some = (l: Set<string>) => { const v = [...l].map((y) => y || '(empty)'); return v.length > 2 ? `${v.length} values` : v.join(' or '); }; return [fl.text && `${OPS[fl.op ?? 'has']} “${fl.text}”`, fl.vals && `is ${some(fl.vals)}`, fl.no?.size && `isn’t ${some(fl.no)}`].filter(Boolean).join(', '); };
  const JUST: Record<Just, string> = { att: 'With the attacker’s IOCs', known: 'With known IOCs', mal: 'Malicious', sus: 'Suspicious', line: 'On the timeline' };
  const chips: [string, () => void][] = [
    ...(S.only ? [[S.only.t, () => set({ only: undefined })] as [string, () => void]] : []), ...(S.time ? [[span(S.time[0], S.time[1] - 1), () => set({ time: undefined })] as [string, () => void]] : []),
    ...[...S.just].map((k): [string, () => void] => [JUST[k], () => justIt(k)]), ...[...S.filters].map(([k, fl]): [string, () => void] => [`${b.cols[k]} ${say_(fl)}`, () => filter(k, null)]),
  ];
  const bare = S.just.has('att') && r.ip.length === 1 ? (() => { const e = b.dict[r.ip[0]].indexOf(''); let n = 0; if (e >= 0) for (let i = 0; i < b.n; i++) if (b.codes[r.ip[0]][i] === e) n++; return n; })() : 0;
  const query = asKql(b, ask, attackerIocs(c).map((y) => y.v)), words = chips.filter(([t]) => t !== S.only?.t).map(([t]) => t).concat(S.q.trim() ? [`“${S.q.trim()}”`] : []), canAsk = !!onAsk && filtered && query.lines.length > 0 && words.join() !== b.asked?.join();
  const askTheirs = () => { const a: Ask = { filters: new Map(), just: new Set(['att']), q: '' }; clear(); set({ just: a.just, att: true }); void onAsk!(asKql(b, a, attackerIocs(c).map((y) => y.v)).lines, [JUST.att], a); };
  const tracks = `58px 104px ${groups ? '330px ' : ''}${cols.map((k) => `${groups && k === r.time ? Math.max(wide[k], 250) : wide[k]}px`).join(' ')}`, total = tracks.split(' ').reduce((a, y) => a + (parseInt(y) || 0), 0);

  const first = low ? 0 : Math.max(0, Math.floor((top - 38) / RH) - 8), end = low ? items.length : Math.min(items.length, first + Math.ceil(high / RH) + 18), scroll = (k: number) => { const el = sheet.current!, y = k * RH; if (low) return; if (y < el.scrollTop) el.scrollTop = y; else if (y + RH + 38 > el.scrollTop + el.clientHeight) el.scrollTop = y + RH + 54 - el.clientHeight; };
  const toggle = (g: Group) => { const l = new Set(S.open); if (!l.delete(g.key)) l.add(g.key); set({ open: l }); };
  const press = (e: Press, k: number) => {
    const y = items[k]; sheet.current?.focus({ preventScroll: true });
    if ((e.target as Element).closest('.gut')) {
      if (e.shiftKey && anchor.current >= 0) { const l: number[] = []; for (let j = Math.min(k, anchor.current); j <= Math.max(k, anchor.current); j++) l.push(...rowsAt(j)); pick(l, true); } else { const l = rowsAt(k); pick(l, !l.every((i) => sel.has(i))); }
      anchor.current = k; setCur(k);
    } else if (isGroup(y)) { setCur(k); toggle(y); } else { setCur(k); setInfo(y); }
  };
  const keys = (e: KeyboardEvent) => {
    if (e.target !== sheet.current || !items.length) return;
    const page = Math.floor(high / RH) - 2, to = ({ ArrowDown: cur + 1, ArrowUp: cur - 1, PageDown: cur + page, PageUp: cur - page, Home: 0, End: items.length - 1 } as Record<string, number>)[e.key], y = items[cur];
    if (to !== undefined) { e.preventDefault(); const k = Math.max(0, Math.min(items.length - 1, to)); if (e.shiftKey) pick([...(cur >= 0 ? rowsAt(cur) : []), ...rowsAt(k)], true); setCur(k); const z = items[k]; if (info >= 0 && !isGroup(z)) setInfo(z); scroll(k); }
    else if (y === undefined) return;
    else if (e.key === ' ') { e.preventDefault(); const l = rowsAt(cur); pick(l, !l.every((i) => sel.has(i))); anchor.current = cur; }
    else if (e.key === 'Enter') { if (isGroup(y)) toggle(y); else setInfo(y); }
    else if (isGroup(y) && ((e.key === 'ArrowRight' && !S.open.has(y.key)) || (e.key === 'ArrowLeft' && S.open.has(y.key)))) toggle(y);
    else if (e.key === 'Escape' && info >= 0) setInfo(-1);
  };
  useEffect(() => { if (!S.full) return; const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !menu && !send) set({ full: false }); }; addEventListener('keydown', esc); return () => removeEventListener('keydown', esc); }, [S.full, menu, send]);
  const high_ = (v: string, hit?: string) => { const q = S.q.trim(), i = q ? v.toLowerCase().indexOf(q.toLowerCase()) : -1, t = i < 0 ? v : <>{v.slice(0, i)}<mark>{v.slice(i, i + q.length)}</mark>{v.slice(i + q.length)}</>; return hit ? <span className={hit}>{t}</span> : t; };
  const summary = (g: Group, k: number) => { if (k === r.time) return span(...ends(b, g.rows)); const l = new Set<number>(); for (const i of g.rows) { l.add(b.codes[k][i]); } return l.size === 1 ? look(b.dict[k][[...l][0]]) : `${nf(l.size)} different`; };
  const line = (k: number) => {
    const y = items[k], now = k === cur ? ' cur' : '', style = { top: k * RH, gridTemplateColumns: tracks };
    if (isGroup(y)) {
      let n = 0, a = 0, v = 0, same = x.mk[y.rows[0]]; for (const i of y.rows) { if (sel.has(i)) n++; a += x.fl[i] & 1; v += (x.fl[i] >> 1) & 1; if (x.mk[i] !== same) same = 0; }
      const op = S.open.has(y.key), label = typeof y.by === 'number' ? look(y.label) : y.label;
      return <div key={y.key} className={`r g${S.att && a ? ' a' : ''}${S.known && v ? ' n' : ''}${n === y.rows.length ? ' sel' : ''}${now}`} role="row" aria-expanded={op} aria-rowindex={k + 2} style={style} onClick={(e) => press(e, k)}><div className="gut" role="gridcell"><input type="checkbox" readOnly tabIndex={-1} aria-label="Select the group" checked={n === y.rows.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < y.rows.length; }} /></div><div role="gridcell"><Tag m={CODE[same]} /></div><div className="gl" role="gridcell"><button type="button" tabIndex={-1} className={op ? 'open' : ''} style={{ paddingLeft: 10 + y.level * 20 }}><svg viewBox="0 0 12 12" aria-hidden><path d="m4 2 4 4-4 4" /></svg><span className="l">{label}</span><span className="c">{nf(y.rows.length)}{S.att && a > 0 && a < y.rows.length ? `, ${nf(a)} with IOCs` : ''}</span></button></div>{cols.map((q) => <div key={q} role="gridcell">{summary(y, q)}</div>)}</div>;
    }
    const on = sel.has(y), red = S.att && !!(x.fl[y] & 1), vio = S.known && !!(x.fl[y] & 2);
    return <div key={y} className={`r${red ? ' a' : ''}${vio ? ' n' : ''}${on ? ' sel' : ''}${now}`} role="row" aria-selected={on} aria-rowindex={k + 2} style={style} onClick={(e) => press(e, k)} onContextMenu={(e) => { const q = (e.target as Element).closest<HTMLElement>('[data-c]'); if (!q) return; e.preventDefault(); setCur(k); setMenu({ k: 'cell', i: y, c: Number(q.dataset.c), at: { x: e.clientX, y: e.clientY } }); }}><div className="gut" role="gridcell"><input type="checkbox" readOnly tabIndex={-1} aria-label="Select row" checked={on} />{x.on[y] > 0 && <b title="On the timeline" />}</div><div role="gridcell"><Tag m={CODE[x.mk[y]]} /></div>{groups && <div role="gridcell" />}{cols.map((q) => { const v = val(b, q, y); return <div key={q} role="gridcell" data-c={q}>{high_(look(v), v && red && iocIn(y, q) ? 'hit' : v && vio && knownIn(y, q) ? 'hit k2' : undefined)}</div>; })}</div>;
  };
  const lines: ReactNode[] = []; for (let k = first; k < end; k++) lines.push(line(k));
  const all = view.length > 0 && sel.size === view.length, chosen = sel.size ? picked() : [], different = (k: number) => { const l = new Set<number>(); for (const i of chosen) l.add(b.codes[k][i]); return l.size; };
  const resize = (e: Pointer<HTMLSpanElement>, k: number) => { e.preventDefault(); e.stopPropagation(); const from = e.clientX, w = wide[k], mv = (z: globalThis.PointerEvent) => { wide[k] = Math.max(80, w + z.clientX - from); redraw((n) => n + 1); }, up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); };
  const over = (e: DragEvent) => { if (moving >= 0) e.preventDefault(); }, quick = [...new Set([r.ip[0], r.op, r.who[0]].filter((k): k is number => k !== undefined && k >= 0 && !S.hide.has(k)))];
  const only = (k: Just) => <button type="button" className="link" aria-pressed={S.just.has(k)} onClick={() => justIt(k)}>{S.just.has(k) ? 'Show all rows' : 'Only these'}</button>;

  return (
    <>
      {(b.more || b.asked || lost) && (
        <div className="limit">
          <p>{b.asked ? <><strong className="font-semibold">{b.more ? `The first ${nf(b.n)} rows for your filters.` : `All ${nf(b.n)} rows for your filters are here.`}</strong> Microsoft looked through everything for them: {b.asked.join(', ')}.</>
            : lost ? <><strong className="font-semibold">{nf(b.n)} of {nf(f.n)} rows are here.</strong> The case keeps the first {nf(b.n)}, and the others aren’t in this browser.{onAsk ? ' Ask for them again to see all.' : ''}</>
            : <><strong className="font-semibold">There are more rows than the {nf(b.n)} that are loaded{times ? `, from ${span(...ends(b, [0, b.n - 1]))}` : ''}.</strong> {b.n >= MOST ? `Microsoft returns at most ${nf(MOST)} rows for one search here. ` : ''}{filtered ? 'Your filters look at the loaded rows only.' : 'Filter first, then ask Microsoft again, and you get the rows that matter.'}</>}</p>
          <span className="flex flex-wrap gap-2">
            {canAsk && (b.more || lost || b.asked) && <button type="button" className="btn main" disabled={!!busy} onClick={() => void onAsk(query.lines, words, ask)}>Ask Microsoft with these filters</button>}
            {onAsk && !b.asked && !filtered && m.n > 0 && (b.more || lost) && <button type="button" className="btn main" disabled={!!busy} onClick={askTheirs}>Get all rows with the attacker’s IOCs</button>}
            {onAsk && !b.asked && b.n < MOST && <button type="button" className="btn" disabled={!!busy} onClick={() => void onAsk([], undefined)}>{lost ? 'Get all rows' : `Get up to ${nf(MOST)}`}</button>}
            {b.asked && <button type="button" className="btn" disabled={!!busy} onClick={() => { clear(); onBack(); }}>Back to everything</button>}
          </span>
        </div>
      )}
      {err && <p role="alert" className="mt-3 rounded-xl border border-attack/50 px-4 py-3 leading-relaxed text-attack">{err}</p>}
      {times && b.n > LOW && <Chart b={b} rows={whole} x={x} known={S.known} time={S.time} onTime={(t) => set({ time: t })} />}
      <div className={`box${S.full ? ' full' : ''}${low && !S.full ? ' low' : ''}`}>
        <div className="tools">
          <div className="search"><svg viewBox="0 0 24 24" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg><input value={text} onChange={(e) => setText(e.target.value)} type="search" placeholder="Search every column" aria-label="Search every column" autoCapitalize="off" autoCorrect="off" spellCheck={false} /></div>
          <button type="button" className="btn" onClick={(e) => open({ k: 'cols', at: at(e) })}>Columns</button>
          <button type="button" className="btn" aria-pressed={S.full} onClick={() => set({ full: !S.full })}>{S.full ? 'Leave full screen' : 'Full screen'}</button>
          <span className="gap" />
          <button type="button" className="btn" onClick={() => { const l = sel.size ? chosen : view; download(`${f.hunt}-${f.src}.csv`, '\ufeff' + rowsCsv(b, l, x), 'text/csv'); say(`${plural(l.length, 'row')} exported`); }}>Export CSV</button>
          <button type="button" className="btn" onClick={() => names(sel.size ? chosen : undefined)}>Extract names</button>
          {!ro && <button type="button" className="btn main" disabled={!view.length} onClick={(e) => open({ k: 'send', at: at(e, true) })}>Send to timeline</button>}
        </div>
        <div className="bar flags">
          <span className="fl"><label><input type="checkbox" checked={S.att} onChange={(e) => { const j = new Set(S.just); if (!e.target.checked) j.delete('att'); set({ att: e.target.checked, just: j }); }} /><i className="k att" />Attacker’s IOCs <small>{m.n ? plural(count.att, 'row') : 'none yet'}</small></label>{(count.att > 0 || (b.more && m.n > 0)) && only('att')}<button type="button" className="link" onClick={(e) => open({ k: 'iocs', at: at(e) })}>{ro ? 'Show list' : 'Edit list'}</button></span>
          <span className="fl"><label><input type="checkbox" checked={S.known} onChange={(e) => showKnown(e.target.checked)} /><i className="k kn" />Known IOCs <small>{!S.known ? 'from our Indicators page' : !kn ? 'reading the list' : plural(count.known, 'row')}</small></label>{S.known && kn && (count.known > 0 || b.more) && only('known')}</span>
          {(['mal', 'sus'] as const).filter((k) => count[k]).map((k) => <span key={k} className="fl"><Tag m={k} /><small>{plural(count[k], 'row')}</small>{only(k)}</span>)}
          {count.line > 0 && <span className="fl"><span className="gut !p-0"><b /></span>On the timeline <small>{plural(count.line, 'row')}</small>{only('line')}</span>}
        </div>
        {b.n > 8 && <div className="bar" onDragOver={(e) => { over(e); if (moving >= 0) e.currentTarget.classList.add('over'); }} onDragLeave={(e) => e.currentTarget.classList.remove('over')} onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('over'); if (moving >= 0) groupBy(moving === r.time ? 'hour' : moving); setMoving(-1); }}>
          {S.group.length ? <><span>Grouped by</span>{S.group.map((g) => <span key={g} className="chip"><span>{name(g)}</span><button type="button" aria-label={`Stop grouping by ${name(g)}`} onClick={() => set({ group: S.group.filter((y) => y !== g), open: new Set() })}>✕</button></span>)}<button type="button" className="btn quiet" onClick={() => { const l = new Set<string>(), add = (q: Group[]) => q.forEach((g) => { l.add(g.key); if (g.level + 1 < S.group.length) add((g.kids ??= split(b, g.rows, S.group, S.sort, g.level + 1, g.key))); }); add(groups!); set({ open: l }); }}>Open all</button><button type="button" className="btn quiet" onClick={() => set({ open: new Set() })}>Close all</button></>
            : <><span className="max-sm:hidden">Drag a column here to group by it</span><span className="sm:hidden">Group by</span><span className="gap" />{quick.map((k) => <button key={k} type="button" className="btn quiet" onClick={() => groupBy(k)}>{b.cols[k]}</button>)}{times && <button type="button" className="btn quiet" onClick={() => groupBy('hour')}>Hour</button>}</>}
        </div>}
        {(chips.length > 0 || S.q.trim()) && <div className="bar">{chips.map(([t, go]) => <span key={t} className="chip"><span>{t}</span><button type="button" aria-label={`Remove the filter: ${t}`} onClick={go}>✕</button></span>)}{bare > 0 && <button type="button" className="link" onClick={() => { const l = new Map<number, Filter>(); l.set(r.ip[0], { vals: new Set(['']) }); set({ just: new Set(), filters: l, group: r.op >= 0 ? [r.op] : [], open: new Set() }); }}>{plural(bare, 'row')} have no address. Look at them too</button>}<button type="button" className="btn quiet" onClick={clear}>Clear all</button></div>}
        <div className="split">
          <div ref={sheet} className={`sheet${low ? ' low' : ''}`} role="grid" tabIndex={0} aria-label={`Rows of ${HUNTS[f.hunt].t}`} aria-rowcount={items.length + 1} onKeyDown={keys} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
            <div className="head" role="row" style={{ gridTemplateColumns: tracks }}>
              <div className="hc gut" role="columnheader"><input type="checkbox" aria-label={`Select all ${nf(view.length)} rows`} checked={all} ref={(el) => { if (el) el.indeterminate = sel.size > 0 && !all; }} onChange={() => setSel(all ? new Set() : new Set(view))} /></div>
              <div className="hc" role="columnheader"><span className="n">Mark</span></div>
              {groups && <div className="hc" role="columnheader"><span className="n">Group</span></div>}
              {cols.map((k) => { const i = S.sort.findIndex((y) => y.c === k), o = S.sort[i]; return (
                <div key={k} className="hc" role="columnheader" draggable aria-sort={o ? (o.d > 0 ? 'ascending' : 'descending') : 'none'} onDragStart={(e) => { setMoving(k); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.cols[k]); }} onDragEnd={() => setMoving(-1)} onDragOver={over} onDrop={(e) => { e.preventDefault(); if (moving >= 0 && moving !== k) { const l = S.order.filter((y) => y !== moving); l.splice(l.indexOf(k), 0, moving); set({ order: l }); } setMoving(-1); }}>
                  <button type="button" className="n" title="Sort. Hold Shift to add a second column" onClick={(e) => set({ sort: e.shiftKey ? (o ? S.sort.map((y) => (y.c === k ? { c: k, d: y.d === 1 ? -1 : 1 } : y)) : [...S.sort, { c: k, d: 1 }]) : [{ c: k, d: o && S.sort.length === 1 && o.d === 1 ? -1 : 1 }] })}>{b.cols[k]}{o && <span aria-hidden>{o.d > 0 ? '↑' : '↓'}</span>}{o && S.sort.length > 1 && <sup>{i + 1}</sup>}</button>
                  <button type="button" className={`m${S.filters.has(k) || (k === r.time && S.time) ? ' on' : ''}`} aria-label={`${b.cols[k]}: filter, group and more`} onClick={(e) => open({ k: 'col', c: k, at: at(e) })}><svg viewBox="0 0 24 24" aria-hidden><path d="M5 7h14M8 12h8M11 17h2" /></svg></button>
                  <span className="rz" onPointerDown={(e) => resize(e, k)} draggable onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }} />
                </div>
              ); })}
            </div>
            <div className="body" style={{ height: items.length * RH, width: total }}>{lines}</div>
            {!view.length && <div className={`empty${low ? ' !static' : ''}`}><p>No row matches these filters.</p><button type="button" className="btn" onClick={clear}>Clear all filters</button></div>}
          </div>
          {info >= 0 && info < b.n && (
            <aside className="detail" aria-label="Row details">
              <header><span>Row details</span><button type="button" className="ic" aria-label="Close the details" onClick={() => { setInfo(-1); sheet.current?.focus(); }}>✕</button></header>
              <Tag m={CODE[x.mk[info]]} />
              {cols.concat(S.order.filter((k) => !cols.includes(k))).map((k) => { const a = S.att && iocIn(info, k), v = knownIn(info, k); return <div key={k}>{a && <p className="why">{a} is one of the attacker’s IOCs</p>}{v && <p className="why k2">{v} is a known IOC<small>{kn!.about.get(v.toLowerCase())}</small></p>}</div>; })}
              {!ro && <div className="acts mt-2">{(['sus', 'mal'] as const).filter((k) => CODE[x.mk[info]] !== k).map((k) => <button key={k} type="button" className="link" onClick={() => mark([info], k)}>Mark {MARK[k].toLowerCase()}</button>)}{x.mk[info] > 0 && <button type="button" className="link" onClick={() => mark([info])}>Take off the mark</button>}</div>}
              <dl>{S.order.map((k) => { const v = val(b, k, info); return <div key={k}><dt>{b.cols[k]}</dt><dd>{look(v) || '(empty)'}</dd><div className="acts"><button type="button" className="link" onClick={() => filter(k, { vals: new Set([v]) })}>Only this</button><button type="button" className="link" onClick={() => { const o = S.filters.get(k); filter(k, { ...o, no: new Set([...(o?.no ?? []), v]) }); }}>Not this</button>{k === r.time && times && <button type="button" className="link" onClick={() => around(info)}>5 minutes around it</button>}{v && <button type="button" className="link" onClick={() => copy(v, 'Value copied')}>Copy</button>}{!ro && v && v.length < 300 && (r.ip.includes(k) || r.target.includes(k)) && !iocIn(info, k) && <button type="button" className="link" onClick={() => ioc([v])}>Add to the attacker’s IOCs</button>}</div></div>; })}</dl>
              {x.on[info] ? <p className="note">This row is on the timeline.</p> : !ro && <button type="button" className="btn main" onClick={() => toLine([info])}>Send to timeline</button>}
            </aside>
          )}
          {busy && <div className="load" role="status"><p>{busy === 'ask' ? 'Microsoft is looking for the rows' : 'Reading the rows'}</p><div className="prog"><i className="animate-pulse" style={{ width: '60%' }} /></div></div>}
        </div>
        <div className={`foot${sel.size ? ' on' : ''}`}>
          {sel.size ? <><span><strong>{nf(sel.size)}</strong> selected</span>{times && <span>{span(...ends(b, chosen))} UTC</span>}{r.ip.length > 0 && <span>{plural(different(r.ip[0]), 'address', 'addresses')}</span>}<span className="gap" /><button type="button" className="btn quiet" onClick={() => setSel(new Set())}>Clear selection</button>{!ro && <>{chosen.some((i) => x.mk[i]) && <button type="button" className="btn" onClick={() => mark(chosen)}>Take off the mark</button>}<button type="button" className="btn" onClick={() => mark(chosen, 'sus')}>Mark suspicious</button><button type="button" className="btn" onClick={() => mark(chosen, 'mal')}>Mark malicious</button></>}<button type="button" className="btn" onClick={() => names(chosen)}>Extract names</button>{!ro && <button type="button" className="btn main" onClick={() => toLine(chosen)}>Send to timeline</button>}</>
            : <><span><strong>{nf(view.length)}</strong> {view.length === b.n ? (b.n === 1 ? 'row' : 'rows') : `of ${nf(b.n)} rows`}</span>{groups && <span>{plural(groups.length, 'group')}</span>}{times && view.length > 0 && <span>{span(...ends(b, view))} UTC</span>}<span className="gap" />{!ro && <span>Tick rows to mark them or send them to the timeline</span>}</>}
        </div>
      </div>
      {menu?.k === 'col' && <ColMenu key={menu.c} b={b} k={menu.c} at={menu.at} f={S.filters.get(menu.c)} time={S.time} isTime={menu.c === r.time && times} rows={() => keep(matching(b, ask, x, menu.c))} look={look} onClose={() => setMenu(null)} onFilter={(y) => filter(menu.c, y)} onTime={(t) => { set({ time: t }); setMenu(null); }} onSort={(d) => { set({ sort: [{ c: menu.c, d }] }); setMenu(null); }} onGroup={(k) => { groupBy(k); setMenu(null); }} onHide={() => { set({ hide: new Set([...S.hide, menu.c]) }); setMenu(null); }} />}
      {menu?.k === 'cell' && (() => { const { i, c: k } = menu, v = val(b, k, i), short = look(v).length > 32 ? `…${look(v).slice(-31)}` : look(v) || '(empty)', these = sel.size > 1 && sel.has(i) ? picked() : [i], many = these.length > 1 ? `${nf(these.length)} rows ` : '', go = (g: () => void) => () => { setMenu(null); g(); }; return (
        <Pop at={menu.at} onClose={() => setMenu(null)} label="What to do with this cell">
          <Item onClick={go(() => filter(k, { vals: new Set([v]) }))}>Only {short}</Item><Item onClick={go(() => { const o = S.filters.get(k); filter(k, { ...o, no: new Set([...(o?.no ?? []), v]) }); })}>Not {short}</Item><Item onClick={go(() => groupBy(k))}>Group by {b.cols[k]}</Item>{times && <Item onClick={go(() => around(i))}>5 minutes around it</Item>}<hr />
          <Item onClick={go(() => copy(v, 'Value copied'))}>Copy the value</Item><Item onClick={go(() => copy(rowsCsv(b, [i], x), 'Row copied'))}>Copy the row</Item>
          {!ro && <>{v && v.length < 300 && !iocIn(i, k) && <Item onClick={go(() => ioc([v]))}>Add to the attacker’s IOCs</Item>}<hr /><Item onClick={go(() => mark(these, 'sus'))}>Mark {many}suspicious</Item><Item onClick={go(() => mark(these, 'mal'))}>Mark {many}malicious</Item>{these.some((y) => x.mk[y]) && <Item onClick={go(() => mark(these))}>Take off the mark</Item>}<Item onClick={go(() => toLine(these))}>Send {many}to timeline</Item></>}
        </Pop>
      ); })()}
      {menu?.k === 'cols' && <Pop at={menu.at} onClose={() => setMenu(null)} label="Columns"><h3>Columns</h3>{S.order.map((k) => <label key={k} className="v"><input type="checkbox" checked={!S.hide.has(k)} onChange={() => { const l = new Set(S.hide); if (!l.delete(k)) l.add(k); set({ hide: l }); }} /><span>{b.cols[k]}</span></label>)}<hr /><label className="v"><input type="checkbox" checked={S.noEmpty} onChange={(e) => set({ noEmpty: e.target.checked })} /><span>Hide columns that are empty</span></label></Pop>}
      {menu?.k === 'send' && (() => { const go = (l: ArrayLike<number>) => () => { setMenu(null); toLine(l); }, by = (k: Just) => view.filter((i) => fits(x, i, new Set([k]))), sets = ([['att', 'Rows with the attacker’s IOCs'], ['known', 'Rows with known IOCs'], ['mal', 'Rows marked malicious'], ['sus', 'Rows marked suspicious']] as const).filter(([k]) => k !== 'known' || S.known).map(([k, t]) => [t, by(k)] as const).filter(([, l]) => l.length); return (
        <Pop at={menu.at} onClose={() => setMenu(null)} label="Send to the timeline"><h3>Send to the timeline</h3>{sel.size > 0 && <Item n={sel.size} onClick={go(chosen)}>Selected rows</Item>}{sets.map(([t, l]) => <Item key={t} n={l.length} onClick={go(l)}>{t}</Item>)}<Item n={view.length} onClick={go(view)}>{filtered || S.only ? 'Everything shown now' : 'The whole output'}</Item></Pop>
      ); })()}
      {menu?.k === 'iocs' && <IocMenu at={menu.at} ro={ro} onClose={() => setMenu(null)} onAdd={(l) => { setMenu(null); ioc(l); }} />}
      {send && <SendDialog b={b} rows={send} f={f} who={who} x={x} timed={times} where={where} onClose={() => setSend(null)} onSent={(n) => { setSend(null); setSel(new Set()); say(n === 1 ? 'Added to the timeline' : `${nf(n)} entries added to the timeline`, 'Open the timeline', () => void router.push('/console/timeline')); }} onNone={() => { setSend(null); say('These rows are on the timeline already.', 'Open the timeline', () => void router.push('/console/timeline')); }} />}
    </>
  );
}
function ColMenu({ b, k, at, f, time, isTime, rows, look, onClose, onFilter, onTime, onSort, onGroup, onHide }: { b: Big; k: number; at: At; f?: Filter; time?: [number, number]; isTime: boolean; rows: () => Int32Array; look: (v: string) => string; onClose: () => void; onFilter: (f: Filter | null) => void; onTime: (t?: [number, number]) => void; onSort: (d: 1 | -1) => void; onGroup: (k: Key) => void; onHide: () => void }) {
  // the numbers beside the values count what the other filters leave
  const vals = useMemo(() => { const n = new Map<number, number>(); for (const i of rows()) n.set(b.codes[k][i], (n.get(b.codes[k][i]) ?? 0) + 1); return [...n].map(([v, c]) => [b.dict[k][v], c] as const).sort((x, y) => y[1] - x[1]); }, []);
  const [op, setOp] = useState<Op>(f?.op ?? 'has'), [text, setText] = useState(f?.text ?? ''), [on, setOn] = useState(() => new Set(vals.map(([v]) => v).filter((v) => (!f?.vals || f.vals.has(v)) && !f?.no?.has(v)))), firstTime = useRef(true);
  const [from, to] = isTime ? (time ?? ends(b, [0, b.n - 1])) : [0, 0], local = (t: number) => new Date(t).toISOString().slice(0, 16), [a, setA] = useState(() => (isTime ? local(from) : '')), [z, setZ] = useState(() => (isTime ? local(to + 6e4) : '')), wrong = isTime && !(Date.parse(a + 'Z') < Date.parse(z + 'Z'));
  useEffect(() => { if (firstTime.current) { firstTime.current = false; return; } const t = setTimeout(() => onFilter({ op, text, vals: on.size === vals.length ? undefined : on }), 160); return () => clearTimeout(t); }, [op, text, on]);
  const l = vals.filter(([v]) => !text || op === 'not' || passes({ op, text }, v));
  return (
    <Pop at={at} onClose={onClose} label={b.cols[k]}>
      <Item onClick={() => onSort(1)}>{isTime ? 'Oldest first' : b.num[k] ? 'Smallest first' : 'Sort A to Z'}</Item><Item onClick={() => onSort(-1)}>{isTime ? 'Newest first' : b.num[k] ? 'Largest first' : 'Sort Z to A'}</Item><hr />
      {isTime ? Object.keys(SIZE).map((g) => <Item key={g} onClick={() => onGroup(g as Key)}>Group by {g}</Item>) : <Item onClick={() => onGroup(k)}>Group by this column</Item>}<Item onClick={onHide}>Hide this column</Item><hr /><h3>Filter</h3>
      {isTime ? <div className="f"><label>From, in UTC<input className="in" type="datetime-local" value={a} onChange={(e) => setA(e.target.value)} /></label><label>Until, in UTC<input className="in" type="datetime-local" value={z} onChange={(e) => setZ(e.target.value)} /></label>{wrong && <p className="text-attack">The end has to be after the start.</p>}<button type="button" className="btn main justify-center" disabled={wrong} onClick={() => onTime([Date.parse(a + 'Z'), Date.parse(z + 'Z')])}>Use this time</button></div>
        : <div className="f"><select className="in" aria-label="Condition" value={op} onChange={(e) => setOp(e.target.value as Op)}>{Object.entries(OPS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select><input className="in" placeholder="Type to filter" aria-label="Text to filter by" value={text} onChange={(e) => setText(e.target.value)} /><div className="acts"><button type="button" className="link" onClick={() => setOn(new Set(vals.map(([v]) => v)))}>All values</button><button type="button" className="link" onClick={() => setOn(new Set())}>No values</button></div>
          <div className="vals">{l.slice(0, 200).map(([v, n]) => <label key={v} className="v" title={look(v)}><input type="checkbox" checked={on.has(v)} onChange={() => { const s = new Set(on); if (!s.delete(v)) s.add(v); setOn(s); }} /><span>{look(v) || '(empty)'}</span><small>{nf(n)}</small></label>)}{l.length > 200 && <p className="note !m-1.5">And {nf(l.length - 200)} more. Type to find one.</p>}</div></div>}
    </Pop>
  );
}
function IocMenu({ at, ro, onClose, onAdd }: { at: At; ro: boolean; onClose: () => void; onAdd: (l: string[]) => void }) {
  const c = useCase()!, l = attackerIocs(c), [v, setV] = useState('');
  return (
    <Pop at={at} onClose={onClose} label="The attacker’s IOCs">
      <h3>The attacker’s IOCs</h3>
      <div className="f">
        <div>{l.slice(0, 200).map((x) => <span key={x.v} className="v !cursor-default"><span>{x.v}</span>{x.from === 'here' && !ro ? <button type="button" className="link" onClick={() => dropIoc(x.v)}>Remove</button> : <small>{x.from === 'board' ? 'Board' : x.from === 'own' ? 'Incident details' : ''}</small>}</span>)}{l.length > 200 && <p className="note">And {nf(l.length - 200)} more.</p>}{!l.length && <p className="note !mt-0">None yet. An address that you confirm on the board is one.</p>}</div>
        {!ro && <><textarea className="in !h-auto py-2" rows={3} value={v} onChange={(e) => setV(e.target.value)} aria-label="New IOCs" placeholder="Paste more, one on each line" /><button type="button" className="btn main justify-center" disabled={!v.trim()} onClick={() => onAdd(v.split(/[\n,;]+/))}>Add them</button><p className="note !m-0">Addresses you confirm on the board and IOCs from Incident details are on this list by themselves.</p></>}
      </div>
    </Pop>
  );
}
