import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, FolderClosed, Lock } from 'lucide-react';
import { clearDetails } from '../../state';
import { router, toHref } from '../../router';
import { dropCase, keptCases, openCase, useCase, type Kept } from '../case';
import { startDemo, useSession } from '../session';
import { Button, plural } from './bits';

/** Shown on every working page until there is a tenant to work on. */
export function Connected({ why = 'This page works on a tenant. Connect yours, or practice on one that is made up.' }: { why?: string }) {
  const c = useCase();
  return (
    <div className="grid min-h-[55dvh] place-items-center text-center">
      <div>
        <h1 className="text-2xl font-semibold">Connect a tenant first</h1>
        <p className="mx-auto mt-2 max-w-[44ch] leading-relaxed text-fd-muted-foreground">{why}</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <a href={toHref('/console/connect')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-signal px-5 font-semibold text-on-signal">Connect your tenant<ArrowRight aria-hidden className="size-4.5" /></a>
          {!c && <Button big onClick={() => void startDemo()}>Practice on a made-up one</Button>}
        </div>
      </div>
    </div>
  );
}
/** A saved case is open, and nobody is signed in to its tenant. */
export const useReadOnly = () => { const c = useCase(), { api } = useSession(); return !!c && !api; };
export function SignedOut() {
  const ro = useReadOnly(), { state } = useSession();
  if (!ro || state !== 'off') return null;
  return <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-fd-card px-4 py-3 sm:px-8"><Lock aria-hidden className="size-4.5 shrink-0 text-amber" /><p className="min-w-0 flex-1 basis-64 leading-relaxed"><strong className="font-semibold">Not signed in.</strong> You can read and export this case, not change anything.</p><a href={toHref('/console/connect')} className="inline-flex min-h-11 items-center rounded-xl bg-signal px-4 text-sm font-semibold text-on-signal sm:min-h-10">Sign in</a></div>;
}
/** The cases of other tenants in this browser. They stay closed at first, because somebody may be showing this screen to a customer. */
export function OtherCases({ className = '' }: { className?: string }) {
  const c = useCase(), { api } = useSession(), [l, setL] = useState<Kept[]>([]), [ask, setAsk] = useState('');
  const read = () => void keptCases().then(setL);
  useEffect(read, [c?.tenant, c?.id]);
  if (!l.length || api?.kind === 'demo') return null;
  const open = async (k: Kept) => { clearDetails(); if (await openCase(k.tenant)) void router.push('/console/report'); else read(); };
  return (
    <details className={`group rounded-2xl border bg-fd-card ${className}`}>
      <summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 px-4 font-medium sm:px-5 [&::-webkit-details-marker]:hidden"><FolderClosed aria-hidden className="size-4.5 text-fd-muted-foreground" /><span className="flex-1">{plural(l.length, c ? 'case of another tenant' : 'saved case', c ? 'cases of other tenants' : 'saved cases')} in this browser</span><ChevronDown aria-hidden className="size-4 text-fd-muted-foreground transition-transform group-open:rotate-180" /></summary>
      <div className="border-t px-4 py-3 sm:px-5">
        <p className="text-sm leading-relaxed text-fd-muted-foreground">Each tenant has its own case, and it opens by itself when you sign in there.{api ? ' To read one without signing in, disconnect first.' : ''}</p>
        <ul className="mt-2 divide-y">
          {l.map((k) => (
            <li key={k.tenant} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <span className="min-w-0 flex-1 basis-44"><span className="block font-medium [overflow-wrap:anywhere]">{k.name}</span><span className="block text-sm text-fd-muted-foreground [overflow-wrap:anywhere]">{k.tenantName}, opened {k.opened.slice(0, 10)}</span></span>
              {ask === k.tenant
                ? <><span className="text-sm">Delete it for good?</span><Button look="danger" onClick={() => void dropCase(k).then(() => (setAsk(''), read()))}>Delete</Button><Button look="quiet" onClick={() => setAsk('')}>Keep it</Button></>
                : <>{!api && <Button onClick={() => void open(k)}>Open</Button>}<Button look="quiet" aria-label={`Delete the case ${k.name} of ${k.tenantName}`} onClick={() => setAsk(k.tenant)}>Delete</Button></>}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
