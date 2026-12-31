import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, CircleAlert, CircleCheck, Crosshair, EyeOff, Lock, Play, RotateCw, type LucideIcon } from 'lucide-react';
import { Hint } from '#ai';
import { currentLoc, router, toHref, useLoc } from '../../router';
import { addEntity, edit, entityId, lastDays, log, useCase } from '../case';
import { explain } from '../api';
import { readClues, resolveClues, whoIs, type Who } from '../clues';
import { HUNTS, NEEDS, QUICK, fill, foundNothing, idsIn, offer, type Offer } from '../hunts';
import { decide as confirm, offLimits, pickWorkspace, stopSweep, sweep, useSession } from '../session';
import type { Case, Finding, Table } from '../types';
import { Bar, Button, Card, Choice, CopyButton, KIND_ICON, Title, plural } from './bits';
import { Connected } from './gate';

const SRC = { sentinel: 'Sentinel', defender: 'Defender XDR' } as const;
const STATE = { confirmed: 'compromised', cleared: 'cleared', suspected: 'on the board' } as const;
interface Group { id: string; f: Finding[]; state: Finding['state']; verdict?: Finding['verdict']; last: string }
/** Both sources of one hunt, read as one answer. A hit on either side is a hit. */
export function groups(c: Case): Group[] {
  const by = new Map<string, Finding[]>();
  for (const f of c.findings) by.set(f.hunt, [...(by.get(f.hunt) ?? []), f]);
  const rank = (id: string) => { const i = QUICK.indexOf(id); return i < 0 ? 99 : i; };
  return [...by].map(([id, f]): Group => ({ id, f, state: (['hit', 'none', 'error', 'blind'] as const).find((s) => f.some((x) => x.state === s))!, verdict: f.find((x) => x.state === 'hit' && x.verdict)?.verdict, last: f.map((x) => x.at).sort().at(-1)! })).sort((a, b) => rank(a.id) - rank(b.id) || HUNTS[a.id].t.localeCompare(HUNTS[b.id].t));
}
const undecided = (g: Group) => g.state === 'hit' && g.f.some((x) => x.state === 'hit' && !x.verdict);

// ---------- one result, one decision ----------
const show = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (Array.isArray(v)) return v.map(show).filter(Boolean).join(', ');
  if (typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${show(x)}`).join(', ');
  const s = String(v);
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s)) return s.slice(0, 19).replace('T', ' ');
  if (/^\s*[[{]/.test(s)) try { return show(JSON.parse(s)); } catch {}
  return s;
};
/** An ID with the name of what is behind it in front */
const named = (v: string, who: Map<string, Who>) => (who.size ? v.replace(/(^|[\s,])([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?=$|[\s,])/gi, (all, before: string, id: string) => { const w = who.get(id.toLowerCase()); return w ? `${before}${w.name} (${id})` : all; }) : v);
function Rows({ t, who }: { t: Table; who: Map<string, Who> }) {
  const [all, setAll] = useState(false), rows = all ? t.rows : t.rows.slice(0, 8), more = t.rows.length > 3, cell = 'font-mono text-[0.8125rem] leading-relaxed [overflow-wrap:anywhere]';
  return (
    <>
      <ul className="space-y-2.5 md:hidden">
        {rows.map((r, i) => {
          const full = t.cols.map((c) => [c, named(show(r[c]), who)] as const).filter(([, v]) => v), row = ([c, v]: readonly [string, string]) => <div key={c} className="grid grid-cols-[6.5rem_1fr] gap-x-3 py-1"><dt className="pt-px text-xs leading-relaxed text-fd-muted-foreground [overflow-wrap:anywhere]">{c}</dt><dd className={cell}>{v}</dd></div>;
          return (
            <li key={i} className={`rounded-xl border bg-fd-background px-3.5 py-2.5 ${!all && i > 2 ? 'hidden' : ''}`}>
              <dl>{full.slice(0, 4).map(row)}</dl>
              {full.length > 4 && <details><summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium underline underline-offset-4">{full.length - 4} more fields</summary><dl>{full.slice(4).map(row)}</dl></details>}
            </li>
          );
        })}
      </ul>
      <div className="overflow-x-auto rounded-xl border bg-fd-background max-md:hidden">
        <table className="w-full text-start">
          <thead><tr>{t.cols.map((c) => <th key={c} scope="col" className="border-b px-3 py-2.5 text-start text-xs font-medium whitespace-nowrap text-fd-muted-foreground">{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="align-top not-last:border-b">{t.cols.map((c) => { const v = named(show(r[c]), who); return <td key={c} className={`max-w-sm px-3 py-2.5 ${cell}`} style={{ minWidth: Math.min(17, v.length * 0.5 + 1.75) + 'rem' }}><span className="line-clamp-6">{v}</span></td>; })}</tr>)}</tbody>
        </table>
      </div>
      {more && <Button look="quiet" className={`mt-2 -ms-4 ${t.rows.length > 8 ? '' : 'md:hidden'}`} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${t.rows.length}`}</Button>}
      {t.cut && <p className="mt-2 text-sm text-amber">There are more rows than shown here. Run the query in the portal to see all of them.</p>}
    </>
  );
}
function One({ g, open }: { g: Group; open: Group[] }) {
  const c = useCase()!, s = useSession(), ro = !s.api, h = HUNTS[g.id], hits = g.f.filter((x) => x.state === 'hit');
  const [side, setSide] = useState<Finding['src']>(hits[0]?.src ?? g.f[0].src), [picked, setPicked] = useState(new Set<string>()), [busy, setBusy] = useState(''), [notes, setNotes] = useState<string[]>([]), [asked, setAsked] = useState(false), pick = useRef<HTMLElement>(null);
  const f = g.f.find((x) => x.src === side) ?? g.f[0], [who, setWho] = useState<Map<string, Who>>(new Map()), all = useMemo(() => offer(hits.flatMap((x) => x.names), who), [g.f, who]);
  const at = open.findIndex((x) => x.id === g.id), next = open.find((x, i) => i > at && x.id !== g.id) ?? open.find((x) => x.id !== g.id);
  // the directory says who is behind every ID in the result, in any column, with one look-up
  useEffect(() => {
    let on = true;
    if (s.api) void whoIs(s.api, [...hits.flatMap((x) => x.names.map((n) => n.ref)), ...hits.flatMap((x) => (x.table ? idsIn(x.table) : []))]).then((m) => { if (on && m.size) setWho(m); });
    return () => { on = false; };
  }, [g.f, s.api]);
  const shut = (x: Offer) => !!x.ms || !!offLimits(x), chosen = (x: Offer) => x.refs.some((r) => picked.has(r));
  const known = (n: Finding['names'][number]) => c.entities.find((e) => e.id === entityId(n.kind, n.ref) || (e.kind === n.kind || (n.kind === 'app' && e.kind === 'mi')) && (e.ref.toLowerCase() === n.ref.toLowerCase() || e.name.toLowerCase() === n.ref.toLowerCase()));
  const flip = (x: Offer) => { const p = new Set(picked), on = chosen(x); x.refs.forEach((r) => p.delete(r)); if (!on) p.add(x.ref); setPicked(p); };
  const mine = all.filter((x) => !shut(x) && chosen(x)), n = mine.length;
  // without a name nothing can be cut, so the first Yes asks for one. The second goes on without
  const nameless = !n && all.some((x) => !shut(x)) && !all.some((x) => known(x)?.verdict === 'confirmed');
  const decide = async (verdict: NonNullable<Finding['verdict']>) => {
    if (verdict === 'real' && nameless && !asked) { setAsked(true); pick.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
    setBusy(verdict); setNotes([]);
    let left: string[] = [];
    try {
      if (verdict !== 'harmless' && n) {
        const r = await resolveClues(s.api!, readClues(mine.map((x) => x.ref).join('\n')));
        for (const x of r.found) { const id = addEntity(x.e, h.t); if (verdict === 'real') void confirm(id, 'confirmed'); }
        left = r.notes;
      }
    } catch (e) { setNotes([explain(e)]); setBusy(''); return; }
    edit((k) => ({ findings: k.findings.map((x) => (x.hunt === g.id && x.state === 'hit' ? { ...x, verdict } : x)) }));
    log('finding', `${h.t}: ${verdict === 'real' ? 'the attacker' : verdict === 'harmless' ? 'harmless' : 'not sure'}`, { d: verdict === 'harmless' ? undefined : mine.map((x) => x.name).join(', ') || undefined });
    setBusy('');
    if (left.length) return setNotes(left);
    const at = currentLoc(); // somebody who has moved on meanwhile stays where they are
    if (at.path === '/console/hunt' && at.anchor === g.id) void router.push(next ? `/console/hunt#${next.id}` : '/console/hunt');
  };
  return (
    <article>
      <div className="flex items-center justify-between gap-4">
        <a href={toHref('/console/hunt')} className="-ms-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground"><ArrowLeft aria-hidden className="size-4" />All results</a>
        {at >= 0 && <p className="num text-sm text-fd-muted-foreground">{open.length === 1 ? 'The last one' : `${open.length} left to look at`}</p>}
      </div>
      <h1 className="mt-2 text-[1.6rem] leading-tight font-semibold tracking-tight text-balance sm:text-[1.9rem]">{h.t}</h1>
      <dl className="mt-4 grid gap-x-6 gap-y-3 leading-relaxed sm:grid-cols-[10rem_1fr]">
        <dt className="flex items-center gap-2 font-medium"><Crosshair aria-hidden className="size-4 text-attack" />A real hit</dt><dd className="text-fd-muted-foreground max-sm:-mt-2">{h.look}</dd>
        <dt className="flex items-center gap-2 font-medium"><CircleCheck aria-hidden className="size-4 text-ok" />Often harmless</dt><dd className="text-fd-muted-foreground max-sm:-mt-2">{h.noise}</dd>
      </dl>
      <Hint at="result" hunt={g.id} />
      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-3">
        {g.f.length > 1 ? <Choice label="Source" value={side} onChange={setSide} items={g.f.map((x) => ({ v: x.src, t: `${SRC[x.src]}${x.state === 'hit' ? `, ${x.n}` : ''}` }))} /> : <p className="font-medium">{SRC[f.src]}{f.state === 'hit' && <span className="text-fd-muted-foreground">, {plural(f.n, 'row')}</span>}</p>}
      </div>
      {f.table && f.table.rows.length > 0 ? <Rows t={f.table} who={who} /> : <p className="rounded-xl border bg-fd-card px-4 py-3 text-fd-muted-foreground">{f.state === 'none' ? foundNothing([f]) : f.note}</p>}
      {f.state === 'hit' && f.note && <p className="mt-2 text-sm text-amber">{f.note}</p>}
      {all.length > 0 && (
        <section ref={pick} className={`mt-8 ${asked && nameless ? '-mx-3 rounded-2xl p-3 ring-2 ring-signal-ink' : ''}`}>
          <h2 className="text-lg font-semibold">{ro ? 'Names in this result' : 'Who belongs to the attacker?'}</h2>
          {!ro && <p className="mt-1 text-fd-muted-foreground">Tap the names they are using or have taken over. They go on the board with your answer. A name with a lock can’t be cut, so it can’t be picked.</p>}
          <ul className="mt-3 flex flex-wrap gap-2">
            {[...all].sort((a, b) => Number(shut(a)) - Number(shut(b))).map((x) => {
              const I = KIND_ICON[x.kind], on = chosen(x), k = known(x), no = x.ms ? 'Microsoft’s own' : offLimits(x);
              if (no || ro) return <li key={x.kind + x.ref} className="flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-dashed px-3 text-sm text-fd-muted-foreground">{no ? <Lock aria-hidden className="size-4 shrink-0" /> : <I aria-hidden className="size-4 shrink-0" />}<span className="truncate">{x.name}</span>{(no || k) && <span className="shrink-0 text-xs">{no ?? STATE[k!.verdict]}</span>}</li>;
              return <li key={x.kind + x.ref} className="max-w-full"><button type="button" aria-pressed={on} onClick={() => flip(x)} className={`flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-xl border px-3 text-start text-sm font-medium transition-colors ${on ? 'border-attack bg-attack/12' : 'bg-fd-card hover:bg-fd-accent'}`}>
                {on ? <Check aria-hidden className="size-4 shrink-0 text-attack" strokeWidth={3} /> : <I aria-hidden className="size-4 shrink-0 text-fd-muted-foreground" />}<span className="truncate">{x.name}</span>{k && <span className="shrink-0 text-xs font-normal text-fd-muted-foreground">{STATE[k.verdict]}</span>}</button></li>;
            })}
          </ul>
        </section>
      )}
      <p className="mt-8 flex items-start gap-2.5 leading-relaxed"><ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-signal-ink" /><span><strong className="font-semibold">If it’s real:</strong> {h.next}</span></p>
      <div className="mt-4 flex flex-wrap gap-2">
        {!ro && ([['sentinel', h.s], ['defender', h.x]] as const).filter(([, q]) => q).map(([k, q]) => <CopyButton key={k} look="quiet" label={`Copy the ${SRC[k]} query`} text={() => fill(q!, c, s.api!)} />)}
        {!ro && <Button look="quiet" disabled={!!s.sweep} onClick={() => void sweep([g.id], h.t)}><RotateCw aria-hidden className={`size-4 ${s.sweep ? 'animate-spin' : ''}`} />Run it again</Button>}
        <a href={toHref(`/hunts/${g.id}`)} className="inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-medium text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground sm:min-h-10">Open it in the playbook</a>
      </div>
      <div aria-live="polite">{notes.map((x) => <p key={x} className="mt-4 rounded-xl bg-fd-muted px-3.5 py-2.5 text-sm leading-relaxed">{x}</p>)}{notes.length > 0 && next && <Button className="mt-3" onClick={() => void router.push(`/console/hunt#${next.id}`)}>Next result<ArrowRight aria-hidden className="size-4" /></Button>}</div>
      {!ro && hits.length > 0 && (
        <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 mt-8 -mx-4 border-t bg-fd-background/95 px-4 py-3 backdrop-blur-sm sm:-mx-8 sm:px-8 md:bottom-0">
          <p aria-live="polite" className="mb-2 text-sm font-medium">{asked && nameless ? 'Who is it? Tap the names above that belong to the attacker. Without a name, nothing can be cut.' : g.verdict ? `You said: ${g.verdict === 'real' ? 'it’s the attacker' : g.verdict === 'harmless' ? 'harmless' : 'not sure'}. Change your mind?` : 'Is this the attacker?'}</p>
          <div className="grid grid-cols-[auto_auto_1fr] gap-2 sm:flex">
            <Button big disabled={!!busy} className="px-3.5 whitespace-nowrap max-[380px]:px-2.5 max-[380px]:text-sm sm:px-5" onClick={() => void decide('harmless')}>Harmless</Button>
            <Button big disabled={!!busy} className="px-3.5 whitespace-nowrap max-[380px]:px-2.5 max-[380px]:text-sm sm:px-5" onClick={() => void decide('unsure')}>Not sure</Button>
            <Button big look="main" disabled={!!busy} className="px-2 whitespace-nowrap max-[380px]:text-sm sm:px-6" onClick={() => void decide('real')}>{busy === 'real' ? 'Adding' : n ? `Yes, add ${n}` : asked && nameless ? 'Yes, no name' : 'Yes'}</Button>
          </div>
        </div>
      )}
    </article>
  );
}

// ---------- the list ----------
const time = (iso: string) => iso.slice(0, 16);
function Window() {
  const c = useCase()!, [own, setOwn] = useState(!c.days);
  const input = 'mt-1 h-11 rounded-xl border bg-fd-background px-3 font-mono text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm';
  return (
    <div>
      <p className="mb-2 text-sm font-medium">Look back</p>
      <Choice label="How far to look back" value={own ? 'own' : String(c.days)} items={[{ v: '1', t: '24 hours' }, { v: '7', t: '7 days' }, { v: '30', t: '30 days' }, { v: 'own', t: 'Pick' }]} onChange={(v) => { setOwn(v === 'own'); edit(() => (v === 'own' ? { days: undefined } : lastDays(Number(v)))); }} />
      {own && (
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          {(['from', 'to'] as const).map((k) => <label key={k} className="flex flex-col font-medium">{k === 'from' ? 'From, in UTC' : 'Until, in UTC'}<input type="datetime-local" value={time(c[k])} onChange={(e) => e.target.value && edit(() => ({ [k]: new Date(e.target.value + ':00Z').toISOString() }))} className={input} /></label>)}
        </div>
      )}
    </div>
  );
}
function List({ title, sub, icon: I, tone, items, quiet }: { title: string; sub?: string; icon: LucideIcon; tone: string; items: Group[]; quiet?: boolean }) {
  if (!items.length) return null;
  const list = (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-fd-card">
      {items.map((g) => {
        const what = g.state === 'hit' ? g.f.filter((x) => x.state === 'hit').map((x) => `${plural(x.n, 'row')} in ${SRC[x.src]}`).join(', ') : g.state === 'none' ? g.f.map((x) => (x.state === 'none' ? foundNothing([x], `Looked in ${SRC[x.src]}.`) : x.note)).join(' ') : [...new Set(g.f.map((x) => x.note))].join(' ');
        return <li key={g.id}><a href={toHref(`/console/hunt#${g.id}`)} className="flex min-h-15 items-center gap-3 px-4 py-3 hover:bg-fd-accent sm:px-5"><span className="min-w-0 flex-1"><span className="block leading-snug font-medium">{HUNTS[g.id].t}</span><span className="mt-0.5 block text-sm leading-snug text-fd-muted-foreground">{what}</span></span><ArrowRight aria-hidden className="size-4 shrink-0 text-fd-muted-foreground" /></a></li>;
      })}
    </ul>
  );
  const head = <span className="flex items-center gap-2.5 text-lg font-semibold"><I aria-hidden className={`size-5 ${tone}`} />{title}<span className="num font-mono text-sm font-normal text-fd-muted-foreground">{items.length}</span></span>;
  if (quiet) return <details className="group mt-8"><summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">{head}<ChevronDown aria-hidden className="size-4 text-fd-muted-foreground transition-transform group-open:rotate-180" /></summary>{sub && <p className="mb-3 text-fd-muted-foreground">{sub}</p>}{list}</details>;
  return <section className="mt-9"><h2>{head}</h2>{sub && <p className="mt-1 text-fd-muted-foreground">{sub}</p>}<div className="mt-3">{list}</div></section>;
}
function Results() {
  const c = useCase()!, s = useSession(), ro = !s.api, all = groups(c), src = s.src;
  const look = all.filter(undecided), by = (v: Finding['verdict']) => all.filter((g) => g.state === 'hit' && !undecided(g) && g.verdict === v);
  const names = c.entities.some((e) => e.verdict !== 'cleared'), rest = Object.keys(HUNTS).filter((id) => !NEEDS[id]);
  const start = (ids: string[], label: string) => () => void sweep(ids, label);
  const done = all.length > 0 && !s.sweep;
  const controls = (
    <>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <Window />
        {src && src.ws.length > 1 && <label className="text-sm font-medium">Workspace<select value={src.use?.guid} onChange={(e) => void pickWorkspace(src.ws.find((w) => w.guid === e.target.value)!)} className="mt-2 block h-11 max-w-full rounded-xl border bg-fd-background px-3 text-base sm:text-sm">{src.ws.map((w) => <option key={w.guid} value={w.guid}>{w.name}</option>)}</select></label>}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button big look={done ? 'plain' : 'main'} disabled={!src} className="max-sm:w-full" onClick={start(QUICK, 'First sweep')}><Play aria-hidden className="size-4" />{done ? 'First sweep again' : 'Run the first sweep'}</Button>
        <Button big disabled={!src} className="max-sm:w-full" onClick={start(rest, 'Every hunt')}>All {rest.length} hunts</Button>
        {names && <Button big disabled={!src} className="max-sm:w-full" onClick={start(['ioc-sweep', ...Object.keys(NEEDS).filter((k) => NEEDS[k] === 'suspects')], 'What your names did')}>What did my names do?</Button>}
        {c.cutAt && <Button big disabled={!src} className="max-sm:w-full" onClick={start(Object.keys(NEEDS).filter((k) => NEEDS[k] === 'cut'), 'After the cut')}>Anything since the cut?</Button>}
      </div>
      <Sources />
    </>
  );
  return (
    <>
      <Title sub="Hunting only reads. Nothing in your tenant changes, and nobody notices.">Hunt</Title>
      {s.sweep && <Card className="p-5 sm:p-6"><Bar done={s.sweep.done} all={s.sweep.all} label={s.sweep.label} /><Button look="quiet" className="mt-3 -ms-4" onClick={stopSweep}>Stop</Button></Card>}
      {ro && !all.length && <p className="text-fd-muted-foreground">No hunt was run in this case.</p>}
      {!ro && done && look.length > 0 && <Button look="main" big className="w-full sm:w-auto" onClick={() => void router.push(`/console/hunt#${look[0].id}`)}>Go through {plural(look.length, 'result')}<ArrowRight aria-hidden className="size-4.5" /></Button>}
      {!ro && !all.length && !s.sweep && <Card className="p-5 sm:p-6">{controls}</Card>}
      {!ro && !s.sweep && <Hint at="hunt" />}
      {!ro && done && <details className="group mt-4 rounded-2xl border bg-fd-card"><summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 px-4 font-medium sm:px-5 [&::-webkit-details-marker]:hidden"><Play aria-hidden className="size-4 text-fd-muted-foreground" /><span className="flex-1">Hunt some more</span><ChevronDown aria-hidden className="size-4 text-fd-muted-foreground transition-transform group-open:rotate-180" /></summary><div className="border-t p-4 sm:p-5">{controls}</div></details>}
      <List title="Needs a look" sub="Each one tells you what a real hit looks like, and what is often harmless." icon={CircleAlert} tone="text-attack" items={look} />
      <List title="The attacker" icon={Crosshair} tone="text-attack" items={by('real')} />
      <List title="Not sure" icon={CircleAlert} tone="text-amber" items={by('unsure')} />
      <List title="Couldn’t look" sub="These aren’t clean. The data isn’t there, or the query failed." icon={EyeOff} tone="text-amber" items={all.filter((g) => g.state === 'blind' || g.state === 'error')} />
      <List quiet title="Harmless" icon={CircleCheck} tone="text-ok" items={by('harmless')} />
      <List quiet title="Nothing found" sub="Nothing that matches, in the logs that could be read and the time you chose. Where a line says that something is missing or couldn’t look, it isn’t settled." icon={CircleCheck} tone="text-ok" items={all.filter((g) => g.state === 'none')} />
    </>
  );
}
export function Sources({ bare }: { bare?: boolean }) {
  const { src } = useSession(), line = (ok: boolean, t: ReactNode) => <li className="flex items-start gap-2.5">{ok ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" /> : <EyeOff aria-hidden className="mt-0.5 size-4 shrink-0 text-amber" />}<span>{t}</span></li>;
  if (!src) return <p className={`text-sm text-fd-muted-foreground ${bare ? '' : 'mt-5 border-t pt-4'}`}>Finding your logs</p>;
  return (
    <ul className={`space-y-1.5 text-sm leading-relaxed text-fd-muted-foreground ${bare ? '' : 'mt-5 border-t pt-4'}`}>
      {line(!!src.use, src.use ? <>Sentinel, workspace {src.use.name}, {src.unread ? 'list of tables not read' : `${plural(src.tables.size, 'table')} with data`}</> : 'No Sentinel workspace')}
      {line(src.defender, src.defender ? 'Defender XDR' : 'Defender XDR didn’t answer')}
      {src.notes.map((n) => <li key={n} className="text-amber">{n}</li>)}
    </ul>
  );
}
export function Hunt() {
  const c = useCase(), { anchor } = useLoc();
  if (!c) return <Connected />;
  const all = groups(c), g = all.find((x) => x.id === anchor);
  return g ? <One key={g.id} g={g} open={all.filter(undecided)} /> : <Results />;
}
