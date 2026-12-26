import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { ArrowRight, Siren } from 'lucide-react';
import { Door, DoorNote, HeaderDoor } from '#console';
import { ENVS, pageById, pathOf, placeOf, site, type Env } from './data';
import { CONSOLE } from './paths';
import { toHref } from './router';
import { setEnvChoice, useEnvChoice } from './state';
import { Board } from './ui/board';
import { SpeedChart } from './ui/charts';
import { Brand, Tools } from './ui/chrome';
import { EnvSwitch } from './ui/envs';
import { ScenarioTable, scenariosOf, StartBox } from './ui/tools';

export function Home() {
  const chosen = useEnvChoice() as Env, e: Env = chosen in ENVS ? chosen : 'azure', first = placeOf(e, 'first15') ?? pageById.first15, attacks = scenariosOf(e);
  const links = [
    { text: 'First 15 minutes', url: first.path }, { text: 'Attacks', url: (placeOf(e, 'products') ?? pageById.products).path }, { text: 'Hunts', url: pathOf('hunts') }, { text: 'Kill switches', url: pathOf('kill') },
  ];
  return (
    <HomeLayout nav={{ title: <Brand /> }} links={[...links.map((l) => ({ ...l, active: 'none' as const })), { type: 'custom', secondary: true, children: <span className="flex items-center gap-0.5"><Tools compact />{CONSOLE && <span className="ms-1.5"><HeaderDoor /></span>}</span> }]}>
      <div id="nd-page" className="mx-auto w-full max-w-(--fd-layout-width) px-4 pb-20 sm:px-6">
        <EnvSwitch on={e} onChange={setEnvChoice} className="mt-5 sm:w-fit" />
        <div className="grid items-center gap-x-14 gap-y-4 pt-10 sm:pt-14 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] xl:pt-16">
          <div className="max-w-2xl">
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-[-0.025em] text-balance sm:text-[3.4rem]">Hunt the agent. Then cut what it holds.</h1>
            <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-pretty text-fd-muted-foreground">A containment playbook for ARTEX-type intrusions in Azure, Entra ID, AWS, Google Cloud and Active Directory. Disabling an account doesn’t end a token that was already issued. Pull a switch to see what it takes away, and what it leaves.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Door />
              <a href={toHref(first.path)} className={`inline-flex h-12 items-center gap-2 rounded-xl px-5 font-semibold ${CONSOLE ? 'border bg-fd-card hover:bg-fd-accent' : 'bg-signal text-on-signal transition-transform active:scale-98'}`}>Start containing<ArrowRight aria-hidden className="size-4" /></a>
              <a href={toHref(pathOf('kill'))} className="inline-flex h-12 items-center gap-2 rounded-xl border bg-fd-card px-5 font-semibold hover:bg-fd-accent"><Siren aria-hidden className="size-4.5 text-signal-ink" />Choose a kill switch</a>
            </div>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2"><DoorNote /><a href={toHref(attacks[0]?.path ?? pathOf('s1'))} className="font-medium underline decoration-fd-border underline-offset-4 hover:decoration-current">See an attack step by step</a></div>
          </div>
          <Board key={e} a={ENVS[e].area} />
        </div>

        <section className="mt-16 sm:mt-24">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Where are you right now?</h2>
          <StartBox a={e} />
        </section>
        <section className="mt-16 grid gap-x-14 sm:mt-24 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">They work in seconds. Identity controls take minutes to a day.</h2>
            <p className="mt-4 max-w-[60ch] leading-relaxed text-fd-muted-foreground">That gap is why every scenario starts at the resource, not at the token. Take away what the token opens, close the network around it, then wait out the copies.</p>
          </div>
          <SpeedChart />
        </section>
        {attacks.length > 0 && (
          <section className="mt-16 sm:mt-24">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{ENVS[e].t}: {attacks.length} attack{attacks.length === 1 ? '' : 's'}, each from first call to proof</h2>
            <p className="mt-4 max-w-[68ch] leading-relaxed text-fd-muted-foreground">Every page shows how the attack runs, how to hunt it in Microsoft Sentinel and Defender XDR, what to cut and in which order, how to prove the cut held, and how to prevent the next one.</p>
            <ScenarioTable key={e} a={e} />
          </section>
        )}
      </div>
      <footer className="border-t bg-fd-card">
        <div className="mx-auto w-full max-w-(--fd-layout-width) px-4 py-8 text-sm leading-relaxed text-fd-muted-foreground sm:px-6">
          <p className="max-w-[90ch] text-fd-foreground"><strong className="font-semibold">Use at your own risk.</strong> You and your organization are solely responsible for anything you run from this site, including every query, script and command. The author accepts no responsibility or liability. <a className="font-medium underline underline-offset-4" href={toHref(pathOf('disclaimer'))}>Read the disclaimer</a></p>
          <p className="mt-3 max-w-[90ch]">An independent incident response playbook. Not a Microsoft publication. Log records in the diagrams are illustrations with made-up values. {CONSOLE ? 'What you type into the playbook stays in this browser. The console talks to Microsoft as you, once you have signed in.' : 'Nothing you type leaves this browser.'}</p>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1"><a className="underline underline-offset-4" href={toHref(pathOf('limits'))}>What was tested, and what wasn’t</a><a className="underline underline-offset-4" href={toHref(pathOf('references'))}>Sources</a><a className="underline underline-offset-4" href={site.library} target="_blank" rel="noreferrer noopener">Hunting query library</a><a className="underline underline-offset-4" href={toHref(pathOf('source'))}>Read the code</a><span>Updated {site.built}</span></p>
        </div>
      </footer>
    </HomeLayout>
  );
}
