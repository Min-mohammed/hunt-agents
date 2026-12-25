import { useMemo, useState } from 'react';
import { RotateCcw, Scissors } from 'lucide-react';
import type { RunData } from '../data';
import { Html } from './blocks';
import { toHref } from '../router';

/** An event falls away if a cut blocks it, or if something it needs has no remaining source. */
function survive(d: RunData, on: Set<string>) {
  const blocked = new Set(d.cuts.filter((c) => on.has(c.id)).flatMap((c) => c.blocks));
  const alive = new Set(d.events.filter((e) => !blocked.has(e.id)).map((e) => e.id));
  for (let changed = true; changed; ) {
    changed = false;
    const have = new Set(d.events.filter((e) => alive.has(e.id)).flatMap((e) => e.gives ?? []));
    for (const e of d.events) if (alive.has(e.id) && (e.needs ?? []).some((n) => !have.has(n))) (alive.delete(e.id), (changed = true));
  }
  return { alive, blocked };
}

export function Run({ d }: { d: RunData }) {
  const [planes, setPlanes] = useState(new Set(['azure', 'entra']));
  const [on, setOn] = useState(new Set<string>());
  const { alive, blocked } = useMemo(() => survive(d, on), [d, on]);
  const flip = (s: Set<string>, k: string, set: (v: Set<string>) => void) => {
    const n = new Set(s);
    n.has(k) ? n.delete(k) : n.add(k);
    set(n);
  };
  const goal = d.events.find((e) => e.goal)!, reached = alive.has(goal.id), gone = d.events.length - alive.size;
  const shown = d.events.filter((e) => planes.has(e.plane));
  return (
    <div className="not-prose my-7 overflow-hidden rounded-2xl border bg-fd-card">
      <div className="border-b p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-semibold">Try the cuts</p>
          {on.size > 0 && <button type="button" onClick={() => setOn(new Set())} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground"><RotateCcw aria-hidden className="size-3.5" />Clear</button>}
        </div>
        <ul className="grid gap-1 sm:grid-cols-2">
          {d.cuts.map((c) => (
            <li key={c.id}>
              <label className={`flex h-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors ${on.has(c.id) ? 'border-signal-ink bg-signal/10' : 'bg-fd-background hover:bg-fd-accent'}`}>
                <input type="checkbox" checked={on.has(c.id)} onChange={() => flip(on, c.id, setOn)} className="mt-0.5 size-4 shrink-0 accent-(--signal-ink)" />
                <span>
                  <span className="font-medium">{c.t}</span>
                  <span className="mt-0.5 block text-[0.8125rem] leading-snug text-fd-muted-foreground">{c.kind === 'Before' ? 'In place beforehand' : 'Done during the attack'}{on.has(c.id) && <>. {c.d}</>}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p aria-live="polite" className="mt-4 text-[0.9375rem] leading-relaxed">
          {on.size === 0 ? <>Nothing is cut. All {d.events.length} steps happen, and the agents reach Global Administrator.</> : <><strong className="num font-semibold">{gone} of {d.events.length}</strong> steps fall away. {reached ? <span className="font-medium text-attack">The agents still reach Global Administrator.</span> : <span className="font-medium text-ok">The path to Global Administrator is broken.</span>}</>}
        </p>
      </div>
      <div className="flex gap-1.5 overflow-x-auto border-b px-4 py-3 sm:px-5" role="group" aria-label="Show steps on">
        {Object.entries(d.planes).map(([k, t]) => (
          <button key={k} type="button" aria-pressed={planes.has(k)} onClick={() => flip(planes, k, setPlanes)} className={`h-9 shrink-0 cursor-pointer rounded-full border px-3.5 text-sm font-medium transition-colors ${planes.has(k) ? 'border-transparent bg-fd-foreground text-fd-background' : 'text-fd-muted-foreground hover:text-fd-foreground'}`}>{t}</button>
        ))}
      </div>
      <ol className="px-4 py-2 sm:px-5">
        {shown.map((e) => {
          const ok = alive.has(e.id);
          return (
            <li key={e.id} className="relative grid grid-cols-[1.25rem_1fr] gap-x-3 pb-5 last:pb-3 sm:grid-cols-[1.25rem_8.5rem_1fr]">
              <span aria-hidden className="absolute start-[9px] top-6 -bottom-2 w-px bg-fd-border" />
              <span aria-hidden className={`z-1 mt-[7px] grid size-5 place-items-center rounded-full ${ok ? (e.goal ? 'bg-attack' : 'bg-fd-card') : 'bg-signal'}`}>
                {ok ? <span className={`size-2.5 rounded-full ${e.goal ? 'bg-fd-card' : 'bg-attack'}`} /> : <Scissors className="size-3 text-on-signal" />}
              </span>
              <span className={`num pt-1.5 font-mono text-[0.8125rem] leading-5 max-sm:col-start-2 ${ok ? 'text-fd-muted-foreground' : 'text-fd-muted-foreground opacity-60'}`}>{e.t}</span>
              <div className={`max-sm:col-start-2 sm:pt-1 ${ok ? '' : 'opacity-60'}`}>
                <p className={`leading-snug font-semibold ${ok ? '' : 'line-through decoration-signal-ink decoration-2'}`}>{e.h}<span className="ms-2 text-xs font-medium text-fd-muted-foreground no-underline">{d.planes[e.plane]}</span></p>
                <Html h={e.d} as="p" className="md mt-1 text-sm leading-relaxed text-fd-muted-foreground" />
                {e.note && ok && <p className="mt-1.5 text-sm leading-relaxed text-ok">{e.note}</p>}
                {!ok && <p className="mt-1 text-sm font-medium text-signal-ink">{blocked.has(e.id) ? 'Stopped by your cut' : 'Never reached: it needed an earlier step'}</p>}
                {ok && e.link && <a href={toHref(e.link)} className="mt-1 inline-flex min-h-8 items-center text-sm font-medium text-signal-ink underline underline-offset-4">Hunt and contain this</a>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
