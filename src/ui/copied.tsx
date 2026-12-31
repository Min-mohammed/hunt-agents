import { useEffect, useState } from 'react';
import { CircleAlert, X } from 'lucide-react';
import { openPanel, PARAMS } from '../state';

const NAMES = new Map(PARAMS.map((p) => [p.k, p.label]));
/** Copy a script with empty values, and it says so. Else the first thing somebody new gets is an error about <TENANT_ID>. */
export function Copied() {
  const [empty, setEmpty] = useState<string[]>([]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      const keys = [...new Set([...String((e as CustomEvent).detail).matchAll(/<([A-Z][A-Z_0-9]+)>/g)].map((m) => m[1]))].filter((k) => NAMES.has(k));
      setEmpty(keys);
      clearTimeout(t);
      if (keys.length) t = setTimeout(() => setEmpty([]), 15000);
    };
    addEventListener('huntagents:copied', on);
    return () => (removeEventListener('huntagents:copied', on), clearTimeout(t));
  }, []);
  const names = empty.map((k) => NAMES.get(k)!);
  return (
    <div role="status" className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-3">
      {empty.length > 0 && (
        <div className="pointer-events-auto flex max-w-xl items-start gap-3 rounded-xl border border-signal-ink/50 bg-fd-popover py-3 ps-4 pe-2 text-[0.9375rem] leading-relaxed text-fd-popover-foreground shadow-[0_6px_24px_rgb(0_0_0/0.28)]">
          <CircleAlert aria-hidden className="mt-1 size-4.5 shrink-0 text-signal-ink" />
          <p className="min-w-0"><strong className="font-semibold">This isn’t ready to run yet.</strong> Still empty: {names.slice(0, 4).join(', ')}{names.length > 4 && ` and ${names.length - 4} more`}. <button type="button" onClick={() => (setEmpty([]), openPanel('params', empty[0]))} className="cursor-pointer font-medium text-signal-ink underline underline-offset-4">Fill it in, then take it again</button></p>
          <button type="button" onClick={() => setEmpty([])} aria-label="Close" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"><X aria-hidden className="size-4" /></button>
        </div>
      )}
    </div>
  );
}
