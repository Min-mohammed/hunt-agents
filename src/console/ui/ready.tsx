import type { ReactNode } from 'react';
import { ChevronDown, CircleAlert, CircleCheck, CircleHelp, Loader } from 'lucide-react';
import { toHref } from '../../router';
import { useCase } from '../case';
import { look, useSession } from '../session';
import type { Can } from '../ready';
import { Button, plural } from './bits';
import { Sources } from './hunt';
import { Emergency } from './unlock';

const Mark = ({ ok }: { ok: boolean | null | undefined }) => (ok === undefined ? <Loader aria-hidden className="size-5 shrink-0 animate-spin text-fd-muted-foreground" /> : ok === null ? <CircleHelp aria-label="Can’t tell" className="size-5 shrink-0 text-amber" /> : ok ? <CircleCheck aria-label="Ready" className="size-5 shrink-0 text-ok" /> : <CircleAlert aria-label="Not ready" className="size-5 shrink-0 text-amber" />);
export const Rights = ({ list }: { list: Can[] }) => (
  <ul className="space-y-2 text-sm leading-relaxed">{list.map((x) => <li key={x.t} className="flex items-start gap-2.5"><span className="mt-px [&_svg]:size-4.5"><Mark ok={x.ok} /></span><span><span className="font-medium">{x.t}.</span> <span className="text-fd-muted-foreground">{x.d}</span></span></li>)}</ul>
);
function Row({ ok, t, children }: { ok: boolean | null | undefined; t: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-13 cursor-pointer list-none items-center gap-3.5 px-4 py-2.5 hover:bg-fd-accent sm:px-5 [&::-webkit-details-marker]:hidden"><Mark ok={ok} /><span className="min-w-0 flex-1 leading-snug font-medium">{t}</span><ChevronDown aria-hidden className="size-4 shrink-0 text-fd-muted-foreground transition-transform group-open:rotate-180" /></summary>
      <div className="border-t bg-fd-background/60 px-4 py-4 sm:px-5">{children}</div>
    </details>
  );
}
/** Found out on a quiet day, or in the first minute, instead of halfway through a cut. */
export function Readiness() {
  const c = useCase(), { api, can, src } = useSession();
  if (!c || !api) return null;
  const miss = can?.filter((x) => x.ok === false).length ?? 0, unsure = can?.some((x) => x.ok === null), n = c.emergency.length;
  return (
    <section aria-labelledby="ready">
      <h2 id="ready" className="mb-3 text-lg font-semibold">Ready to act?</h2>
      <div className="divide-y overflow-hidden rounded-2xl border bg-fd-card">
        {api.mode === 'hunt'
          ? <Row ok={null} t="You signed in for hunting only"><p className="leading-relaxed text-fd-muted-foreground">This session can’t change anything. To cut, <a href={toHref('/console/connect')} className="font-medium text-fd-foreground underline underline-offset-4">connect again</a> and choose “Hunt and contain”.</p></Row>
          : <Row ok={can ? (miss ? false : unsure ? null : true) : undefined} t={!can ? 'Checking what your account can do' : miss ? `Your account can’t do ${miss === 1 ? 'one thing' : `${miss} things`} you may need` : unsure ? 'Some of your rights couldn’t be read' : 'Your account can do everything the console needs'}>{can && <Rights list={can} />}<Button look="quiet" className="mt-2 -ms-4" onClick={() => void look()}>Check again</Button></Row>}
        <Row ok={n >= 2 ? true : false} t={n ? `${plural(n, 'emergency account')} protected${n === 1 ? '. Two are better' : ''}` : 'No emergency account named yet'}><Emergency /></Row>
        <Row ok={src ? (src.use && src.defender ? true : src.use || src.defender ? null : false) : undefined} t={!src ? 'Finding your logs' : src.use && src.defender ? 'Sentinel and Defender XDR both answer' : src.use ? 'Only Sentinel answers' : src.defender ? 'Only Defender XDR answers' : 'No logs found'}><Sources bare /></Row>
      </div>
    </section>
  );
}
