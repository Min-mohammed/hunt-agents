import { useEffect, useRef } from 'react';
import { ENVS, ENV_IDS, envPath, envsOf, type Env } from '../data';
import { toHref, usePathname } from '../router';
import { setEnvChoice, useEnvChoice } from '../state';

/** The environment that the reader chose last */
export function useChosen(): Env {
  const e = useEnvChoice() as Env;
  return e in ENVS ? e : 'azure';
}
/** The page decides the environment. Where a page belongs to several, it's the one the reader came from. */
export function useEnv(): Env {
  const envs = envsOf(usePathname()), chosen = useEnvChoice() as Env;
  return envs.includes(chosen) ? chosen : envs[0];
}
const ROW = 'no-print not-prose relative flex min-w-0 gap-1 overflow-x-auto rounded-xl border bg-fd-card p-1 [scrollbar-width:none]';
const TAB = (on: boolean) => `grid shrink-0 grow cursor-pointer place-items-center rounded-lg px-2 text-sm sm:px-3 font-medium whitespace-nowrap ${on ? 'bg-fd-foreground text-fd-background' : 'text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground'}`;
/** The name, or its short form where five of them have to fit on a phone */
const Name = ({ e }: { e: Env }) => { const { t, s } = ENVS[e]; return s ? <><span className="sm:hidden">{s}</span><span className="max-sm:hidden">{t}</span></> : t; };
/** Which environment: Azure, AWS, Google Cloud, on-premises or the rest. Every tab opens the same page over there, where there is one. */
export function EnvTabs({ on, className = '' }: { on: Env; className?: string }) {
  const path = usePathname(), nav = useRef<HTMLElement>(null);
  // on a phone the row scrolls, so the open tab has to be brought into view
  useEffect(() => {
    const n = nav.current, a = n?.querySelector<HTMLElement>('[aria-current]');
    if (n && a) n.scrollLeft = a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2;
  }, [on, path]);
  return (
    <nav ref={nav} aria-label="Environment" className={`${ROW} ${className}`}>
      {ENV_IDS.map((e) => <a key={e} href={toHref(envPath(e, path))} onClick={() => setEnvChoice(e)} title={ENVS[e].d} aria-current={on === e ? 'true' : undefined} className={`h-9 @5xl:h-7.5 ${TAB(on === e)}`}><Name e={e} /></a>)}
    </nav>
  );
}
/** The same row on the home page, where it changes what the page shows instead of opening another one. */
export function EnvSwitch({ on, onChange, className = '' }: { on: Env; onChange: (e: Env) => void; className?: string }) {
  return (
    <div role="group" aria-label="Environment" className={`${ROW} ${className}`}>
      {ENV_IDS.map((e) => <button key={e} type="button" aria-pressed={on === e} title={ENVS[e].d} onClick={() => onChange(e)} className={`h-10 ${TAB(on === e)} sm:px-5`}><Name e={e} /></button>)}
    </div>
  );
}
