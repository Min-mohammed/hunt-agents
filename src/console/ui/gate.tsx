import { ArrowRight } from 'lucide-react';
import { toHref } from '../../router';
import { startDemo } from '../session';
import { Button } from './bits';

/** Shown on every working page until there is a tenant to work on. */
export function Connected() {
  return (
    <div className="grid min-h-[55dvh] place-items-center text-center">
      <div>
        <h1 className="text-2xl font-semibold">Connect a tenant first</h1>
        <p className="mx-auto mt-2 max-w-[44ch] leading-relaxed text-fd-muted-foreground">This page works on a tenant. Connect yours, or practice on one that is made up.</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <a href={toHref('/console/connect')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-signal px-5 font-semibold text-on-signal">Connect your tenant<ArrowRight aria-hidden className="size-4.5" /></a>
          <Button big onClick={() => void startDemo()}>Practice on a made-up one</Button>
        </div>
      </div>
    </div>
  );
}
