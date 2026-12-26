import { useEffect, type ComponentProps, type ReactNode } from 'react';
import type * as PageTree from 'fumadocs-core/page-tree';
import { DocsLayout, useSpaciousLayout } from 'fumadocs-ui/layouts/spacious';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/spacious/page';
import { SidebarTrigger } from 'fumadocs-ui/components/sidebar/base';
import { ArrowLeft, BookOpen, Crosshair, FileText, Library, Menu, Siren, Swords, X } from 'lucide-react';
import { HeaderDoor } from '#console';
import { AREAS, CLOUD_NAME, ENVS, ENV_IDS, envsOf, pageById, pathOf, site, type Area, type Env, type PageData } from './data';
import { CONSOLE } from './paths';
import { forgetBack, goBack, toHref, useLoc, usePathname } from './router';
import { setEnvChoice, useEnvChoice, useHydrated } from './state';
import { Brand, Tools } from './ui/chrome';
import { Blocks, Html } from './ui/blocks';
import { EnvTabs } from './ui/envs';
import { mitre } from './ui/hunt';
import { Mark } from './ui/icons';

// ---------- navigation ----------
const item = (p: { path: string; nav: string }): PageTree.Item => ({ type: 'page', name: p.nav, url: p.path });
// every folder needs an $id of its own: the menu of sections finds its entries by it, and takes two folders without one for the same folder
const root = (name: string, description: string, icon: ReactNode, children: PageTree.Node[]): PageTree.Folder => ({ $id: name, type: 'folder', root: true, name, description, icon, children });
/** A second way in to a page that lives in another section. The #top keeps the menu from taking that page for part of this section. */
const also = (id: string): PageTree.Item => ({ type: 'page', name: pageById[id].nav, url: pathOf(id, 'top') });
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty', 'Twenty-one', 'Twenty-two', 'Twenty-three', 'Twenty-four', 'Twenty-five'];
/** Pages of one environment that the containment part of its menu leads to, besides its switches and its lockdown */
const CONTAIN: Record<Env, string[]> = { azure: ['lists', 'services', 'prove'], aws: ['aws-prove'], gcp: ['gcp-prove'], onprem: ['tier0', 'lists', 'onprem-prove'], other: [] };
/** The menu of one environment: what belongs to it, and what holds for all of them. */
function treeOf(e: Env): PageTree.Root {
  const { area: a, scenarios } = ENVS[e];
  const pagesIn = (group: string) => site.pages.filter((p) => p.group === group && p.env.includes(e)).map(item);
  const section = (name: string, group = name): PageTree.Node[] => { const list = pagesIn(group); return list.length ? [{ type: 'separator', name }, ...list] : []; };
  const hunts = site.hunts.filter((h) => h.env.includes(e)), kinds = [...new Set(hunts.map((h) => h.cat))];
  const attacks = scenarios.flatMap((g) => section(g.replace(/ attack scenarios$/, ''), g)), n = attacks.filter((x) => x.type === 'page').length;
  /** The switches of one area, folded away until you choose it. Its first page is the overview. */
  const area = (x: Area): PageTree.Folder => {
    const [index, ...children] = pagesIn(AREAS[x].group);
    return { $id: `Kill switches/${x}`, type: 'folder', name: CLOUD_NAME[x] ?? AREAS[x].t, index: { ...index, type: 'page' } as PageTree.Item, children };
  };
  return {
    $id: e,
    name: site.name,
    children: [
      root('Playbook', 'Start here', <BookOpen />, [...section('Get started'), { type: 'separator', name: 'Contain' }, also('kill'), also(AREAS[a].page), ...(AREAS[a].all ? [also(AREAS[a].all)] : []), ...CONTAIN[e].map(also), ...section('Understand the attacker')]),
      ...(n ? [root('Attack scenarios', `${COUNT[n] ?? n} attack${n === 1 ? '' : 's'}, end to end`, <Swords />, attacks)] : []),
      root('Hunts', 'Sentinel and Defender XDR', <Crosshair />, [
        ...pagesIn('Hunt'),
        { type: 'separator', name: 'By area' },
        ...kinds.map((c): PageTree.Folder => ({ $id: `Hunts/${c}`, type: 'folder', name: c, children: hunts.filter((h) => h.cat === c).map((h) => item({ path: h.path, nav: h.t })) })),
      ]),
      root('Kill switches', 'When scoped cuts fail', <Siren />, [...pagesIn('Kill switches'), { type: 'separator', name: 'Where to cut' }, area(a)]),
      root('Reference', 'Proof, limits, sources', <Library />, pagesIn('Reference')),
    ],
  };
}
export const trees = Object.fromEntries(ENV_IDS.map((e) => [e, treeOf(e)])) as Record<Env, PageTree.Root>;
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
      <SidebarTrigger className="grid size-10 place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent"><Menu className="size-5" /></SidebarTrigger>
    </header>
  );
}
export function Docs({ children }: { children: ReactNode }) {
  const env = useEnv();
  useEffect(() => setEnvChoice(env), [env]);
  return (
    <DocsLayout tree={trees[env]} nav={{ title: <Brand />, url: '/' }} slots={{ actions: Actions, header: MobileHeader }} sidebar={{ prefetch: false }}>
      {children}
    </DocsLayout>
  );
}

// ---------- page ----------
const FACTS: [keyof PageData['meta'], string][] = [
  ['stolen', 'What they take'], ['cut', 'The cut that matters'], ['seen', 'Seen in'], ['blast', 'Who feels it'], ['time', 'Lands in'], ['survives', 'What survives'], ['undo', 'Undo'], ['who', 'You need'], ['mitre', 'ATT&CK'],
];
function Glance({ page }: { page: PageData }) {
  const m = page.meta;
  if (page.tab === 'hunts') {
    const t = m.mitre ? mitre(m.mitre) : undefined;
    return t?.id ? <p className="-mt-4 mb-2 text-sm text-fd-muted-foreground"><a href={`https://attack.mitre.org/techniques/${t.id.replace('.', '/')}/`} target="_blank" rel="noreferrer noopener" className="font-mono text-signal-ink underline underline-offset-4">{t.id}</a> {t.name}</p> : null;
  }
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
      <strong className="font-semibold text-fd-foreground">Use at your own risk.</strong> You and your organization are solely responsible for anything you run from this site. The author accepts no responsibility or liability. <a href={toHref(pathOf('disclaimer'))} className="font-medium text-fd-foreground underline underline-offset-4">Read the disclaimer</a> · <a href={toHref(pathOf('source'))} className="font-medium text-fd-foreground underline underline-offset-4">Read the code</a>
    </p>
  );
}
const nameOf = (path: string) => site.pages.find((p) => p.path === path)?.nav ?? site.hunts.find((h) => h.path === path)?.t ?? 'the last page';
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
/** The tabs sit in the bar above the page, or, where that is too narrow, at the top of the page itself. The layout asks for both, and only gives the second one a class. */
function Tabs({ className }: { className?: string }) {
  return <EnvTabs on={useEnv()} className={className ? '-mt-1 mb-1 @5xl:hidden' : 'hidden @5xl:flex'} />;
}
export function DocPage({ page }: { page: PageData }) {
  return (
    <DocsPage key={page.id} toc={page.toc} slots={{ breadcrumb: Tabs as never }}>
      <DocsTitle className="text-[1.75rem] leading-tight text-balance sm:text-[2rem]">{page.title}</DocsTitle>
      <DocsDescription className="mb-4 text-pretty">{<Html as="span" h={page.desc} />}</DocsDescription>
      <Glance page={page} />
      <DocsBody data-body=""><Blocks blocks={page.blocks} page={page} /></DocsBody>
      <References page={page} />
      {page.id !== 'disclaimer' && <Terms />}
      <WayBack />
    </DocsPage>
  );
}
export function NotFound() {
  return (
    <DocsPage>
      <DocsTitle>This page doesn’t exist</DocsTitle>
      <DocsDescription>The address may be mistyped, or the page was renamed.</DocsDescription>
      <p className="flex items-center gap-2"><FileText aria-hidden className="size-4" />Use search, or open the menu to find it.</p>
    </DocsPage>
  );
}
