import { useState, type ReactNode } from 'react';
import { ArrowRight, Check, CheckCheck, CircleAlert, ClipboardList, Code, Crosshair, Eye, ListOrdered, Loader, Pencil, Play, Scale, Scissors, TriangleAlert, type LucideIcon } from 'lucide-react';
import { toHref } from '../../router';
import { switchById } from '../../console/actions';
import { addEntity, useCase } from '../../console/case';
import { resolveClues, readClues } from '../../console/clues';
import { HUNTS, NEEDS, namesIn } from '../../console/hunts';
import { kindName, sure } from '../../console/report';
import { decide, getSession, sweep, useSession } from '../../console/session';
import { Button, Choice, CopyButton, KIND_ICON, Verdicts, plural, utc } from '../../console/ui/bits';
import { acceptIocs, agree, ask, fixQuery, patchCard, runHunts, runQuery, setDesk, toBoard, useDesk } from '../desk';
import { findingOf, snap } from '../facts';
import { checkKql } from '../kql';
import { paramName, reader } from '../tools';
import type { Area, Card, CardOf, Judge, Second, Step } from '../types';
import { Refs, RowView, Text } from './say';

function Frame({ icon: I, t, children }: { icon: LucideIcon; t: string; children: ReactNode }) {
  return <section aria-label={t} className="overflow-hidden rounded-2xl border bg-fd-card"><h3 className="flex items-center gap-2.5 border-b px-4 py-3 font-semibold"><I aria-hidden className="size-4.5 shrink-0 text-signal-ink" />{t}</h3>{children}</section>;
}
const SECOND = { yes: ['It holds up', 'text-ok'], partly: ['Partly', 'text-amber'], no: ['It doesn’t hold up', 'text-attack'] } as const;
/** What the console's own check found, and what the second look said. The first is code, the second an opinion. */
function Doubt({ flaw, second, busy }: { flaw?: string; second?: Second; busy?: boolean }) {
  return (
    <>
      {flaw && <p className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-amber"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{flaw}</p>}
      {second ? <p className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-fd-muted-foreground"><Eye aria-hidden className={`mt-0.5 size-4 shrink-0 ${SECOND[second.holds][1]}`} /><span>Second look: <span className={`font-medium ${SECOND[second.holds][1]}`}>{SECOND[second.holds][0]}.</span>{second.holds !== 'yes' && ` ${second.why}`}</span></p>
        : busy && <p className="mt-2 flex items-center gap-2 text-sm text-fd-muted-foreground"><Loader aria-hidden className="size-4 animate-spin" />Taking a second look</p>}
    </>
  );
}
const SURE = { high: ['Strong evidence', 3], medium: ['Some evidence', 2], low: ['Only a hint', 1] } as const;
const Sure = ({ v }: { v: Area['sure'] }) => <span className="inline-flex items-center gap-2 text-sm text-fd-muted-foreground"><span aria-hidden className="flex items-end gap-0.5">{[1, 2, 3].map((n) => <span key={n} className={`w-1 rounded-[1px] ${n <= SURE[v][1] ? 'bg-signal-ink' : 'bg-fd-border'}`} style={{ height: 3 + n * 3 }} />)}</span>{SURE[v][0]}</span>;
const HuntList = ({ ids }: { ids: string[] }) => <ul className="mt-2 list-disc space-y-1 ps-5 text-sm leading-relaxed marker:text-fd-muted-foreground">{ids.map((h) => <li key={h}><a href={toHref(`/hunts/${h}`)} className="underline-offset-4 hover:underline">{HUNTS[h].t}</a></li>)}</ul>;

function Focus({ c, again }: { c: CardOf<'focus'>; again?: boolean }) {
  const s = useSession(), d = useDesk(), wait = !!s.sweep || d.busy;
  return (
    <Frame icon={Crosshair} t="Areas of focus">
      <ol className="divide-y">{c.areas.map((a, i) => (
        <li key={i} className="px-4 py-4">
          <div className="flex gap-3"><span className="num mt-px font-mono text-sm font-medium text-signal-ink">{i + 1}</span><div className="min-w-0 flex-1">
            <p className="leading-snug font-semibold text-pretty">{a.t}</p>
            <p className="mt-1"><Sure v={a.sure} /></p>
            <div className="mt-2 text-fd-muted-foreground"><Text>{a.why}</Text></div>
            <div className="mt-2"><Refs list={a.refs} /></div>
            <Doubt flaw={a.flaw} second={a.second} busy={again} />
            {a.wrong && <p className="mt-2 text-sm leading-relaxed"><span className="font-medium">Wrong if:</span> <span className="text-fd-muted-foreground">{a.wrong.replace(/^(wrong )?if /i, '')}</span></p>}
            {a.hunts.length > 0 && <details className="mt-2"><summary className="cursor-pointer py-1.5 text-sm font-medium text-fd-muted-foreground underline-offset-4 hover:underline">{plural(a.hunts.length, 'hunt')} that would settle it</summary><HuntList ids={a.hunts} /></details>}
            {a.hunts.length > 0 && <Button className="mt-2" look={i === 0 && !a.ran ? 'main' : 'plain'} disabled={wait} onClick={() => void runHunts(c.id, a.hunts, i)}><Play aria-hidden className="size-4" />{a.ran ? 'Run them again' : a.hunts.length === 1 ? 'Run it' : `Run these ${a.hunts.length}`}</Button>}
          </div></div>
        </li>
      ))}</ol>
    </Frame>
  );
}
function Hunts({ c }: { c: CardOf<'hunts'> }) {
  const s = useSession(), d = useDesk();
  return (
    <Frame icon={Play} t={c.state === 'done' ? `Ran ${plural(c.ids.length, 'hunt')}` : `${plural(c.ids.length, 'hunt')} to run next`}>
      <div className="px-4 py-4">
        {c.why && <p className="leading-relaxed text-fd-muted-foreground">{c.why}</p>}
        {c.state === 'done' ? <details className="mt-1"><summary className="cursor-pointer py-1.5 text-sm font-medium text-fd-muted-foreground underline-offset-4 hover:underline">Which ones</summary><HuntList ids={c.ids} /></details> : <HuntList ids={c.ids} />}
        {c.state === 'running' && s.sweep && <p className="mt-3 flex items-center gap-2 text-sm"><Loader aria-hidden className="size-4 animate-spin" />{s.sweep.done} of {s.sweep.all}</p>}
        {c.state === 'open' && <div className="mt-4"><Button look="main" disabled={!!s.sweep || d.busy} onClick={() => void runHunts(c.id, c.ids)}><Play aria-hidden className="size-4" />Run them, then read the results</Button>{!d.auto && d.brain?.where !== 'example' && <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-fd-muted-foreground"><input type="checkbox" className="size-4.5 accent-(--signal-ink)" onChange={() => setDesk({ auto: true })} />Don’t ask again for tested hunts. They only read</label>}</div>}
      </div>
    </Frame>
  );
}
function Query({ c }: { c: CardOf<'query'> }) {
  const s = useSession(), d = useDesk(), k = useCase(), [text, setText] = useState<string | null>(null), r = c.ref ? snap(c.ref) : undefined, found = r ? namesIn({ cols: r.cols, rows: r.rows }).filter((x) => !k?.entities.some((e) => e.ref.toLowerCase() === x.ref.toLowerCase() || e.name.toLowerCase() === x.ref.toLowerCase())) : [], demo = s.api?.kind === 'demo';
  const save = () => { const n = checkKql(text!, c.src, s.src); patchCard<'query'>(c.id, () => ({ kql: n.kql, stop: n.stop, notes: n.notes, state: 'open', error: undefined, ref: undefined })); setText(null); };
  return (
    <Frame icon={Code} t={c.t}>
      <div className="px-4 py-4">
        {c.why && <p className="leading-relaxed text-fd-muted-foreground">{c.why}</p>}
        <p className="mt-2 text-sm text-fd-muted-foreground">Written by the AI for {c.src === 'sentinel' ? 'Sentinel' : 'Defender XDR'}, and not tested. Read it first.</p>
        {text === null ? <pre translate="no" className="mt-2 max-h-72 overflow-auto rounded-xl border bg-fd-background p-3 font-mono text-[0.8125rem] leading-relaxed">{c.kql}</pre>
          : <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} aria-label="The query" spellCheck={false} autoCapitalize="off" autoCorrect="off" className="mt-2 w-full resize-y rounded-xl border bg-fd-background p-3 font-mono text-base leading-relaxed outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-[0.8125rem]" />}
        {c.stop && <p role="alert" className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-attack"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />This can’t run. {c.stop}.</p>}
        {c.notes.map((n) => <p key={n} className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-amber"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{n}</p>)}
        {demo && !c.stop && <p className="mt-2 text-sm leading-relaxed text-amber">The practice tenant only knows the tested hunts. In a real tenant this would run.</p>}
        {c.error && <p role="alert" className="mt-2 text-sm leading-relaxed text-attack">{c.error}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {text !== null ? <><Button look="main" onClick={save}>Use this</Button><Button look="quiet" onClick={() => setText(null)}>Cancel</Button></> : <>
            <Button look={c.state === 'open' ? 'main' : 'plain'} disabled={!!c.stop || demo || c.state === 'running' || d.busy} onClick={() => void runQuery(c.id)}>{c.state === 'running' ? <Loader aria-hidden className="size-4 animate-spin" /> : <Play aria-hidden className="size-4" />}{c.state === 'running' ? 'Running' : c.state === 'done' ? 'Run it again' : 'Run it'}</Button>
            {c.state === 'failed' && d.brain && <Button disabled={d.busy} onClick={() => void fixQuery(c)}>Let the AI fix it</Button>}
            <Button look="quiet" onClick={() => setText(c.kql)}><Pencil aria-hidden className="size-4" />Change it</Button><CopyButton look="quiet" text={() => c.kql} />
          </>}
        </div>
        {r && <div className="mt-4 border-t pt-3"><p className="font-medium"><span className="me-2 font-mono text-xs text-signal-ink">{r.id}</span>{r.rows.length ? plural(r.n, 'row') : 'Nothing found'}</p>{r.cut && <p className="mt-1 text-sm text-amber">There may be more rows than these.</p>}<ul className="mt-2 divide-y">{r.rows.slice(0, 3).map((x, i) => <li key={i} className="py-2"><RowView r={x} /></li>)}</ul>{r.rows.length > 0 && <div className="-ms-4"><CopyButton look="quiet" label={`Copy ${r.rows.length === 1 ? 'the row' : `all ${r.rows.length} rows`}`} text={() => JSON.stringify(r.rows, null, 1)} /></div>}{found.length > 0 && <Names list={found.map((x) => x.ref)} label={found.map((x) => x.name)} why={`A query found it: ${c.t}`} />}</div>}
      </div>
    </Frame>
  );
}
/** Names from a result, one press away from the board. They go there as suspects. */
function Names({ list, label, why }: { list: string[]; label: string[]; why: string }) {
  const [done, setDone] = useState<string[]>([]), [note, setNote] = useState('');
  const add = async (v: string) => { setDone((x) => [...x, v]); const r = await resolveClues(reader(getSession().api!), readClues(v)).catch(() => null); if (r?.found.length) r.found.forEach((x) => addEntity(x.e, why)); else { setNote(r?.notes[0] ?? 'It couldn’t be looked up.'); setDone((x) => x.filter((y) => y !== v)); } };
  return <div className="mt-2"><p className="text-sm text-fd-muted-foreground">Put on the board as a suspect:</p><ul className="mt-1.5 flex flex-wrap gap-2">{list.slice(0, 12).map((v, i) => <li key={v} className="max-w-full"><button type="button" disabled={done.includes(v)} onClick={() => void add(v)} className="flex min-h-10 max-w-full cursor-pointer items-center gap-2 rounded-xl border bg-fd-background px-3 text-sm font-medium hover:bg-fd-accent disabled:opacity-60">{done.includes(v) && <Check aria-hidden className="size-4 shrink-0 text-ok" />}<span className="truncate">{label[i]}</span></button></li>)}</ul>{note && <p className="mt-1.5 text-sm text-amber">{note}</p>}</div>;
}
function Iocs({ c }: { c: CardOf<'iocs'> }) {
  const s = useSession(), on = c.items.filter((x) => x.on).length, flip = (v: string) => patchCard<'iocs'>(c.id, (x) => ({ items: x.items.map((i) => (i.v === v ? { ...i, on: !i.on } : i)) }));
  const use = ['ioc-sweep', ...Object.keys(NEEDS).filter((k) => NEEDS[k] === 'suspects')];
  return (
    <Frame icon={ClipboardList} t={`${plural(c.items.length, 'indicator')} found in your text`}>
      <ul className="divide-y">{c.items.map((x) => {
        const I = x.e ? KIND_ICON[x.e.kind] : null, off = x.place === 'away' || c.state === 'done';
        return <li key={x.v}><label className={`flex items-start gap-3 px-4 py-3 ${off ? '' : 'cursor-pointer hover:bg-fd-accent'}`}><input type="checkbox" checked={x.on} disabled={off} onChange={() => flip(x.v)} className="mt-1 size-4.5 shrink-0 accent-(--signal-ink) disabled:opacity-40" /><span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-medium [overflow-wrap:anywhere]">{I && <I aria-hidden className="size-4 shrink-0 text-fd-muted-foreground" />}{x.e && x.e.name.toLowerCase() !== x.v.toLowerCase() ? `${x.e.name}` : x.v}</span><span className="mt-0.5 block text-sm leading-relaxed text-fd-muted-foreground">{x.why}{x.why && !/[.!?]$/.test(x.why) ? '.' : ''} <span className={x.place === 'here' ? 'text-ok' : 'text-amber'}>{x.place === 'here' ? (x.e!.kind === 'ip' ? 'Goes into the hunts.' : `In your tenant, ${kindName(x.e!.kind)}.`) : x.place === 'script' ? `Not found in your tenant. It can still fill “${paramName(x.param!)}” in the scripts.` : 'Not found in your tenant.'}</span></span></span></label></li>;
      })}</ul>
      {c.from && <p className="border-t px-4 py-3 text-sm leading-relaxed">The text puts the attack between <strong className="font-semibold">{utc(c.from)}</strong> and <strong className="font-semibold">{c.to ? utc(c.to) : 'now'}</strong> UTC. The hunt window will follow.</p>}
      {c.notes.length > 0 && <p className="border-t px-4 py-3 text-sm leading-relaxed text-amber">{c.notes.join(' ')}</p>}
      <div className="border-t px-4 py-4">
        {c.state === 'open' ? <Button look="main" disabled={!on} onClick={() => acceptIocs(c.id)}>{on ? `Use ${on === 1 ? 'this one' : `these ${on}`}` : 'Tick what belongs to the attack'}</Button>
          : <><p className="flex items-start gap-2 leading-relaxed"><Check aria-hidden className="mt-1 size-4 shrink-0 text-ok" />They’re on the board as suspects, and every hunt and script now carries them.</p><div className="mt-3 flex flex-wrap gap-2"><Button look="main" disabled={!!s.sweep} onClick={() => void sweep(use, 'What your names did')}><Play aria-hidden className="size-4" />See what they did</Button><a href={toHref('/console/board')} className="inline-flex min-h-11 items-center rounded-xl border bg-fd-card px-4 text-sm font-medium hover:bg-fd-accent sm:min-h-10">Open the board</a></div></>}
      </div>
    </Frame>
  );
}
const V = { real: ['The attacker', 'text-attack'], harmless: ['Harmless', 'text-ok'], unsure: ['Not sure', 'text-amber'] } as const;
function JudgeRow({ c, x, again }: { c: CardOf<'judge'>; x: Judge; again?: boolean }) {
  const [busy, setBusy] = useState(false), [notes, setNotes] = useState<string[]>([]), f = findingOf(x.id), now = f?.verdict ?? x.done, s = snap(x.id);
  const go = async (v: Judge['v']) => { setBusy(true); setNotes(await agree(c.id, x, v).catch((e) => [String(e.message ?? e)])); setBusy(false); };
  return (
    <li className="px-4 py-4">
      <p className="leading-snug font-semibold text-pretty"><span className="me-2 font-mono text-xs font-medium text-signal-ink">{x.id}</span>{s?.t}</p>
      <p className={`mt-1 text-sm font-medium ${V[x.v][1]}`}>{V[x.v][0]}{x.v === 'real' && x.names.length > 0 && <span className="font-normal text-fd-muted-foreground">: {x.names.join(', ')}</span>}</p>
      <div className="mt-1.5 text-fd-muted-foreground"><Text>{x.why}</Text></div>
      <div className="mt-2"><Refs list={x.refs} /></div>
      <Doubt flaw={x.flaw} second={x.second} busy={again} />
      {notes.map((n) => <p key={n} className="mt-2 text-sm text-amber">{n}</p>)}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {f ? <Choice label={`What is ${s?.t}?`} value={now} onChange={(v) => void go(v)} items={[{ v: 'real', t: 'Attacker', tone: 'bad' }, { v: 'unsure', t: 'Not sure' }, { v: 'harmless', t: 'Harmless', tone: 'ok' }]} /> : <p className="text-sm text-amber">This result has changed since. Ask again.</p>}
        {busy && <Loader aria-hidden className="size-4 animate-spin" />}
        {f && <a href={toHref(`/console/hunt#${f.hunt}`)} className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground sm:min-h-9">Open it</a>}
      </div>
    </li>
  );
}
function StepRow({ c, x, n, again }: { c: CardOf<'cuts'>; x: Step; n: number; again?: boolean }) {
  const k = useCase(), e = k?.entities.find((y) => y.id === x.entity || y.name.toLowerCase() === x.name.toLowerCase()), [note, setNote] = useState(''), [busy, setBusy] = useState(false), I = e ? KIND_ICON[e.kind] : null;
  const cuts = k?.cuts.filter((y) => y.target === e?.id && y.ran && y.state !== 'undone') ?? [], held = cuts.length > 0 && cuts.every(sure);
  return (
    <li className="px-4 py-4"><div className="flex gap-3"><span className="num mt-px font-mono text-sm font-medium text-signal-ink">{n}</span><div className="min-w-0 flex-1">
      <p className="flex items-center gap-2 leading-snug font-semibold [overflow-wrap:anywhere]">{I && <I aria-hidden className="size-4 shrink-0 text-fd-muted-foreground" />}{e?.name ?? x.name}</p>
      {e && <p className="mt-0.5 text-sm text-fd-muted-foreground">{kindName(e.kind)}</p>}
      <div className="mt-1.5 text-fd-muted-foreground"><Text>{x.why}</Text></div>
      <div className="mt-2"><Refs list={x.refs} /></div>
      {x.notice && <p className="mt-2 text-sm leading-relaxed"><span className="font-medium">Who notices:</span> <span className="text-fd-muted-foreground">{x.notice}</span></p>}
      <Doubt flaw={x.flaw} second={x.second} busy={again} />
      <div className="mt-3">
        {cuts.length ? <p className={`flex items-center gap-2 text-sm font-medium ${held ? 'text-ok' : 'text-amber'}`}><CheckCheck aria-hidden className="size-4" />{held ? 'Cut, and checked' : 'Cut, but look at it on the Contain page'}</p>
          : e ? <Verdicts e={e} onChange={(v) => void decide(e.id, v)} />
          : <Button disabled={busy} onClick={() => { setBusy(true); void toBoard(c.id, x.name).then((t) => { setNote(t ?? ''); setBusy(false); }); }}>{busy && <Loader aria-hidden className="size-4 animate-spin" />}Put it on the board</Button>}
        {note && <p className="mt-2 text-sm text-amber">{note}</p>}
      </div>
    </div></div></li>
  );
}
const Bullets = ({ t, l }: { t: string; l: string[] }) => (l.length ? <div className="border-b px-4 py-3.5 last:border-b-0"><p className="text-sm font-semibold">{t}</p><ul className="mt-1.5 list-disc space-y-1 ps-5 text-sm leading-relaxed text-fd-muted-foreground">{l.map((x) => <li key={x}>{x}</li>)}</ul></div> : null);
function Cuts({ c, again }: { c: CardOf<'cuts'>; again?: boolean }) {
  return (
    <Frame icon={ListOrdered} t="A plan to check, and to approve or not">
      <Bullets t="Before the cut" l={c.first} />
      <ol className="divide-y border-b">{c.steps.map((x, i) => <StepRow key={x.name} c={c} x={x} n={i + 1} again={again} />)}</ol>
      {c.switches.length > 0 && <Bullets t="For the whole tenant" l={c.switches.map((x) => `${switchById[x.id].k} ${switchById[x.id].t}: ${x.why}`)} />}
      <Bullets t="Leave alone for now" l={c.wait} />
      <div className="px-4 py-4"><a href={toHref('/console/contain')} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-signal px-4 text-sm font-semibold text-on-signal"><Scissors aria-hidden className="size-4" />See the exact changes<ArrowRight aria-hidden className="size-4" /></a><p className="mt-2.5 text-sm leading-relaxed text-fd-muted-foreground">The console plans only what you mark as compromised. Nothing is sent until you approve it on that page. The AI can’t.</p></div>
    </Frame>
  );
}
export function CardView({ c, again }: { c: Card; again?: boolean }) {
  if (c.k === 'focus') return <Focus c={c} again={again} />;
  if (c.k === 'hunts') return <Hunts c={c} />;
  if (c.k === 'query') return <Query c={c} />;
  if (c.k === 'iocs') return <Iocs c={c} />;
  if (c.k === 'judge') return <Frame icon={Scale} t={c.items.length === 1 ? 'What it thinks of this result' : `What it thinks of ${c.items.length} results`}><ul className="divide-y">{c.items.map((x) => <JudgeRow key={x.id} c={c} x={x} again={again} />)}</ul></Frame>;
  return <Cuts c={c} again={again} />;
}
export { ask };
