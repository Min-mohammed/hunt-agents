import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { ArrowRight, Check, ChevronDown, CircleAlert, CircleCheck, CircleHelp, Hourglass, Loader, LockKeyhole, OctagonX, Radio, RotateCcw, Scissors, Undo2, UsersRound } from 'lucide-react';
import { Hint } from '#ai';
import { toHref } from '../../router';
import { ACTIONS, MANY, PHASES, SWITCHES, actionById, switchById } from '../actions';
import { explain } from '../api';
import { edit, patchCut, reached, useCase } from '../case';
import { getGuard, inScope, live, makePlans, onGuard, phaseOf, planSwitch, retry, runCuts, say, startGuard, stopGuard, undo, undoable, verify } from '../engine';
import { isArmed } from '../safety';
import { unsure } from '../report';
import { look, setSession, useSession } from '../session';
import type { Call, Case, Change, Cut } from '../types';
import { Bar, Button, Card, Throw, Title, ago, plural, utc } from './bits';
import { Connected, useReadOnly } from './gate';
import { IdentityCard } from './identities';
import { ReachCard } from './reach';
import { ProofCard } from './proof';
import { Rights } from './ready';
import { Jobs, StepLink, jobs } from './tasks';
import { UnlockDialog } from './unlock';

const isSwitch = (c: Cut) => c.action.startsWith('switch:');
const held = (c: Cut) => c.state === 'done' && c.checks.length > 0 && c.checks.every((x) => x.ok !== false);
const broken = (c: Cut) => !!c.ran && c.state !== 'undone' && c.state !== 'running' && (c.state !== 'done' || c.checks.some((x) => x.ok === false));
/** An undo that was refused leaves the cut in place, and has to be said where the button was */
const stuck = (c: Cut) => (c.state === 'undone' ? undefined : Object.values(c.results).find((r) => r.s === 'done' && r.e)?.e);
/** A run that the page didn't live to finish: how far it got, and a way to look */
function Halted({ c }: { c: Cut }) {
  const { api, cutting } = useSession(), [wait, setWait] = useState(false), n = reached(c);
  if (!c.stopped) return null;
  return (
    <div role="alert" className="mt-2 text-sm leading-relaxed">
      <p><strong className="font-semibold text-attack">Interrupted.</strong> The page closed while this was going out: {plural(n.sent, 'change')} sent, {n.unknown} unknown{n.failed ? `, ${n.failed} failed` : ''}, {n.left} not sent. {!api ? 'Sign in to finish it or to undo it.' : undoable(c).length ? '“Try again” finishes it, and undo puts back what was sent.' : '“Try again” finishes it.'} If this console is open in another tab, look there first.</p>
      {api && n.sent + n.unknown > 0 && <button type="button" disabled={wait || cutting} onClick={() => { setWait(true); void verify(api!, c.id).finally(() => setWait(false)); }} className="min-h-11 cursor-pointer font-semibold underline underline-offset-4 disabled:opacity-45 sm:min-h-9">{wait ? 'Reading' : 'Read it back'}</button>}
    </div>
  );
}
const pageOf = (c: Cut) => (isSwitch(c) ? switchById[c.action.slice(7)].page : actionById[c.action].page);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Runs something that changes the tenant, and asks for the unlock first if that hasn't happened. */
function useUnlocked() {
  const [then, setThen] = useState<(() => void) | null>(null);
  return { run: (f: () => void) => (isArmed() ? f() : setThen(() => f)), dialog: <UnlockDialog open={!!then} onClose={() => setThen(null)} onDone={then ?? undefined} /> };
}
/** Buttons wait while changes go out, and are free again as soon as the last one is sent. */
const busy = async (f: (sent: () => void) => Promise<unknown>) => { const sent = () => setSession({ cutting: false }); setSession({ cutting: true }); try { await f(sent); } finally { sent(); } };

// ---------- one cut ----------
const DOT = { waiting: Hourglass, running: Loader, done: Check, gone: Check, failed: CircleAlert, unknown: CircleHelp } as const;
/** Requests as they would go out */
const raw = (l: Call[]) => l.map((u) => say(u) + (u.b === undefined ? '' : '\n' + JSON.stringify(u.b, null, 2))).join('\n\n');
const PRE = 'mt-1.5 max-h-60 overflow-auto rounded-lg border bg-fd-background p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]';
/** What undo would send. A case file can hold another undo than the cut it shows, so for those it stands open on the screen. */
const UndoRequests = ({ l }: { l: Call[] }) => <><p className="mt-2 text-xs text-amber">Undo would send this:</p><pre translate="no" className={PRE}>{raw(l)}</pre></>;
function ChangeRow({ cut, ch }: { cut: Cut; ch: Change }) {
  const ro = useReadOnly(), r = cut.results[ch.id], I = r && DOT[r.s], ran = !!cut.ran && cut.state !== 'undone';
  return (
    <li className="flex gap-3 py-2.5">
      {ran ? <span className="mt-0.5 w-4 shrink-0">{I && <I aria-label={r.s} className={`size-4 ${r.s === 'running' ? 'animate-spin' : ''} ${r.s === 'done' || r.s === 'gone' ? 'text-ok' : r.s === 'failed' ? 'text-attack' : r.s === 'unknown' ? 'text-amber' : 'text-fd-muted-foreground'}`} />}</span>
        : <input type="checkbox" disabled={ro} checked={!ch.off} aria-label={`Include: ${ch.t}`} onChange={(e) => patchCut(cut.id, (k) => ({ changes: k.changes.map((x) => (x.id === ch.id ? { ...x, off: !e.target.checked } : x)) }))} className="mt-0.5 size-4.5 shrink-0 accent-(--signal-ink)" />}
      <div className={`min-w-0 flex-1 ${ch.off ? 'opacity-55' : ''}`}>
        <p className="leading-snug font-medium [overflow-wrap:anywhere]">{ch.t}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-fd-muted-foreground [overflow-wrap:anywhere]">{ch.was} <ArrowRight aria-label="becomes" className="mx-0.5 inline size-3.5" /> <span className="text-fd-foreground">{ch.now}</span>{!ch.undo && <span className="text-amber">. Can’t be undone</span>}</p>
        <details className="mt-1"><summary className="cursor-pointer py-2 text-xs text-fd-muted-foreground underline-offset-4 hover:underline sm:pointer-fine:py-0.5">The request</summary><pre translate="no" className={PRE}>{raw([ch.call])}</pre></details>
        {cut.file && undoable(cut).includes(ch) && <UndoRequests l={ch.undo!} />}
        {r?.e && <p className="mt-1 text-sm leading-relaxed text-attack">{r.e}</p>}
      </div>
    </li>
  );
}
function State({ c }: { c: Cut }) {
  const ro = useReadOnly(), n = live(c), done = n.filter((x) => ['done', 'gone'].includes(c.results[x.id]?.s)).length, tag = (I: typeof Check, tone: string, t: string, spin?: boolean) => <span className={`inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${tone}`}><I aria-hidden className={`size-4 ${spin ? 'animate-spin' : ''}`} />{t}</span>;
  if (c.state === 'running') return tag(Loader, '', `${done} of ${n.length}`, true);
  if (c.stopped) return tag(CircleAlert, 'text-attack', 'Interrupted');
  if (c.state === 'undone') return tag(Undo2, 'text-fd-muted-foreground', 'Put back');
  if (c.state === 'failed') return tag(CircleAlert, 'text-attack', c.ran ? 'Failed' : 'Couldn’t read');
  if (c.state === 'partly') return tag(CircleAlert, 'text-attack', `${done} of ${n.length} done`);
  if (c.state === 'done') return !c.checks.length ? (ro ? tag(CircleHelp, 'text-amber', 'Not checked yet') : tag(Loader, '', 'Checking', true)) : c.checks.some((x) => x.soon) ? tag(Hourglass, 'text-amber', 'On its way') : c.checks.every((x) => x.ok === null) ? tag(CircleHelp, 'text-amber', 'Couldn’t be checked') : held(c) ? tag(CircleCheck, 'text-ok', 'In place') : tag(CircleAlert, 'text-attack', 'Didn’t hold');
  return <span className="text-sm whitespace-nowrap text-fd-muted-foreground">{plural(n.length, 'change')}</span>;
}
/** The order is out and the device hasn't taken it yet: a way to look without waiting for the next round */
function LookAgain({ c }: { c: Cut }) {
  const { api } = useSession(), [wait, setWait] = useState(false);
  return <button type="button" disabled={wait} onClick={() => { setWait(true); void verify(api!, c.id, [0]).finally(() => setWait(false)); }} className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-sm font-semibold hover:underline disabled:opacity-45 sm:min-h-9">{wait ? 'Reading' : 'Check again'}</button>;
}
function CutRow({ c }: { c: Cut }) {
  const s = useSession(), ro = !s.api, { run, dialog } = useUnlocked(), [ask, setAsk] = useState(false), ran = !!c.ran && c.state !== 'undone', [open, setOpen] = useState(false), can = undoable(c).length > 0, name = c.t;
  return (
    <li className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-4 px-4 py-4 sm:px-5">
      <Throw on={ran || (c.on && c.state === 'ready')} done={ran && c.state !== 'running'} bad={broken(c)} label={`${name}: ${ran ? 'cut' : c.on ? 'goes with the next cut' : 'left alone'}`} onFlip={ro || ran || c.state !== 'ready' ? undefined : () => patchCut(c.id, { on: !c.on })} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h3 className={`leading-snug font-semibold [overflow-wrap:anywhere] ${!ran && !c.on ? 'text-fd-muted-foreground' : ''}`}>{name}</h3><State c={c} /></div>
        {!ran && c.feels && <dl className="mt-1.5 space-y-0.5 text-sm leading-relaxed text-fd-muted-foreground"><div><dt className="inline font-medium text-fd-foreground">Who notices: </dt><dd className="inline">{c.feels}</dd></div><div><dt className="inline font-medium text-fd-foreground">Works in: </dt><dd className="inline">{lower(c.lands)}{/[.!]$/.test(c.lands) ? '' : '.'}</dd></div></dl>}
      </div>
      <div className="col-span-2 sm:col-span-1 sm:col-start-2">
        {ran && <Halted c={c} />}
        {ran && c.checks.length > 0 && <ul className="mt-2 space-y-1 text-sm max-sm:ms-20">{c.checks.slice(0, open ? undefined : 4).map((k) => <li key={k.t} className="flex items-start gap-2">{k.ok ? <Check aria-label="Yes" className="mt-0.5 size-4 shrink-0 text-ok" strokeWidth={3} /> : k.ok === null ? <CircleHelp aria-label="Can’t tell" className="mt-0.5 size-4 shrink-0 text-amber" /> : <CircleAlert aria-label="No" className="mt-0.5 size-4 shrink-0 text-attack" />}<span className="[overflow-wrap:anywhere]">{k.t}{k.d && <span className="text-fd-muted-foreground">. {k.d}</span>}</span></li>)}{!open && c.checks.length > 4 && <li className="ps-6 text-fd-muted-foreground">and {c.checks.length - 4} more</li>}</ul>}
        {(c.warn?.length ?? 0) > 0 && !ran && <ul className="mt-2.5 space-y-1.5 text-sm leading-relaxed">{c.warn!.map((w) => <li key={w} className="flex gap-2"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber" /><span>{w}</span></li>)}</ul>}
        {ran && !open && stuck(c) && <p role="alert" className="mt-2 text-sm leading-relaxed text-attack">{stuck(c)}</p>}
        {c.file && <p className="mt-2 text-sm text-amber">This came in with a case file. Read its requests before you put anything back or try again.</p>}
        <div className="mt-1.5 -ms-2 flex flex-wrap items-center">
          {c.changes.length > 0 && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground sm:min-h-9"><ChevronDown aria-hidden className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />{open ? 'Hide' : ran ? 'What was changed' : 'What will change'}</button>}
          <StepLink page={pageOf(c)} target={c.target} className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground sm:min-h-9">Playbook</StepLink>
          {!ro && broken(c) && c.changes.length > 0 && <button type="button" disabled={s.cutting} onClick={() => run(() => void busy((sent) => retry(s.api!, c.id, sent)))} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm font-semibold hover:underline sm:min-h-9"><RotateCcw aria-hidden className="size-4" />Try again</button>}
          {!ro && ran && !open && c.checks.some((x) => x.soon) && <LookAgain c={c} />}
          {!ro && ran && can && c.state !== 'running' && (ask
            ? <span className="inline-flex flex-wrap items-center gap-1 text-sm"><span className="ps-2 text-amber">This lets them back in.</span><button type="button" onClick={() => (setAsk(false), run(() => void busy(() => undo(s.api!, c.id))))} className="min-h-11 cursor-pointer rounded-lg px-2 font-semibold hover:underline sm:min-h-9">Put it back</button><button type="button" onClick={() => setAsk(false)} className="min-h-11 cursor-pointer rounded-lg px-2 text-fd-muted-foreground hover:underline sm:min-h-9">Leave it</button></span>
            : <button type="button" disabled={s.cutting} onClick={() => (setAsk(true), c.file && setOpen(true))} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground sm:min-h-9"><Undo2 aria-hidden className="size-4" />{c.stopped ? 'Undo what was sent' : 'Undo'}</button>)}
        </div>
        {open && <div className="mt-1 border-t pt-1"><ul className="divide-y">{c.changes.map((x) => <ChangeRow key={x.id} cut={c} ch={x} />)}</ul>{c.leaves && <p className="border-t pt-2.5 text-sm leading-relaxed"><strong className="font-semibold">What this leaves:</strong> <span className="text-fd-muted-foreground">{c.leaves}</span></p>}</div>}
      </div>
      {dialog}
    </li>
  );
}

/** The same cut for many targets reads as one switch. Opening it shows each of them. */
function ManyRow({ list }: { list: Cut[] }) {
  const c = useCase()!, ro = useReadOnly(), [open, setOpen] = useState(false), a = actionById[list[0].action], name = (k: Cut) => c.entities.find((e) => e.id === k.target)?.name ?? k.t;
  const left = list.filter((k) => k.state === 'ready'), ran = list.filter((k) => k.ran && k.state !== 'undone'), on = left.filter((k) => k.on).length, good = ran.filter(held).length, bad = ran.filter(broken).length, all = !left.length, warn = [...new Set(list.flatMap((k) => k.warn ?? []))];
  const text = bad ? `${plural(bad, 'problem')}` : all ? (good === list.length ? 'In place' : `${good} of ${list.length} in place`) : on === left.length ? plural(left.flatMap(live).length, 'change') : `${on} of ${left.length} picked`;
  return (
    <li>
      <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-4 px-4 py-4 sm:px-5">
        <Throw on={all || on > 0} done={all} bad={bad > 0} label={`${MANY[a.id](list.length)}: ${all ? 'cut' : on ? 'goes with the next cut' : 'left alone'}`} onFlip={ro || all ? undefined : () => edit((x) => ({ cuts: x.cuts.map((k) => (left.some((l) => l.id === k.id) ? { ...k, on: !on } : k)) }))} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h3 className="leading-snug font-semibold">{MANY[a.id](list.length)}</h3><span className={`text-sm font-medium whitespace-nowrap ${bad ? 'text-attack' : all && good === list.length ? 'text-ok' : 'font-normal text-fd-muted-foreground'}`}>{text}</span></div>
          <p className="mt-1 text-sm leading-relaxed text-fd-muted-foreground [overflow-wrap:anywhere]">{list.slice(0, 6).map(name).join(', ')}{list.length > 6 && ` and ${list.length - 6} more`}</p>
          {!all && list.every((k) => k.feels === list[0].feels) && <p className="mt-1 text-sm leading-relaxed text-fd-muted-foreground"><span className="font-medium text-fd-foreground">Who notices: </span>{list[0].feels}</p>}
          {!all && <p className="mt-0.5 text-sm leading-relaxed text-fd-muted-foreground"><span className="font-medium text-fd-foreground">Works in: </span>{lower(list[0].lands)}{/[.!]$/.test(list[0].lands) ? '' : '.'}</p>}
        </div>
        {!all && warn.length > 0 && <ul className="col-span-2 mt-2.5 space-y-1.5 text-sm leading-relaxed sm:col-span-1 sm:col-start-2">{warn.map((w) => <li key={w} className="flex gap-2"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber" /><span>{w}</span></li>)}</ul>}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="col-span-2 mt-1.5 -ms-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 justify-self-start rounded-lg px-2 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground sm:col-span-1 sm:col-start-2 sm:min-h-9"><ChevronDown aria-hidden className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />{open ? 'Hide' : `Show all ${list.length}`}</button>
      </div>
      {open && <ul className="divide-y border-t bg-fd-background/60">{list.map((k) => <CutRow key={k.id} c={k} />)}</ul>}
    </li>
  );
}
/** Three or more of a kind become one row. */
const bundle = (l: Cut[]): Cut[][] => { const by = new Map<string, Cut[]>(); for (const k of l) by.set(k.action, [...(by.get(k.action) ?? []), k]); return [...by.values()].flatMap((g) => (g.length > 2 ? [g] : g.map((k) => [k]))); };

// ---------- the last look before anything happens ----------
function Review({ ids, typed, onClose, onGo }: { ids: string[] | null; typed?: boolean; onClose: () => void; onGo: () => void }) {
  const c = useCase(), { api } = useSession(), [v, setV] = useState('');
  if (!c || !api) return null;
  const cuts = c.cuts.filter((k) => ids?.includes(k.id)).sort((a, b) => phaseOf(a) - phaseOf(b)), n = cuts.flatMap(live), final = cuts.flatMap((k) => live(k).filter((x) => !x.undo).map((x) => ({ k, x })));
  // who notices, with the name of what is cut in front unless the sentence already has it
  const by = new Map<string, string[]>(), name = (k: Cut) => c.entities.find((e) => e.id === k.target)?.name;
  for (const k of cuts) if (k.feels && (cuts.length === 1 || !/^Nobody/.test(k.feels))) by.set(k.feels, [...(by.get(k.feels) ?? []), name(k) ?? '']);
  const feels = [...by].map(([t, l]) => { const n = [...new Set(l.filter(Boolean))]; return !n.length || t.includes(n[0]) ? t : `${n.length > 3 ? `${n.slice(0, 2).join(', ')} and ${n.length - 2} more` : n.join(', ')}: ${lower(t)}`; }), ok = !typed || v.trim().toLowerCase() === api.me.domain.toLowerCase(), one = cuts.length === 1;
  const block = (title: ReactNode, list: ReactNode) => <section className="mt-5"><h3 className="font-semibold">{title}</h3><ul className="mt-2 space-y-1.5 leading-relaxed text-fd-muted-foreground">{list}</ul></section>;
  return (
    <Dialog.Root open={!!ids} onOpenChange={(o) => !o && (setV(''), onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-fd-overlay backdrop-blur-xs transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[94dvh] max-w-xl flex-col rounded-t-3xl border bg-fd-card shadow-2xl outline-hidden transition data-ending-style:translate-y-6 data-ending-style:opacity-0 data-starting-style:translate-y-6 data-starting-style:opacity-0 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:data-ending-style:-translate-y-[48%] sm:data-starting-style:-translate-y-[48%]">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-6 pb-2 sm:px-7">
            <Dialog.Title className="text-2xl leading-tight font-semibold tracking-tight text-balance">{one ? cuts[0]?.t : `${cuts.length} cuts, in one go`}</Dialog.Title>
            <Dialog.Description className="mt-1.5 leading-relaxed text-fd-muted-foreground">{plural(n.length, 'change')} in <strong className="font-semibold text-fd-foreground">{api.me.tenantName}</strong>. {one ? '' : 'One group after the other, everything in a group at once, so the attacker has no time to react.'}</Dialog.Description>
            {!one && block('What happens', [...new Set(cuts.map(phaseOf))].map((p) => <li key={p}><span className="font-medium text-fd-foreground">{PHASES[p]}.</span> {bundle(cuts.filter((k) => phaseOf(k) === p)).map((g) => (g.length > 1 ? MANY[g[0].action](g.length) : g[0].t)).join('; ')}</li>))}
            {feels.length > 0 && block(<span className="flex items-center gap-2"><UsersRound aria-hidden className="size-4.5 text-amber" />Who will notice</span>, feels.map((x) => <li key={x}>{x}</li>))}
            {final.length > 0 ? block(<span className="flex items-center gap-2"><OctagonX aria-hidden className="size-4.5 text-attack" />Can’t be undone</span>, <>{final.slice(0, 8).map(({ k, x }) => <li key={k.id + x.id} className="[overflow-wrap:anywhere]">{x.t}: {lower(x.now ?? '')}</li>)}{final.length > 8 && <li>and {final.length - 8} more like these</li>}</>) : block(<span className="flex items-center gap-2"><Undo2 aria-hidden className="size-4.5 text-ok" />Everything here can be put back</span>, <li>The state before each change is saved in the case.</li>)}
            {cuts.flatMap((k) => k.warn ?? []).length > 0 && block('Read this first', [...new Set(cuts.flatMap((k) => k.warn ?? []))].map((w) => <li key={w}>{w}</li>))}
            {typed && <label className="mt-6 block"><span className="font-medium">Type <strong className="font-mono">{api.me.domain}</strong> to confirm</span><input value={v} onChange={(e) => setV(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="mt-1.5 h-12 w-full rounded-xl border bg-fd-background px-3 font-mono text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring" /></label>}
          </div>
          <div className="flex gap-2 border-t px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:justify-end sm:px-7">
            <Button big look="quiet" onClick={() => (setV(''), onClose())}>Not yet</Button>
            <Button big look="main" className="max-sm:flex-1" disabled={!ok || !n.length} onClick={() => (setV(''), onGo())}><Scissors aria-hidden className="size-4.5" />{typed || one ? 'Do it now' : 'Cut now'}</Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ---------- the page ----------
export const useGuard = () => useSyncExternalStore(onGuard, getGuard, getGuard);
function Watch() {
  const g = useGuard(), { api, src } = useSession();
  return (
    <Card className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-5">
      <Radio aria-hidden className={`size-5 shrink-0 ${g.on ? 'text-ok' : 'text-fd-muted-foreground'}`} />
      <div className="min-w-0 flex-1 basis-56"><p className="font-semibold">{g.on ? (g.back ? `${plural(g.back, 'thing')} came back` : g.blind ? 'Watching, but not everything could be read' : 'Watching. Nothing has come back') : 'Keep watch'}</p><p className="mt-0.5 text-sm leading-relaxed text-fd-muted-foreground">{g.on ? <>Every cut is read back once a minute, and the logs are searched for anyone undoing it. {g.blind > 0 && <span className="text-amber">{plural(g.blind, 'read')} failed in the last round, so something may be back without showing here. If your sign-in has ended, sign in again. </span>}{g.last && <>Last {g.blind ? 'complete ' : ''}look {ago(g.last)}.</>} Keep this page open.</> : 'They often return within minutes. Let the console read every cut back once a minute.'}</p></div>
      <Button look={g.on ? 'plain' : 'main'} onClick={() => (g.on ? stopGuard() : startGuard(api!, src))}>{g.on ? 'Stop' : 'Start watching'}</Button>
    </Card>
  );
}
function Result({ c, cuts }: { c: Case; cuts: Cut[] }) {
  const ro = useReadOnly();
  const ran = cuts.filter((k) => k.ran && k.state !== 'undone'), bad = ran.filter(broken), good = ran.filter(held).length, open = ran.filter(unsure).length, going = ran.some((k) => k.state === 'running');
  if (going) { const all = ran.flatMap((k) => (k.state === 'running' ? live(k).map((x) => k.results[x.id]?.s) : [])), done = all.filter((x) => x && x !== 'waiting' && x !== 'running').length; return <Card className="p-5"><Bar done={done} all={all.length} label="Cutting" /></Card>; }
  const waiting = ran.length - good - bad.length;
  return (
    <Card className={`p-5 sm:p-6 ${bad.length ? 'border-attack/60' : ''}`}>
      <p className="flex items-start gap-3 text-xl leading-snug font-semibold tracking-tight">{bad.length ? <CircleAlert aria-hidden className="mt-0.5 size-6 shrink-0 text-attack" /> : waiting ? (ro ? <CircleHelp aria-hidden className="mt-0.5 size-6 shrink-0 text-amber" /> : <Loader aria-hidden className="mt-0.5 size-6 shrink-0 animate-spin" />) : <CircleCheck aria-hidden className="mt-0.5 size-6 shrink-0 text-ok" />}<span>{bad.length ? `${plural(bad.length, 'cut')} didn’t work or didn’t hold` : waiting ? (ro ? `${plural(waiting, 'cut')} not checked yet` : 'Checking that it held') : ro ? `${good === 1 ? 'The cut was' : `All ${good} cuts were`} in place at the last check` : `${good === 1 ? 'The cut is' : `All ${good} cuts are`} in place`}</span></p>
      <p className="mt-2 leading-relaxed text-fd-muted-foreground sm:ps-9">{bad.length ? 'Look at the lines marked in red. Until they are closed, assume the attacker still has a way in.' : waiting ? (ro ? 'The page closed before they were read back. Sign in to check them.' : 'Some changes take a few seconds to show.') : <>{open ? <span className="text-amber">{good === 1 ? 'Something' : `In ${open} of them, something`} is still open or couldn’t be checked. Look for the question marks below. </span> : 'Each one was read back from Microsoft after the change. '}First cut at {utc(c.cutAt ?? '')} UTC.</>}</p>
    </Card>
  );
}
export function Switches({ only, title = 'When cutting names isn’t enough', sub = 'These hit the whole tenant. Pull one when the attacker keeps coming back, or when you can’t tell what they hold. You always see what it does before it does it.' }: { only?: string[]; title?: string; sub?: string }) {
  const c = useCase()!, s = useSession(), ro = !s.api, { run, dialog } = useUnlocked(), [ids, setIds] = useState<string[] | null>(null), [wait, setWait] = useState(''), [err, setErr] = useState<Record<string, string>>({});
  const throwIt = async (id: string) => {
    setWait(id); setErr({});
    try { setIds([await planSwitch(s.api!, id)]); } catch (e) { setErr({ [id]: explain(e) }); }
    setWait('');
  };
  return (
    <section className="mt-14">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mt-1.5 max-w-[66ch] leading-relaxed text-fd-muted-foreground">{sub}</p>
      <ul className="mt-4 divide-y rounded-[22px] border border-black/25 bg-linear-to-b from-(--body-top) to-(--body-bot) shadow-[0_1px_0_0_rgb(255_255_255/0.14)_inset]">
        {SWITCHES.filter((w) => (!only || only.includes(w.id)) && (!ro || c.cuts.some((k) => k.id === `switch:${w.id}` && k.ran))).map((w) => {
          const k = c.cuts.find((x) => x.id === `switch:${w.id}`), on = !!k?.ran && k.state !== 'undone', back = k && undoable(k).length > 0;
          return (
            <li key={w.id} className="flex items-start gap-4 px-4 py-4 sm:px-5">
              <Throw on={on} done={on && k!.state !== 'running'} bad={!!k && broken(k)} label={`${w.t}: ${on ? 'on' : 'off'}`} onFlip={ro || wait || s.cutting || (on && !back) ? undefined : on ? () => run(() => void busy(() => undo(s.api!, k!.id))) : () => run(() => void throwIt(w.id))} />
              <div className="min-w-0 flex-1">
                <p className="leading-snug font-semibold"><span className="me-2 font-mono text-sm font-medium text-(--engrave)">{w.k}</span>{w.t}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-(--engrave)">{w.d} <StepLink page={w.page} className="font-medium whitespace-nowrap text-fd-foreground underline underline-offset-4">Playbook</StepLink></p>
                {wait === w.id && <p className="mt-1.5 flex items-center gap-2 text-sm"><Loader aria-hidden className="size-4 animate-spin" />Reading the current state</p>}
                {on && k!.stopped && <Halted c={k!} />}
                {!on && k?.state === 'undone' && k.checks.map((x) => <p key={x.t} role="alert" className={`mt-1.5 text-sm leading-relaxed ${x.ok === false ? 'text-attack' : 'text-amber'}`}>{x.t}. {x.d}.</p>)}
                {on && k && <p className="mt-1.5 text-sm">{k.stopped || stuck(k) ? null : k.state === 'running' ? 'Pulling' : held(k) ? <span className="text-ok">On since {utc(k.ran!).slice(11, 16)} UTC, and checked. {back ? (ro ? 'Sign in to undo it.' : 'Flip it back to undo it.') : 'This one can’t be undone.'}</span> : k.checks.length || k.state !== 'done' ? <span className="text-attack">{k.state === 'partly' ? 'Only partly done.' : 'Not in place.'} {Object.values(k.results).find((r) => r.e)?.e ?? k.checks.find((x) => x.ok === false)?.t}</span> : ro ? 'Not checked yet' : 'Checking'}{!ro && broken(k) && k.state !== 'running' && <button type="button" disabled={s.cutting} onClick={() => run(() => void busy((sent) => retry(s.api!, k.id, sent)))} className={`cursor-pointer font-semibold underline underline-offset-4 ${k.stopped || stuck(k) ? '' : 'ms-2'}`}>Try again</button>}</p>}
                {on && !k!.stopped && stuck(k!) && <p role="alert" className="mt-1.5 text-sm leading-relaxed text-attack">{stuck(k!)}</p>}
                {on && back && k!.file && <><p className="mt-1.5 text-sm text-amber">This came in with a case file. Read its requests before you put anything back or try again.</p><UndoRequests l={undoable(k!).flatMap((x) => x.undo!)} /></>}
                {err[w.id] && <p role="alert" className="mt-1.5 text-sm leading-relaxed text-attack">{err[w.id]}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      <Review ids={ids} typed={s.api?.kind === 'live'} onClose={() => setIds(null)} onGo={() => { const go = ids!; setIds(null); void busy((sent) => runCuts(s.api!, go, sent)); }} />
      {dialog}
    </section>
  );
}
function NoRights() {
  const { can, api } = useSession(), miss = can?.filter((x) => x.ok === false) ?? [];
  if (!miss.length || api?.mode === 'hunt') return null;
  return (
    <details className="rounded-2xl border border-amber/50 bg-fd-card px-4 py-3 sm:px-5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 font-medium [&::-webkit-details-marker]:hidden"><LockKeyhole aria-hidden className="size-5 shrink-0 text-amber" /><span className="flex-1">Your account can’t do {miss.length === 1 ? 'one thing' : `${miss.length} things`} you may need</span><ChevronDown aria-hidden className="size-4 text-fd-muted-foreground" /></summary>
      <div className="mt-1 mb-2 border-t pt-3"><Rights list={miss} /></div>
    </details>
  );
}
export function Contain() {
  const c = useCase(), s = useSession(), { run, dialog } = useUnlocked(), [review, setReview] = useState(false), [err, setErr] = useState('');
  const sure = c?.entities.filter((e) => inScope(e) && e.kind !== 'ip') ?? [], cuttable = sure.filter((e) => ACTIONS.some((a) => a.kinds.includes(e.kind)));
  const cuts = (c?.cuts ?? []).filter((k) => !isSwitch(k)), fresh = cuttable.filter((e) => !cuts.some((k) => k.target === e.id)).map((e) => e.id).join();
  const plan = async () => {
    setErr(''); setSession({ planning: { done: 0, all: 0 } });
    try { await makePlans(s.api!, (done, all) => setSession({ planning: { done, all } })); } catch (e) { setErr(explain(e)); }
    setSession({ planning: undefined });
  };
  // reading what they can reach changes nothing, so it doesn't wait to be asked
  useEffect(() => { if (fresh && s.api && !s.planning && !s.cutting && !err) void plan(); }, [fresh, !!s.api]);
  if (!c) return <Connected />;
  const ready = cuts.filter((k) => k.on && k.state === 'ready' && live(k).length > 0), changes = ready.flatMap(live).length, none = cuts.filter((k) => k.state === 'nothing'), shown = cuts.filter((k) => k.state !== 'nothing'), ran = c.cuts.some((k) => k.ran && k.state !== 'undone');
  const ro = !s.api, wasPulled = c.cuts.some((k) => isSwitch(k) && k.ran);
  const hand = jobs(c).filter((j) => j.hand), odd = sure.filter((e) => !cuttable.includes(e));
  const again = () => (edit((x) => ({ cuts: x.cuts.map((k) => (k.state === 'undone' ? { ...k, ran: undefined, state: 'ready' as const } : k)) })), void plan(), void look());
  return (
    <>
      <Title sub={ro ? 'What was cut, and what was planned, as the case has it.' : sure.length ? 'This is everything these names can reach, and how to take it away. Nothing happens until you approve it.' : undefined} right={!ro && shown.length > 0 && !s.planning ? <Button disabled={s.cutting} onClick={again}><RotateCcw aria-hidden className="size-4" />Read it again</Button> : undefined}>Contain</Title>
      <div className="space-y-4">
        <NoRights />
        {ran && <Result c={c} cuts={c.cuts} />}
        {!ro && ran && <Watch />}
        {(ran || c.proof) && <ProofCard />}
        {s.planning && <Card className="p-5"><Bar done={s.planning.done} all={s.planning.all} label="Reading what they can reach" /><p className="mt-3 text-sm text-fd-muted-foreground">Roles, vaults, groups, permissions, machines and secrets. This only reads.</p></Card>}
        {err && <p role="alert" className="rounded-xl border border-attack/50 p-4 leading-relaxed text-attack">{err} <button type="button" className="cursor-pointer font-semibold underline underline-offset-4" onClick={() => void plan()}>Try again</button></p>}
      </div>
      {ro && !shown.length && !wasPulled && <p className="text-fd-muted-foreground">Nothing was planned or cut in this case.</p>}
      {!ro && !sure.length && (
        <Card className="p-6 text-center sm:p-10"><Scissors aria-hidden className="mx-auto size-7 text-fd-muted-foreground" /><h2 className="mt-3 text-lg font-semibold">Nobody is confirmed yet</h2><p className="mx-auto mt-1.5 max-w-[46ch] leading-relaxed text-fd-muted-foreground">Mark somebody or something as compromised on the board, and this page works out everything they can reach.</p><a href={toHref('/console/board')} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-signal px-5 font-semibold text-on-signal">Open the board<ArrowRight aria-hidden className="size-4" /></a></Card>
      )}
      <Hint at="contain" />
      <ReachCard className={sure.length ? 'mt-4' : 'mt-3'} />
      {!ran && !c.proof && sure.length > 0 && <ProofCard className="mt-3" />}
      <IdentityCard className="mt-3" />
      {[1, 2, 3, 4, 5, 6].map((p) => {
        const l = shown.filter((k) => phaseOf(k) === p).sort((a, b) => a.t.localeCompare(b.t));
        return l.length > 0 && <section key={p} className="mt-9"><h2 className="flex items-baseline gap-3 text-lg font-semibold">{PHASES[p]}<span className="text-sm font-normal text-fd-muted-foreground">{WHY[p]}</span></h2><Card className="mt-3"><ul className="divide-y">{bundle(l).map((g) => (g.length > 1 ? <ManyRow key={g[0].action} list={g} /> : <CutRow key={g[0].id} c={g[0]} />))}</ul></Card></section>;
      })}
      {none.length > 0 && <details className="mt-6 text-sm"><summary className="cursor-pointer py-2 font-medium text-fd-muted-foreground">{plural(none.length, 'more place')} checked, with nothing to cut</summary><ul className="mt-1 list-disc space-y-1 ps-5 leading-relaxed text-fd-muted-foreground">{none.map((k) => <li key={k.id}>{k.t}{k.warn?.length ? `. ${k.warn.join(' ')}` : ''}</li>)}</ul></details>}
      {odd.length > 0 && <p className="mt-6 leading-relaxed text-fd-muted-foreground">The console has no cut for {odd.map((e) => e.name).join(', ')}. <a href={toHref('/console/board')} className="font-medium text-fd-foreground underline underline-offset-4">Look it up on the board</a>, then use the playbook’s page for that service.</p>}
      {hand.length > 0 && <section className="mt-14"><h2 className="text-xl font-semibold">Finish by hand</h2><p className="mt-1.5 max-w-[66ch] leading-relaxed text-fd-muted-foreground">The console can’t do these, or shouldn’t. Every link opens the step in the playbook with this case’s names already in the scripts.</p><div className="mt-4"><Jobs list={hand} /></div></section>}
      {ro ? wasPulled && <Switches title="Switches for the whole tenant" sub="The ones that were pulled in this case." /> : <Switches />}
      {!ro && ready.length > 0 && !s.planning && !s.cutting && (
        <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 -mx-4 mt-10 flex items-center gap-4 border-t bg-fd-background/95 px-4 py-3 backdrop-blur-sm sm:-mx-8 sm:px-8 md:bottom-0">
          <p className="min-w-0 flex-1 leading-tight"><strong className="block font-semibold">{plural(ready.length, 'cut')}</strong><span className="text-sm text-fd-muted-foreground">{plural(changes, 'change')}, nothing sent yet</span></p>
          <Button big look="main" onClick={() => run(() => setReview(true))}><Scissors aria-hidden className="size-4.5" />Review and cut</Button>
        </div>
      )}
      <Review ids={review ? ready.map((k) => k.id) : null} onClose={() => setReview(false)} onGo={() => { const go = ready.map((k) => k.id); setReview(false); scrollTo({ top: 0, behavior: 'smooth' }); void busy((sent) => runCuts(s.api!, go, sent)); }} />
      {dialog}
    </>
  );
}
const WHY = ['', 'So they can’t sign in', 'So a stolen sign-in opens nothing', 'So nobody gets in from outside', 'So nothing new is handed out', 'So the old ones stop working', 'Only if you must'];
