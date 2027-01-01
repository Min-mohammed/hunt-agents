import { ChevronDown, MonitorPlay } from 'lucide-react';
import { site, type CodeData, type Tokens } from '../data';
import { toHref } from '../router';
import { inList } from '../own';
import { openPanel, PARAMS, useHydrated, useParamLists, useParamValues } from '../state';
import { Html } from './blocks';

const HOW: Record<string, string> = {
  RUN: 'The first run is practice and changes nothing. Read what it says. To do it for real, change <code>RUN=no</code> to <code>RUN=yes</code> in the first lines, and run all of it again.',
  $Run: 'The first run is practice and changes nothing. Read what it says. To do it for real, change <code>$false</code> behind <code>$Run</code> to <code>$true</code> in the first lines, and run all of it again.',
  $Action: 'With <code>$Action = \'look\'</code>, the first run changes nothing. Read what it says. To act, write one of the other words from that line in place of <code>look</code>, and run all of it again.',
  now: '<strong>There is no practice run.</strong> It acts as soon as you press Enter, so read it first.',
};
const text = (c: Tokens) => c.map((l) => l.filter((_, i) => i % 2).join('')).join('\n');
/** What somebody has to fill in: the values of this site that are still empty, and names in angle brackets that only they know */
export function gaps(c: Tokens) {
  const t = text(c), code = t.split('\n').filter((l) => !/^\s*(#|\/\/|--)/.test(l)).join('\n');
  return { params: [...new Set([...t.matchAll(/\u0001([A-Z_0-9]+)\u0002/g)].map((m) => m[1]))], names: [...new Set([...code.matchAll(/<[a-z][\w -]*>/g)].map((m) => m[0]))] };
}

/** True if a search takes this value only in places where a whole list fits */
const onlyInLists = (c: Tokens, k: string) => text(c).split('\n').every((l) => [...l.matchAll(new RegExp(`\u0001${k}\u0002`, 'g'))].every((m) => inList(l.slice(0, m.index))));

/** Above every script and query: the window it belongs in and, one press away, every step for somebody who has never opened that window. */
export function Where({ id, on, go, c, inside }: { id?: string; on?: string; go?: CodeData['go']; c: Tokens; inside?: boolean }) {
  const values = useParamValues(), lists = useParamLists(), ready = useHydrated();
  const p = id && site.places[id];
  if (!p) return null;
  const { params, names } = gaps(c), empty = ready ? params.filter((k) => !values[k] && !(id.startsWith('kql') && lists[k] && onlyInLists(c, k))) : params, query = id.startsWith('kql') || /-(athena|sql|logs)$/.test(id) || id === 'db-here';
  const li = 'ps-1 marker:font-semibold marker:text-fd-muted-foreground';
  return (
    <details data-where={id} className={`not-prose group/where rounded-xl border bg-fd-card text-[0.9375rem] leading-relaxed ${inside ? 'm-2 sm:m-3' : 'mt-6 -mb-3'}`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-xl px-3.5 py-2 hover:bg-fd-accent [&::-webkit-details-marker]:hidden">
        <MonitorPlay aria-hidden className="size-4.5 shrink-0 text-signal-ink" />
        <span className="min-w-0 flex-1"><span className="text-fd-muted-foreground">Where to run it: </span><span className="font-medium">{p.t.replace('{where}', on ?? '')}</span></span>
        {ready && empty.length + names.length > 0 && <span className="shrink-0 rounded-full border border-signal-ink/50 px-2 text-[0.8125rem] leading-6 font-medium text-signal-ink">{empty.length + names.length} to fill in</span>}
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-signal-ink"><span className="max-sm:sr-only">Show me how</span><ChevronDown aria-hidden className="size-4 transition-transform group-open/where:rotate-180" /></span>
      </summary>
      <div className="border-t px-3.5 py-3.5">
        <p className="mb-3 text-fd-muted-foreground">That’s {p.d}.</p>
        <ol className="list-decimal space-y-2 ps-5">
          {p.open.map((h, i) => <Html key={i} as="li" h={h} className={`md ${li}`} />)}
          {empty.length > 0 && (
            <li className={li}>
              Fill in what the {query ? 'search' : 'script'} needs. Still empty: {empty.map((k) => PARAMS.find((x) => x.k === k)?.label.toLowerCase() ?? k).join(', ')}.{' '}
              <button type="button" onClick={() => openPanel('params', empty[0])} className="cursor-pointer font-medium text-signal-ink underline underline-offset-4">Fill in and see where to find it</button>
            </li>
          )}
          {names.length > 0 && <li className={li}>Put your own names in place of {names.slice(0, 5).map((n, i) => [i > 0 && ', ', <code translate="no" key={n} className="font-mono text-[0.85em]">{n}</code>])}{names.length > 5 && ' and the others in angle brackets'}. The brackets go away too. Do that in a plain text editor, such as Notepad, and never in Word.</li>}
          <li className={li}>Copy {query ? 'the search' : 'all of it'} with the button in its top right corner. <Html as="span" h={p.paste} className="md" /></li>
          {go && <Html as="li" h={HOW[go]} className={`md ${li}`} />}
        </ol>
        <p className="mt-3"><span className="font-medium">If it refuses: </span><Html as="span" h={p.bad} className="md text-fd-muted-foreground" /></p>
        <p className="mt-3"><a href={toHref(p.g)} className="font-medium text-signal-ink underline underline-offset-4">First time? Read the guide, from signing in to undoing it</a></p>
      </div>
    </details>
  );
}
