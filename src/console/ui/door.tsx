import { ArrowRight, LogIn } from 'lucide-react';
import { router, toHref } from '../../router';
import { useCase } from '../case';
import { startDemo, useSession } from '../session';

/** The way into the console from the playbook's home page: sign in, or go back to the case that is open. */
export function Door() {
  const { api } = useSession(), look = 'inline-flex h-12 items-center gap-2 rounded-xl bg-signal px-5 font-semibold text-on-signal transition-transform active:scale-98';
  return api
    ? <a href={toHref('/console')} className={look}>Back to your {api.kind === 'demo' ? 'practice case' : 'case'}<ArrowRight aria-hidden className="size-4" /></a>
    : <a href={toHref('/console/connect')} className={look}><LogIn aria-hidden className="size-4.5" />Sign in to the console</a>;
}
/** What else there is to say about the console next to that button: a case that was left open, or a way to try it. */
export function DoorNote({ lead }: { lead?: string }) {
  const { api } = useSession(), c = useCase();
  if (api) return null;
  // practicing puts a case of its own in the browser, so it isn't offered while a real one is open
  if (c && !c.demo) return <p className="mt-4 rounded-xl border bg-fd-card px-4 py-3 leading-relaxed">The case <strong className="font-semibold">{c.name}</strong> for {c.tenantName} is still open in this browser. Sign in to carry on, or <a href={toHref('/console/report')} className="font-medium underline underline-offset-4">read it without signing in</a>.</p>;
  return <>{lead && <span className="text-fd-muted-foreground">{lead} </span>}<button type="button" onClick={() => (void startDemo(), void router.push('/console'))} className="cursor-pointer font-medium underline decoration-fd-border underline-offset-4 hover:decoration-current">Practice on a made-up company first</button></>;
}
/** The same way in, in the bar at the top of every page of the playbook. */
export function HeaderDoor() {
  const { api } = useSession();
  return <a href={toHref(api ? '/console' : '/console/connect')} className="inline-flex h-9 items-center rounded-lg bg-signal px-3 text-sm font-semibold whitespace-nowrap text-on-signal">{api ? 'Console' : 'Sign in'}</a>;
}
