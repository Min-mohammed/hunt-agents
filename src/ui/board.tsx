import { Fragment, useId, useState, type CSSProperties } from 'react';
import { ArrowRight, Building2, Check, Cloud, Minus, Network, RotateCcw } from 'lucide-react';
import { AREAS, CLOUDS, TOP, pageById, site, type Area, type Effect, type MatrixRow } from '../data';
import { toHref } from '../router';
import { Icon } from './icons';

const RANK: Effect[] = ['no', 'new', 'part', 'stop'];
const WORD: Record<Effect, string> = { no: 'works', new: 'no new ones', part: 'partly stopped', stop: 'stopped' };
const best = (r: MatrixRow, pulled: Set<string>) => [...pulled].filter((c) => r.v[c]).reduce<Effect>((a, c) => (RANK.indexOf(r.v[c][0]) > RANK.indexOf(a) ? r.v[c][0] : a), 'no');

function Breaker({ k, label, off, onFlip, all, className = 'flex' }: { k: string; label: string; off: boolean; onFlip: () => void; all?: boolean; className?: string }) {
  return (
    <button type="button" aria-pressed={off} aria-label={`${label}, ${k.toUpperCase()}`} onClick={onFlip} className={`group cursor-pointer flex-col items-center gap-2 rounded-lg pb-1 text-center outline-offset-4 ${className}`}>
      <span className={`-mb-0.5 font-mono text-[0.6875rem] leading-none ${off ? 'text-signal-ink' : 'text-(--engrave)'}`}>{k.toUpperCase()}</span>
      <span className={`relative block h-19 w-11 rounded-[9px] bg-(--slot) p-1 shadow-[0_2px_5px_rgb(0_0_0/0.5)_inset,0_1px_0_rgb(255_255_255/0.12)] ${all ? 'ring-2 ring-signal' : ''}`}>
        <span aria-hidden className={`hazard absolute inset-x-1 top-1 h-8 rounded-[6px] transition-opacity duration-150 ${off ? 'opacity-100' : 'opacity-0'}`} />
        <span aria-hidden className={`absolute inset-x-1 top-1 grid h-9 place-items-center rounded-[6px] bg-linear-to-b shadow-[0_3px_5px_rgb(0_0_0/0.45),0_1px_0_#fff_inset] transition-transform duration-200 ease-[cubic-bezier(.3,1.5,.5,1)] group-active:scale-95 motion-reduce:transition-none ${all ? 'from-[#fff6a8] to-[#f0d94a]' : 'from-[#f7f6f1] to-[#c9c7bf]'} ${off ? 'translate-y-8' : ''}`}>
          <span className="flex flex-col gap-[3px]"><i className="block h-px w-5 bg-black/35" /><i className="block h-px w-5 bg-black/35" /><i className="block h-px w-5 bg-black/35" /></span>
        </span>
      </span>
      <span className={`text-[0.78125rem] leading-[1.2] font-medium @xl:text-[0.71875rem] @xl:tracking-tight @3xl:text-[0.78125rem] @3xl:tracking-normal ${off ? 'text-signal-ink' : ''}`}>{label.replace(/-/g, '\u2011')}</span>
    </button>
  );
}
/** Why a flipped switch leaves something behind: what each one did, and what ends it for good */
function Reasons({ r, cols, pulled, id }: { r: MatrixRow; cols: string[]; pulled: Set<string>; id: string }) {
  const did = cols.filter((c) => pulled.has(c) && r.v[c][0] !== 'no'), full = cols.filter((c) => r.v[c][0] === 'stop');
  const link = 'font-medium text-[#fff383] underline underline-offset-4';
  return (
    <div id={id} className="mt-1 mb-2.5 grid gap-2.5 rounded-lg border border-white/12 bg-white/6 p-3 text-[0.8125rem] leading-relaxed">
      {r.w && <p>{r.w.why}</p>}
      {did.length > 0 && (
        <div>
          <p className="font-medium">What {did.length > 1 ? 'the flipped switches do' : 'the flipped switch does'}</p>
          <ul className="mt-1 grid gap-1.5">
            {did.map((c) => <li key={c} className="text-[#e8e6e0]/80"><span className="font-medium text-[#e8e6e0]">{pageById[c].short} ({c.toUpperCase()}):</span> {r.v[c][1]}</li>)}
          </ul>
        </div>
      )}
      <p>
        <span className="font-medium">What ends it: </span>
        {r.w ? <>{r.w.do} <a className={link} href={toHref(r.w.u)}>{r.w.t}</a></> : full.map((c, i) => <span key={c}>{i > 0 && (i === full.length - 1 ? ' or ' : ', ')}<a className={link} href={toHref(pageById[c].path)}>{pageById[c].short} ({c.toUpperCase()})</a></span>)}
      </p>
    </div>
  );
}
/** One area's breakers and a readout. Flip one to see what it takes away from the attacker, and what it doesn't. On the home page (intro) it says what it is, and uses plain names. */
export function Board({ a = 'cloud', intro }: { a?: Area; intro?: boolean }) {
  const { cols, rows } = site.boards[a], every = AREAS[a].all;
  const [pulled, setPulled] = useState(new Set<string>());
  const [last, setLast] = useState<string | undefined>();
  const [open, setOpen] = useState<string | undefined>(), uid = useId();
  const all = cols.every((c) => pulled.has(c));
  const flip = (k: string) => {
    const n = new Set(pulled);
    n.has(k) ? n.delete(k) : n.add(k);
    setPulled(n);
    setLast(n.has(k) ? k : [...n].at(-1));
  };
  const pullAll = () => (setPulled(new Set(all ? [] : cols)), setLast(all ? undefined : (every ?? cols.at(-1))));
  const state = rows.map((r) => ({ ...r, e: best(r, pulled) }));
  const live = state.filter((r) => r.e !== 'stop').length, asks = (e: Effect) => e === 'part' || e === 'new' || (e === 'no' && all), info = pageById[all && every ? every : (last ?? AREAS[a].page)];
  return (
    <div className={`not-prose rounded-[22px] border border-black/25 bg-linear-to-b from-(--body-top) to-(--body-bot) p-3 shadow-[0_1px_0_0_rgb(255_255_255/0.14)_inset,0_18px_40px_-18px_rgb(0_0_0/0.55)] sm:p-4 ${intro ? '' : 'my-7'}`}>
      <div className="grid gap-4 @container lg:gap-5">
        {intro && (
          <div className="px-1 pt-1">
            <h2 className="text-lg font-semibold">Kill switches</h2>
            <p className="mt-0.5 text-sm leading-relaxed text-(--engrave)">Each one shuts out a whole group at once. Flip one to see what it takes from the attacker. This is only a model, so nothing real happens.</p>
          </div>
        )}
        <div className="rounded-xl border border-black bg-[#070706] p-3.5 text-[#e8e6e0] shadow-[0_0_0_3px_#0d0d0c,0_10px_24px_-10px_#000_inset] sm:p-4">
          <div className="mb-2.5 flex items-baseline justify-between gap-3 border-b border-white/12 pb-2.5">
            <p className="text-sm font-medium">What the attacker can use</p>
            <p aria-live="polite" className="num font-mono text-[0.8125rem] text-[#fff383]">{live === rows.length ? `all ${live} work` : live ? `${live} of ${rows.length} not fully stopped` : 'all stopped'}</p>
          </div>
          <ul className="grid grid-flow-row-dense items-start gap-x-6 sm:grid-cols-2">
            {state.map((r) => (
              <Fragment key={r.id}>
                <li title={intro ? `${r.t}. ${r.s}` : r.s} className="flex min-h-7.5 items-center gap-2.5 text-[0.8125rem] leading-tight">
                  <span aria-hidden className={`size-2 shrink-0 rounded-full transition-all duration-300 ${r.e === 'no' ? 'bg-[#ff8068] shadow-[0_0_9px_1px_#ff806888]' : r.e === 'new' ? 'bg-[#ff8068]/60' : r.e === 'part' ? 'bg-[#ffb56b]' : 'ring-1 ring-white/35 ring-inset'}`} />
                  <span className={`min-w-0 flex-1 transition-opacity duration-300 ${r.e === 'stop' ? 'line-through decoration-[#fff383] decoration-2 opacity-55' : ''}`}>{intro ? r.p : r.t}</span>
                  <span className={`shrink-0 font-mono text-xs ${r.e === 'stop' ? 'text-[#fff383]' : r.e === 'part' ? 'text-[#ffb56b]' : 'text-[#ff9c88]'}`}>{WORD[r.e]}</span>
                  {asks(r.e) && <button type="button" aria-expanded={open === r.id} aria-controls={open === r.id ? `${uid}-${r.id}` : undefined} aria-label={`Why? ${intro ? r.p : r.t}: ${WORD[r.e]}`} onClick={() => setOpen(open === r.id ? undefined : r.id)} className="-my-1 shrink-0 cursor-pointer py-2 text-xs font-medium underline decoration-white/40 underline-offset-4 hover:decoration-current">Why?</button>}
                </li>
                {/* across both columns: the next thing in the list moves up beside this one */}
                {open === r.id && asks(r.e) && <li className="sm:col-span-2"><Reasons r={r} cols={cols} pulled={pulled} id={`${uid}-${r.id}`} /></li>}
              </Fragment>
            ))}
          </ul>
        </div>
        <div className="grid grid-cols-3 gap-x-2 gap-y-4 px-1 min-[420px]:grid-cols-5 @xl:grid-cols-(--breakers) @xl:gap-x-1" style={{ '--breakers': `repeat(${Math.max(cols.length, 7)}, minmax(0, 1fr))` } as CSSProperties}>
          {cols.map((k) => <Breaker key={k} k={k} label={pageById[k].short!} off={pulled.has(k)} onFlip={() => flip(k)} />)}
          {every && <Breaker k={every} label="Everything" off={all} onFlip={pullAll} all className="hidden min-[420px]:flex @xl:hidden" />}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-black/20 px-1 pt-3.5 dark:border-white/8">
          <button type="button" aria-pressed={all} onClick={pullAll} className={`h-11 inline-flex ${every ? 'min-[420px]:hidden @xl:inline-flex' : ''} cursor-pointer items-center gap-2.5 rounded-[10px] px-4 text-sm font-semibold transition-transform active:scale-97 ${all ? 'bg-fd-foreground text-fd-background' : 'bg-signal text-on-signal shadow-[0_2px_0_rgb(0_0_0/0.35)]'}`}>
            <span aria-hidden className="hazard size-4 rounded-[4px] ring-1 ring-black/30" />{all ? 'All of them are flipped' : every ? `Flip all of them (${every.toUpperCase()})` : 'Flip all of them'}
          </button>
          {pulled.size > 0 && <button type="button" onClick={() => (setPulled(new Set()), setLast(undefined))} className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-[10px] px-3 text-sm font-medium text-(--engrave) hover:text-fd-foreground"><RotateCcw aria-hidden className="size-3.5" />Put them back</button>}
          <p className="min-w-0 basis-full text-sm leading-relaxed text-(--engrave) sm:basis-0 sm:grow sm:ps-2">
            {all ? AREAS[a].left : last ? info.desc : intro ? 'What do these names mean, and which one do you need?' : 'Flip a switch to see what it stops. This is only a model, so nothing real happens.'}{' '}
            {last || (all && every) ? <a className="font-medium whitespace-nowrap text-signal-ink underline underline-offset-4" href={toHref(info.path)}>How to do it: {info.id.toUpperCase()}</a> : intro && <a className="font-medium whitespace-nowrap text-signal-ink underline underline-offset-4" href={toHref(pageById.kill.path)}>Choose a kill switch</a>}
          </p>
        </div>
      </div>
    </div>
  );
}

const ABOUT: Partial<Record<Area, { icon: typeof Cloud; what: string; not: string }>> = {
  cloud: { icon: Cloud, what: 'Azure, Entra ID and Microsoft 365, AWS, or Google Cloud. Sessions, keys, roles, apps, whole subscriptions and accounts.', not: 'your own servers and domain' },
  onprem: { icon: Building2, what: 'Active Directory and the machines that trust it. Domain controllers, policies, certificates, tier 0 devices.', not: 'a session in the cloud' },
  other: { icon: Network, what: 'What stands beside both. Remote access, single machines, web sites, backups, hypervisors, pipelines.', not: 'accounts and passwords' },
};
/** The first choice: where to cut. */
export function Areas() {
  return (
    <div className="not-prose my-6 grid gap-3 lg:grid-cols-3">
      {TOP.map((k) => {
        const { icon: I, what, not } = ABOUT[k]!, n = (k === 'cloud' ? CLOUDS : [k]).reduce((sum, x) => sum + site.boards[x].cols.length + (AREAS[x].all ? 1 : 0), 0);
        return (
          <a key={k} href={toHref(pageById[AREAS[k].page].path)} className="group flex flex-col rounded-2xl border bg-fd-card p-4 transition-colors hover:border-signal-ink/60 hover:bg-fd-accent sm:p-5">
            <span className="flex items-center gap-3"><I aria-hidden className="size-6 shrink-0 text-signal-ink" /><span className="text-lg font-semibold">{AREAS[k].t}</span></span>
            <span className="mt-2.5 block text-[0.9375rem] leading-relaxed">{what}</span>
            <span className="mt-1.5 mb-4 block text-sm leading-relaxed text-fd-muted-foreground">Doesn’t reach {not}.</span>
            <span className="mt-auto inline-flex items-center gap-1.5 font-medium text-signal-ink">Show {n} switches<ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
          </a>
        );
      })}
    </div>
  );
}
const CELL: Record<Effect, { t: string; d: string }> = {
  stop: { t: 'Stops it', d: 'Ends what the attacker already has' },
  part: { t: 'Partly', d: 'Works in some places, or from some places' },
  new: { t: 'New ones only', d: 'Copies already taken still work' },
  no: { t: 'No effect', d: 'Carries on as before' },
};
function Dot({ e }: { e: Effect }) {
  if (e === 'stop') return <span className="grid size-6 place-items-center rounded-md bg-signal text-on-signal"><Check aria-hidden className="size-4" strokeWidth={3} /></span>;
  if (e === 'part') return <span className="block size-6 rounded-md border-2 border-signal-ink bg-[linear-gradient(135deg,var(--signal-ink)_50%,transparent_50%)]" />;
  if (e === 'new') return <span className="block size-6 rounded-md border-2 border-dashed border-signal-ink" />;
  return <span className="grid size-6 place-items-center text-fd-muted-foreground/70"><Minus aria-hidden className="size-4" /></span>;
}
export function Matrix({ a = 'cloud' }: { a?: Area }) {
  const { cols, rows } = site.boards[a];
  const [picked, setPicked] = useState(new Set<string>());
  // opens on the first thing that a switch really stops, as an example of how to read it
  const [cell, setCell] = useState(() => { const r = rows.find((x) => cols.some((c) => x.v[c][0] === 'stop')) ?? rows[0]; return { r: r.id, c: cols.find((c) => r.v[c][0] === 'stop') ?? cols[0] }; });
  const flip = (k: string) => {
    const n = new Set(picked);
    n.has(k) ? n.delete(k) : n.add(k);
    setPicked(n);
  };
  const n = (c: string, e: string) => rows.filter((r) => picked.has(r.id) && r.v[c][0] === e).length;
  // a full stop counts before any number of partial ones, and those decide only where nothing else does
  const total = (c: string) => n(c, 'stop') * (rows.length + 1) + n(c, 'part'), top = Math.max(0, ...cols.map(total));
  const row = rows.find((r) => r.id === cell.r)!, [e, why] = row.v[cell.c];
  return (
    <div className="not-prose my-7 overflow-hidden rounded-2xl border bg-fd-card">
      <ul className="flex flex-wrap gap-x-5 gap-y-2 border-b px-4 py-3 text-sm">
        {(['stop', 'part', 'new', 'no'] as const).map((k) => <li key={k} className="flex items-center gap-2" title={CELL[k].d}><Dot e={k} />{CELL[k].t}</li>)}
      </ul>
      <div className="overflow-x-auto overscroll-x-contain max-sm:max-h-[72dvh] max-sm:overflow-y-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th scope="col" className="sticky start-0 top-0 z-3 bg-fd-card px-3 py-2.5 text-start align-bottom font-medium sm:px-4">The attacker holds</th>
              {cols.map((c) => (
                <th key={c} scope="col" className="sticky top-0 z-2 bg-fd-card p-0 text-center align-bottom font-medium">
                  <span className={`block px-1 py-2.5 ${picked.size && total(c) === top && top ? 'bg-signal/15' : ''}`}><a href={toHref(pageById[c].path)} title={pageById[c].title} className="block min-w-11 font-mono text-[0.8125rem] underline decoration-fd-border underline-offset-4 hover:decoration-current">{c.toUpperCase()}</a>
                  <span className="num mt-0.5 block h-4 font-mono text-xs font-normal text-fd-muted-foreground">{picked.size ? `${n(c, 'stop')}/${picked.size}` : ''}</span>{picked.size > 0 && cols.some((x) => n(x, 'part')) && <span className="num block h-4 font-mono text-xs font-normal whitespace-nowrap text-fd-muted-foreground">{n(c, 'part') ? `+${n(c, 'part')} part` : ''}</span>}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="group">
                <th scope="row" className="sticky start-0 z-1 w-52 min-w-42 border-t bg-fd-card text-start font-normal sm:min-w-60">
                  <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2.5 sm:px-4">
                    <input type="checkbox" checked={picked.has(r.id)} onChange={() => flip(r.id)} className="mt-0.5 size-4 shrink-0 accent-(--signal-ink)" />
                    <span className="leading-snug"><span className="font-medium">{r.t}</span><span className="block text-xs text-fd-muted-foreground">{r.s}</span></span>
                  </label>
                </th>
                {cols.map((c) => {
                  const on = cell.r === r.id && cell.c === c;
                  return (
                    <td key={c} className={`border-t p-0 text-center ${picked.size && total(c) === top && top ? 'bg-signal/8' : ''}`}>
                      <button type="button" onClick={() => setCell({ r: r.id, c })} aria-label={`${r.t}, ${c.toUpperCase()}: ${CELL[r.v[c][0]].t}. ${r.v[c][1]}`} aria-pressed={on} className={`grid h-12 w-full min-w-11 cursor-pointer place-items-center transition-colors hover:bg-fd-accent ${on ? 'bg-fd-accent ring-2 ring-fd-ring ring-inset' : ''}`}><Dot e={r.v[c][0]} /></button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p aria-live="polite" className="flex items-start gap-3 border-t bg-fd-background px-4 py-3.5 text-[0.9375rem] leading-relaxed">
        <span className="mt-0.5"><Icon name={row.icon} className="size-5 text-fd-muted-foreground" /></span>
        <span><strong className="font-semibold">{row.t}, {cell.c.toUpperCase()}: {CELL[e].t.toLowerCase()}.</strong> {why}</span>
      </p>
    </div>
  );
}
