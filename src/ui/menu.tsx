import { useRef, useState, type ReactNode } from 'react';
import { useAutoScroll, useSidebar } from 'fumadocs-ui/components/sidebar/base';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from 'fumadocs-ui/components/ui/collapsible';
import { BookA, ChevronDown, Compass, House, Siren } from 'lucide-react';
import { ENVS, pageById, pathOf, placeOf, urgentOf } from '../data';
import { MENU, STEPS, entry, listOf, placeAt } from '../menu';
import { toHref, usePathname } from '../router';
import { useEnv } from './envs';

const ROW = 'relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-start wrap-anywhere outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-fd-ring [&_svg]:size-4 [&_svg]:shrink-0';
/** on: this page. inside: a page that stands behind this line, such as a single hunting query */
function Go({ u, icon, n, on, inside, children }: { u: string; icon?: ReactNode; n?: number; on?: boolean; inside?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null), lit = !!(on || inside);
  useAutoScroll(lit, ref);
  return (
    <a ref={ref} href={toHref(u)} data-active={lit} aria-current={on ? 'page' : inside ? 'true' : undefined} className={`${ROW} ${lit ? 'bg-fd-primary/10 text-fd-primary' : 'text-fd-muted-foreground hover:text-fd-accent-foreground'}`}>
      {lit && !icon && <span className="absolute -start-1 inset-y-2 w-px bg-fd-primary" />}
      {icon}<span className="min-w-0 flex-1">{children}</span>
      {n && <span className="num shrink-0 text-xs"><span className="sr-only">: </span>{n}</span>}
    </a>
  );
}
/** One menu for the whole site: where to start, then the five steps, with the pages of one environment. Only one step is open at a time, so there is never more than one short list to read. */
export function MenuLines() {
  const path = usePathname(), e = useEnv(), { setOpen: setDrawer } = useSidebar(), at = placeAt(e, path), urgent = urgentOf(e);
  const [open, setOpen] = useState(at?.step), [was, setWas] = useState(path);
  // whoever follows a link finds the step that it leads to open
  if (was !== path) (setWas(path), setOpen(at?.step));
  return (
    <div className="flex flex-col" onClick={(x) => (x.target as Element).closest('a') && setDrawer(false)}>
      <Go u="/" icon={<House aria-hidden />} on={path === '/'}>Home</Go>
      <Go u={pathOf('start')} icon={<Compass aria-hidden />} on={path === pathOf('start')}>{entry(pageById.start).t}</Go>
      {/* a second way in to a page of step 4, so it is never marked as the open page */}
      <Go u={urgent.path} icon={<Siren aria-hidden className="text-attack" />}>{placeOf(e, 'first15') ? 'Under attack? First 15 minutes' : 'Under attack? What to shut'}</Go>
      <Go u={pathOf('words')} icon={<BookA aria-hidden />} on={path === pathOf('words')}>{entry(pageById.words).t}</Go>
      <p className="mt-6 mb-1.5 px-2.5 text-xs font-medium text-fd-muted-foreground">{e === 'other' ? 'Other systems' : ENVS[e].t}, in five steps</p>
      {STEPS.map((x) => (
        <Collapsible key={x.id} open={open === x.id} onOpenChange={(o) => setOpen(o ? x.id : undefined)}>
          <CollapsibleTrigger className={ROW}>
            {x.n && <span className={`num grid size-5 shrink-0 place-items-center rounded-full text-xs font-semibold ${x.id === at?.step ? 'bg-signal text-on-signal' : 'bg-fd-secondary text-fd-foreground'}`}>{x.n}</span>}
            <span className="font-medium">{x.t}</span>
            <ChevronDown aria-hidden className={`ms-auto size-3.5! text-fd-muted-foreground transition-transform ${open === x.id ? '' : '-rotate-90'}`} />
          </CollapsibleTrigger>
          <CollapsibleContent className="relative ms-3 ps-1">
            <span className="absolute inset-y-1 start-0 w-px bg-fd-border" />
            <ul>{MENU[e][x.id].map((l) => <li key={l.u}><Go u={l.u} n={l.n} on={path === l.u} inside={at?.line === l && path !== l.u}>{l.t}</Go></li>)}</ul>
          </CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
}
