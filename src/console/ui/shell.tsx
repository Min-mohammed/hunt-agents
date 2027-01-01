import { useEffect, useState, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { useTheme } from 'next-themes';
import { Dock, OpenAi } from '#ai';
import { ArrowLeft, Crosshair, FileText, Fingerprint, History, Lock, LockOpen, LogOut, Menu, Moon, Radio, Scissors, ShieldCheck, Sun, Target, Users, Waypoints, X, type LucideIcon } from 'lucide-react';
import { pathOf } from '../../data';
import { lastRead, toHref, useLoc } from '../../router';
import { Brand } from '../../ui/chrome';
import { useCase } from '../case';
import { loadSetup, signIn } from '../auth';
import { armedFor, disarm, isArmed } from '../safety';
import { disconnect, useSession } from '../session';
import { Button, Elapsed, useNow } from './bits';
import { SignedOut, useReadOnly } from './gate';
import { UnlockDialog } from './unlock';

const TABS: { p: string; t: string; icon: LucideIcon }[] = [
  { p: '/console', t: 'Start', icon: Radio }, { p: '/console/hunt', t: 'Hunt', icon: Crosshair }, { p: '/console/board', t: 'Board', icon: Users }, { p: '/console/contain', t: 'Contain', icon: Scissors }, { p: '/console/report', t: 'Report', icon: FileText },
];
/** Lines of their own in the side bar. On a phone they open from Contain and from the start page. */
const MI = { p: '/console/identities', t: 'Managed identities', icon: Fingerprint }, REACH = { p: '/console/reach', t: 'Who can reach what', icon: Waypoints };
const LINE = { p: '/console/timeline', t: 'Attacker timeline', icon: History }, GOT = { p: '/console/reached', t: 'What they reached', icon: Target };
const PROOF = { p: '/console/proof', t: 'Is it contained?', icon: ShieldCheck };

function useCounts() {
  const c = useCase();
  const hits = c?.findings.filter((f) => f.state === 'hit' && !f.verdict).map((f) => f.hunt) ?? [];
  return { '/console/hunt': new Set(hits).size, '/console/board': c?.entities.filter((e) => e.verdict === 'suspected').length ?? 0, '/console/contain': c?.cuts.filter((k) => k.on && k.state === 'ready' && !k.action.startsWith('switch')).length ?? 0 } as Record<string, number>;
}
function Badge({ n }: { n: number }) {
  return n > 0 ? <span className="num grid min-w-5 place-items-center rounded-full bg-signal px-1.5 text-[0.6875rem] leading-5 font-semibold text-on-signal">{n > 99 ? '99+' : n}</span> : null;
}
/** Shows at a glance whether this page can change anything right now. */
export function LockButton({ wide }: { wide?: boolean }) {
  const { api } = useSession(), [ask, setAsk] = useState(false);
  useNow();
  const on = isArmed(), left = armedFor();
  if (!api) return null;
  return (
    <>
      <button type="button" onClick={() => (on ? disarm() : setAsk(true))} aria-label={on ? 'Changes are unlocked. Press to lock them' : 'Changes are locked. Press to unlock them'}
        className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl text-sm font-medium transition-colors ${wide ? 'w-full px-3' : 'px-2.5'} ${on ? 'bg-signal text-on-signal' : 'border bg-fd-card hover:bg-fd-accent'}`}>
        {on ? <LockOpen aria-hidden className="size-4 shrink-0" /> : <Lock aria-hidden className="size-4 shrink-0" />}
        <span className={wide ? '' : 'max-[430px]:sr-only'}>{on ? 'Unlocked' : 'Locked'}</span>
        {on && <span className="num ms-auto font-mono text-xs">{Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}</span>}
      </button>
      <UnlockDialog open={ask} onClose={() => setAsk(false)} />
    </>
  );
}
function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme(), dark = resolvedTheme !== 'light';
  return <button type="button" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={dark ? 'Use the light theme' : 'Use the dark theme'} className="grid size-11 cursor-pointer place-items-center rounded-xl text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground">{dark ? <Sun aria-hidden className="size-4.5" /> : <Moon aria-hidden className="size-4.5" />}</button>;
}
function CaseBox() {
  const c = useCase(), { api } = useSession();
  if (!c) return null;
  return (
    <div className="rounded-xl border bg-fd-background px-3 py-2.5 text-sm">
      <p className="truncate font-semibold">{c.name}</p>
      <p className="mt-0.5 text-fd-muted-foreground"><Elapsed from={c.opened} /> since you opened it</p>
      <p className="mt-2 truncate border-t pt-2 text-[0.8125rem] text-fd-muted-foreground">{api ? api.me.tenantName : c.tenantName}{!api ? ', not signed in' : api.mode === 'hunt' && ', hunting only'}</p>
    </div>
  );
}
/** The way out of the console, to the page of the playbook that was open before */
function ToPlaybook({ onNav, short, className = '' }: { onNav?: () => void; short?: boolean; className?: string }) {
  return <a href={toHref(lastRead())} onClick={onNav} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-foreground ${className}`}><ArrowLeft aria-hidden className="size-4" />{short ? 'Playbook' : 'Back to the playbook'}</a>;
}
function More({ onNav }: { onNav?: () => void }) {
  const { api } = useSession(), row = 'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-start text-sm font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-foreground';
  return (
    <>
      {api && <button type="button" className={row} onClick={() => (disconnect(), onNav?.())}><LogOut aria-hidden className="size-4.5" />{api.kind === 'demo' ? 'Leave practice' : 'Disconnect'}</button>}
    </>
  );
}
export function Shell({ path, children }: { path: string; children: ReactNode }) {
  const counts = useCounts(), { api, lost } = useSession(), ro = useReadOnly(), [menu, setMenu] = useState(false), { anchor } = useLoc(), wide = [REACH.p, LINE.p, GOT.p].includes(path) || (path === '/console/hunt' && !!anchor);
  useEffect(() => setMenu(false), [path]);
  const link = (t: (typeof TABS)[number]) => {
    const on = path === t.p;
    return <a key={t.p} href={toHref(t.p)} aria-current={on ? 'page' : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition-colors ${on ? 'bg-fd-secondary text-fd-foreground' : 'text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground'}`}><t.icon aria-hidden className={`size-4.5 ${on ? 'text-signal-ink' : ''}`} />{t.t}<span className="ms-auto"><Badge n={counts[t.p] ?? 0} /></span></a>;
  };
  return (
    <div className="w-full flex-1 md:grid md:grid-cols-[15.5rem_minmax(0,1fr)] xl:grid-flow-col">
      <a href="#nd-page" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-signal focus:px-4 focus:py-2 focus:text-on-signal">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-4 overflow-y-auto border-e px-3 py-4 md:flex">
        <div>
          <a href={toHref('/')} className="flex items-center gap-2.5 px-2 font-semibold"><Brand /></a>
          <ToPlaybook className="mt-2 w-full" />
        </div>
        <CaseBox />
        {(api || ro) && <nav aria-label="Console" className="flex flex-col gap-0.5">{[...TABS.slice(0, 2), LINE, GOT, TABS[2], REACH, TABS[3], MI, PROOF, ...TABS.slice(4)].map(link)}</nav>}
        <div className="mt-auto flex flex-col gap-1.5">
          <OpenAi wide />
          <LockButton wide />
          <div className="flex items-start justify-between"><div className="min-w-0 flex-1"><More /></div><ThemeButton /></div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-fd-background/95 ps-4 pe-2 backdrop-blur-sm md:hidden">
          <a href={toHref('/')} className="me-auto flex min-w-0 items-center gap-2 font-semibold"><Brand /></a>
          {!api && <ToPlaybook short className="px-2" />}
          <OpenAi />
          <LockButton />
          <Dialog.Root open={menu} onOpenChange={setMenu}>
            <Dialog.Trigger aria-label="Menu" className="grid size-11 cursor-pointer place-items-center rounded-xl text-fd-muted-foreground hover:bg-fd-accent"><Menu aria-hidden className="size-5" /></Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Backdrop className="fixed inset-0 z-50 bg-fd-overlay transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0" />
              <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border-t bg-fd-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-hidden transition-transform duration-250 data-ending-style:translate-y-full data-starting-style:translate-y-full">
                <div className="mb-3 flex items-center justify-between"><Dialog.Title className="ps-1 font-semibold">Menu</Dialog.Title><Dialog.Close aria-label="Close" className="grid size-11 cursor-pointer place-items-center rounded-xl text-fd-muted-foreground hover:bg-fd-accent"><X aria-hidden className="size-5" /></Dialog.Close></div>
                <CaseBox />
                <div className="mt-3 flex items-start justify-between"><div className="min-w-0 flex-1"><ToPlaybook className="w-full" onNav={() => setMenu(false)} /><More onNav={() => setMenu(false)} /></div><ThemeButton /></div>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        </header>
        {api?.kind === 'demo' && <p className="hazard-strip flex items-center justify-center gap-2 border-b bg-signal px-4 py-1.5 text-center text-[0.8125rem] font-medium text-on-signal">Practice tenant. Nothing here is real, so press everything.</p>}
        {path !== '/console/connect' && <SignedOut />}
        {lost && <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-attack/50 bg-fd-card px-4 py-3 sm:px-8"><p className="min-w-0 flex-1 basis-64 leading-relaxed"><strong className="font-semibold">Sign in again to go on.</strong> Your session ended, or Microsoft wants another step such as MFA. The case is saved.</p><Button look="main" onClick={() => void signIn(loadSetup()!, lost.claims)}>Sign in</Button></div>}
        <main id="nd-page" className={`mx-auto w-full flex-1 px-4 pt-6 pb-32 sm:px-8 md:pt-9 md:pb-16 ${wide ? 'max-w-[92rem]' : 'max-w-[60rem]'}`}>
          {children}
          <p className="mt-16 border-t pt-5 text-sm leading-relaxed text-pretty text-fd-muted-foreground"><strong className="font-semibold text-fd-foreground">Use at your own risk.</strong> You and your organization are solely responsible for everything you do with this console. The author accepts no responsibility or liability. This is a personal project, and Microsoft isn’t responsible for it. <a href={toHref(pathOf('author'))} className="font-medium text-fd-foreground underline underline-offset-4">Who built this site</a> · <a href={toHref(pathOf('disclaimer'))} className="font-medium text-fd-foreground underline underline-offset-4">Read the disclaimer</a> · <a href={toHref(pathOf('source'))} className="font-medium text-fd-foreground underline underline-offset-4">Read the code</a></p>
        </main>
      </div>
      {(api || ro) && <nav aria-label="Console" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-fd-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden">
        {TABS.map((t) => {
          const on = path === t.p || ([MI.p, PROOF.p].includes(path) && t.p === '/console/contain') || (path === REACH.p && t.p === '/console/board') || ([LINE.p, GOT.p].includes(path) && t.p === '/console/hunt');
          return <a key={t.p} href={toHref(t.p)} aria-current={path === t.p ? 'page' : undefined} className={`relative flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-medium ${on ? 'text-fd-foreground' : 'text-fd-muted-foreground'}`}><t.icon aria-hidden className={`size-5 ${on ? 'text-signal-ink' : ''}`} />{t.t}{(counts[t.p] ?? 0) > 0 && <span className="absolute top-1.5 start-1/2 ms-1.5"><Badge n={counts[t.p]} /></span>}</a>;
        })}
      </nav>}
      <Dock />
    </div>
  );
}
