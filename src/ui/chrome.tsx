import type { ReactNode } from 'react';
import { ClipboardList, SlidersHorizontal } from 'lucide-react';
import { site } from '../data';
import { openPanel, useHydrated, useLog, useOwn, useParamCount } from '../state';
import { Mark } from './icons';

export function Brand() {
  return <><Mark className="size-6 shrink-0" /><span className="whitespace-nowrap">{site.name}</span></>;
}
function Tool({ name, label, icon, count, compact }: { name: string; label: string; icon: ReactNode; count: number; compact?: boolean }) {
  const ready = useHydrated(), n = ready ? count : 0;
  return (
    <button type="button" onClick={() => openPanel(name)} aria-label={n ? `${label}, ${n} set` : label} title={label}
      className={`relative inline-flex cursor-pointer items-center gap-2 rounded-lg text-sm font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:ring-2 focus-visible:ring-fd-ring focus-visible:outline-hidden [&_svg]:size-4.5 ${compact ? 'size-10 justify-center' : 'h-9 px-2.5'}`}>
      {icon}
      {!compact && <span className="@max-4xl:sr-only">{label}</span>}
      {n > 0 && <span className={`num grid min-w-4.5 place-items-center rounded-full bg-signal px-1 text-[0.6875rem] leading-4.5 font-semibold text-on-signal ${compact ? 'absolute end-0.5 top-0.5' : ''}`}>{n}</span>}
    </button>
  );
}
/** used: only the ones that hold something, for the home page, where two pictures without a word would say nothing to somebody new */
export function Tools({ compact, used }: { compact?: boolean; used?: boolean }) {
  const ready = useHydrated(), params = useParamCount() + (useOwn().length ? 1 : 0), log = useLog().length;
  return (
    <>
      {(!used || (ready && params > 0)) && <Tool name="params" label="Incident details" icon={<SlidersHorizontal aria-hidden />} count={params} compact={compact} />}
      {(!used || (ready && log > 0)) && <Tool name="log" label="Steps done" icon={<ClipboardList aria-hidden />} count={log} compact={compact} />}
    </>
  );
}
