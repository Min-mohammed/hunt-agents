import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AppWindow, ArrowDown, ArrowLeft, ArrowRight, Boxes, ChevronDown, CircleAlert, CircleCheck, CircleDot, Crown, Database, Fingerprint, GitBranch, Globe, HardDrive, KeyRound, Laptop, Layers, Loader, Lock, Mail, Monitor, RotateCcw, Scissors, Search, TriangleAlert, Undo2, UserRound, Users, Vault, Waypoints, type LucideIcon } from 'lucide-react';
import { pathOf } from '../../data';
import { router, toHref } from '../../router';
import { ACTIONS } from '../actions';
import { addEntity, entityId, log, patchEntity, useCase } from '../case';
import { fillIn } from '../fillin';
import { HUNTS } from '../hunts';
import { LEVEL, type Level } from '../identities';
import { M365, asEntity, dangerous, fewestCuts, hot, into, levelOf, opens, resourceOf, routesTo, signsOf, urgency, wayTo, type Back, type Edge, type Graph, type Hit, type Lane, type Node, type NodeKind, type Power, type Route, type Sign } from '../reach';
import { cutMark, dropReach, readDevices, readReach, showBig, useReach, type Device } from '../reach-read';
import { decide, useSession } from '../session';
import type { Entity, Verdict } from '../types';
import { Bar, Button, Card, Choice, Title, ago, plural } from './bits';
import { Connected } from './gate';

/**
 * Who can reach what. One page with three things on it:
 * the map of the tenant, the picture of the name that was pressed, and the routes to what would hurt most to lose.
 * A large tenant never gets drawn whole: every lane shows a few names and counts the rest, and lines are drawn for the pressed name only.
 */
const QUIET = 'text-fd-muted-foreground';
const TONE: Record<Level, string> = { tenant: 'text-attack', azure: 'text-attack', secrets: 'text-attack', data: 'text-amber', some: 'text-amber', read: QUIET, none: QUIET };
const ICON: Record<NodeKind, LucideIcon> = { user: UserRound, group: Users, outsider: GitBranch, app: AppWindow, mi: Fingerprint, host: Monitor, thing: Boxes, vault: Vault, storage: HardDrive, data: Database, sub: Layers, tenant: Crown, m365: Mail };
const iconOf = (n: Node) => (n.kind === 'host' && !/virtualmachine|hybridcompute/.test(n.type ?? '') ? Boxes : n.kind === 'outsider' && !/GitHub/.test(n.what) ? Globe : ICON[n.kind]);
const WORDS: Record<NodeKind, [string, string]> = { user: ['person', 'people'], group: ['group', 'groups'], outsider: ['sign-in from outside', 'sign-ins from outside'], app: ['app', 'apps'], mi: ['managed identity', 'managed identities'], host: ['machine or service', 'machines and services'], thing: ['resource', 'resources'], vault: ['key vault', 'key vaults'], storage: ['storage account', 'storage accounts'], data: ['data store', 'data stores'], sub: ['subscription', 'subscriptions'], tenant: ['tenant', 'tenants'], m365: ['kind of Microsoft 365 data', 'kinds of Microsoft 365 data'] };
const ORDER: NodeKind[] = ['tenant', 'sub', 'app', 'mi', 'user', 'group', 'host', 'vault', 'storage', 'data', 'm365', 'thing', 'outsider'];
const POW: Record<Power, number> = { all: 6, be: 5, change: 4, secrets: 3, data: 2, some: 1, look: 0 };
const strong = (p: Power) => POW[p] > 1;
const low1 = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const listed = (l: string[], n = 3) => (l.length <= n ? (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`) : `${l.slice(0, n - 1).join(', ')} and ${l.length - n + 1} more`);
const title = (n: Node) => (n.kind === 'tenant' ? 'The whole tenant' : n.name);
const calls = (n: Node) => (n.kind === 'tenant' ? 'the whole tenant' : n.name);
const acts = (n: Node) => n.lane === 'people' || n.lane === 'apps' || n.lane === 'ids' || n.lane === 'hosts';
const NO_HITS = new Map<string, Hit>(), NO_BACKS = new Map<string, Back>();
const smooth = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
/** What a group of names is, in the words of the name that opens them */
const through = (kind: NodeKind, p: Power, many: boolean) =>
  p === 'all' ? 'Can take it over' : p === 'be' ? (kind === 'group' ? `Holds what ${many ? 'they hold' : 'the group holds'}` : `Can sign in as ${many ? 'them' : 'it'}`) : p === 'change' ? (kind === 'host' ? `Can change what ${many ? 'they run' : 'it runs'}` : `Can change ${many ? 'them' : 'it'}`) : p === 'secrets' ? `Can read ${many ? 'their' : 'its'} secrets` : p === 'data' ? `Can reach ${many ? 'their' : 'its'} data` : 'Can look, or holds small rights';
function lineOf(g: Graph, n: Node): [string, string] {
  if (n.kind === 'tenant') return [n.name, QUIET];
  if (n.kind === 'host' || n.kind === 'thing') { const ids = (g.out.get(n.id) ?? []).filter((e) => e.p === 'be'); return [ids.length === 1 ? `Runs as ${g.nodes.get(ids[0].t)?.name ?? 'an identity'}` : ids.length ? `Runs as ${ids.length} identities` : n.what, QUIET]; }
  if (!acts(n) || n.level === 'none') return [n.what, QUIET];
  return [`${LEVEL[n.level]}${n.guest ? ', guest' : n.ms ? ', Microsoft’s own' : n.foreign ? ', from another tenant' : n.off ? ', sign-in blocked' : ''}`, TONE[n.level]];
}
function find(g: Graph, ref: string): string | undefined {
  const k = ref.toLowerCase(), r = k.startsWith('/') ? resourceOf(k)?.id : undefined;
  if (g.nodes.has(k)) return k;
  if (r && g.nodes.has(r)) return r;
  for (const n of g.nodes.values()) if (n.appId?.toLowerCase() === k || n.upn?.toLowerCase() === k) return n.id;
}
/** Another page asks for one name. An address can't carry it: a person's name has an @ in it, and so has the address of a page in the single file. */
let wanted: { ref: string; name: string } | undefined;
export function seeReach(e: Pick<Entity, 'ref' | 'name'>) {
  wanted = { ref: e.ref, name: e.name };
  void router.push('/console/reach');
}

// ---------- lines between cards ----------
interface Line { f: string; t: string; tone: 'red' | 'blue' | 'cut' | 'faint' }
const STROKE = { red: 'var(--attack)', blue: 'var(--sky)', cut: 'var(--signal-ink)', faint: 'var(--color-fd-muted-foreground)' };
/** Draws the lines under the cards, from where the cards really are. A card that isn't on the screen gets no line. */
function Lines({ box, lines, show }: { box: RefObject<HTMLDivElement | null>; lines: Line[]; show: string }) {
  const [drawn, setDrawn] = useState<{ d: string; tone: Line['tone'] }[]>([]), last = useRef(''), svg = useRef<SVGSVGElement>(null), id = useId().replace(/[^a-z0-9]/gi, '');
  const measure = () => {
    const el = box.current, out: { d: string; tone: Line['tone'] }[] = [], r = (x: number) => Math.round(x * 2) / 2;
    if (el && svg.current && svg.current.getBoundingClientRect().width > 0) {
      const o = el.getBoundingClientRect(), at = new Map<string, [DOMRect, boolean]>(), all = [...lines], have = new Set(lines.map((l) => `${l.f}>${l.t}`));
      el.querySelectorAll<HTMLElement>('[data-at]').forEach((x) => {
        at.set(x.dataset.at!, [x.getBoundingClientRect(), 'frame' in x.dataset]);
        // a machine and the identity it runs as belong together, whoever is picked
        for (const t of x.dataset.runs?.split(' ') ?? []) if (t && !have.has(`${x.dataset.at}>${t}`)) all.unshift({ f: x.dataset.at!, t, tone: 'faint' });
      });
      for (const l of all) {
        const A = at.get(l.f), B = at.get(l.t);
        if (!A || !B || A[1]) continue;
        const [a] = A, [b, frame] = B, y1 = a.top + a.height / 2 - o.top, right = a.right - o.left, left = a.left - o.left;
        let x1 = right, x2 = b.left - o.left - 6, y2 = b.top + b.height / 2 - o.top, k = 0;
        if (frame) {
          // a name inside the frame, or right at its edge, needs no line: the frame's colour says it
          if (a.left >= b.left - 1 || b.left - a.right < 8) continue;
          const edge = Math.min(22, b.height / 2);
          y2 = Math.min(Math.max(y1, b.top - o.top + edge), b.bottom - o.top - edge); k = Math.max(16, (x2 - x1) / 2);
        } else if (b.left >= a.right - 1) k = Math.max(16, (x2 - x1) / 2);
        else if (a.left >= b.right - 1) { x1 = left; x2 = b.right - o.left + 6; k = -Math.max(16, (x1 - x2) / 2); }
        else { x2 = b.right - o.left + 6; k = 20 + Math.min(16, Math.abs(y2 - y1) / 10); out.push({ tone: l.tone, d: `M${r(x1)},${r(y1)} C${r(x1 + k)},${r(y1)} ${r(x2 + k)},${r(y2)} ${r(x2)},${r(y2)}` }); continue; }
        out.push({ tone: l.tone, d: `M${r(x1)},${r(y1)} C${r(x1 + k)},${r(y1)} ${r(x2 - k)},${r(y2)} ${r(x2)},${r(y2)}` });
      }
    }
    const key = out.map((x) => x.tone + x.d).join('|');
    if (key !== last.current) { last.current = key; setDrawn(out); }
  };
  const now = useRef(measure);
  now.current = measure;
  useLayoutEffect(measure);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => now.current()); ro.observe(el); return () => ro.disconnect(); }, [box]);
  return (
    <svg ref={svg} aria-hidden className={`pointer-events-none absolute inset-0 hidden size-full ${show}`}>
      <defs>{(['red', 'blue', 'cut'] as const).map((t) => <marker key={t} id={id + t} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0.5 L8,4 L0,7.5 Z" fill={STROKE[t]} /></marker>)}</defs>
      {drawn.map((l, i) => <path key={i} d={l.d} fill="none" stroke={STROKE[l.tone]} strokeWidth={l.tone === 'faint' ? 1 : 1.6} strokeOpacity={l.tone === 'faint' ? 0.4 : 0.95} strokeDasharray={l.tone === 'cut' ? '5 4' : undefined} markerEnd={l.tone === 'faint' ? undefined : `url(#${id + l.tone})`} />)}
    </svg>
  );
}

// ---------- cards ----------
/** What the page knows at this moment, handed to every card */
interface V {
  g: Graph;
  signs: Map<string, Sign>;
  sel?: string;
  /** what the picked name opens once the cut that is being looked at is made, and what it opens now */
  hits: Map<string, Hit>;
  was: Map<string, Hit>;
  backs: Map<string, Back>;
  gone: Set<string>;
  /** names on the board that a cut ran on */
  cut: Set<string>;
  words: string;
  /** the made-up very large tenant: nothing in it can be judged or cut */
  big: boolean;
  pick(id: string): void;
  fold(l: Node[], key: string): { show: Node[]; rest: number; lit: number; bad: number; top: Level };
  more(key: string): void;
}
type St = 'sel' | 'gone' | 'opens' | 'into' | 'closed' | 'weak' | 'dim' | '';
/** Red is for what the picked name really opens. What it can only look at stays as it is. */
function stateOf(v: V, id: string): St {
  const h = v.hits.get(id), w = v.was.get(id);
  return v.sel === id ? 'sel' : v.gone.has(id) ? 'gone' : h && strong(h.p) ? 'opens' : v.backs.has(id) ? 'into' : w && strong(w.p) ? 'closed' : h ? 'weak' : v.sel ? 'dim' : '';
}
const CARD: Record<St, string> = { sel: 'border-signal-ink bg-fd-secondary ring-2 ring-signal-ink/35', gone: 'border-dashed border-signal-ink opacity-65', opens: 'border-attack/75', into: 'border-sky/80', closed: 'border-dashed border-signal-ink/80', weak: '', dim: '*:opacity-45', '': '' };
const FRAME: Record<St, string> = { sel: 'border-signal-ink ring-2 ring-signal-ink/35', gone: '', opens: 'border-attack/75', into: '', closed: 'border-dashed border-signal-ink/80', weak: '', dim: '', '': '' };
const SAYS: Record<St, string> = { sel: ', the name you picked', gone: ', taken away by the cut', opens: ', the name you picked opens it', into: ', can get to the name you picked', closed: ', closed by the cut', weak: ', the name you picked can look at it', dim: '', '': '' };
function Mark({ s, n, cut }: { s?: Sign; n: Node; cut?: boolean }) {
  const m: [LucideIcon, string, string] | null = cut ? [Scissors, 'text-ok', 'a cut ran on it'] : s?.state === 'confirmed' ? [TriangleAlert, 'text-attack', 'compromised'] : s?.state === 'cleared' ? [CircleCheck, 'text-ok', 'you marked it as fine'] : hot(s) ? [CircleDot, 'text-attack', s!.hunts.length ? 'the hunts saw it' : 'not decided yet'] : n.kept ? [Lock, QUIET, 'protected, never cut'] : null;
  if (!m) return null;
  const [I, tone, text] = m;
  return <><I aria-hidden className={`size-4 shrink-0 ${tone}`} /><span className="sr-only">, {text}</span></>;
}
const BOX = 'relative flex min-h-12 w-full items-center gap-2.5 rounded-xl border bg-fd-card px-2.5 py-1.5 text-start transition-[border-color,opacity,background-color]';
/** One name. Pressing it picks it. */
function Tile({ v, n, at = n.id, st = stateOf(v, n.id), sub = lineOf(v.g, n), fixed }: { v: V; n: Node; at?: string; st?: St; sub?: [string, string]; fixed?: boolean }) {
  const I = iconOf(n), runs = at === n.id && n.kind === 'host' ? (v.g.out.get(n.id) ?? []).filter((e) => e.p === 'be').map((e) => e.t).join(' ') : undefined;
  const inside = (
    <>
      <I aria-hidden className={`size-4.5 shrink-0 ${QUIET}`} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm leading-tight font-semibold">{title(n)}</span><span className={`line-clamp-2 text-xs leading-snug ${sub[1]}`}>{sub[0]}</span></span>
      <Mark s={v.signs.get(n.id)} n={n} cut={!!n.ekind && !!n.ref && v.cut.has(entityId(n.ekind, n.ref))} />
      <span className="sr-only">{SAYS[st]}</span>
    </>
  );
  if (fixed) return <div data-at={at} className={`${BOX} ${CARD[st]}`}>{inside}</div>;
  return <button type="button" data-at={at} data-runs={runs || undefined} aria-pressed={v.sel === n.id} title={`${title(n)}. ${sub[0]}`} onClick={() => v.pick(n.id)} className={`${BOX} cursor-pointer hover:bg-fd-secondary ${CARD[st]}`}>{inside}</button>;
}
/** A card that stands for something other than one name: a count, a group of names, the passwords of an app */
function Box({ at, icon: I, t, sub, tone = '', subTone = QUIET, onClick, open }: { at?: string; icon: LucideIcon; t: string; sub: string; tone?: string; subTone?: string; onClick?: () => void; open?: boolean }) {
  const inside = <><I aria-hidden className={`size-4.5 shrink-0 ${QUIET}`} /><span className="min-w-0 flex-1"><span className="block truncate text-sm leading-tight font-semibold">{t}</span><span className={`line-clamp-2 text-xs leading-snug ${subTone}`}>{sub}</span></span></>;
  return onClick ? <button type="button" data-at={at} aria-expanded={open} onClick={onClick} className={`${BOX} cursor-pointer hover:bg-fd-secondary ${tone}`}>{inside}</button> : <div data-at={at} className={`${BOX} ${tone}`}>{inside}</div>;
}
function Fold({ n, sub, lit, onOpen }: { n: number; sub: string; lit?: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={`relative flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-dashed bg-fd-card px-2.5 py-1.5 text-start hover:bg-fd-secondary ${lit ? 'border-attack/60' : ''}`}>
      <ChevronDown aria-hidden className={`size-4.5 shrink-0 ${QUIET}`} />
      <span className="min-w-0 flex-1"><span className="block text-sm leading-tight font-medium">{n.toLocaleString('en')} more</span><span className={`block text-xs leading-snug ${QUIET}`}>{sub}</span></span>
    </button>
  );
}
/** What stands on a fold with nothing dangerous in it: the most that a name in it can do. It never says that they are harmless */
const AT_MOST: Record<Level, string> = { tenant: '', azure: '', secrets: '', data: 'At most, they can reach data', some: 'At most, they have some rights', read: 'They can only look', none: 'Nothing was found that they open' };
function LaneCol({ v, name, l, k, calm, none, after }: { v: V; name: string; l: Node[]; k: string; calm?: string; none: string; after?: ReactNode }) {
  const f = v.fold(l, k);
  return (
    <div className="min-w-0">
      <h4 className={`mb-2 text-xs font-medium ${QUIET}`}>{name}</h4>
      <div className="flex flex-col gap-2">
        {f.show.map((n) => <Tile key={n.id} v={v} n={n} />)}
        {f.rest > 0 && <Fold n={f.rest} lit={f.lit > 0} sub={f.lit ? `${f.lit.toLocaleString('en')} of them in what you picked` : v.words ? 'that match' : f.bad ? `${f.bad.toLocaleString('en')} of them dangerous` : (calm ?? AT_MOST[f.top])} onOpen={() => v.more(k)} />}
        {!f.show.length && !f.rest && <p className={`py-1.5 text-xs ${QUIET}`}>{v.words ? 'Nothing here matches' : none}</p>}
        {after}
      </div>
    </div>
  );
}
interface SubBox { node: Node; hosts: Node[]; ids: Node[]; data: Node[]; hot: number; bad: number; size: number }
function SubFrame({ v, s, open, toggle }: { v: V; s: SubBox; open: boolean; toggle: () => void }) {
  const id = s.node.id, st = stateOf(v, id), hit = v.hits.get(id) ?? (st === 'closed' ? v.was.get(id) : undefined);
  let lit = 0, blue = 0;
  if (v.sel) for (const l of [s.hosts, s.ids, s.data]) for (const x of l) { const y = stateOf(v, x.id); if (y === 'opens') lit++; else if (y === 'into') blue++; }
  return (
    <section data-at={id} data-frame="" aria-label={`${s.node.name}, a subscription`} className={`rounded-2xl border p-2.5 @xl:p-3 ${FRAME[st]}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${s.node.name}`} onClick={toggle} className={`grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-fd-accent hover:text-fd-foreground ${QUIET}`}><ChevronDown aria-hidden className={`size-4.5 transition-transform ${open ? '' : '-rotate-90'}`} /></button>
        <button type="button" aria-pressed={v.sel === id} onClick={() => v.pick(id)} className="flex min-h-9 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-start text-sm hover:bg-fd-accent"><Layers aria-hidden className={`size-4.5 shrink-0 ${QUIET}`} /><span className="truncate"><span className="font-semibold">{s.node.name}</span><span className={QUIET}>, a subscription</span></span></button>
        <p className="ms-auto flex flex-wrap justify-end gap-x-3 ps-2 text-xs">
          {hit && <span className={st === 'closed' ? 'text-signal-ink' : strong(hit.p) ? 'text-attack' : QUIET}>{st === 'closed' ? 'Closed by the cut' : `${hit.e.s}${hit.e.part ? `: ${hit.e.part}` : ''}`}</span>}
          {!open && lit > 0 && <span className="text-attack">Opens {lit.toLocaleString('en')} in here</span>}
          {!open && blue > 0 && <span className="text-sky">{blue.toLocaleString('en')} in here can get to it</span>}
          {!open && !hit && !lit && !blue && <span className={QUIET}>{s.size ? `${plural(s.hosts.length, 'machine')}, ${plural(s.ids.length, 'identity', 'identities')}, ${s.data.length.toLocaleString('en')} with secrets or data${s.bad ? `. ${s.bad.toLocaleString('en')} dangerous` : ''}` : 'No machine with an identity, vault or storage account in it'}</span>}
        </p>
      </div>
      {open && (
        <div className="mt-2.5 grid gap-x-7 gap-y-4 @xl:grid-cols-3">
          <LaneCol v={v} name="Machines and services" l={s.hosts} k={`${id}|hosts`} none="None that runs as an identity" />
          <LaneCol v={v} name="Managed identities" l={s.ids} k={`${id}|ids`} none="None that holds a right" />
          <LaneCol v={v} name="Secrets and data" l={s.data} k={`${id}|data`} calm="Vaults, storage, data" none="No vault or storage account" />
        </div>
      )}
    </section>
  );
}
const Legend = () => (
  <ul className={`mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs ${QUIET}`}>
    <li className="flex items-center gap-2"><span aria-hidden className="h-3.5 w-6 rounded-sm border border-attack/75" />What the name you picked opens</li>
    <li className="flex items-center gap-2"><span aria-hidden className="h-3.5 w-6 rounded-sm border border-sky/80" />Who can get to it</li>
    <li className="flex items-center gap-2"><span aria-hidden className="h-3.5 w-6 rounded-sm border border-dashed border-signal-ink" />Closed by the cut you are looking at</li>
    <li className="flex items-center gap-1.5"><TriangleAlert aria-hidden className="size-3.5 text-attack" />Compromised</li>
    <li className="flex items-center gap-1.5"><CircleDot aria-hidden className="size-3.5 text-attack" />The hunts saw it, or you haven’t decided</li>
    <li className="flex items-center gap-1.5"><Lock aria-hidden className="size-3.5" />Protected, never cut</li>
  </ul>
);

// ---------- the picture of one name ----------
const SHOWN = 6, DEVICES = 3;
const expert = (e: Edge) => `${e.x}${e.soft === 'eligible' ? '. Has to be switched on first' : e.soft === 'condition' ? '. Limited by a condition that this page doesn’t work out' : ''}`;
/** Each right in a sentence, with the expert's name for it below. A right that many names hold in the same way is said once. */
function InWords({ v, items, tone }: { v: V; items: { id: string; e: Edge }[]; tone: (e: Edge) => string }) {
  const groups: { e: Edge; ids: string[] }[] = [], at = new Map<string, number>();
  for (const x of items) { const k = `${x.e.d}|${x.e.x}|${x.e.soft ?? ''}`, i = at.get(k); if (i === undefined) { at.set(k, groups.length); groups.push({ e: x.e, ids: [x.id] }); } else groups[i].ids.push(x.id); }
  return (
    <>
      <ul className="mt-2.5 space-y-3">{groups.slice(0, 8).map((x) => (
        <li key={x.ids[0]} className="text-sm leading-relaxed">
          <span className="block">{x.ids.slice(0, 5).map((id, i) => <span key={id}>{i > 0 && ', '}<button type="button" onClick={() => v.pick(id)} className={`cursor-pointer text-start font-semibold underline-offset-4 hover:underline ${tone(x.e)}`}>{title(v.g.nodes.get(id)!)}</button></span>)}{x.ids.length > 5 && <span className={QUIET}> and {(x.ids.length - 5).toLocaleString('en')} more</span>}</span>
          <span className="block">{x.e.d}.</span>
          <span className={`block [overflow-wrap:anywhere] ${QUIET}`}>{expert(x.e)}</span>
        </li>
      ))}</ul>
      {groups.length > 8 && <p className={`mt-3 text-sm ${QUIET}`}>And {groups.length - 8} more of other kinds. The cards above have them all.</p>}
    </>
  );
}
/** "7 hours ago", "13 months ago": how long a device has been registered */
const since = (iso: string) => { const h = (Date.now() - Date.parse(iso)) / 36e5, say = (n: number, one: string) => `${plural(Math.max(1, Math.round(n)), one)} ago`; return h < 1 ? say(h * 60, 'minute') : h < 48 ? say(h, 'hour') : h < 1440 ? say(h / 24, 'day') : h < 17520 ? say(h / 730, 'month') : say(h / 8760, 'year'); };
const NEW_DAYS = 14, isNew = (d: Device) => !d.off && !!d.start && Date.now() - Date.parse(d.start) < NEW_DAYS * 864e5;
const HEAD: Partial<Record<NodeKind, string>> = { user: 'Who can sign in as it', app: 'Who can sign in as it', mi: 'Who can sign in as it', outsider: 'Who can sign in as it', group: 'Who is in it, or owns it', host: 'Who can change what it runs', thing: 'Who can change it' };
const NO_CUT: Partial<Record<NodeKind, string>> = { group: 'A group can’t be cut here. Cut the names in it, or take the group’s roles away in the Azure portal.', outsider: 'It sits outside your tenant, so there is nothing to cut on it. Cut the name it signs in as, and the trust goes with it.' };
function Picture({ v, n, devices, back, backTo, toRoutes, prepare, look, judge }: { v: V; n: Node; /** the devices registered to this person. A text says why they couldn't be read, and an empty one that they are being read */ devices?: Device[] | string; back: () => void; backTo?: Node; toRoutes: (id: string) => void; prepare: (ids: string[]) => void; look: (id: string) => void; judge: (n: Node, verdict: Verdict) => void }) {
  const { g, signs, backs } = v, s = signs.get(n.id), box = useRef<HTMLDivElement>(null), [open, setOpen] = useState<string>();
  useEffect(() => setOpen(undefined), [n.id]);
  const away = v.gone.has(n.id), hits = away ? v.was : v.hits, name = (id: string) => g.nodes.get(id)?.name ?? id;
  const near = [...backs.values()].filter((b) => b.depth === 1).sort((a, b) => urgency(signs.get(b.id)) - urgency(signs.get(a.id)) || POW[b.e.p] - POW[a.e.p] || name(a.id).localeCompare(name(b.id)));
  const own = [...hits.values()].filter((h) => h.e.f === n.id && !h.e.derived).sort((a, b) => POW[b.p] - POW[a.p] || b.e.rank - a.e.rank || name(a.id).localeCompare(name(b.id)));
  const first = new Set(own.map((h) => h.id)), shown = new Set(own.slice(0, SHOWN).map((h) => h.id));
  // everything further on, by what kind of thing it is. The first step of the way there says which card it hangs on
  const root = (h: Hit) => { const w = wayTo(hits, n.id, h.id)[0]; return !w ? undefined : w.derived ? g.nodes.get(w.t)?.home : w.t; };
  const kinds = new Map<NodeKind, Hit[]>(), weak: Hit[] = [];
  for (const h of hits.values()) { const k = g.nodes.get(h.id)?.kind; if (!k || first.has(h.id)) continue; if (!strong(h.p)) weak.push(h); else { const l = kinds.get(k); if (l) l.push(h); else kinds.set(k, [h]); } }
  const groups = ORDER.filter((k) => kinds.has(k)).map((k) => { const items = kinds.get(k)!.sort((a, b) => POW[b.p] - POW[a.p] || a.depth - b.depth || name(a.id).localeCompare(name(b.id))); return { key: `grp:${k}`, kind: k, items, roots: new Set(items.slice(0, 300).map(root)) }; });
  const tone = away ? 'cut' as const : 'red' as const, lines: Line[] = [...near.slice(0, SHOWN).map((b) => ({ f: `in:${b.id}`, t: 'me', tone: 'blue' as const })), ...own.slice(0, SHOWN).map((h) => ({ f: 'me', t: `out:${h.id}`, tone: strong(h.p) ? tone : 'faint' as const }))];
  if (near.length > SHOWN) lines.push({ f: 'more-in', t: 'me', tone: 'blue' });
  if (own.length > SHOWN) lines.push({ f: 'me', t: 'more-out', tone });
  if (n.creds) lines.push({ f: 'creds', t: 'me', tone: 'blue' });
  const devs = typeof devices === 'string' ? [] : (devices ?? []), fresh = devs.filter(isNew).length;
  for (const d of devs.slice(0, DEVICES)) lines.push({ f: `dev:${d.id}`, t: 'me', tone: 'blue' });
  if (devs.length > DEVICES) lines.push({ f: 'dev:more', t: 'me', tone: 'blue' });
  for (const grp of groups) { let rest = false; if (grp.roots.size > 3) continue; for (const r of grp.roots) { if (r && shown.has(r)) lines.push({ f: `out:${r}`, t: grp.key, tone }); else if (r && first.has(r)) rest = true; } if (rest) lines.push({ f: 'more-out', t: grp.key, tone }); }
  const ent = asEntity(n, ''), kinds2 = ent ? ACTIONS.filter((a) => a.kinds.includes(ent.kind) && a.auto) : [], [after] = levelOf(v.hits), far = backs.size - near.length;
  const doer = acts(n), red = away ? CARD.closed : CARD.opens, short = (e: Edge) => `${e.s}${e.soft === 'eligible' ? ', once switched on' : ''}`;
  const lists: Record<string, { t: string; items: { id: string; note: string }[] }> = {
    near: { t: HEAD[n.kind] ?? 'Who can get to it', items: near.map((b) => ({ id: b.id, note: b.e.s })) },
    own: { t: 'What it opens by itself', items: own.map((h) => ({ id: h.id, note: h.e.s })) },
    weak: { t: 'What it can only look at, or holds small rights on', items: weak.map((h) => ({ id: h.id, note: h.e.s })) },
    ...Object.fromEntries(groups.map((x) => [x.key, { t: `The ${plural(x.items.length, ...WORDS[x.kind])} it gets to`, items: x.items.map((h) => ({ id: h.id, note: wayTo(hits, n.id, h.id).slice(0, -1).map((e) => name(e.t)).join(', then ') })) }])),
  };
  const list = open ? lists[open] : undefined;
  const Col = ({ t, children }: { t: string; children: ReactNode }) => <div className="min-w-0"><h3 className={`mb-2 text-xs font-medium ${QUIET}`}>{t}</h3><div className="flex flex-col gap-2">{children}</div></div>;
  const I = iconOf(n);
  return (
    <Card id="reach-name" aria-label={`${title(n)}: who can get to it, and what it opens`} className="@container mt-6 scroll-mt-20 p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="flex items-center gap-2.5 text-xl font-semibold [overflow-wrap:anywhere]"><I aria-hidden className="size-5.5 shrink-0 text-signal-ink" />{title(n)}</h2>
          <p className="mt-1 leading-relaxed">{n.kind === 'tenant' ? n.name : n.what}{n.upn && n.upn !== n.name ? `, ${n.upn}` : ''}{n.of ? `. Belongs to ${n.of}` : n.shared ? '. Several resources can use it' : ''}{doer && n.level !== 'none' && <>. <span className={`font-medium ${TONE[n.level]}`}>{LEVEL[n.level]}</span></>}{v.gone.size > 0 && !away && doer && after !== n.level && <>. <span className="font-medium text-signal-ink">After the cut you are looking at: {low1(LEVEL[after])}</span></>}{away && <>. <span className="font-medium text-signal-ink">The cut you are looking at takes it away</span></>}</p>
          {n.kept && <p className={`mt-1 flex items-start gap-2 text-sm leading-relaxed ${QUIET}`}><Lock aria-hidden className="mt-0.5 size-4 shrink-0" />{n.kept} is protected. The console never cuts it.</p>}
          {n.off && <p className={`mt-1 text-sm leading-relaxed ${QUIET}`}>Its sign-in is blocked, so nobody can sign in as it now. The rights below are still there. They work again when somebody switches the sign-in back on, and a token handed out before the block can keep working until it runs out.</p>}
          {n.guest && <p className={`mt-1 text-sm leading-relaxed ${QUIET}`}>This account belongs to another organization, and its password is kept there. Whoever controls it there can sign in as it, and that can’t be seen or changed from here. What you can do here is block it and take its rights away.</p>}
          {n.ms && <p className={`mt-1 flex items-start gap-2 text-sm leading-relaxed ${QUIET}`}><Lock aria-hidden className="mt-0.5 size-4 shrink-0" />This app is Microsoft’s own. Microsoft keeps its passwords, and blocking it can stop the Microsoft service behind it. So this page doesn’t offer to cut it.</p>}
          {n.foreign && !n.ms && <p className={`mt-1 text-sm leading-relaxed ${QUIET}`}>It belongs to another tenant, and its passwords are kept there. Whoever holds one can sign in as it, and that can’t be seen or changed from here. What you can do here is block its sign-in and take its rights away.</p>}
          {n.more && <p className={`mt-1 text-sm ${QUIET}`}>Only its first members were read.</p>}
          {!!s?.hunts.length && <p className="mt-1.5 flex items-start gap-2 text-sm leading-relaxed text-attack"><CircleDot aria-hidden className="mt-0.5 size-4 shrink-0" /><span>The hunts saw it: {s.hunts.slice(0, 3).map((h, i) => <span key={h}>{i > 0 && ', '}<a href={toHref(`/console/hunt#${h}`)} className="font-medium underline underline-offset-4">{HUNTS[h]?.t ?? h}</a></span>)}{s.hunts.length > 3 && ` and ${s.hunts.length - 3} more`}</span></p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {backTo && <Button look="quiet" onClick={back}><ArrowLeft aria-hidden className="size-4" />Back to {title(backTo)}</Button>}
          {ent && !v.big && !n.ms && <Choice label={`Is ${n.name} compromised?`} value={s?.state} onChange={(x) => judge(n, x)} items={[{ v: 'confirmed', t: 'Compromised', tone: 'bad' }, { v: 'suspected', t: 'Not sure' }, { v: 'cleared', t: 'Fine', tone: 'ok' }]} />}
        </div>
      </div>

      <div ref={box} className="relative mt-5 rounded-2xl bg-fd-background p-3 sm:p-4">
        <Lines box={box} lines={lines} show="@3xl:block" />
        <div className={`relative grid gap-x-12 gap-y-5 ${doer ? '@3xl:grid-cols-4' : '@3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]'}`}>
          <Col t={HEAD[n.kind] ?? 'Who can get to it'}>
            {near.slice(0, SHOWN).map((b) => <Tile key={b.id} v={v} n={g.nodes.get(b.id)!} at={`in:${b.id}`} st="into" sub={[short(b.e), 'text-sky']} />)}
            {near.length > SHOWN && <Box at="more-in" icon={Users} t={`${(near.length - SHOWN).toLocaleString('en')} more`} sub="Press to see them" tone={CARD.into} open={open === 'near'} onClick={() => setOpen(open === 'near' ? undefined : 'near')} />}
            {n.creds && <Box at="creds" icon={KeyRound} t={`Its ${plural(n.creds.n, 'password')}`} sub={n.creds.fresh ? `${n.creds.fresh} added in the last 14 days` : 'Passwords and certificates'} tone={CARD.into} subTone={n.creds.fresh ? 'text-attack' : 'text-sky'} />}
            {devs.slice(0, DEVICES).map((d) => <Box key={d.id} at={`dev:${d.id}`} icon={Laptop} t={d.name} sub={`${d.start ? `Device, added ${since(d.start)}` : 'Device registered to this person'}${d.off ? ', disabled' : ''}`} tone={CARD.into} subTone={isNew(d) ? 'text-attack' : 'text-sky'} />)}
            {devs.length > DEVICES && <Box at="dev:more" icon={Laptop} t={plural(devs.length - DEVICES, 'more device')} sub="Named in words below" tone={CARD.into} subTone="text-sky" />}
            {!near.length && !n.creds && <p className={`text-sm leading-relaxed ${QUIET}`}>{devs.length ? 'Nobody else was found' : 'Nobody was found'}{n.kind === 'user' ? '. Who can reset a person’s password isn’t worked out here' : n.foreign ? ' in this tenant' : ''}.</p>}
            {devices === '' && <p className={`text-sm leading-relaxed ${QUIET}`}>Reading the devices registered to this person.</p>}
            {typeof devices === 'string' && devices !== '' && <p className={`text-sm leading-relaxed ${QUIET}`}>The devices registered to this person couldn’t be read. {devices}</p>}
            {far > 0 && <p className={`text-sm leading-relaxed ${QUIET}`}>{far.toLocaleString('en')} more can get here through these. Press one to walk back.</p>}
          </Col>
          <Col t="The name you picked"><Tile v={v} n={n} at="me" st={away ? 'gone' : 'sel'} sub={[n.kind === 'tenant' ? n.name : n.what, QUIET]} fixed /></Col>
          {doer ? (
            <>
              <Col t={away ? 'What it opened' : 'What it opens'}>
                {own.slice(0, SHOWN).map((h) => <Tile key={h.id} v={v} n={g.nodes.get(h.id)!} at={`out:${h.id}`} st={strong(h.p) ? (away ? 'closed' : 'opens') : ''} sub={[short(h.e), strong(h.p) ? (away ? 'text-signal-ink' : 'text-attack') : QUIET]} />)}
                {own.length > SHOWN && <Box at="more-out" icon={Layers} t={`${(own.length - SHOWN).toLocaleString('en')} more`} sub="Press to see them" tone={red} open={open === 'own'} onClick={() => setOpen(open === 'own' ? undefined : 'own')} />}
                {!own.length && <p className={`text-sm leading-relaxed ${QUIET}`}>{v.gone.size && v.was.size ? 'Nothing is left that it opens.' : 'Nothing was found that it opens.'}</p>}
              </Col>
              <Col t="And through that">
                {groups.map((x) => (x.items.length === 1
                  ? <Tile key={x.key} v={v} n={g.nodes.get(x.items[0].id)!} at={x.key} st={away ? 'closed' : 'opens'} sub={[through(x.kind, x.items[0].p, false), away ? 'text-signal-ink' : 'text-attack']} />
                  : <Box key={x.key} at={x.key} icon={ICON[x.kind]} t={plural(x.items.length, ...WORDS[x.kind])} sub={through(x.kind, x.items[0].p, true)} tone={red} subTone={away ? 'text-signal-ink' : 'text-attack'} open={open === x.key} onClick={() => setOpen(open === x.key ? undefined : x.key)} />))}
                {weak.length > 0 && <Box icon={Search} t={`${weak.length.toLocaleString('en')} more`} sub="Can look, or holds small rights" open={open === 'weak'} onClick={() => setOpen(open === 'weak' ? undefined : 'weak')} />}
                {!groups.length && !weak.length && own.length > 0 && <p className={`text-sm leading-relaxed ${QUIET}`}>Nothing further. What it opens ends there.</p>}
              </Col>
            </>
          ) : (
            <div className="min-w-0 self-center text-sm leading-relaxed">
              <p>This is something to protect. Blue shows who can get to it{backs.size ? `: ${plural(backs.size, 'name')} in all, some of them through others` : ''}.</p>
              <Button className="mt-3" onClick={() => toRoutes(n.id)}><Waypoints aria-hidden className="size-4" />See every route to it</Button>
            </div>
          )}
        </div>
      </div>
      <p className={`mt-2 text-sm ${QUIET}`}>Press a card to walk to that name.{v.gone.size > 0 && !away && v.was.size > v.hits.size ? ` The cut you are looking at closes ${plural(v.was.size - v.hits.size, 'name')} that it opened.` : ''}</p>
      {list && (
        <div className="mt-3 rounded-xl border bg-fd-background p-3">
          <h3 className="text-sm font-medium">{list.t}</h3>
          <ul className="mt-2 grid gap-x-6 gap-y-1 @xl:grid-cols-2 @4xl:grid-cols-3">{list.items.slice(0, 60).map((x) => <li key={x.id} className="min-w-0"><button type="button" onClick={() => v.pick(x.id)} className="flex min-h-10 w-full cursor-pointer items-baseline gap-2 rounded-lg px-2 text-start text-sm hover:bg-fd-accent"><span className="truncate font-medium">{name(x.id)}</span><span className={`min-w-0 flex-1 truncate text-xs ${QUIET}`}>{x.note}</span></button></li>)}</ul>
          {list.items.length > 60 && <p className={`mt-2 text-sm ${QUIET}`}>And {(list.items.length - 60).toLocaleString('en')} more. Search the map for a name to find it.</p>}
        </div>
      )}

      <div className={`mt-6 grid gap-x-10 gap-y-6 border-t pt-5 ${doer ? '@3xl:grid-cols-3' : '@3xl:grid-cols-2'}`}>
        <section>
          <h3 className={`text-sm font-medium ${QUIET}`}>{HEAD[n.kind] ?? 'Who can get to it'}, in words</h3>
          <InWords v={v} items={near} tone={() => 'text-sky'} />
          {n.creds && <p className="mt-3 text-sm leading-relaxed"><span className="font-semibold text-sky">Its {plural(n.creds.n, 'password or certificate', 'passwords and certificates')}</span><span className="block">Whoever holds one can sign in as it.{n.creds.fresh ? ` ${n.creds.fresh} ${n.creds.fresh === 1 ? 'was' : 'were'} added in the last 14 days.` : ''}</span>{n.creds.names.length > 0 && <span className={`block [overflow-wrap:anywhere] ${QUIET}`}>{listed(n.creds.names.map((x) => `“${x}”`), 4)}</span>}</p>}
          {devs.length > 0 && <p className="mt-3 text-sm leading-relaxed"><span className="font-semibold text-sky">{plural(devs.length, 'device')} registered to this person</span><span className="block">A registered laptop or phone stays signed in as its owner.{fresh ? ` ${fresh} ${fresh === 1 ? 'was' : 'were'} added in the last ${NEW_DAYS} days.` : ''} The console’s cut doesn’t disable devices, so if one isn’t theirs, <a href={toHref(pathOf('s11', 'devices'))} onClick={() => fillIn(n.ekind && n.ref ? entityId(n.ekind, n.ref) : undefined, n.ref ? { kind: 'user', ref: n.ref, name: n.upn ?? n.name } : undefined)} className="font-medium underline underline-offset-4">disable it by hand</a>.</span><span className={`block [overflow-wrap:anywhere] ${QUIET}`}>{listed(devs.map((d) => `${d.name}${d.start ? `, added ${since(d.start)}` : ''}${d.off ? ', disabled' : ''}`), 6)}</span></p>}
          {!near.length && !n.creds && !devs.length && <p className={`mt-2.5 text-sm ${QUIET}`}>Nobody was found.</p>}
        </section>
        {doer && (
          <section>
            <h3 className={`text-sm font-medium ${QUIET}`}>What it opens, in words</h3>
            <InWords v={v} items={own} tone={(e) => (strong(e.p) ? 'text-attack' : '')} />
            {!own.length && <p className={`mt-2.5 text-sm ${QUIET}`}>Nothing was found that it opens.</p>}
          </section>
        )}
        <section>
          <h3 className={`text-sm font-medium ${QUIET}`}>Cut it off</h3>
          {v.big ? <><p className="mt-2.5 text-sm leading-relaxed">Cuts are switched off on this made-up tenant. You can still look at what a cut would close.</p>{kinds2.length > 0 && <Button className="mt-3" onClick={() => look(n.id)}>{away ? 'Put it back in the picture' : v.gone.size ? 'Add it to the cut you are looking at' : 'Show the picture after this cut'}</Button>}</>
            : n.kept ? <p className="mt-2.5 text-sm leading-relaxed">{n.kept} is protected, so the console never cuts it.</p>
            : n.ms ? <><p className="mt-2.5 text-sm leading-relaxed">There is no cut for one of Microsoft’s own apps here, because blocking it can stop the Microsoft service behind it.{near.length > 0 && ' Blue shows who in this tenant can sign in as it. Cut those names.'}</p>{n.creds && <p className="mt-2.5 text-sm leading-relaxed"><strong className="font-semibold text-attack">{n.creds.n === 1 ? 'A password or certificate sits' : `${n.creds.n} passwords or certificates sit`} on it in this tenant.</strong> Whoever holds {n.creds.n === 1 ? 'it' : 'one'} can sign in as Microsoft’s app. Older setups put one there, such as a mail server of your own that works together with Exchange Online. If nobody here knows why {n.creds.n === 1 ? 'it is' : 'they are'} there, treat {n.creds.n === 1 ? 'it' : 'them'} as the attacker’s, and <a href={toHref(pathOf('s2', 'creds'))} onClick={() => fillIn(undefined, n.ref ? { kind: 'app', ref: n.ref, name: n.name, appId: n.appId } : undefined)} className="font-medium underline underline-offset-4">remove {n.creds.n === 1 ? 'it' : 'them'} by hand</a>.</p>}</>
            : s?.state === 'cleared' ? <p className="mt-2.5 text-sm leading-relaxed">You marked it as fine, so it isn’t cut. Change that above first.</p>
            : kinds2.length ? (
              <>
                <p className="mt-2.5 text-sm leading-relaxed"><strong className="font-semibold">Nothing happens here.</strong> The next page reads what there is to take away, and you see each change before it goes out.</p>
                <ul className="mt-2 list-disc space-y-1 ps-5 text-sm leading-relaxed">{kinds2.map((a) => <li key={a.id}>{a.t}</li>)}</ul>
                <div className="mt-4 flex flex-col items-start gap-2">
                  <Button big look="main" onClick={() => prepare(v.gone.size ? [...v.gone, n.id] : [n.id])}><Scissors aria-hidden className="size-4.5" />Prepare the cut</Button>
                  <Button onClick={() => look(n.id)}>{away ? 'Put it back in the picture' : v.gone.size ? 'Add it to the cut you are looking at' : 'Show the picture after this cut'}</Button>
                </div>
              </>
            ) : <p className="mt-2.5 text-sm leading-relaxed">{NO_CUT[n.kind] ?? 'The console has no cut for it. Blue shows who can get to it: cut those names.'}</p>}
          {doer && <Button look="quiet" className="mt-2 -ms-4" onClick={() => toRoutes(n.id)}><Waypoints aria-hidden className="size-4" />See every route to it</Button>}
          <details className="mt-2">
            <summary className={`cursor-pointer py-1.5 text-sm font-medium underline-offset-4 hover:underline ${QUIET}`}>IDs</summary>
            <dl className="mt-1 grid gap-x-4 gap-y-1 text-sm">{([['Object ID', n.kind === 'user' || n.kind === 'group' || n.kind === 'app' || n.kind === 'mi' ? n.id : ''], ['App ID', n.appId ?? ''], ['Resource', n.rid ?? '']] as const).filter(([, x]) => x).map(([k, x]) => <div key={k}><dt className={QUIET}>{k}</dt><dd className="font-mono text-[0.8125rem] [overflow-wrap:anywhere]">{x}</dd></div>)}</dl>
          </details>
        </section>
      </div>
    </Card>
  );
}

// ---------- routes to what matters ----------
const ROUTES: Record<Route['kind'], [string, string, string]> = {
  attacker: ['Over a name the attacker may hold', 'A name on each of these is compromised, under suspicion, or was seen by the hunts.', 'bg-attack'],
  open: ['Standing open', 'Nobody was seen on these. Each one is a way in for whoever takes its first name.', 'bg-amber'],
  expected: ['Names that hold the right themselves', 'Each of these was given the right directly, and the hunts saw none of them. That doesn’t make them safe: check that each one should have it.', 'bg-fd-muted-foreground'],
};
function RouteRow({ v, r, closed }: { v: V; r: Route; closed: boolean }) {
  const { g } = v;
  return (
    <li className={`rounded-2xl border bg-fd-card p-2.5 ${closed ? 'border-dashed border-signal-ink/80' : ''}`}>
      <ol className="flex flex-wrap items-center gap-y-2">
        {r.steps.map((s, i) => {
          const n = g.nodes.get(s.id);
          return (
            <li key={s.id} className="flex min-w-0 items-center">
              <div className={`w-52 max-w-full ${closed ? 'opacity-60' : ''}`}>{n ? <Tile v={v} n={n} at={`${r.key}|${i}`} st={v.sel === n.id ? 'sel' : v.gone.has(n.id) ? 'gone' : i === r.steps.length - 1 ? '' : r.kind === 'attacker' && hot(v.signs.get(n.id)) ? 'opens' : ''} sub={[n.kind === 'tenant' ? n.name : n.what, QUIET]} /> : <Box icon={ICON[s.kind ?? 'user']} t={plural(s.n ?? 0, ...WORDS[s.kind ?? 'user'])} sub={`${listed(s.names ?? [], 4)}${(s.n ?? 0) > 3 ? ` and ${(s.n ?? 0) - 3} more` : ''}`} />}</div>
              {s.e && <span className={`flex w-28 shrink-0 flex-col items-center px-1.5 text-center text-[0.6875rem] leading-tight ${QUIET}`}><span>{low1(s.e.s)}</span><ArrowRight aria-hidden className={`size-4 ${closed ? 'text-signal-ink' : r.kind === 'attacker' ? 'text-attack' : ''}`} /></span>}
            </li>
          );
        })}
        {closed && <li className="ms-auto ps-3 text-xs font-medium text-signal-ink">Closed by the cut</li>}
      </ol>
    </li>
  );
}
function RoutesView({ v, target, tiles, setTarget, prepare, setGone, toMap }: { v: V; target: string; tiles: string[]; setTarget: (id: string) => void; prepare: (ids: string[]) => void; setGone: (ids: string[]) => void; toMap: () => void }) {
  const { g, signs, gone } = v, t = g.nodes.get(target)!, [max, setMax] = useState<Record<string, number>>({});
  const all = useMemo(() => routesTo(g, target, signs), [g, target, signs]), left = useMemo(() => (gone.size ? routesTo(g, target, signs, gone) : all), [g, target, signs, gone, all]), cuts = useMemo(() => fewestCuts(g, target, signs), [g, target, signs]);
  const stats = useMemo(() => new Map(tiles.map((id) => [id, id === target ? all.routes : routesTo(g, id, signs).routes])), [g, signs, tiles, target, all]);
  const still = new Set(left.routes.map((r) => r.key)), known = new Set(all.routes.map((r) => r.key));
  const rows = [...all.routes.map((r) => ({ r, closed: gone.size > 0 && !still.has(r.key) })), ...left.routes.filter((r) => !known.has(r.key)).map((r) => ({ r, closed: false }))];
  const bad = all.routes.filter((r) => r.kind === 'attacker').length, badLeft = left.routes.filter((r) => r.kind === 'attacker').length, names = cuts.cuts.map((id) => g.nodes.get(id)?.name ?? id), same = gone.size === cuts.cuts.length && cuts.cuts.every((id) => gone.has(id));
  return (
    <>
      <h2 className={`text-sm font-medium ${QUIET}`}>What would hurt most to lose?</h2>
      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3">
        {tiles.map((id) => {
          const n = g.nodes.get(id)!, l = stats.get(id) ?? [], a = l.filter((r) => r.kind === 'attacker').length, o = l.filter((r) => r.kind === 'open').length, I = iconOf(n);
          return (
            <button key={id} type="button" aria-pressed={id === target} onClick={() => setTarget(id)} className={`flex min-h-24 cursor-pointer items-start gap-3 rounded-2xl border bg-fd-card p-3.5 text-start transition-colors hover:bg-fd-secondary ${id === target ? 'border-signal-ink ring-2 ring-signal-ink/35' : ''}`}>
              <I aria-hidden className={`mt-0.5 size-5 shrink-0 ${id === target ? 'text-signal-ink' : QUIET}`} />
              <span className="min-w-0"><span className="block truncate font-semibold">{title(n)}</span><span className={`block truncate text-sm ${QUIET}`}>{n.kind === 'tenant' ? 'Every account, app and setting' : n.what}</span><span className={`mt-1.5 block text-sm font-medium ${a ? 'text-attack' : QUIET}`}>{a ? `An attacker can use ${plural(a, 'route')}` : 'No route over a name on your board'}</span><span className={`block text-sm ${QUIET}`}>{o ? `${plural(o, 'more route')} stand${o === 1 ? 's' : ''} open` : l.length - a ? `${plural(l.length - a, 'name')} hold${l.length - a === 1 ? 's' : ''} the right` : l.length ? 'Nobody else gets to it' : 'Nobody was found who gets to it'}</span></span>
            </button>
          );
        })}
        <button type="button" onClick={toMap} className={`flex min-h-24 cursor-pointer items-start gap-3 rounded-2xl border border-dashed p-3.5 text-start transition-colors hover:bg-fd-card ${QUIET}`}><Search aria-hidden className="mt-0.5 size-5 shrink-0" /><span><span className="block font-semibold text-fd-foreground">Something else</span><span className="block text-sm leading-snug">Press a vault, a storage account, a subscription or a person on the map, then “See every route to it”.</span></span></button>
      </div>

      <Card className={`mt-5 grid gap-x-10 gap-y-5 p-4 sm:p-5 @4xl:grid-cols-2 ${bad ? 'border-attack/50' : ''}`}>
        <div>
          <p className="text-xl leading-snug font-semibold text-balance">{bad ? `An attacker can use ${bad} of the ${plural(all.routes.length, 'route')} to ${calls(t)}.` : all.routes.length ? `No route to ${calls(t)} runs over a name on your board, or over one the hunts saw.` : `Nobody was found who can get to ${calls(t)}.`}</p>
          <p className={`mt-2 leading-relaxed ${QUIET}`}>{bad ? 'A route is a chain of rights: who can sign in as what, and what that opens. It counts as the attacker’s when a name on it is compromised, under suspicion, or was seen by the hunts. These are the routes this page could read. One that runs over a right it doesn’t read isn’t here.' : all.routes.length ? `${plural(all.routes.length, 'route')} lead${all.routes.length === 1 ? 's' : ''} there all the same. Each one is a way in for whoever takes its first name. This is what the page could read, and not proof that nobody is on them.` : 'That is what this page could read. See what it could not read at the end of the page.'}{all.more ? ' There are more routes than the 240 shown here.' : ''}</p>
          {gone.size > 0 && <p className="mt-2 leading-relaxed font-medium text-signal-ink">{badLeft ? `With the cut you are looking at, ${plural(badLeft, 'route')} of the attacker’s ${badLeft === 1 ? 'is' : 'are'} left.` : bad ? 'With the cut you are looking at, none of the attacker’s routes is left.' : 'The cut you are looking at changes nothing for the attacker here.'}</p>}
        </div>
        {bad > 0 && (
          <div>
            <h3 className={`text-sm font-medium ${QUIET}`}>The fewest cuts that close them</h3>
            {names.length ? (
              <>
                <p className="mt-1.5 flex items-start gap-2.5 font-semibold"><Scissors aria-hidden className={`mt-1 size-4.5 shrink-0 ${QUIET}`} />Cut {listed(names, 4)}</p>
                <p className={`mt-1 leading-relaxed ${QUIET}`}>{cuts.left ? `That closes ${bad - cuts.left} of the ${bad}. ${plural(cuts.left, 'route')} stay${cuts.left === 1 ? 's' : ''} open, because ${cuts.left === 1 ? 'it runs' : 'they run'} over names the console can’t cut, such as groups, machines, protected accounts and Microsoft’s own apps.` : `That closes ${bad === 1 ? 'the one route' : `all ${bad} routes`} that this page found.`} Nothing happens here: the next page shows every change before it goes out.</p>
                <div className="mt-3 flex flex-wrap gap-2">{!v.big && <Button look="main" onClick={() => prepare(cuts.cuts)}><Scissors aria-hidden className="size-4" />Prepare this cut</Button>}<Button onClick={() => setGone(same ? [] : cuts.cuts)}>{same ? 'Show the routes as they are' : 'Show the routes without it'}</Button></div>
              </>
            ) : <p className="mt-1.5 leading-relaxed">None of the names on these routes can be cut here: they are groups, machines, protected accounts or Microsoft’s own apps. Press a name on a route to see who can get to it.</p>}
          </div>
        )}
      </Card>

      {(['attacker', 'open', 'expected'] as const).map((k) => {
        const l = rows.filter((x) => x.r.kind === k), n = max[k] ?? 8;
        if (!l.length) return null;
        return (
          <section key={k} className="mt-7">
            <h2 className="flex items-center gap-2.5 font-semibold"><span aria-hidden className={`size-2.5 rounded-full ${ROUTES[k][2]}`} />{ROUTES[k][0]}<span className={`num font-mono text-sm font-normal ${QUIET}`}>{l.length}</span></h2>
            <p className={`mt-1 text-sm leading-relaxed ${QUIET}`}>{ROUTES[k][1]}</p>
            <ul className="mt-3 space-y-2">{l.slice(0, n).map((x) => <RouteRow key={x.r.key} v={v} r={x.r} closed={x.closed} />)}</ul>
            {l.length > n && <Button className="mt-3" onClick={() => setMax({ ...max, [k]: n + 20 })}>Show {Math.min(20, l.length - n)} more of {l.length}</Button>}
          </section>
        );
      })}
    </>
  );
}

const NEVER = [
  'Deny rules and conditions on a role. A right can be narrower than it looks here.',
  'Sign-in rules. The picture shows what a name may do once it is signed in, not whether a rule would stop the sign-in.',
  'Who can reset whose password, and who can add members to a group without owning it. Roles such as Helpdesk Administrator and Groups Administrator show as “some rights”.',
  'Group membership that has to be switched on first, and who can approve it.',
  'Partners and service providers who manage this tenant from their own.',
  'What Microsoft’s own apps can do by themselves. Those rights are built in, and nothing this page reads lists them. Such an app is in the picture only if it also holds a role or a permission here.',
  'What Exchange Online adds by itself: rights on single mailboxes, and roles inside Exchange.',
  'Your own servers. Whoever controls directory sync or federation can sign in as people here.',
  'Rights inside machines, databases and clusters: local administrators, database users, Kubernetes roles.',
];
function Unread({ g }: { g: Graph }) {
  return (
    <Card aria-label="What this page could not read" className="mt-8 p-4 sm:p-5">
      <h2 className="font-semibold">What this page could not read</h2>
      <p className={`mt-1 max-w-[70ch] text-sm leading-relaxed ${QUIET}`}>A name that looks harmless here can still be dangerous through one of these. So an empty picture is not proof that nothing is open.</p>
      {g.notes.length > 0 && <ul className="mt-3 space-y-1.5">{g.notes.map((x) => <li key={x} className="flex items-start gap-2 text-sm leading-relaxed text-amber"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{x}</li>)}</ul>}
      <h3 className={`mt-4 text-sm font-medium ${QUIET}`}>It never reads these, on any tenant</h3>
      <ul className="mt-2 grid list-disc gap-x-10 gap-y-1.5 ps-5 text-sm leading-relaxed @3xl:grid-cols-2">{NEVER.map((x) => <li key={x}>{x}</li>)}</ul>
    </Card>
  );
}

const LIMIT = 7, WIDE = 12, STEP = 30, SUBS = 12;
const LEVELS: Level[] = ['none', 'read', 'some', 'data', 'secrets', 'azure', 'tenant'];
export function Reach() {
  const c = useCase(), s = useSession(), r = useReach();
  const [view, setView] = useState<'map' | 'routes'>('map'), [filter, setFilter] = useState<'all' | 'bad' | 'hot'>('all'), [q, setQ] = useState('');
  const [sel, setSel] = useState<string>(), [trail, setTrail] = useState<string[]>([]), [gone, setGone] = useState<string[]>([]), [target, setTarget] = useState('tenant'), [missing, setMissing] = useState('');
  const [extra, setExtra] = useState<Record<string, number>>({}), [folds, setFolds] = useState<Record<string, boolean>>({});
  const box = useRef<HTMLDivElement>(null);
  const g = s.api && r.api === s.api ? r.graph : undefined;
  const mark = cutMark(c), again = useRef('');
  useEffect(() => {
    if (!s.api) return;
    if (r.api !== s.api || (!r.graph && !r.busy && !r.error)) void readReach(s.api);
    // a cut ran, or was taken back, since the reading: read again, once for each such change
    else if (r.graph && !r.big && !r.busy && !r.error && r.cuts !== mark && again.current !== mark && !s.cutting) { again.current = mark; void readReach(s.api); }
  }, [s.api, s.cutting, r.api, r.graph, r.big, r.busy, r.error, r.cuts, mark]);
  // a name that another page sent here, and names that a new reading no longer has
  useEffect(() => {
    if (!g) return;
    if (wanted) { const w = wanted, id = find(g, w.ref) ?? find(g, w.name); wanted = undefined; setView('map'); setMissing(id ? '' : w.name); if (id) { setSel(id); setTrail([]); } }
    else if (sel && !g.nodes.has(sel)) setSel(undefined);
    setGone((l) => (l.every((id) => g.nodes.has(id)) ? l : l.filter((id) => g.nodes.has(id))));
    setTarget((id) => (g.nodes.has(id) ? id : 'tenant'));
  }, [g]);
  const signs = useMemo(() => (g && c ? (r.big ? new Map(r.big) : signsOf(g, c)) : new Map<string, Sign>()), [g, c, r.big]), goneSet = useMemo(() => new Set(gone), [gone]);
  const n = g && sel ? g.nodes.get(sel) : undefined;
  const was = useMemo(() => (g && n ? opens(g, n.id) : NO_HITS), [g, n]), hits = useMemo(() => (g && n && goneSet.size ? opens(g, n.id, goneSet) : was), [g, n, goneSet, was]), backs = useMemo(() => (g && n ? into(g, n.id, goneSet.size ? goneSet : undefined) : NO_BACKS), [g, n, goneSet]);
  // the devices of a person are read when that person is pressed
  const person = n?.kind === 'user' && !r.big ? n.id : undefined, devices = person ? r.devices?.get(person) : undefined;
  useEffect(() => { if (s.api && person && g && !r.devices?.has(person)) void readDevices(s.api, person); }, [s.api, person, g, r.devices]);
  // the lanes, the most urgent names first
  const lay = useMemo(() => {
    if (!g) return null;
    // one of Microsoft’s own apps that nothing in this tenant signs in as is no place to start, so it stands behind the others
    const quiet = (x: Node) => Number(!!x.ms && !x.creds && !(g.inc.get(x.id) ?? []).some((e) => e.p === 'be'));
    const order = (a: Node, b: Node) => urgency(signs.get(b.id)) - urgency(signs.get(a.id)) || quiet(a) - quiet(b) || b.rank - a.rank || a.name.localeCompare(b.name);
    const people: Node[] = [], apps: Node[] = [], m365: Node[] = [], subs: SubBox[] = [];
    let all = 0, bad = 0, users = 0, sps = 0;
    for (const x of g.nodes.values()) {
      if (x.lane) all++;
      if (dangerous(x)) bad++;
      if (x.kind === 'user') users++; else if (x.kind === 'app' || x.kind === 'mi') sps++;
      if (x.lane === 'people') people.push(x); else if (x.lane === 'apps' || (x.lane === 'ids' && !x.home)) apps.push(x); else if (x.home === M365) m365.push(x);
      else if (x.kind === 'sub') { const l = g.bySub.get(x.id) ?? [], by = (lane: Lane) => l.filter((y) => y.lane === lane).sort(order); subs.push({ node: x, hosts: by('hosts'), ids: by('ids'), data: by('data'), hot: l.filter((y) => hot(signs.get(y.id))).length, bad: l.filter(dangerous).length, size: l.length }); }
    }
    subs.sort((a, b) => b.hot - a.hot || b.bad - a.bad || b.size - a.size || a.node.name.localeCompare(b.node.name));
    return { people: people.sort(order), apps: apps.sort(order), m365: m365.sort(order), subs, all, bad, users, sps, hot: [...signs].filter(([id, x]) => hot(x) && g.nodes.get(id)?.lane).length };
  }, [g, signs]);
  // how far an attacker gets from the names on the board
  const top = useMemo(() => (g ? routesTo(g, 'tenant', signs).routes.filter((x) => x.kind === 'attacker') : []), [g, signs]), topLeft = useMemo(() => (g && goneSet.size ? routesTo(g, 'tenant', signs, goneSet).routes.filter((x) => x.kind === 'attacker').length : top.length), [g, signs, goneSet, top]), topCuts = useMemo(() => (g && top.length ? fewestCuts(g, 'tenant', signs) : { cuts: [], left: 0 }), [g, signs, top]);
  const worst = useMemo(() => {
    const seen = new Map<string, Power>();
    if (g) for (const id of [...signs].filter(([, x]) => hot(x)).map(([id]) => id).slice(0, 25)) for (const h of opens(g, id).values()) { const k = g.nodes.get(h.id)?.kind; if ((k === 'vault' || k === 'storage' || k === 'm365' || k === 'sub') && strong(h.p) && POW[h.p] > POW[seen.get(h.id) ?? 'look']) seen.set(h.id, h.p); }
    return seen;
  }, [g, signs]);
  const tiles = useMemo(() => {
    if (!g) return [];
    const rank = { vault: 0, m365: 1, storage: 2, sub: 3 } as Record<string, number>, l = [...worst.keys()].sort((a, b) => rank[g.nodes.get(a)!.kind] - rank[g.nodes.get(b)!.kind] || g.nodes.get(a)!.name.localeCompare(g.nodes.get(b)!.name));
    const picks = l.length ? [l.find((id) => g.nodes.get(id)!.kind === 'vault'), l.find((id) => g.nodes.get(id)!.kind === 'm365'), l.find((id) => g.nodes.get(id)!.kind === 'storage' || g.nodes.get(id)!.kind === 'sub')] : [...g.nodes.values()].filter((x) => x.kind === 'm365').slice(0, 2).map((x) => x.id);
    return [...new Set(['tenant', ...picks.filter((x): x is string => !!x), target])].filter((id) => g.nodes.has(id));
  }, [g, worst, target]);
  if (!c || !s.api) return <Connected why={c ? 'This map is read from the tenant each time and isn’t saved with the case. Sign in to read it. The names you picked stand on the board.' : undefined} />;
  const api = s.api, words = q.trim().toLowerCase(), found = (x: Node) => [x.name, x.id, x.upn ?? '', x.appId ?? '', x.rid ?? ''].some((y) => y.toLowerCase().includes(words));
  const pin = new Set<string>();
  if (n) { pin.add(n.id); for (const h of hits.values()) if (!h.e.derived && h.depth <= 2) pin.add(h.id); for (const b of backs.values()) if (b.depth <= 2) pin.add(b.id); }
  const fold = (l: Node[], key: string) => {
    const match = words ? l.filter(found) : l, first = filter === 'hot' ? match.filter((x) => hot(signs.get(x.id))) : filter === 'bad' ? match.filter((x) => dangerous(x) || hot(signs.get(x.id))) : match;
    const ahead = new Set(first.map((x) => x.id)), cand = first === match ? match : [...first, ...match.filter((x) => !ahead.has(x.id))];
    let ahead2 = 0;
    while (ahead2 < WIDE && ahead2 < cand.length && (dangerous(cand[ahead2]) || hot(signs.get(cand[ahead2].id)))) ahead2++;
    const show = cand.slice(0, (first === match ? (words ? WIDE : Math.max(LIMIT, ahead2)) : Math.min(first.length, WIDE)) + (extra[key] ?? 0)), seen = new Set(show.map((x) => x.id));
    let pinned = 0, lit = 0, bad = 0, top = 0;
    // the picked name and the names next to it are always there
    for (const x of match) if (pin.has(x.id) && !seen.has(x.id) && pinned++ < 10) { show.push(x); seen.add(x.id); }
    for (const x of match) if (!seen.has(x.id)) { const h = hits.get(x.id); if ((h && strong(h.p)) || backs.has(x.id)) lit++; if (dangerous(x)) bad++; top = Math.max(top, LEVELS.indexOf(x.level)); }
    return { show, rest: match.length - show.length, lit, bad, top: LEVELS[top] };
  };
  const cut = new Set(c.cuts.filter((k) => k.ran && k.state !== 'undone').map((k) => k.target));
  const pick = (id: string) => { setMissing(''); setTrail((t) => (sel && sel !== id ? [...t.slice(-11), sel] : t)); setSel(sel === id ? undefined : id); };
  const v: V = { g: g!, signs, sel: n?.id, hits, was, backs, gone: goneSet, cut, words, big: !!r.big, pick, fold, more: (k) => setExtra((e) => ({ ...e, [k]: (e[k] ?? 0) + STEP })) };
  const prepare = (ids: string[]) => {
    const names: string[] = [];
    for (const id of new Set(ids)) {
      const x = g?.nodes.get(id), e = x && !x.kept && !x.ms ? asEntity(x, x.level === 'none' ? '' : LEVEL[x.level]) : null, old = e && c.entities.find((y) => y.id === entityId(e.kind, e.ref));
      if (!x || !e || old?.verdict === 'cleared') continue;
      const eid = addEntity(e, 'Picked on the page Who can reach what');
      if (old?.verdict !== 'confirmed') patchEntity(eid, { caution: true });
      names.push(x.name);
    }
    if (!names.length) return;
    log('board', `${plural(names.length, 'name')} picked for the cut`, { d: names.join(', ') });
    void router.push('/console/contain');
  };
  const judge = (x: Node, verdict: Verdict) => { const e = asEntity(x, x.level === 'none' ? '' : LEVEL[x.level]); if (e) void decide(addEntity(e, 'Looked at on the page Who can reach what'), verdict); };
  const look = (id: string) => setGone((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const toRoutes = (id: string) => { setTarget(id); setView('routes'); scrollTo({ top: 0, behavior: smooth() }); };
  const back = () => { setSel(trail.at(-1)); setTrail(trail.slice(0, -1)); };
  const canCut = (x: Node) => { const e = x.kept || x.ms ? null : asEntity(x, ''); return !!e && signs.get(x.id)?.state !== 'cleared' && ACTIONS.some((a) => a.kinds.includes(e.kind) && a.auto); };

  // the map: which subscriptions are on the screen, and which of them are open
  const home = n?.kind === 'sub' ? n.id : n?.home, subs = lay?.subs ?? [], match = words ? subs.filter((x) => found(x.node) || [x.hosts, x.ids, x.data].some((l) => l.some(found))) : subs;
  const shownSubs = match.slice(0, SUBS + (extra.subs ?? 0)), mine = home && !shownSubs.some((x) => x.node.id === home) ? match.find((x) => x.node.id === home) : undefined;
  if (mine) shownSubs.push(mine);
  const restSubs = match.length - shownSubs.length, lights = (id: string) => { const h = hits.get(id); return (!!h && strong(h.p)) || backs.has(id); }, litSubs = n ? match.filter((x) => !shownSubs.includes(x) && (lights(x.node.id) || [x.hosts, x.ids, x.data].some((l) => l.some((y) => lights(y.id))))).length : 0;
  const isOpen = (x: SubBox, i: number) => folds[x.node.id] ?? (x.node.id === home || (x.size > 0 && (words ? i < 6 : subs.length <= 3 || i < 2)));
  const lines: Line[] = [];
  if (n) {
    for (const h of hits.values()) {
      if (!h.e.derived && strong(h.p)) lines.push({ f: h.e.f, t: h.e.t, tone: 'red' });
      if (g?.nodes.get(h.id)?.kind === 'host') for (const e of g.out.get(h.id) ?? []) if (e.p === 'be' && hits.has(e.t) && hits.get(e.t)!.e !== e) lines.push({ f: e.f, t: e.t, tone: 'red' });
    }
    for (const b of backs.values()) if (!b.e.derived) lines.push({ f: b.e.f, t: b.e.t, tone: 'blue' });
    if (goneSet.size) for (const h of was.values()) if (!h.e.derived && strong(h.p) && !hits.has(h.id)) lines.push({ f: h.e.f, t: h.e.t, tone: 'cut' });
  }
  const tenantHit = hits.get('tenant'), tenantSt = g ? stateOf(v, 'tenant') : '';
  const on = new Set(top.flatMap((x) => x.steps.slice(0, -1).map((y) => y.id)).filter((id) => hot(signs.get(id)))), sure = [...on].filter((id) => signs.get(id)?.state === 'confirmed').length, unsure = on.size - sure;
  const who = sure && unsure ? `the ${plural(sure, 'name')} you confirmed and ${unsure} more under suspicion` : sure ? `the ${sure === 1 ? 'name' : `${sure} names`} you confirmed` : `${unsure === 1 ? 'one name' : `${unsure} names`} that the hunts saw or that you suspect`;
  const reach = [...worst].reduce((a, [id, p]) => { const k = g?.nodes.get(id)?.kind; if (k === 'sub' && p === 'change') a.subs++; else if (k === 'vault') a.vaults++; else if (k !== 'sub') a.data++; return a; }, { subs: 0, vaults: 0, data: 0 });
  const stale = !!g && !r.big && r.cuts !== mark, cutNames = gone.map((id) => g?.nodes.get(id)?.name ?? id);
  return (
    <>
      <Title sub="Every name this page found a right for, and what each of them opens. Press a name to see how far it reaches and who can get to it, then cut it off. What it could not read stands at the end." right={g ? <Button disabled={!!r.busy} onClick={() => void readReach(api)}><RotateCcw aria-hidden className={`size-4 ${r.busy ? 'animate-spin' : ''}`} />Read again</Button> : undefined}>Who can reach what</Title>
      {!g && !r.error && <Card className="p-5"><Bar done={0} all={0} label={r.busy ?? 'Reading who holds which right'} /><p className={`mt-3 text-sm ${QUIET}`}>Roles, permissions, vaults, groups, and the machines that run as an identity. This only reads.</p></Card>}
      {r.error && <p role="alert" className="mb-4 rounded-xl border border-attack/50 p-4 leading-relaxed text-attack">{r.error} <button type="button" className="cursor-pointer font-semibold underline underline-offset-4" onClick={() => void readReach(api)}>Try again</button></p>}
      {g && lay && (
        <div className="@container">
          {r.big && <p className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-signal-ink/50 bg-fd-card px-4 py-3 leading-relaxed"><span className="min-w-0 flex-1 basis-72">This is a made-up tenant of {g.nodes.size.toLocaleString('en')} names in {plural(lay.subs.length, 'subscription')}, to show how the page copes with a very large one. Cuts are switched off here.</span><Button onClick={() => { setSel(undefined); setGone([]); setTrail([]); setExtra({}); setFolds({}); dropReach(); }}>Back to the practice tenant</Button></p>}
          {r.busy && <p role="status" className={`mb-4 flex items-center gap-2.5 text-sm ${QUIET}`}><Loader aria-hidden className="size-4 shrink-0 animate-spin" />{r.busy}. {r.part ? 'The rights are in the picture already. Who can sign in as each name comes next.' : 'Until then you see the picture from before.'}</p>}
          {stale && !r.busy && <p className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-amber/50 bg-fd-card px-4 py-3 leading-relaxed"><span className="min-w-0 flex-1 basis-64">A cut ran or was taken back after this was read, so the picture is older than the tenant.</span><Button onClick={() => void readReach(api)}><RotateCcw aria-hidden className="size-4" />Read again</Button></p>}
          {missing && <p className="mb-4 rounded-xl border bg-fd-card px-4 py-3 leading-relaxed">{missing} holds none of the rights this page reads, so it isn’t in the picture.</p>}

          {view === 'routes' ? null : top.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-attack/50 bg-fd-card px-4 py-3.5 sm:px-5">
              <TriangleAlert aria-hidden className="size-5.5 shrink-0 text-attack max-sm:hidden" />
              <p className="min-w-0 flex-1 basis-80 leading-relaxed"><strong className="font-semibold">From {who}, an attacker can take over the whole tenant.</strong> This page found {plural(top.length, 'route')} there.{topCuts.cuts.length > 0 && ` Cutting ${listed(topCuts.cuts.map((id) => g.nodes.get(id)?.name ?? id), 4)} closes ${topCuts.left ? `${top.length - topCuts.left} of them` : top.length === 1 ? 'it' : 'all of them'}.`}{goneSet.size > 0 && <span className="font-medium text-signal-ink"> With the cut you are looking at, {topLeft ? `${topLeft} ${topLeft === 1 ? 'is' : 'are'} left` : 'none is left'}.</span>}</p>
              <div className="flex flex-wrap gap-2">{topCuts.cuts.length > 0 && !r.big && <Button look="main" onClick={() => prepare(topCuts.cuts)}><Scissors aria-hidden className="size-4" />Prepare this cut</Button>}<Button onClick={() => toRoutes('tenant')}>See the routes<ArrowRight aria-hidden className="size-4" /></Button></div>
            </div>
          ) : lay.hot > 0 && worst.size > 0 ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-amber/50 bg-fd-card px-4 py-3.5 sm:px-5">
              <p className="min-w-0 flex-1 basis-80 leading-relaxed"><strong className="font-semibold">From the names on your board and the ones the hunts saw, an attacker can {listed([reach.subs ? `change ${plural(reach.subs, 'subscription')}` : '', reach.vaults ? `read the secrets of ${plural(reach.vaults, 'key vault')}` : '', reach.data ? `reach data in ${plural(reach.data, reach.subs || reach.vaults ? 'more place' : 'place')}` : ''].filter(Boolean))}.</strong> No route to the whole tenant was found from them.</p>
              <Button onClick={() => toRoutes(tiles[1] ?? 'tenant')}>See the routes<ArrowRight aria-hidden className="size-4" /></Button>
            </div>
          ) : (
            <p className="rounded-2xl border bg-fd-card px-4 py-3.5 leading-relaxed sm:px-5">{lay.hot ? 'Nothing dangerous was found that the names on your board open. That is what this page could read, and not proof.' : <>No name in this picture is on your <a href={toHref('/console/board')} className="font-medium underline underline-offset-4">board</a>, and the <a href={toHref('/console/hunt')} className="font-medium underline underline-offset-4">hunts</a> saw none of them. So this shows who could reach what. Confirm a name, and you see how far an attacker gets from it.</>}</p>
          )}

          <div className={`flex flex-wrap items-center gap-3 ${view === 'routes' ? '' : 'mt-5'}`}>
            <Choice label="What to show" value={view} onChange={setView} items={[{ v: 'map', t: 'Map' }, { v: 'routes', t: 'Routes' }]} />
            {view === 'map' && <div className="max-w-full overflow-x-auto"><Choice label="Which names" value={filter} onChange={setFilter} items={[{ v: 'all', t: `Everything, ${lay.all.toLocaleString('en')}` }, { v: 'bad', t: `Dangerous, ${lay.bad.toLocaleString('en')}` }, { v: 'hot', t: `Look first, ${lay.hot.toLocaleString('en')}` }]} /></div>}
            {view === 'map' && <label className="relative min-w-0 flex-1 basis-56"><span className="sr-only">Find a name</span><Search aria-hidden className={`absolute start-3 top-1/2 size-4 -translate-y-1/2 ${QUIET}`} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a name, an ID or a machine" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="h-11 w-full rounded-xl border bg-fd-background ps-9 pe-3 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:h-10 sm:text-sm" /></label>}
            <span className={`ms-auto text-sm ${QUIET}`}>Read {ago(g.at)}</span>
          </div>
          <p role="status" className="sr-only">{n ? `${title(n)} is picked. It opens ${plural(hits.size, 'name')}, and ${plural(backs.size, 'name')} can get to it. The details stand below the ${view === 'map' ? 'map' : 'routes'}.` : ''}</p>

          {view === 'map' ? (
            <section aria-label="The map of the tenant" className="mt-4">
              <div ref={box} className={`relative rounded-2xl border bg-fd-background p-3 sm:p-4 ${FRAME[tenantSt]}`}>
                <Lines box={box} lines={lines} show="@4xl:block" />
                <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <button type="button" aria-pressed={sel === 'tenant'} onClick={() => pick('tenant')} className="-ms-1.5 flex min-h-9 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-start text-sm hover:bg-fd-accent"><Crown aria-hidden className={`size-4.5 shrink-0 ${QUIET}`} /><span className="truncate"><span className="font-semibold">{g.tenant.name}</span><span className={QUIET}>, the whole tenant</span></span></button>
                  {(tenantHit || tenantSt === 'closed') && <span className={`text-xs font-medium ${tenantSt === 'closed' ? 'text-signal-ink' : tenantHit && strong(tenantHit.p) ? 'text-attack' : QUIET}`}>{tenantSt === 'closed' ? 'Closed by the cut' : tenantHit!.p === 'all' ? 'Can take over all of this' : tenantHit!.e.s}</span>}
                </div>
                <div className="relative mt-3 grid gap-x-7 gap-y-6 @xl:grid-cols-2 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,3.3fr)]">
                  <LaneCol v={v} name="People and outsiders" l={lay.people} k="people" none="Nobody holds a right that was read" after={!words && (g.rest.people ?? 0) > lay.users ? <p className={`text-xs leading-snug ${QUIET}`}>{((g.rest.people ?? 0) - lay.users).toLocaleString('en')} more people hold none of the rights this page reads.</p> : undefined} />
                  <LaneCol v={v} name="Apps" l={lay.apps} k="apps" none="No app holds a right that was read" after={!words && (g.rest.apps ?? 0) > lay.sps ? <p className={`text-xs leading-snug ${QUIET}`}>{((g.rest.apps ?? 0) - lay.sps).toLocaleString('en')} more apps and identities hold none of the rights this page reads.</p> : undefined} />
                  <div className="flex min-w-0 flex-col gap-3 @xl:col-span-2 @4xl:col-span-1">
                    {shownSubs.map((x, i) => <SubFrame key={x.node.id} v={v} s={x} open={isOpen(x, i)} toggle={() => setFolds((f) => ({ ...f, [x.node.id]: !isOpen(x, i) }))} />)}
                    {restSubs > 0 && <Fold n={restSubs} lit={litSubs > 0} sub={litSubs ? `${litSubs.toLocaleString('en')} of them in what you picked` : words ? 'subscriptions that match' : 'subscriptions, the less dangerous ones'} onOpen={() => v.more('subs')} />}
                    {!shownSubs.length && <p className={`text-sm ${QUIET}`}>{words ? 'No subscription has a match.' : 'No subscription could be read with this account.'}</p>}
                    {lay.m365.length > 0 && (!words || lay.m365.some(found)) && (
                      <section aria-label="Microsoft 365" className="rounded-2xl border p-2.5 @xl:p-3">
                        <h3 className="flex min-h-9 items-center gap-2 px-1.5 text-sm font-semibold"><Mail aria-hidden className={`size-4.5 ${QUIET}`} />Microsoft 365</h3>
                        <div className="mt-1.5 grid gap-x-7 gap-y-2 @xl:grid-cols-3">{v.fold(lay.m365, 'm365').show.map((x) => <Tile key={x.id} v={v} n={x} />)}</div>
                      </section>
                    )}
                  </div>
                </div>
              </div>
              <Legend />
            </section>
          ) : <div className="mt-5"><RoutesView v={v} target={g.nodes.has(target) ? target : 'tenant'} tiles={tiles} setTarget={setTarget} prepare={prepare} setGone={setGone} toMap={() => setView('map')} /></div>}

          {n && <Picture v={v} n={n} devices={devices} back={back} backTo={trail.length ? g.nodes.get(trail.at(-1)!) : undefined} toRoutes={toRoutes} prepare={prepare} look={look} judge={judge} />}
          <Unread g={g} />
          {api.kind === 'demo' && !r.big && <p className={`mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm leading-relaxed ${QUIET}`}><span className="min-w-0 flex-1 basis-72">The practice tenant is small. To see how this page copes with a very large one, try a made-up tenant of 27,000 names in 300 subscriptions.</span><Button onClick={() => { setSel(undefined); setGone([]); setTrail([]); setExtra({}); setFolds({}); showBig(api); }}>Try the very large one</Button></p>}

          {(gone.length > 0 || n) && (
            <div className={`sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 -mx-4 mt-8 flex items-center gap-x-3 gap-y-2 border-t bg-fd-background/95 px-4 py-3 backdrop-blur-sm sm:-mx-8 sm:gap-x-4 sm:px-8 md:bottom-0 ${gone.length ? 'flex-wrap' : ''}`}>
              {gone.length > 0 ? (
                <>
                  <div className="min-w-0 flex-1 basis-64"><p className="font-semibold [overflow-wrap:anywhere]">The picture without {listed(cutNames, 4)}</p><p className={`text-sm ${QUIET}`}>Dashed yellow is what this cut closes. Nothing has been changed.</p></div>
                  <Button onClick={() => setGone([])}><Undo2 aria-hidden className="size-4" />Back to how it is</Button>
                  {!r.big && <Button big look="main" onClick={() => prepare(gone)}><Scissors aria-hidden className="size-4.5" />Prepare the cut</Button>}
                </>
              ) : n && (
                <>
                  <div className="min-w-0 flex-1"><p className="leading-snug font-semibold max-sm:line-clamp-2 max-sm:[overflow-wrap:anywhere] sm:truncate">{title(n)}</p><p className={`text-sm leading-snug max-sm:line-clamp-2 sm:truncate ${acts(n) ? TONE[n.level] : QUIET}`}><span className="sm:hidden">{acts(n) && n.level !== 'none' ? LEVEL[n.level] : n.kind === 'tenant' ? n.name : n.what}</span><span className="max-sm:hidden">{acts(n) && n.level !== 'none' ? LEVEL[n.level] : n.kind === 'tenant' ? n.name : n.what}{`. ${hits.size ? `Opens ${plural(hits.size, 'name')}` : ''}${hits.size && backs.size ? ', and ' : ''}${backs.size ? `${plural(backs.size, 'name')} can get to it` : ''}`.replace(/\. $/, '')}</span></p></div>
                  <Button onClick={() => document.getElementById('reach-name')?.scrollIntoView({ behavior: smooth(), block: 'start' })}><ArrowDown aria-hidden className="size-4" /><span className="max-sm:sr-only">See all of it</span></Button>
                  {canCut(n) && !r.big && <Button big look="main" className="max-sm:px-3.5" onClick={() => prepare([n.id])}><Scissors aria-hidden className="size-4.5" />Prepare the cut</Button>}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
/** The way in from other pages, with what is known so far */
export function ReachCard({ className = '' }: { className?: string }) {
  const c = useCase(), r = useReach(), { api } = useSession(), g = api && r.api === api && !r.big ? r.graph : undefined, old = !!g && r.cuts !== cutMark(c);
  const bad = useMemo(() => (g && c && !old ? routesTo(g, 'tenant', signsOf(g, c)).routes.filter((x) => x.kind === 'attacker').length : 0), [g, c, old]);
  if (!c || !api) return null;
  return (
    <a href={toHref('/console/reach')} className={`flex min-h-15 items-center gap-3.5 rounded-2xl border bg-fd-card px-4 py-3.5 transition-colors hover:bg-fd-accent sm:px-5 ${bad ? 'border-attack/50' : ''} ${className}`}>
      <Waypoints aria-hidden className={`size-5.5 shrink-0 ${bad ? 'text-attack' : 'text-signal-ink'}`} />
      <span className="min-w-0 flex-1"><span className="block font-semibold">Who can reach what</span><span className={`block text-sm leading-snug ${QUIET}`}>{bad ? `The map found ${plural(bad, 'route')} that an attacker can use to the whole tenant. See the fewest cuts that close them` : old ? 'A cut ran or was taken back since the map was read. Open it to see what is still open' : g ? `${g.nodes.size.toLocaleString('en')} names on one map. See what each one opens, and who can get to it` : 'A map of every name that holds a right, what it opens, and the routes to the whole tenant'}</span></span>
      <ArrowRight aria-hidden className={`size-4.5 shrink-0 ${QUIET}`} />
    </a>
  );
}
