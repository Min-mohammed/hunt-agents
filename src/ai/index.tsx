import type { ReactNode } from 'react';
import { ArrowRight, BotMessageSquare, Cpu, Eye, ListChecks, MessageCircleQuestion } from 'lucide-react';
import { useCase } from '../console/case';
import { useSession } from '../console/session';
import { Card, plural } from '../console/ui/bits';
import { askAbout, setDesk, task, useDesk } from './desk';
import { TASKS } from './rules';
import { Dock, PASTE, offers } from './ui/dock';

/**
 * The AI guide. The console knows only the four things below. Delete this folder and the console is what it was
 * before: `src/console/no-ai.ts` then stands in for it.
 */
export const TRUST = 'It talks to Microsoft, and to an AI only if you connect one. No server of ours, no tracking.';
export { Dock };

/** The button that is always there */
export function OpenAi({ wide }: { wide?: boolean }) {
  const d = useDesk(), { api } = useSession(), label = d.brain ? (d.busy ? 'AI guide, working' : 'AI guide') : 'AI guide, off';
  if (!api) return null;
  const dot = <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${d.brain ? (d.busy ? 'animate-pulse bg-signal-ink' : 'bg-ok') : 'bg-fd-border'}`} />;
  if (!wide) return <button type="button" onClick={() => setDesk({ open: true })} aria-label={label} className="relative grid size-11 cursor-pointer place-items-center rounded-xl text-fd-muted-foreground hover:bg-fd-accent"><BotMessageSquare aria-hidden className="size-5" /><span className="absolute end-2.5 top-2.5">{dot}</span></button>;
  return <button type="button" onClick={() => setDesk({ open: !d.open })} aria-expanded={d.open} className={`flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition-colors ${d.open ? 'bg-fd-secondary text-fd-foreground' : 'text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground'}`}><BotMessageSquare aria-hidden className={`size-4.5 ${d.open ? 'text-signal-ink' : ''}`} />AI guide<span className="ms-auto flex items-center gap-2 text-xs font-normal">{!d.brain && 'Off'}{dot}</span></button>;
}
function Ask({ children, onClick, className = '' }: { children: ReactNode; onClick: () => void; className?: string }) {
  const { busy } = useDesk(), s = useSession();
  return <button type="button" disabled={busy || !!s.sweep} onClick={onClick} className={`flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl border bg-fd-card px-4 py-2.5 text-start text-[0.9375rem] font-medium transition-colors hover:bg-fd-accent disabled:opacity-55 ${className}`}><BotMessageSquare aria-hidden className="size-4.5 shrink-0 text-signal-ink" /><span className="min-w-0 flex-1 leading-snug">{children}</span><ArrowRight aria-hidden className="size-4 shrink-0 text-fd-muted-foreground" /></button>;
}
/** A question that fits the page somebody is on. Without an AI, only the start page mentions that there could be one. */
export function Hint({ at, hunt }: { at: 'welcome' | 'start' | 'paste' | 'hunt' | 'result' | 'board' | 'identities' | 'contain'; hunt?: string }) {
  const d = useDesk(), c = useCase(), { api } = useSession();
  if (at === 'welcome')
    return (
      <section className="mt-14">
        <h2 className="text-xl font-semibold">With an AI at your side, if you want one</h2>
        <p className="mt-2 max-w-[62ch] leading-relaxed text-fd-muted-foreground">Connect your own, from a model on this computer to Azure OpenAI. The console works the same without it.</p>
        <ul className="mt-5 grid gap-x-10 gap-y-4 leading-relaxed text-fd-muted-foreground sm:grid-cols-2">{([[MessageCircleQuestion, 'It says where to look, and points to the rows that say so.'], [ListChecks, 'It pulls the indicators out of a report and puts them into every hunt and script.'], [Eye, 'Every name, row and number it gives is checked against your case.'], [Cpu, 'It reads and suggests. It can’t cut, confirm or approve anything. You do.']] as const).map(([I, t]) => <li key={t} className="flex gap-3"><I aria-hidden className="mt-0.5 size-5 shrink-0 text-signal-ink" />{t}</li>)}</ul>
      </section>
    );
  if (!c || !api) return null;
  if (at === 'start') {
    if (!d.brain) return <Card className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-5"><BotMessageSquare aria-hidden className="size-5 shrink-0 text-signal-ink" /><div className="min-w-0 flex-1 basis-56"><p className="font-semibold">An AI that reads along</p><p className="mt-0.5 text-sm leading-relaxed text-fd-muted-foreground">Bring your own. It says where to look and what to cut, and shows you the rows. Off until you connect one.</p></div><button type="button" onClick={() => setDesk({ open: true, view: 'setup' })} className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border bg-fd-card px-4 text-sm font-medium hover:bg-fd-accent sm:min-h-10">Connect your AI</button></Card>;
    const o = offers(c)[0];
    return <Ask onClick={() => void task(o as Exclude<typeof o, 'iocs'>)}>Ask the AI: {TASKS[o].t}</Ask>;
  }
  if (!d.brain) return null;
  if (at === 'paste') return <Ask className="mt-3" onClick={() => setDesk({ open: true, view: 'talk', draft: PASTE })}>Have a whole report? Let the AI pull the indicators out</Ask>;
  const open = new Set(c.findings.filter((f) => f.state === 'hit' && !f.verdict).map((f) => f.hunt)).size, hits = c.findings.some((f) => f.state === 'hit');
  if (at === 'hunt') return hits ? <Ask className="mt-4" onClick={() => void task(open > 1 ? 'focus' : 'missed')}>{open > 1 ? `Ask the AI where to look first, out of ${plural(open, 'result')}` : 'Ask the AI what you may have missed'}</Ask> : <Ask className="mt-4" onClick={() => void task('first')}>Ask the AI which hunts to start with</Ask>;
  if (at === 'result') return hunt && c.findings.some((f) => f.hunt === hunt && f.state === 'hit') ? <Ask className="mt-5" onClick={() => void askAbout(hunt)}>Ask the AI what speaks for and against this one</Ask> : null;
  if (at === 'identities') return hits ? <Ask className="mb-4" onClick={() => void task('identities')}>Ask the AI which of these the attacker holds</Ask> : null;
  if (at === 'board') return c.entities.length ? <Ask className="mt-3" onClick={() => void task('missed')}>Ask the AI who is missing here</Ask> : null;
  return hits ? <Ask className="mt-4" onClick={() => void task('cuts')}>Ask the AI what to cut, and what to leave alone</Ask> : null;
}
