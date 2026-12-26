import { Archive, ArrowRight, CircleCheck, Crosshair, Link2 } from 'lucide-react';
import type { Hunt } from '../data';
import { toHref } from '../router';
import { useTabChoice } from '../state';
import { Html, HuntCode } from './blocks';
import { Rate } from './feedback';

const TID = /\b(T\d{4}(?:\.\d{3})?)\b/;
/** "Execution > Cloud Administration Command (T1651)" → the ID and the rest */
export function mitre(m: string) {
  const id = m.match(TID)?.[1];
  return { id, name: m.replace(/\s*\(T[\d., T]+\)/, '').replace(/ > /g, ', ') };
}
export function HuntCard({ hunt, solo }: { hunt: Hunt; solo?: boolean }) {
  const m = mitre(hunt.m);
  return (
    <section aria-label={`Hunt: ${hunt.t}`} className="not-prose my-8 rounded-2xl border bg-fd-card p-3 sm:p-4">
      <div className="mb-3 flex items-start gap-3 px-1">
        <Crosshair aria-hidden className="mt-1 size-4.5 shrink-0 text-signal-ink" />
        <div className="min-w-0 flex-1">
          {solo ? <h2 id={'hunt-' + hunt.id} className="leading-snug font-semibold">The query</h2> : <h3 id={'hunt-' + hunt.id} className="leading-snug font-semibold text-balance"><a className="hover:underline" href={toHref('/hunts/' + hunt.id)}>{hunt.t}</a></h3>}
          <p className="mt-0.5 text-sm text-fd-muted-foreground">
            {m.id && <a className="font-mono text-[0.8125rem] underline-offset-4 hover:underline" href={`https://attack.mitre.org/techniques/${m.id.replace('.', '/')}/`} target="_blank" rel="noreferrer noopener">{m.id}</a>}
            {m.id && ' '}{m.name}
          </p>
        </div>
        {!solo && <a href={toHref('/hunts/' + hunt.id)} aria-label="Open this hunt on its own page" className="grid size-9 shrink-0 place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground"><Link2 className="size-4" /></a>}
      </div>
      <HuntCode hunt={hunt} />
      <HuntRate hunt={hunt} />
      <dl className="grid gap-x-6 gap-y-3 px-1 pt-1 text-[0.9375rem] leading-relaxed sm:grid-cols-[8.5rem_1fr]">
        <Row icon={<Crosshair className="size-4 text-attack" />} t="A real hit" h={hunt.look} />
        <Row icon={<CircleCheck className="size-4 text-ok" />} t="Often harmless" h={hunt.noise} />
        <Row icon={<ArrowRight className="size-4 text-signal-ink" />} t="Next step" h={hunt.next} />
        {hunt.lib.length > 0 && (
          <>
            <dt className="flex items-center gap-2 text-sm font-medium"><Archive aria-hidden className="size-4 text-fd-muted-foreground" />In the library</dt>
            <dd className="flex flex-wrap gap-x-3 gap-y-1 max-sm:-mt-2">
              {hunt.lib.map((l) => <a key={l.id} href={l.u} title={l.t} target="_blank" rel="noreferrer noopener" className="font-mono text-[0.8125rem] leading-6 underline decoration-fd-border underline-offset-4 hover:decoration-current">{l.id}</a>)}
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}
/** Feedback on the version that's open. Some hunts have only one of the two */
function HuntRate({ hunt }: { hunt: Hunt }) {
  const k = useTabChoice().hunt === 'x' ? 'x' : 's';
  return hunt[k].c ? <Rate key={k} id={`hunt-${hunt.id}/${k}`} what="query" className="px-1 pb-4" /> : null;
}
function Row({ icon, t, h }: { icon: React.ReactNode; t: string; h: string }) {
  return (
    <>
      <dt className="flex items-center gap-2 self-start text-sm leading-6 font-medium"><span aria-hidden>{icon}</span>{t}</dt>
      <Html as="dd" h={h} className="md text-fd-foreground/85 max-sm:-mt-2" />
    </>
  );
}
export function HuntMeta({ pages, related }: { pages: { u: string; t: string; d: string }[]; related: { u: string; t: string }[] }) {
  return (
    <div className="not-prose">
      {pages.length > 0 && (
        <section className="mt-10">
          <h2 id="where-it-fits" className="mb-4 text-xl font-semibold">Where it fits</h2>
          <ul className="grid gap-3">
            {pages.map((p) => (
              <li key={p.u}><a href={toHref(p.u)} className="block rounded-xl border bg-fd-card p-4 transition-colors hover:bg-fd-accent"><span className="font-medium">{p.t}</span><span className="mt-1 block text-sm leading-relaxed text-fd-muted-foreground">{p.d}</span></a></li>
            ))}
          </ul>
        </section>
      )}
      {related.length > 0 && (
        <section className="mt-10">
          <h2 id="related" className="mb-3 text-xl font-semibold">Related hunts</h2>
          <ul className="divide-y rounded-xl border bg-fd-card">
            {related.map((r) => <li key={r.u}><a href={toHref(r.u)} className="flex min-h-11 items-center gap-3 px-4 py-2.5 text-[0.9375rem] hover:bg-fd-accent"><Crosshair aria-hidden className="size-4 shrink-0 text-fd-muted-foreground" />{r.t}</a></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
