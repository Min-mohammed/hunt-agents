import { BookOpen, ChevronDown, X } from 'lucide-react';
import { pathOf } from '../../data';
import { toHref } from '../../router';
import { byHand, type Hand } from '../byhand';
import { edit, log, useCase } from '../case';
import { fillIn } from '../fillin';
import type { Case, Task } from '../types';
import { useReadOnly } from './gate';

export interface Job extends Task { hand?: Hand }
/** The work that the console can't do, plus whatever the team added. */
export function jobs(c: Case): Job[] {
  const hand = byHand(c), saved = new Map(c.tasks.map((t) => [t.id, t]));
  return [...hand.map((h): Job => ({ ...(saved.get(h.id) ?? { id: h.id, who: '', done: false }), t: h.t, hand: h })), ...c.tasks.filter((t) => !hand.some((h) => h.id === t.id))];
}
export const saveJob = (j: Job, p: Partial<Task>) => edit((c) => { const { hand: _, ...t } = { ...j, ...p }; return { tasks: [...c.tasks.filter((x) => x.id !== t.id), t] }; });
/** Opens a step in the playbook with this case's names already in its scripts. */
export function StepLink({ page, target, children, className }: { page: [string, string?]; target?: string; children: React.ReactNode; className?: string }) {
  return <a href={toHref(pathOf(page[0], page[1]))} onClick={() => fillIn(target)} className={className}>{children}</a>;
}
/** Many tasks of one kind start as one line, so a long list stays readable. */
const MANY: Record<string, (n: number) => string> = { secrets: (n) => `Replace every secret in ${n} vaults`, isolate: (n) => `Isolate ${n} machines in Defender for Endpoint`, disk: (n) => `Copy the disks of ${n} machines`, foot: (n) => `Look for what they left on ${n} machines`, methods: (n) => `Remove sign-in methods they added to ${n} people`, devices: (n) => `Disable devices they registered as ${n} people`, leak: (n) => `Find where the secrets of ${n} apps leaked`, data: (n) => `Check what left ${n} storage accounts`, settings: (n) => `Replace the secrets in the settings of ${n} apps` };
export function Jobs({ list, names }: { list: Job[]; names?: boolean }) {
  const kind = (j: Job) => (j.hand ? j.id.split(':')[0] : j.id), by = new Map<string, Job[]>();
  for (const j of list) by.set(kind(j), [...(by.get(kind(j)) ?? []), j]);
  const few = [...by].filter(([, l]) => l.length < 4).flatMap(([, l]) => l), many = [...by].filter(([, l]) => l.length >= 4);
  return (
    <div className="space-y-3">
      {few.length > 0 && <Rows list={few} names={names} />}
      {many.map(([k, l]) => (
        <details key={k} className="group overflow-hidden rounded-2xl border bg-fd-card">
          <summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-fd-accent sm:px-5 [&::-webkit-details-marker]:hidden"><span className="min-w-0 flex-1 leading-snug font-medium">{MANY[k](l.length)}</span><span className="num text-sm whitespace-nowrap text-fd-muted-foreground">{l.filter((j) => j.done).length} done</span><ChevronDown aria-hidden className="size-4 shrink-0 text-fd-muted-foreground transition-transform group-open:rotate-180" /></summary>
          <Rows list={l} names={names} inside />
        </details>
      ))}
    </div>
  );
}
function Rows({ list, names, inside }: { list: Job[]; names?: boolean; inside?: boolean }) {
  const c = useCase()!, ro = useReadOnly();
  return (
    <ul className={`divide-y overflow-hidden ${inside ? 'border-t' : 'rounded-2xl border bg-fd-card'}`}>
      {list.map((j) => (
        <li key={j.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3.5 sm:px-5">
          <input type="checkbox" disabled={ro} checked={j.done} aria-label={`Done: ${j.t}`} onChange={(e) => (saveJob(j, { done: e.target.checked }), log('note', `${e.target.checked ? 'Done by hand' : 'Not done after all'}: ${j.t}`))} className="mt-0.5 size-5 shrink-0 accent-(--signal-ink)" />
          <div className="min-w-0 flex-1 basis-56">
            <p className={`leading-snug font-medium ${j.done ? 'text-fd-muted-foreground line-through' : ''}`}>{j.t}</p>
            {j.hand && !j.done && <p className="mt-0.5 text-sm leading-relaxed text-fd-muted-foreground">{j.hand.why} <StepLink page={j.hand.page} target={j.hand.target} className="inline-flex items-center gap-1 font-medium text-fd-foreground underline underline-offset-4"><BookOpen aria-hidden className="size-3.5" />Show me how</StepLink></p>}
          </div>
          {names && ro && j.who && <span className="text-sm text-fd-muted-foreground">{j.who}</span>}
          {names && !ro && <input value={j.who} onChange={(e) => saveJob(j, { who: e.target.value.slice(0, 60) })} aria-label={`Who does this: ${j.t}`} placeholder="Who?" className="h-11 w-full rounded-xl border bg-fd-background px-3 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:h-9 sm:w-36 sm:text-sm" />}
          {names && !ro && !j.hand && <button type="button" aria-label={`Remove ${j.t}`} onClick={() => edit(() => ({ tasks: c.tasks.filter((x) => x.id !== j.id) }))} className="grid size-11 cursor-pointer place-items-center rounded-xl text-fd-muted-foreground hover:bg-fd-accent sm:size-9"><X aria-hidden className="size-4" /></button>}
        </li>
      ))}
    </ul>
  );
}
