import { useState } from 'react';
import { ArrowRight, CircleAlert, CircleCheck, Crosshair, Trash2, Waypoints, type LucideIcon } from 'lucide-react';
import { Hint } from '#ai';
import { toHref } from '../../router';
import { log, removeEntity, useCase } from '../case';
import { inScope } from '../engine';
import { kindName, sure, unsure } from '../report';
import { decide, useSession } from '../session';
import type { Entity } from '../types';
import { Card, CopyButton, KIND_ICON, Title, Verdicts, ago, plural } from './bits';
import { Connected, useReadOnly } from './gate';
import { ReachCard, seeReach } from './reach';
import { Paste } from './start';

function Name({ e }: { e: Entity }) {
  const c = useCase()!, ro = useReadOnly(), I = KIND_ICON[e.kind], cuts = c.cuts.filter((k) => k.target === e.id && k.ran && k.state !== 'undone'), held = cuts.filter(sure).length, open = cuts.filter(unsure).length;
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <I aria-hidden className="mt-0.5 size-5 shrink-0 text-fd-muted-foreground" />
        <div className="min-w-0 flex-1 basis-52">
          <p className="leading-snug font-semibold [overflow-wrap:anywhere]">{e.name}</p>
          <p className="mt-0.5 text-sm text-fd-muted-foreground">{kindName(e.kind)}, {e.verdict === 'suspected' ? e.why.at(-1)!.replace(/^[A-Z](?=[a-z ])/, (x) => x.toLowerCase()) : `added ${ago(e.added)}`}{e.caution ? ', will be cut to be safe' : ''}{cuts.length > 0 && <span className={held === cuts.length ? 'text-ok' : 'text-amber'}>, {held} of {plural(cuts.length, 'cut')} held{open > 0 && `, ${open} with something open or unclear`}</span>}</p>
        </div>
        {!ro && <Verdicts e={e} onChange={(v) => void decide(e.id, v)} />}
      </div>
      <details className="mt-2 sm:ms-9">
        <summary className="cursor-pointer py-1.5 text-sm font-medium text-fd-muted-foreground underline-offset-4 hover:underline">Why it’s here{e.facts.length ? ', and what we know' : ''}</summary>
        <ul className="mt-1.5 list-disc space-y-1 ps-5 text-sm leading-relaxed">{e.why.map((w) => <li key={w}>{w}</li>)}</ul>
        <dl className="mt-3 grid gap-x-5 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
          {e.facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-fd-muted-foreground">{k}</dt><dd className="[overflow-wrap:anywhere] max-sm:mb-1.5">{v}</dd></div>)}
          <dt className="text-fd-muted-foreground">{e.kind === 'ip' ? 'Address' : e.ref.startsWith('/') ? 'Resource ID' : 'Object ID'}</dt><dd className="font-mono text-[0.8125rem] [overflow-wrap:anywhere]">{e.ref}</dd>
        </dl>
        <div className="mt-2 -ms-4 flex flex-wrap">{!ro && e.kind !== 'ip' && <button type="button" onClick={() => seeReach(e)} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-medium text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground sm:min-h-10"><Waypoints aria-hidden className="size-4" />See it on the map</button>}<CopyButton look="quiet" label="Copy the ID" text={() => e.ref} />{!ro && <button type="button" onClick={() => (removeEntity(e.id), log('board', `Took ${e.name} off the board`))} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-medium text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground sm:min-h-10"><Trash2 aria-hidden className="size-4" />Take it off</button>}</div>
      </details>
    </li>
  );
}
function Group({ title, sub, icon: I, tone, items }: { title: string; sub?: string; icon: LucideIcon; tone: string; items: Entity[] }) {
  if (!items.length) return null;
  return (
    <section className="mt-9">
      <h2 className="flex items-center gap-2.5 text-lg font-semibold"><I aria-hidden className={`size-5 ${tone}`} />{title}<span className="num font-mono text-sm font-normal text-fd-muted-foreground">{items.length}</span></h2>
      {sub && <p className="mt-1 text-fd-muted-foreground">{sub}</p>}
      <Card className="mt-3"><ul className="divide-y">{items.map((e) => <Name key={e.id} e={e} />)}</ul></Card>
    </section>
  );
}
export function Board() {
  const c = useCase(), ro = !useSession().api, [add, setAdd] = useState(false);
  if (!c) return <Connected />;
  const of = (v: Entity['verdict']) => c.entities.filter((e) => e.verdict === v), sure = of('confirmed'), cut = c.entities.filter((e) => inScope(e) && e.kind !== 'ip');
  return (
    <>
      <Title sub="Everyone and everything you suspect, in one place. Only what you confirm gets cut.">Board</Title>
      {ro ? c.entities.length === 0 && <p className="text-fd-muted-foreground">Nothing was put on this board.</p> : c.entities.length === 0 || add ? <Paste /> : <button type="button" onClick={() => setAdd(true)} className="min-h-12 w-full cursor-pointer rounded-2xl border border-dashed px-5 text-start font-medium text-fd-muted-foreground transition-colors hover:border-solid hover:bg-fd-card hover:text-fd-foreground">Add an address, a person, an app or a resource</button>}
      <Hint at="board" />
      <Group title="Not decided yet" sub={ro ? undefined : 'Look at why each one is here, then say what it is.'} icon={CircleAlert} tone="text-amber" items={of('suspected')} />
      <Group title="Compromised" sub={sure.some((e) => e.kind === 'ip') ? 'Addresses feed the hunts. They aren’t cut themselves, because an agent changes them in seconds.' : undefined} icon={Crosshair} tone="text-attack" items={sure} />
      {cut.length > 0 && <a href={toHref('/console/contain')} className="mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-signal px-5 font-semibold text-on-signal max-sm:w-full">{ro ? 'See what was cut' : `See what ${cut.length === 1 ? 'it' : 'they'} can reach`}<ArrowRight aria-hidden className="size-4.5" /></a>}
      <ReachCard className="mt-6" />
      <Group title="Fine" icon={CircleCheck} tone="text-ok" items={of('cleared')} />
    </>
  );
}
