import { useEffect, type ComponentProps, type FC, type ReactNode } from 'react';
import type * as PageTree from 'fumadocs-core/page-tree';
import { DocsLayout, useSpaciousLayout } from 'fumadocs-ui/layouts/spacious';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/spacious/page';
import { Sidebar, SidebarDrawer, SidebarProvider } from 'fumadocs-ui/layouts/spacious/slots/sidebar';
import { SidebarTrigger } from 'fumadocs-ui/components/sidebar/base';
import { ArrowLeft, ArrowRight, BookA, ChevronRight, Compass, House, Menu, Siren, X } from 'lucide-react';
import { HeaderDoor } from '#console';
import { ENVS, envsOf, pageById, pathOf, placeOf, site, urgentOf, type Env, type PageData } from './data';
import { MENU, ORDER, STEPS, entry, placeAt, split, stepById, type Entry, type Part, type Place, type StepId } from './menu';
import { CONSOLE } from './paths';
import { forgetBack, goBack, toHref, useLoc, usePathname } from './router';
import { setEnvChoice, useEnvChoice, useHydrated } from './state';
import { Brand, Tools } from './ui/chrome';
import { Blocks, Html } from './ui/blocks';
import { PageRate } from './ui/feedback';
import { EnvTabs } from './ui/envs';
import { Mark } from './ui/icons';
import { PageWords } from './ui/words';

// ---------- the menu ----------
/** The name first. The code that other pages call it by stands at the end of the line. */
const item = ({ t, u, code }: Entry): PageTree.Item => ({ type: 'page', url: u, name: code ? <><span className="min-w-0 flex-1">{t}</span>{' '}<span className="num shrink-0 font-mono text-xs">{code}</span></> : t });
const parts = (list: Part[], id: string): PageTree.Node[] => list.flatMap((p) => [
  ...(p.t ? [{ type: 'separator', name: p.t } satisfies PageTree.Separator] : []),
  ...p.items.map(item),
  // every folder needs an $id of its own, or two of them are taken for the same one
  ...(p.folds ?? []).map((f): PageTree.Folder => ({ $id: `${id}/${f.t}`, type: 'folder', name: f.t, children: f.items.map(item) })),
]);
const Num = ({ n, on }: { n: number; on: boolean }) => <span className={`num grid size-5 shrink-0 place-items-center rounded-full text-xs font-semibold ${on ? 'bg-signal text-on-signal' : 'bg-fd-secondary text-fd-foreground'}`}>{n}</span>;
const trees = new Map<string, PageTree.Root>();
/** One menu for the whole site: where to start, then the five steps. It holds the pages of one environment, and only the step that the reader is in stands open. */
function treeOf(e: Env, open?: StepId): PageTree.Root {
  const $id = `${e}/${open ?? ''}`, made = trees.get($id), first = placeOf(e, 'first15'), urgent = urgentOf(e);
  if (made) return made;
  const tree: PageTree.Root = {
    $id, // with a new one, the menu forgets which steps were unfolded before
    name: site.name,
    children: [
      { type: 'page', name: 'Home', url: '/', icon: <House /> },
      { type: 'page', name: 'New here? Start with this', url: pathOf('start'), icon: <Compass /> },
      // a second way in to a page of step 4. The #top keeps this line from being marked as the open page
      { type: 'page', name: first ? 'Under attack? First 15 minutes' : 'Under attack? What to shut', url: `${urgent.path}#top`, icon: <Siren className="text-attack" /> },
      { type: 'page', name: 'Words explained', url: pathOf('words'), icon: <BookA /> },
      { type: 'separator', name: `${e === 'other' ? 'Other systems' : ENVS[e].t}, in five steps` },
      ...STEPS.map((x): PageTree.Folder => ({ $id: `${$id}/${x.id}`, type: 'folder', name: <span className="font-medium text-fd-foreground">{x.t}</span>, icon: x.n && <Num n={x.n} on={x.id === open} />, children: parts(MENU[e][x.id], `${$id}/${x.id}`) })),
    ],
  };
  trees.set($id, tree);
  return tree;
}
/** The page decides the environment. Where a page belongs to several, it's the one the reader came from. */
export function useEnv(): Env {
  const envs = envsOf(usePathname()), chosen = useEnvChoice() as Env;
  return envs.includes(chosen) ? chosen : envs[0];
}

// ---------- frame ----------
function Actions({ className }: ComponentProps<'div'>) {
  const { slots } = useSpaciousLayout();
  return (
    <div className={`flex items-center gap-1 rounded-lg bg-fd-background ${className ?? ''}`}>
      <HeaderDoor />
      <Tools />
      {slots.themeSwitch && <slots.themeSwitch className="ms-1.5" />}
    </div>
  );
}
function MobileHeader({ className }: ComponentProps<'header'>) {
  const { slots } = useSpaciousLayout();
  return (
    <header id="nd-subnav" className={`sticky top-0 z-30 flex h-(--fd-header-height) items-center gap-0.5 bg-fd-card ps-3.5 pe-2 [grid-area:header] md:hidden ${className ?? ''}`}>
      {CONSOLE ? <span className="me-auto inline-flex min-w-0 items-center gap-1"><a href={toHref('/')} aria-label={`${site.name}, home`} className="grid size-10 place-items-center rounded-lg hover:bg-fd-accent"><Mark className="size-6" /></a><HeaderDoor /></span> : <slots.navTitle className="me-auto inline-flex min-w-0 items-center gap-2 font-semibold" />}
      <Tools compact />
      {slots.searchTrigger && <slots.searchTrigger.sm hideIfDisabled className="size-10 p-2 text-fd-muted-foreground" />}
      <MenuButton />
    </header>
  );
}
/** Opens the menu where there is no room for it beside the page */
export function MenuButton() {
  return <SidebarTrigger className="ms-0.5 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium hover:bg-fd-accent"><Menu aria-hidden className="size-4.5" /><span className="max-[359px]:sr-only">Menu</span></SidebarTrigger>;
}
const SIDEBAR = { provider: SidebarProvider, main: () => <Sidebar className="lg:layout:[--fd-sidebar-width:300px]" />, drawer: SidebarDrawer };
/** The home page has the whole menu on the page itself, so there it only opens on a phone */
const NO_SIDEBAR = { ...SIDEBAR, main: () => null };
export function Frame({ env, header, home, children }: { env: Env; header: FC<ComponentProps<'header'>>; home?: boolean; children: ReactNode }) {
  return (
    <DocsLayout tree={treeOf(env, placeAt(env, usePathname())?.step)} tabs={false} nav={{ title: <Brand />, url: '/' }} slots={{ actions: Actions, header, sidebar: home ? NO_SIDEBAR : SIDEBAR }} sidebar={{ prefetch: false }}>
      {children}
    </DocsLayout>
  );
}
export function Docs({ children }: { children: ReactNode }) {
  const env = useEnv();
  useEffect(() => setEnvChoice(env), [env]);
  return <Frame env={env} header={MobileHeader}>{children}</Frame>;
}

// ---------- page ----------
const FACTS: [keyof PageData['meta'], string][] = [
  ['tech', 'Technical name'], ['stolen', 'What they take'], ['cut', 'What stops it'], ['seen', 'Has it happened?'], ['blast', 'Who it affects'], ['time', 'How long it takes'], ['survives', 'What it doesn’t stop'], ['undo', 'How to undo it'], ['who', 'Who can do it'], ['mitre', 'MITRE ATT&CK'],
];
const isHunt = (page: PageData) => page.id.startsWith('hunt-');
function Glance({ page }: { page: PageData }) {
  const m = page.meta;
  if (isHunt(page)) return null; // the card with the query says it
  const facts = FACTS.filter(([k]) => m[k]);
  if (!facts.length) return null;
  return (
    <dl className="mb-4 divide-y rounded-2xl border bg-fd-card text-[0.9375rem] leading-relaxed">
      {facts.map(([k, label]) => (
        <div key={k} className="grid gap-x-5 gap-y-0.5 px-4 py-3 sm:grid-cols-[10rem_1fr] sm:px-5">
          <dt className="text-sm leading-6 font-medium text-fd-muted-foreground">{label}</dt>
          {k === 'mitre'
            ? <dd className="flex flex-wrap gap-x-3">{m.mitre!.split(/,\s*/).map((id) => <a key={id} href={`https://attack.mitre.org/techniques/${id.replace('.', '/')}/`} target="_blank" rel="noreferrer noopener" className="font-mono text-[0.875rem] underline decoration-fd-border underline-offset-4 hover:decoration-current">{id}</a>)}</dd>
            : <dd className={k === 'cut' ? 'font-medium' : ''}><Html as="span" h={m[k]!} /></dd>}
        </div>
      ))}
    </dl>
  );
}
function References({ page }: { page: PageData }) {
  if (!page.refs.length) return null;
  return (
    <section aria-labelledby="references" className="not-prose mt-12 border-t pt-8">
      <h2 id="references" className="mb-4 text-xl font-semibold">References</h2>
      <ol className="space-y-2.5 text-[0.9375rem] leading-relaxed">
        {page.refs.map((r, i) => (
          <li key={r.k} id={`ref-${i + 1}`} className="flex gap-3 rounded-md target:bg-signal/15">
            <span className="num w-6 shrink-0 text-end font-mono text-[0.8125rem] leading-6.5 text-fd-muted-foreground">{i + 1}</span>
            <span className="min-w-0"><a href={r.u} target="_blank" rel="noreferrer noopener" className="font-medium underline decoration-fd-border underline-offset-4 [overflow-wrap:anywhere] hover:decoration-current">{r.t}</a><span className="block text-sm text-fd-muted-foreground">{r.o}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}
// The same line ends every page, so a page opened from a search or a shared link carries it too.
function Terms() {
  return (
    <p className="not-prose mt-12 border-t pt-5 text-sm leading-relaxed text-pretty text-fd-muted-foreground">
      <strong className="font-semibold text-fd-foreground">Use at your own risk.</strong> You and your organization are solely responsible for anything you run from this site. The author accepts no responsibility or liability. This is a personal project, and Microsoft isn’t responsible for it. <a href={toHref(pathOf('author'))} className="font-medium text-fd-foreground underline underline-offset-4">Who built this site</a> · <a href={toHref(pathOf('disclaimer'))} className="font-medium text-fd-foreground underline underline-offset-4">Read the disclaimer</a>{pageById.source && <> · <a href={toHref(pathOf('source'))} className="font-medium text-fd-foreground underline underline-offset-4">Read the code</a></>}
    </p>
  );
}
const nameOf = (path: string) => split(site.pages.find((p) => p.path === path)?.nav ?? '').t || (site.hunts.find((h) => h.path === path)?.t ?? 'the last page');
/** Follow a link out of a step, and this stays at the foot of the screen until you've gone back or closed it. */
function WayBack() {
  const { from, path } = useLoc(), ready = useHydrated();
  if (!from || !ready) return null;
  const here = from.path === path, title = here ? from.label || 'where you were' : nameOf(from.path);
  return (
    <div className="no-print not-prose sticky bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 mt-10 flex justify-center">
      <div className="flex max-w-full items-stretch overflow-hidden rounded-xl border border-signal-ink/50 bg-fd-popover text-fd-popover-foreground shadow-[0_6px_24px_rgb(0_0_0/0.28)]">
        <button type="button" onClick={goBack} className="flex min-h-13 min-w-0 cursor-pointer items-center gap-3 py-2 ps-4 pe-3 text-start transition-colors hover:bg-fd-accent">
          <ArrowLeft aria-hidden className="size-5 shrink-0 text-signal-ink" />
          <span className="min-w-0"><span className="block truncate font-semibold">Back to {title}</span>{!here && from.label && <span className="block truncate text-sm text-fd-muted-foreground">{from.label}</span>}</span>
        </button>
        <button type="button" onClick={forgetBack} aria-label="Close the way back" className="grid w-11 shrink-0 cursor-pointer place-items-center border-s text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-foreground"><X aria-hidden className="size-4" /></button>
      </div>
    </div>
  );
}
/** Where this page is: the step, the page that lists its neighbors, and the number or code that other pages call it by. */
function Where({ page }: { page: PageData }) {
  const at = placeAt(useEnv(), page.path), step = at?.step && stepById[at.step], hub = at?.part?.hub && pageById[at.part.hub], code = at?.entry.code;
  // a page that stands above its neighbors in the menu isn't one of them
  const below = hub && (at.fold || at.part!.items.findIndex((x) => x.u === hub.path) < at.part!.items.indexOf(at.entry));
  const list: { t: string; u?: string; n?: number }[] = [
    { t: 'Home', u: '/' },
    step ? { t: step.t, n: step.n, u: step.n ? `/#${step.id}` : undefined } : { t: entry(pageById[page.id]).t },
    ...(below ? [{ t: entry(hub).t, u: hub.path }] : []),
    ...(isHunt(page) ? [{ t: page.group }] : code ? [{ t: /^\d/.test(code) ? `${/^s\d/.test(page.id) ? 'Scenario' : 'Attack'} ${code}` : code }] : []),
  ];
  return (
    <nav aria-label="Where you are" className="not-prose -mb-2 text-sm text-fd-muted-foreground">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
        {list.map((x, i) => {
          const name = <>{x.n && <span aria-hidden className="num me-1.5 inline-grid size-4.5 place-items-center rounded-full bg-fd-secondary text-[0.6875rem] font-semibold text-fd-foreground">{x.n}</span>}{x.t}</>;
          return <li key={x.t} className="inline-flex min-h-7 items-center gap-1">{i > 0 && <ChevronRight aria-hidden className="size-3.5 shrink-0 opacity-60" />}{x.u ? <a href={toHref(x.u)} className="underline-offset-4 hover:text-fd-foreground hover:underline">{name}</a> : <span>{name}</span>}</li>;
        })}
      </ol>
    </nav>
  );
}
/** The pages before and after this one, in the order of the menu. Where a step ends, the link names the next one. */
function Onward({ page }: { page: PageData }) {
  const order = ORDER[useEnv()], i = order.findIndex((x) => x.entry.u === page.path);
  if (i < 0) return null;
  const card = (to: Place | undefined, on: boolean) => {
    if (!to) return null;
    const step = to.step && to.step !== order[i].step ? stepById[to.step] : undefined, I = on ? ArrowRight : ArrowLeft;
    return (
      <a href={toHref(to.entry.u)} rel={on ? 'next' : 'prev'} className={`group flex min-w-0 flex-col gap-1 rounded-2xl border p-4 transition-colors hover:border-signal-ink/60 hover:bg-fd-accent ${on ? 'items-end text-end max-sm:order-first sm:col-start-2' : ''}`}>
        <span className={`inline-flex items-center gap-1.5 text-sm text-fd-muted-foreground ${on ? 'flex-row-reverse' : ''}`}><I aria-hidden className="size-3.5 shrink-0" />{step ? (step.n ? `${on ? 'Next step' : 'Back to step'} ${step.n}: ${step.t}` : step.t) : on ? 'Next page' : 'Previous page'}</span>
        <span className="font-medium">{to.entry.t}</span>
      </a>
    );
  };
  return <nav aria-label="Next and previous page" className="not-prose mt-12 grid gap-3 sm:grid-cols-2">{card(order[i - 1], false)}{card(order[i + 1], true)}</nav>;
}
/** The tabs sit in the bar above the page, or, where that is too narrow, at the top of the page itself. The layout asks for both, and only gives the second one a class. */
function Tabs({ className }: { className?: string }) {
  return <EnvTabs on={useEnv()} className={className ? '-mt-1 mb-1 @5xl:hidden' : 'hidden @5xl:flex'} />;
}
export function DocPage({ page }: { page: PageData }) {
  return (
    <DocsPage key={page.id} toc={page.toc} slots={{ breadcrumb: Tabs as never }} footer={{ enabled: false }}>
      <Where page={page} />
      <DocsTitle className="text-[1.75rem] leading-tight text-balance sm:text-[2rem]">{split(page.title).t}</DocsTitle>
      <DocsDescription className="mb-3 text-pretty">{isHunt(page) && <strong className="font-medium text-fd-foreground">What a hit looks like: </strong>}<Html as="span" h={page.desc} /></DocsDescription>
      <PageWords ids={page.words} />
      <Glance page={page} />
      <DocsBody data-body=""><Blocks blocks={page.blocks} page={page} /></DocsBody>
      <References page={page} />
      {page.id !== 'feedback' && <PageRate page={page} />}
      <Onward page={page} />
      {page.id !== 'disclaimer' && <Terms />}
      <WayBack />
    </DocsPage>
  );
}
export function NotFound() {
  const env = useEnv();
  return (
    <DocsPage breadcrumb={{ enabled: false }} footer={{ enabled: false }}>
      <DocsTitle>This page doesn’t exist</DocsTitle>
      <DocsDescription>The address may be mistyped, or the page was renamed.</DocsDescription>
      <p>Type a word into the search at the top, look for it in the menu, or start with one of these.</p>
      <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-fd-card">
        {[['We’re under attack', urgentOf(env).path], ['Something looks wrong', placeOf(env, 'check')?.path ?? pathOf('hunts')], ['Remove ARTEX', pathOf('remove')], ['New here? Start with this', pathOf('start')], ['Home page', '/']].map(([t, u]) => <li key={t}><a href={toHref(u)} className="flex items-center justify-between gap-4 px-4 py-3.5 font-medium hover:bg-fd-accent">{t}<ArrowRight aria-hidden className="size-4 shrink-0 text-fd-muted-foreground" /></a></li>)}
      </ul>
    </DocsPage>
  );
}
