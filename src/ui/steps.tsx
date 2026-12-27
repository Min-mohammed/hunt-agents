import { ArrowRight } from 'lucide-react';
import { pathOf, scenariosOf, site, type Env } from '../data';
import { MENU, STEPS, type Entry, type StepId } from '../menu';
import { toHref } from '../router';
import { useChosen } from './envs';

/** What a step has to offer, without every single attack, hunt and switch: those are behind the page that lists them. */
function linksOf(e: Env, step: StepId): Entry[] {
  const n: Record<string, string> = { [pathOf('scenarios')]: `All ${scenariosOf(e).length} attacks, step by step`, [pathOf('hunts')]: `All ${site.hunts.filter((h) => h.env.includes(e)).length} searches (hunts)` };
  return MENU[e][step].flatMap((p) => p.items).filter((x) => !x.code).map((x) => ({ ...x, t: n[x.u] ?? x.t }));
}
/** The whole site on one screen: the five steps of the menu, with what is in each. The ids are where the line above a title leads. */
export function Steps() {
  const e = useChosen();
  return (
    <div className="@container not-prose my-7">
      <ol className="divide-y overflow-hidden rounded-2xl border bg-fd-card">
        {STEPS.filter((x) => x.n).map((x) => (
          <li key={x.id} id={x.id} className="grid gap-x-10 gap-y-2.5 px-4 py-5 target:bg-signal/10 sm:px-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] @4xl:py-6">
            <div className="flex gap-3.5">
              <span aria-hidden className="num mt-px grid size-7 shrink-0 place-items-center rounded-full bg-signal text-sm font-semibold text-on-signal">{x.n}</span>
              <div className="min-w-0">
                <h3 className="text-lg leading-7 font-semibold"><span className="sr-only">Step {x.n}: </span>{x.t}</h3>
                <p className="mt-0.5 max-w-[46ch] text-[0.9375rem] leading-relaxed text-pretty text-fd-muted-foreground">{x.d}</p>
              </div>
            </div>
            <ul className="grid content-start gap-x-6 ps-10.5 @2xl:grid-cols-2 @4xl:ps-0 @min-[100rem]:grid-cols-3 @min-[140rem]:grid-cols-4">
              {linksOf(e, x.id).map((l) => (
                <li key={l.u}><a href={toHref(l.u)} className="group -mx-2.5 flex min-h-10 items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-[0.9375rem] leading-snug font-medium transition-colors hover:bg-fd-accent">{l.t}<ArrowRight aria-hidden className="size-4 shrink-0 text-fd-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-signal-ink" /></a></li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
