import { useSpaciousLayout } from 'fumadocs-ui/layouts/spacious';
import { ArrowRight, ArrowUpRight, BookOpen, Compass, Eraser, Search, ShieldCheck, Siren, UserRound, Wand2 } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Door, DoorNote, HeaderDoor } from '#console';
import { ENVS, pageById, pathOf, placeOf, site, urgentOf } from './data';
import { Frame, MenuButton } from './docs';
import { STEPS } from './menu';
import { CONSOLE } from './paths';
import { toHref } from './router';
import { setEnvChoice } from './state';
import { Board } from './ui/board';
import { Tools } from './ui/chrome';
import { EnvSwitch, useChosen } from './ui/envs';
import { Steps } from './ui/steps';

/** The home page uses the whole width of the window, with a wider edge on a wide screen */
const WIDTH = 'w-full px-4 sm:px-6 2xl:px-10 min-[137.5rem]:px-16';
/** The five steps of the menu, right at the top. On a phone they are behind the button that says Menu. */
function Header({ className }: ComponentProps<'header'>) {
  const { slots } = useSpaciousLayout(), urgent = urgentOf(useChosen());
  const link = 'inline-flex h-9 items-center rounded-lg px-1.5 text-sm font-medium whitespace-nowrap transition-colors hover:bg-fd-accent hover:text-fd-foreground lg:px-2.5';
  return (
    <header className={`no-print sticky top-0 z-30 border-b bg-fd-background/92 backdrop-blur-md [grid-area:header] ${className ?? ''}`}>
      <div className={`flex h-14 items-center gap-1 ${WIDTH}`}>
        <slots.navTitle className="me-auto inline-flex min-w-0 items-center gap-2 font-semibold md:me-3" />
        <nav aria-label="The five steps" className="me-auto hidden items-center text-fd-muted-foreground md:flex">
          <a href={toHref(pathOf('start'))} className={link}>Start here</a>
          {STEPS.filter((x) => x.n).map((x) => <a key={x.id} href={toHref(`/#${x.id}`)} title={x.t} className={link}>{x.s}</a>)}
          <a href={toHref(urgent.path)} className={`${link} gap-1.5 text-attack hover:text-attack max-lg:hidden`}><Siren aria-hidden className="size-4" />Under attack?</a>
        </nav>
        {slots.searchTrigger && <><slots.searchTrigger.sm hideIfDisabled className="size-10 p-2 text-fd-muted-foreground xl:hidden" /><slots.searchTrigger.full hideIfDisabled className="me-1 h-9 w-52 rounded-lg ps-2.5 max-xl:hidden" /></>}
        <span className="flex items-center max-lg:hidden"><Tools compact used /></span>
        <span className="ms-1 empty:hidden"><HeaderDoor /></span>
        {slots.themeSwitch && <slots.themeSwitch className="ms-1.5 max-md:hidden" />}
        <span className="md:hidden"><MenuButton /></span>
      </div>
    </header>
  );
}
/** The four moments in which somebody opens this page. Who is new here has the button above. */
function Needs() {
  const e = useChosen();
  const items = [
    { icon: Siren, look: 'text-attack', t: 'We’re under attack', d: placeOf(e, 'first15') ? 'The first 15 minutes, in order' : 'Choose a kill switch', u: urgentOf(e).path },
    { icon: Search, look: 'text-signal-ink', t: 'Something looks wrong', d: placeOf(e, 'check') ? 'First check: was ARTEX here?' : 'How to recognize ARTEX', u: placeOf(e, 'check')?.path ?? pathOf('recognize') },
    { icon: Eraser, look: 'text-signal-ink', t: 'They were here', d: 'Remove ARTEX, in the right order', u: pathOf('remove') },
    { icon: ShieldCheck, look: 'text-signal-ink', t: 'Nothing has happened yet', d: 'Preparation checklist', u: pathOf('before') },
  ];
  return (
    <section className="mt-9">
      <h2 className="mb-2.5 font-semibold">What do you need right now?</h2>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-fd-card">
        {items.map((i) => (
          <li key={i.t}>
            <a href={toHref(i.u)} className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-fd-accent">
              <i.icon aria-hidden className={`size-5 shrink-0 ${i.look}`} />
              <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4"><span className="block shrink-0 font-semibold sm:w-53">{i.t}</span><span className="block text-[0.9375rem] leading-snug text-fd-muted-foreground max-sm:mt-0.5">{i.d}</span></span>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-fd-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
/** Only in the builds that hold the console */
function TwoWays() {
  const ways = [
    { icon: BookOpen, t: 'Do it yourself, page by page', d: 'Every page says what to do, one step at a time, with the commands to copy. You don’t sign in anywhere, and it works for Azure, AWS, Google Cloud, your own network and the rest.', go: <a href={toHref(pathOf('start'))} className="inline-flex h-12 items-center gap-2 rounded-xl border bg-fd-background px-5 font-semibold hover:bg-fd-accent">Start here<ArrowRight aria-hidden className="size-4" /></a> },
    { icon: Wand2, t: 'Let the console do the work', d: 'For Microsoft’s cloud. You sign in with your own account. It searches your logs, shows what the attacker can reach, and shuts it off when you approve. An administrator sets it up once.', go: <><Door /><DoorNote /></> },
  ];
  return (
    <section className="mt-16 sm:mt-24">
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Two ways to use this site</h2>
      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        {ways.map((w) => (
          <section key={w.t} className="flex flex-col rounded-2xl border bg-fd-card p-5 sm:p-6">
            <h3 className="flex items-center gap-3 text-lg font-semibold"><w.icon aria-hidden className="size-5 shrink-0 text-signal-ink" />{w.t}</h3>
            <p className="mt-2 mb-5 max-w-[60ch] leading-relaxed text-fd-muted-foreground">{w.d}</p>
            <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-3">{w.go}</div>
          </section>
        ))}
      </div>
    </section>
  );
}
function Maker() {
  const { name, link } = site.author, role = site.author.role.replaceAll("'", '’');
  return (
    <section className="mt-16 sm:mt-24">
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Who built this</h2>
      <div className="mt-6 grid gap-x-15.5 gap-y-5 rounded-2xl border bg-fd-card p-5 sm:p-6 lg:grid-cols-2">
        <div className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full border bg-fd-background text-signal-ink"><UserRound aria-hidden className="size-6" /></span>
          <div>
            <h3 className="text-lg font-semibold">{name ?? `A ${role}`}</h3>
            {name && <p className="mt-0.5 leading-relaxed text-fd-muted-foreground">{role}</p>}
            {link && <a href={link} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-4">LinkedIn profile<ArrowUpRight aria-hidden className="size-4" /></a>}
          </div>
        </div>
        <div className="leading-relaxed">
          <p className="max-w-[60ch]">This is a personal project to help the security community. Microsoft isn’t responsible for it.</p>
          <a href={toHref(pathOf('author'))} className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-4">More about this project<ArrowRight aria-hidden className="size-4" /></a>
        </div>
      </div>
    </section>
  );
}
export function Home() {
  const e = useChosen(), { t, say = t, d, area } = ENVS[e];
  return (
    <Frame header={Header} home>
      <div className="bg-fd-background [grid-area:main]">
        <main id="nd-page" className={`pb-20 ${WIDTH}`}>
          <section aria-label="Where your systems are" className="mt-5 flex flex-col gap-x-4 gap-y-2 xl:flex-row xl:items-center">
            <h2 className="shrink-0 text-sm font-medium">Where do your systems run?</h2>
            <EnvSwitch on={e} onChange={setEnvChoice} className="sm:w-fit xl:shrink-0" />
            <p aria-live="polite" className="text-sm text-fd-muted-foreground"><span className="font-medium text-fd-foreground">{t}:</span> {d}.</p>
          </section>
          <div className="grid items-center gap-x-14 gap-y-12 pt-10 sm:pt-14 min-[112.5rem]:gap-x-20 min-[137.5rem]:gap-x-28 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
            <div className="max-xl:max-w-2xl">
              <h1 className="text-4xl leading-[1.08] font-semibold tracking-[-0.025em] text-balance sm:text-[3.25rem] min-[112.5rem]:text-[4.25rem] min-[137.5rem]:text-[5.25rem]">Stop the AI agents that break into your systems.</h1>
              <p className="mt-5 max-w-[56ch] text-lg leading-relaxed min-[112.5rem]:text-xl min-[137.5rem]:text-2xl min-[137.5rem]:leading-relaxed text-pretty text-fd-muted-foreground">ARTEX is an open-source penetration testing framework in which a team of AI agents runs the attack, and attackers use it in live intrusions. Here are the KQL queries to hunt it, the kill switches and scripts to contain it, and the steps to prepare, remove it and verify that it’s gone.</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Door />
                <a href={toHref(pathOf('start'))} className={`inline-flex h-12 items-center gap-2 rounded-xl px-5 font-semibold ${CONSOLE ? 'border bg-fd-card hover:bg-fd-accent' : 'bg-signal text-on-signal transition-transform active:scale-98'}`}><Compass aria-hidden className="size-4.5" />New here? Start with this</a>
              </div>
              <div className="mt-3.5 empty:hidden"><DoorNote /></div>
              <Needs />
            </div>
            <Board key={e} a={area} intro />
          </div>
          <section className="mt-16 sm:mt-24">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">The whole site, in five steps</h2>
            <p className="mt-3 max-w-[68ch] leading-relaxed text-fd-muted-foreground">Pick the step you’re in. The menu on every page has the same five, in the same order. What you see here is for {say}.</p>
            <Steps />
          </section>
          {CONSOLE && <TwoWays />}
          <Maker />
        </main>
        <footer id="about" className="border-t bg-fd-card">
          <div className={`py-8 text-sm leading-relaxed text-fd-muted-foreground ${WIDTH}`}>
            <p className="max-w-[90ch] text-fd-foreground"><strong className="font-semibold">Use at your own risk.</strong> You and your organization are solely responsible for anything you run from this site, including every query, script and command. The author accepts no responsibility or liability. <a className="font-medium underline underline-offset-4" href={toHref(pathOf('disclaimer'))}>Read the disclaimer</a></p>
            <p className="mt-3 max-w-[90ch]">A personal project, and not a Microsoft publication. Log records in the diagrams are illustrations with made-up values. {CONSOLE ? 'What you type into the playbook stays in this browser, and feedback goes out only when you send it. The console talks to Microsoft as you, once you have signed in.' : 'Nothing you type leaves this browser, unless you send it as feedback.'}</p>
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1"><a className="underline underline-offset-4" href={toHref(pathOf('words'))}>Glossary</a><a className="underline underline-offset-4" href={toHref(pathOf('limits'))}>What was tested, and what wasn’t</a><a className="underline underline-offset-4" href={toHref(pathOf('references'))}>Sources</a><a className="underline underline-offset-4" href={site.library} target="_blank" rel="noreferrer noopener">Hunting query library</a>{pageById.source && <a className="underline underline-offset-4" href={toHref(pathOf('source'))}>Read the code</a>}<a className="underline underline-offset-4" href={toHref(pathOf('changes'))}>What changed</a><a className="underline underline-offset-4" href={toHref(pathOf('feedback'))}>Send feedback</a><span>Updated {site.built}</span></p>
          </div>
        </footer>
      </div>
    </Frame>
  );
}
