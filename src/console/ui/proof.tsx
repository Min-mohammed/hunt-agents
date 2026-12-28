import { useState } from 'react';
import { ArrowRight, BookOpen, Check, CircleAlert, CircleHelp, Clock, Copy, Download, Eye, RotateCw, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react';
import { toHref } from '../../router';
import { copyText, download } from '../../copy';
import { explain } from '../api';
import { edit, log, now, useCase } from '../case';
import { inScope } from '../engine';
import { GROUPS, HOW, LIMITS, answer, answerTo, answerable, checkContainment, linesOf, proofHtml, target, unanswer, verdict, word, type Level } from '../proof';
import { useSession } from '../session';
import type { Case, ProofLine, ProofState } from '../types';
import { Bar, Button, Card, Title, ago, plural, utc } from './bits';
import { Connected, useReadOnly } from './gate';
import { StepLink } from './tasks';

const ICON: Record<ProofState, [LucideIcon, string]> = { shut: [Check, 'text-ok'], open: [CircleAlert, 'text-attack'], look: [Eye, 'text-amber'], blind: [CircleHelp, 'text-amber'], ask: [UserRound, 'text-amber'], wait: [Clock, 'text-amber'] };
const TONE: Record<Level, string> = { old: 'text-amber', open: 'text-attack', look: 'text-amber', rest: 'text-amber', done: 'text-ok' };
const link = 'cursor-pointer font-medium text-fd-foreground underline underline-offset-4';

/** The way here from Contain, with what the last check said */
export function ProofCard({ className = '' }: { className?: string }) {
  const c = useCase();
  if (!c) return null;
  const v = verdict(c);
  return (
    <a href={toHref('/console/proof')} className={`flex min-h-15 items-center gap-3.5 rounded-2xl border bg-fd-card px-4 py-3.5 transition-colors hover:bg-fd-accent sm:px-5 ${className}`}>
      <ShieldCheck aria-hidden className={`size-5.5 shrink-0 ${v ? TONE[v.level] : 'text-signal-ink'}`} />
      <span className="min-w-0 flex-1"><span className="block font-semibold">Is it contained?</span><span className="block text-sm leading-snug text-fd-muted-foreground">{v ? `${v.t}. Checked ${ago(c.proof!.at)}` : 'Check what these names can still do, also when the cuts were made by hand'}</span></span>
      <ArrowRight aria-hidden className="size-4.5 shrink-0 text-fd-muted-foreground" />
    </a>
  );
}
function Line({ c, l }: { c: Case; l: ProofLine }) {
  const ro = useReadOnly(), { api } = useSession(), a = answerTo(c, l), [ask, setAsk] = useState(false), [v, setV] = useState(''), [I, tone] = a ? ICON.shut : ICON[l.s], e = target(c, l), person = l.s === 'ask', how = HOW[l.id.replace('people:', '')];
  const save = () => { if (!v.trim()) return; answer(l, v, api?.me.name ?? 'You'); setAsk(false); setV(''); };
  return (
    <li className="flex gap-3 px-4 py-3.5 sm:px-5">
      <I aria-hidden className={`mt-0.5 size-4.5 shrink-0 ${tone}`} strokeWidth={l.s === 'shut' || a ? 3 : 2} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5"><p className="leading-snug font-medium [overflow-wrap:anywhere]">{l.t}</p><span className={`text-sm font-medium whitespace-nowrap ${tone}`}>{a ? (person ? 'Confirmed by a person' : 'Settled by a person') : word(l)}</span></div>
        {l.d && <p className="mt-0.5 text-sm leading-relaxed text-fd-muted-foreground [overflow-wrap:anywhere]">{l.d}.</p>}
        {a && <p className="mt-1.5 text-sm leading-relaxed [overflow-wrap:anywhere]"><strong className="font-semibold">{a.who}, {utc(a.at).slice(0, 16)} UTC:</strong> {a.why}{!ro && <> <button type="button" className={link} onClick={() => unanswer(l)}>Take it back</button></>}</p>}
        {!a && !ro && (
          <div className="mt-1 flex flex-wrap items-center gap-x-5 text-sm">
            {l.s === 'open' && e && !c.cuts.some((k) => k.id === l.id && k.state === 'done') && <a href={toHref('/console/contain')} className={`${link} py-1.5`}>Close it on Contain</a>}
            {l.id === 'suspects' && <a href={toHref('/console/board')} className={`${link} py-1.5`}>Decide on the board</a>}
            {l.id === 'people:jobs' && l.s === 'ask' && <a href={toHref('/console/report')} className={`${link} py-1.5`}>Tick them off in the report</a>}
            {l.id.startsWith('log:') && l.id !== 'log:fresh' && l.s !== 'shut' && <a href={toHref(`/console/hunt#${l.id.split(':')[1]}`)} className={`${link} py-1.5`}>See it on Hunt</a>}
            {how && <StepLink page={how} className="inline-flex items-center gap-1.5 py-1.5 font-medium text-fd-foreground underline underline-offset-4"><BookOpen aria-hidden className="size-3.5" />Show me how</StepLink>}
            {answerable(l) && !ask && <button type="button" onClick={() => setAsk(true)} className={`${link} py-1.5`}>{person ? 'Confirm it' : l.s === 'open' ? 'It’s closed another way' : 'I looked, it’s fine'}</button>}
          </div>
        )}
        {ask && !a && (
          <div className="mt-2">
            <label className="text-sm font-medium">How do you know? The customer reads this.<textarea value={v} onChange={(x) => setV(x.target.value)} rows={2} maxLength={500} autoFocus className="mt-1.5 w-full resize-y rounded-xl border bg-fd-background p-3 text-base leading-relaxed font-normal outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm" /></label>
            <div className="mt-1.5 flex gap-2"><Button look="main" disabled={!v.trim()} onClick={save}>Save it with my name</Button><Button look="quiet" onClick={() => (setAsk(false), setV(''))}>Leave it open</Button></div>
          </div>
        )}
      </div>
    </li>
  );
}
/** Lines about one name stand together, under its name */
function Group({ c, at, title, sub }: { c: Case; at: ProofLine['at']; title: string; sub: string }) {
  const l = linesOf(c).filter((x) => x.at === at), by = new Map<string, ProofLine[]>();
  if (!l.length) return null;
  for (const x of l) by.set(x.target ?? '', [...(by.get(x.target ?? '') ?? []), x]);
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-0.5 leading-relaxed text-fd-muted-foreground">{sub}</p>
      <div className="mt-3 space-y-3">
        {[...by].map(([id, lines]) => {
          const n = lines.filter((x) => x.s !== 'shut' && !answerTo(c, x)).length, e = c.entities.find((x) => x.id === id), list = <ul className="divide-y">{lines.map((x) => <Line key={x.id} c={c} l={x} />)}</ul>;
          return e ? (
            <details key={id} open={n > 0} className="overflow-hidden rounded-2xl border bg-fd-card">
              <summary className="flex min-h-13 cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-fd-accent sm:px-5"><span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{e.name}</span><span className={`text-sm font-medium whitespace-nowrap ${lines.some((x) => x.s === 'open' && !answerTo(c, x)) ? 'text-attack' : n ? 'text-amber' : 'text-ok'}`}>{n ? `${n} of ${lines.length} not settled` : `All ${lines.length} closed`}</span></summary>
              <div className="border-t">{list}</div>
            </details>
          ) : <Card key={id || 'all'} className="overflow-hidden">{list}</Card>;
        })}
      </div>
    </section>
  );
}
export function ProofPage() {
  const c = useCase(), s = useSession(), ro = useReadOnly(), [busy, setBusy] = useState<{ done: number; all: number } | null>(null), [err, setErr] = useState(''), [ok, setOk] = useState(false);
  if (!c) return <Connected />;
  const names = c.entities.filter((e) => inScope(e) && e.kind !== 'ip'), v = verdict(c), p = c.proof, ran = c.cuts.some((k) => k.ran);
  const go = async () => {
    setErr(''); setBusy({ done: 0, all: 0 });
    try { await checkContainment(s.api!, s.src, (done, all) => setBusy({ done, all })); } catch (e) { setErr(explain(e)); }
    setBusy(null);
  };
  const setCut = (x: string) => { const at = new Date(`${x}:00Z`); if (!x || Number.isNaN(+at) || +at > Date.now()) return; edit(() => ({ cutAt: at.toISOString() })); log('note', `Access was cut from ${utc(at.toISOString()).slice(0, 16)} UTC, entered by hand`); };
  const summary = () => `${c.name}, ${c.tenantName}\n${v!.t}\n${v!.d}\nChecked at ${utc(p!.at).slice(0, 16)} UTC by ${p!.who}.`;
  const file = `${c.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'case'}-containment-check-${now().slice(0, 10)}.html`;
  return (
    <>
      <Title sub="It reads the tenant again and looks for what the attacker’s names can still do. It works for cuts made here, by hand or by somebody else, and it changes nothing.">Is it contained?</Title>
      {!names.length ? (
        <Card className="p-6 text-center sm:p-10"><ShieldCheck aria-hidden className="mx-auto size-7 text-fd-muted-foreground" /><h2 className="mt-3 text-lg font-semibold">First say what was compromised</h2><p className="mx-auto mt-1.5 max-w-[48ch] leading-relaxed text-fd-muted-foreground">Put the people, apps, identities and resources on the board that were contained, and mark them as compromised. This page then checks each one.</p>{!ro && <a href={toHref('/console/board')} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-signal px-5 font-semibold text-on-signal">Open the board<ArrowRight aria-hidden className="size-4" /></a>}</Card>
      ) : (
        <Card className="p-5 sm:p-6">
          {v && p && <div aria-live="polite" className="mb-5 border-b pb-5"><p className={`flex items-start gap-3 text-xl leading-snug font-semibold tracking-tight ${TONE[v.level]}`}>{v.level === 'done' ? <ShieldCheck aria-hidden className="mt-0.5 size-6 shrink-0" /> : v.level === 'open' ? <CircleAlert aria-hidden className="mt-0.5 size-6 shrink-0" /> : <CircleHelp aria-hidden className="mt-0.5 size-6 shrink-0" />}{v.t}</p><p className="mt-2 leading-relaxed sm:ps-9">{v.d}</p><p className="mt-1.5 text-sm leading-relaxed text-fd-muted-foreground sm:ps-9">Checked {ago(p.at)} by {p.who}, in {plural(p.subs.length, 'subscription')}. Logs: {p.logs.join(' and ') || 'none could be searched'}.</p></div>}
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            {ran || ro ? <p className="leading-relaxed text-fd-muted-foreground">{plural(names.length, 'name')} to check{c.cutAt ? `. Access was cut from ${utc(c.cutAt).slice(0, 16)} UTC` : ''}.</p>
              : <label className="text-sm font-medium">When did the first cut happen, in UTC?<input type="datetime-local" value={c.cutAt?.slice(0, 16) ?? ''} max={now().slice(0, 16)} onChange={(e) => setCut(e.target.value)} className="mt-1.5 block h-11 rounded-xl border bg-fd-background px-3 text-base font-normal outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm" /><span className="mt-1.5 block max-w-[48ch] leading-relaxed font-normal text-fd-muted-foreground">Nothing was cut with this console, so it can’t know. The logs, sessions and keys are compared with this time.</span></label>}
            {!ro && <Button big look="main" className="max-sm:w-full" disabled={!!busy || s.cutting || !c.cutAt} onClick={() => void go()}>{p ? <RotateCw aria-hidden className="size-4.5" /> : <ShieldCheck aria-hidden className="size-4.5" />}{p ? 'Check again' : 'Check now'}</Button>}
          </div>
          {busy && <div className="mt-5"><Bar done={busy.done} all={busy.all} label="Reading the tenant and the logs" /></div>}
          {err && <p role="alert" className="mt-4 leading-relaxed text-attack">The check didn’t finish, so it says nothing. {err}</p>}
        </Card>
      )}
      {v && p && names.length > 0 && !busy && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => download(file, proofHtml(c), 'text/html')}><Download aria-hidden className="size-4" />Save it for the customer</Button>
            <Button look="quiet" onClick={() => void copyText(summary()).then(() => (setOk(true), setTimeout(() => setOk(false), 1600)))}>{ok ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}{ok ? 'Copied' : 'Copy the short version'}</Button>
          </div>
          {GROUPS.map(([at, t, d]) => <Group key={at} c={c} at={at} title={t} sub={d} />)}
          <section className="mt-10"><h2 className="text-lg font-semibold">What this check doesn’t say</h2><ul className="mt-2 list-disc space-y-1.5 ps-5 leading-relaxed text-fd-muted-foreground">{LIMITS.map((x) => <li key={x}>{x}</li>)}</ul></section>
        </>
      )}
    </>
  );
}
