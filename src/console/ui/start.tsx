import { useState } from 'react';
import { Hint, TRUST } from '#ai';
import { AppWindow, ArrowRight, Boxes, Check, CircleAlert, ClipboardPaste, Crosshair, FileText, Fingerprint, Globe, HardDrive, Loader, Monitor, Radio, Scissors, ShieldCheck, UserRound, Users, Vault, type LucideIcon } from 'lucide-react';
import { pathOf, site } from '../../data';
import { router, toHref } from '../../router';
import { explain } from '../api';
import { ACTIONS } from '../actions';
import { addEntity, edit, log, useCase } from '../case';
import { readClues, resolveClues } from '../clues';
import { getGuard, inScope, startGuard } from '../engine';
import { QUICK } from '../hunts';
import { kindName, sure as allYes } from '../report';
import { decide, startDemo, stopSweep, sweep, useSession } from '../session';
import { verdict } from '../proof';
import type { Case } from '../types';
import { OtherCases } from './gate';
import { IdentityCard } from './identities';
import { ReachCard } from './reach';
import { Readiness } from './ready';
import { Bar, Button, Card, Elapsed, KIND_ICON, Title, Verdicts, plural } from './bits';

/** The one thing worth doing next. A tired person should never have to work that out. */
export interface Next { t: string; d: string; b: string; go: () => void; icon: LucideIcon }
export function nextStep(c: Case, s: ReturnType<typeof useSession>): Next | null {
  const open = (p: string) => () => void router.push(p), hits = new Set(c.findings.filter((f) => f.state === 'hit' && !f.verdict).map((f) => f.hunt)).size;
  const suspects = c.entities.filter((e) => e.verdict === 'suspected' && !e.caution).length, sure = c.entities.filter((e) => inScope(e) && ACTIONS.some((a) => a.kinds.includes(e.kind))), ran = c.cuts.filter((k) => k.ran && k.state !== 'undone');
  const open_ = sure.filter((e) => !c.cuts.some((k) => k.target === e.id && (k.ran ? k.state !== 'undone' : k.state === 'nothing' && !c.cuts.some((x) => x.target === e.id && x.state === 'ready' && x.on)))), uncut = open_.length, broken = ran.filter((k) => k.state === 'failed' || k.state === 'partly' || k.checks.some((x) => x.ok === false)).length;
  if (s.sweep) return null;
  if (broken) return { t: `${plural(broken, 'cut')} didn’t hold`, d: 'Something is still open or has come back. Look at it before anything else.', b: 'Show me', go: open('/console/contain'), icon: CircleAlert };
  if (!c.findings.length && !sure.length) return { t: 'Find out what they touched', d: `${QUICK.length} hunts across Sentinel and Defender XDR, for traces that an attacker like this leaves. It takes about a minute and changes nothing.`, b: 'Run the first sweep', go: () => (void router.push('/console/hunt'), void sweep(QUICK, 'First sweep')), icon: Crosshair };
  if (uncut) return { t: `Cut off ${uncut === 1 ? open_[0].name : `${uncut} names`}`, d: `${open_.some((e) => e.caution) ? (uncut === 1 ? 'You picked it, and it has' : 'You picked or confirmed them, and they have') : uncut === 1 ? 'It is confirmed as compromised and has' : 'They are confirmed as compromised and have'} not been cut yet. See exactly what would change, then approve it in one go.`, b: 'Prepare the cut', go: open('/console/contain'), icon: Scissors };
  if (hits) return { t: `Look at ${plural(hits, 'result')}`, d: 'Each one says what a real hit looks like and what is often harmless. Your answer decides who ends up on the board.', b: 'Go through them', go: open('/console/hunt'), icon: Crosshair };
  if (suspects) return { t: `Decide about ${plural(suspects, 'name')}`, d: 'Confirm what the attacker holds and clear what they don’t. Only confirmed names get cut.', b: 'Open the board', go: open('/console/board'), icon: Users };
  const real = sure.length || ran.length ? [] : c.findings.filter((f) => f.state === 'hit' && f.verdict === 'real' && f.names.length);
  if (real.length) return { t: 'Say who it is', d: `You said that ${plural(new Set(real.map((f) => f.hunt)).size, 'result')} ${new Set(real.map((f) => f.hunt)).size === 1 ? 'is' : 'are'} the attacker, but no name was picked. Tap the names that belong to them, because without one nothing can be cut.`, b: 'Pick the names', go: open(`/console/hunt#${real[0].hunt}`), icon: Users };
  if (ran.length && !getGuard().on && s.api) return { t: 'Keep watch', d: 'They often come back within minutes. The console reads every cut back once a minute and tells you if something returns.', b: 'Start watching', go: () => (startGuard(s.api!, s.src), void router.push('/console/contain')), icon: Radio };
  if (ran.length && !['rest', 'done'].includes(verdict(c)?.level ?? '')) return { t: 'Check whether it’s contained', d: 'The console reads the tenant again and looks for what these names can still do. You get a result that you can show.', b: 'Check it', go: open('/console/proof'), icon: ShieldCheck };
  if (ran.length && (!c.lastUpdate || Date.now() - Date.parse(c.lastUpdate) > 60 * 60_000)) return { t: 'Tell people where you stand', d: 'An update is written for you from what the case can back up. Read it, change it, send it.', b: 'Write the update', go: open('/console/report'), icon: FileText };
  return { t: 'Look again, wider', d: 'Agents try many paths at once. Run every hunt over the same window and see what the first sweep didn’t ask.', b: 'Run every hunt', go: open('/console/hunt'), icon: Crosshair };
}
export function NextCard() {
  const c = useCase(), s = useSession();
  if (!c || !s.api) return null;
  if (s.sweep) return <Card className="p-5 sm:p-6"><Bar done={s.sweep.done} all={s.sweep.all} label={s.sweep.label} /><p className="mt-3 text-sm text-fd-muted-foreground">Results appear on the Hunt page as they come in. <button type="button" className="cursor-pointer font-medium text-fd-foreground underline underline-offset-4" onClick={stopSweep}>Stop</button></p></Card>;
  const n = nextStep(c, s);
  if (!n) return null;
  return (
    <section aria-label="Next step" className="rounded-[22px] border border-black/25 bg-linear-to-b from-(--body-top) to-(--body-bot) p-5 shadow-[0_1px_0_0_rgb(255_255_255/0.14)_inset,0_18px_40px_-18px_rgb(0_0_0/0.55)] sm:p-7">
      <p className="flex items-center gap-2 text-sm font-medium text-signal-ink"><n.icon aria-hidden className="size-4" />Do this next</p>
      <h2 className="mt-2 text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-[1.7rem]">{n.t}</h2>
      <p className="mt-2 max-w-[56ch] leading-relaxed text-pretty text-(--engrave)">{n.d}</p>
      <Button look="main" big className="mt-5 max-sm:w-full" onClick={n.go}>{n.b}<ArrowRight aria-hidden className="size-4.5" /></Button>
    </section>
  );
}
/** Paste anything. It works out what it is and where it belongs. */
export function Paste({ compact }: { compact?: boolean }) {
  const { api } = useSession(), c = useCase(), [v, setV] = useState(''), [busy, setBusy] = useState(false), [ids, setIds] = useState<string[]>([]), [notes, setNotes] = useState<string[]>([]);
  if (!api || !c) return null;
  const go = async () => {
    setBusy(true); setNotes([]); setIds([]);
    const text = v;
    setV(''); // whatever was in there may be a secret, so it leaves the page at once
    try {
      const { found, notes } = await resolveClues(api, readClues(text)), got = found.map((f) => addEntity(f.e, f.why));
      setIds([...new Set(got)]); setNotes(notes);
      if (found.length) log('board', `Added ${found.map((f) => f.e.name).join(', ')}`);
      if (!found.length && !notes.length) setNotes(['I couldn’t read that. Try an address, a sign-in name, an ID or a resource name.']);
    } catch (e) { setNotes([explain(e)]); setV(text); }
    setBusy(false);
  };
  const shown = c.entities.filter((e) => ids.includes(e.id));
  return (
    <Card className="p-5 sm:p-6" aria-label="Paste what you have">
      <h2 className={compact ? 'font-semibold' : 'text-lg font-semibold'}>What do you have?</h2>
      <p className="mt-1 leading-relaxed text-fd-muted-foreground">Paste an address, a person, an app, a resource, a SAS link or a token. Several at once is fine. Secrets are read here and thrown away.</p>
      <textarea value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void go(); } }} rows={3} aria-label="Anything you know about the attacker" placeholder={api.kind === 'demo' ? '198.51.100.24   dana.reyes@contoso.com   contoso-deploy' : '203.0.113.7   name@contoso.com   app ID   resource ID'} autoCapitalize="off" autoCorrect="off" spellCheck={false}
        className="mt-3 w-full resize-y rounded-xl border bg-fd-background p-3 font-mono text-base leading-relaxed outline-hidden placeholder:text-fd-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm" />
      <Button className="mt-2 max-sm:w-full" disabled={!v.trim() || busy} onClick={() => void go()}>{busy ? <Loader aria-hidden className="size-4 animate-spin" /> : <ClipboardPaste aria-hidden className="size-4" />}{busy ? 'Looking it up' : 'Look it up'}</Button>
      <Hint at="paste" />
      <div aria-live="polite">
        {notes.map((n) => <p key={n} className="mt-3 rounded-xl bg-fd-muted px-3.5 py-2.5 text-sm leading-relaxed">{n}</p>)}
        {shown.length > 0 && (
          <ul className="mt-4 divide-y rounded-xl border bg-fd-background">
            {shown.map((e) => {
              const I = KIND_ICON[e.kind];
              return <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3"><I aria-hidden className="size-5 shrink-0 text-fd-muted-foreground" /><span className="min-w-0 flex-1 basis-44"><span className="block font-medium [overflow-wrap:anywhere]">{e.name}</span><span className="text-sm text-fd-muted-foreground">{kindName(e.kind)}</span></span>
                <Verdicts e={e} onChange={(x) => void decide(e.id, x)} /></li>;
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
function Stages({ c }: { c: Case }) {
  const s = useSession(), hits = c.findings.filter((f) => f.state === 'hit'), left = new Set(hits.filter((f) => !f.verdict).map((f) => f.hunt)).size, sure = c.entities.filter((e) => e.verdict === 'confirmed').length, open = c.entities.filter((e) => e.verdict === 'suspected').length, ran = c.cuts.filter((k) => k.ran && k.state !== 'undone'), held = ran.filter(allYes).length, v = verdict(c);
  const rows = [
    { p: '/console/hunt', icon: Crosshair, t: 'Hunt', done: c.findings.length > 0 && !left, d: s.sweep ? `Running, ${s.sweep.done} of ${s.sweep.all}` : !c.findings.length ? 'Not started' : left ? `${plural(left, 'result')} to look at` : `${plural(new Set(c.findings.map((f) => f.hunt)).size, 'hunt')} done, all looked at` },
    { p: '/console/board', icon: Users, t: 'Decide', done: sure > 0 && !open, d: !sure && !open ? 'No names yet' : `${sure} confirmed${open ? `, ${open} to decide` : ''}` },
    { p: '/console/contain', icon: Scissors, t: 'Cut', done: ran.length > 0 && held === ran.length, d: ran.length ? `${held} of ${ran.length} in place and checked` : 'Nothing cut yet' },
    { p: '/console/proof', icon: ShieldCheck, t: 'Is it contained?', done: v?.level === 'done', d: v ? v.t : 'Not checked yet' },
    { p: '/console/report', icon: FileText, t: 'Report', done: !!c.lastUpdate, d: c.lastUpdate ? `Last update at ${c.lastUpdate.slice(11, 16)} UTC` : 'No update sent yet' },
  ];
  return (
    <ol className="divide-y overflow-hidden rounded-2xl border bg-fd-card">
      {rows.map((r) => <li key={r.p}><a href={toHref(r.p)} className="flex min-h-15 items-center gap-3.5 px-4 py-3 hover:bg-fd-accent sm:px-5"><r.icon aria-hidden className="size-5 shrink-0 text-fd-muted-foreground" /><span className="min-w-0 flex-1"><span className="font-semibold">{r.t}</span><span className="block text-sm text-fd-muted-foreground">{r.d}</span></span>{r.done ? <Check aria-label="Done" className="size-5 text-ok" /> : <ArrowRight aria-hidden className="size-4.5 text-fd-muted-foreground" />}</a></li>)}
    </ol>
  );
}
export function Start() {
  const c = useCase(), s = useSession(), [busy, setBusy] = useState(false);
  if (s.state === 'connecting') return <div className="grid min-h-[60dvh] place-items-center text-center"><div><Loader aria-hidden className="mx-auto size-8 animate-spin text-signal-ink" /><p className="mt-4 text-lg font-semibold">Connecting to your tenant</p></div></div>;
  if (!c || !s.api)
    return (
      <>
        <h1 className="mt-2 max-w-[14ch] text-[2.6rem] leading-[1.05] font-semibold tracking-[-0.025em] text-balance sm:mt-6 sm:text-[3.6rem]">Under attack? Start here.</h1>
        <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-pretty text-fd-muted-foreground">Connect your tenant, which is your company’s space in Microsoft’s cloud, and see what the attacker holds. Then cut all of it in one go, and check that it stayed cut.</p>
        {c && !c.demo && <p className="mt-5 rounded-xl border bg-fd-card px-4 py-3 leading-relaxed">The case <strong className="font-semibold">{c.name}</strong> for {c.tenantName} is still open in this browser. Connect to carry on, or <a href={toHref('/console/report')} className="font-medium underline underline-offset-4">read it without signing in</a>.</p>}
        <OtherCases className="mt-5" />
        {s.error && <p role="alert" className="mt-5 rounded-xl border border-attack/50 px-4 py-3 leading-relaxed text-attack">{s.error}</p>}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a href={toHref('/console/connect')} className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl bg-signal px-6 text-base font-semibold text-on-signal transition active:scale-[0.985]">Connect your tenant<ArrowRight aria-hidden className="size-4.5" /></a>
          <Button big disabled={busy} className="min-h-13" onClick={() => (setBusy(true), void startDemo())}>{busy ? 'Setting up' : 'Practice on a made-up one'}</Button>
        </div>
        <p className="mt-5 leading-relaxed text-fd-muted-foreground">Can’t connect it right now? The <a className="font-medium text-fd-foreground underline underline-offset-4" href={toHref(pathOf('first15'))}>playbook for the first 15 minutes</a> works without it.</p>
        <ol className="mt-14 divide-y border-y">
          {([[Crosshair, 'Hunt', `${QUICK.length} hunts in about a minute, across Sentinel and Defender XDR. They read, and change nothing.`], [Users, 'Decide', 'You say what is compromised. The names come out of the results, so you don’t copy IDs around at three in the morning.'], [Scissors, 'Cut', 'See exactly what will change and who will notice. Approve it once, and it lands in one window.'], [ShieldCheck, 'Prove', 'Every cut is read back. The console keeps watching and tells you if something returns.']] as const).map(([I, t, d]) => <li key={t} className="grid grid-cols-[1.5rem_1fr] gap-x-4 py-4 sm:grid-cols-[1.5rem_7rem_1fr]"><I aria-hidden className="mt-0.5 size-5 text-signal-ink" /><span className="font-semibold">{t}</span><span className="leading-relaxed text-fd-muted-foreground max-sm:col-start-2">{d}</span></li>)}
        </ol>
        <h2 className="mt-14 text-xl font-semibold">What it can cut</h2>
        <ul className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">{([[UserRound, 'People'], [AppWindow, 'Apps'], [Fingerprint, 'Managed identities'], [Monitor, 'Machines'], [Vault, 'Key vaults'], [HardDrive, 'Storage accounts'], [Boxes, 'Web apps'], [Globe, 'The whole tenant']] as const).map(([I, t]) => <li key={t} className="flex items-center gap-3 font-medium"><I aria-hidden className="size-5 shrink-0 text-signal-ink" />{t}</li>)}</ul>
        <Hint at="welcome" />
        <h2 className="mt-14 text-xl font-semibold">Why you can trust it with your tenant</h2>
        <ul className="mt-4 grid gap-x-10 gap-y-4 leading-relaxed text-fd-muted-foreground sm:grid-cols-2">
          {['It never sees a password or a secret. You sign in on Microsoft’s page.', 'It acts as you. What your account can’t do, it can’t do either, and the audit log shows your name.', 'Changes are locked until you unlock them, and it can’t touch you or your emergency accounts.', 'It saves the state before each change and puts it back when you ask, where that’s possible.', TRUST, <>The code is open. <a href={site.repo} target="_blank" rel="noreferrer noopener" className="font-medium text-fd-foreground underline underline-offset-4">Read it on GitHub</a>, or see <a href={toHref(pathOf('source'))} className="font-medium text-fd-foreground underline underline-offset-4">what to read first and how to check this page against it</a>.</>].map((x, i) => <li key={i} className="border-s-2 border-signal-ink/50 ps-4">{x}</li>)}
        </ul>
      </>
    );
  return (
    <>
      <Title sub={<><Elapsed from={c.opened} /> since you opened this case</>}>
        <input aria-label="Name of this case" value={c.name} onChange={(e) => edit(() => ({ name: e.target.value.slice(0, 80) }))} className="-ms-2 w-full rounded-lg bg-transparent px-2 font-semibold tracking-tight outline-hidden hover:bg-fd-accent focus-visible:ring-2 focus-visible:ring-fd-ring" />
      </Title>
      <div className="space-y-5">
        <NextCard />
        <Hint at="start" />
        <Paste />
        <Stages c={c} />
        <ReachCard />
        <IdentityCard />
        <div className="pt-6"><Readiness /></div>
        <OtherCases />
      </div>
    </>
  );
}
