import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Tabs } from '@base-ui/react/tabs';
import { Check, ChevronDown, ClipboardList, Copy, Download, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { copyText, download } from '../copy';
import { getPage } from '../data';
import { toHref, usePathname } from '../router';
import { PARAM_GROUPS, autoValues, clearChecks, clearDetails, clearLog, useOwn, useParamLists, openPanel, setParam, toggleLog, useLog, usePanel, useParamCount, useParamInput, type LogEntry, type Param } from '../state';
import { useChosen } from './envs';
import { OwnIocs } from './own';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
function problem(p: Param, v: string) {
  if (!v) return '';
  if (p.type === 'guid' && !GUID.test(v)) return 'This isn’t complete. It has 36 characters, such as 1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  if (p.type === 'time' && (!TIME.test(v) || isNaN(Date.parse(v.replace(' ', 'T') + 'Z')))) return 'Write it as 2026-12-31 23:59:59';
  return '';
}
const btn = 'inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-fd-accent disabled:pointer-events-none disabled:opacity-50';

function Field({ p, focus }: { p: Param; focus: boolean }) {
  const value = useParamInput()[p.k] ?? '', auto = autoValues()[p.k], more = useParamLists()[p.k]?.filter((v) => v !== value).length ?? 0;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => (ref.current?.scrollIntoView({ block: 'center' }), ref.current?.focus({ preventScroll: true })), 60);
    return () => clearTimeout(t);
  }, [focus]);
  const wrong = problem(p, value);
  const id = `param-${p.k}`, note = wrong || (more ? `Searches also get ${more === 1 ? 'one' : more.toLocaleString('en-US')} from your indicators below. Scripts get only this one` : auto && !value ? 'Used until you change it' : p.find ?? '');
  return (
    <div className="text-sm">
      <label htmlFor={id} className="font-medium">{p.label}</label>
      <input id={id} ref={ref} type="text" value={value} onChange={(e) => setParam(p.k, e.target.value)} placeholder={auto ?? p.hint} aria-invalid={!!wrong} aria-describedby={note ? id + '-note' : undefined} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        className="mt-1.5 h-11 w-full rounded-lg border bg-fd-background px-3 font-mono text-base outline-hidden placeholder:text-fd-muted-foreground/75 focus-visible:ring-2 focus-visible:ring-fd-ring aria-invalid:border-attack sm:h-10 sm:text-sm" />
      {note && <p id={id + '-note'} className={`mt-1 text-[0.8125rem] ${wrong ? 'text-attack' : 'text-fd-muted-foreground'}`}>{note}</p>}
    </div>
  );
}
const GROUP = 'space-y-4', TITLE = 'mb-3 font-semibold';
/** The values that the open page uses come first, then those of the reader's own place. Forty empty fields at once would only frighten somebody who needs three. */
function Params({ focus }: { focus?: string }) {
  const n = useParamCount(), own = useOwn().length, path = usePathname(), env = useChosen(), page = getPage(path);
  const used = useMemo(() => new Set(page ? [...JSON.stringify([page.blocks, page.hunts]).matchAll(/(?:\u0001|\\u0001)([A-Z_0-9]+)(?:\u0002|\\u0002)/g)].map((m) => m[1]) : []), [page]);
  const here = PARAM_GROUPS.flatMap((g) => g.items).filter((p) => used.has(p.k)), rest = PARAM_GROUPS.map((g) => ({ ...g, items: g.items.filter((p) => !used.has(p.k)) })).filter((g) => g.items.length);
  const mine = here.length ? [] : rest.filter((g) => !g.env || g.env.includes(env)), more = rest.filter((g) => !mine.includes(g));
  const [open, setOpen] = useState(false), shown = open || more.some((g) => g.items.some((p) => p.k === focus));
  const group = (g: (typeof PARAM_GROUPS)[number]) => (
    <fieldset key={g.title} className={GROUP}>
      <legend className={TITLE}>{g.title}</legend>
      {g.items.map((p) => <Field key={p.k} p={p} focus={focus === p.k} />)}
    </fieldset>
  );
  return (
    <div className="space-y-7">
      <p className="leading-relaxed text-fd-muted-foreground">Fill in what you know, once. Every command and search on this site then shows your own names in place of the empty ones. You don’t need all of them. They stay in this browser and are never sent anywhere.</p>
      {here.length > 0 && group({ title: 'Used on this page', items: here })}
      <OwnIocs focus={focus === 'iocs'} />
      {mine.map(group)}
      {more.length > 0 && (
        <div className="border-t pt-2">
          <button type="button" aria-expanded={shown} onClick={() => setOpen(!shown)} className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 text-start font-semibold">{here.length ? 'Used on other pages' : 'For your other systems'}<ChevronDown aria-hidden className={`size-4 shrink-0 text-fd-muted-foreground transition-transform ${shown ? 'rotate-180' : ''}`} /></button>
          {shown && <div className="mt-4 space-y-7">{more.map(group)}</div>}
        </div>
      )}
      <button type="button" className={btn} disabled={!n && !own} onClick={clearDetails}><Trash2 aria-hidden className="size-4" />Clear all values</button>
    </div>
  );
}

const when = (t: string) => t.slice(0, 19).replace('T', ' ');
const cell = (s: string) => `"${s.replace(/"/g, '""')}"`;
const csv = (log: LogEntry[]) => ['Time (UTC),Page,Step', ...log.map((e) => [when(e.t), e.page, e.step].map(cell).join(','))].join('\r\n');
const markdown = (log: LogEntry[]) => ['| Time (UTC) | Page | Step |', '| --- | --- | --- |', ...log.map((e) => `| ${when(e.t)} | ${e.page} | ${e.step} |`)].join('\n');
function Log() {
  const log = useLog();
  const [copied, setCopied] = useState(false), [sure, setSure] = useState(false);
  if (!log.length)
    return (
      <div className="rounded-xl border border-dashed p-6 text-center leading-relaxed text-fd-muted-foreground">
        <p className="font-medium text-fd-foreground">No steps done yet</p>
        <p className="mt-1">Click the number beside a step when it’s done. The step and the time in UTC are kept here, ready for your report.</p>
      </div>
    );
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => void copyText(markdown(log)).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>{copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}{copied ? 'Copied' : 'Copy as a table'}</button>
        <button type="button" className={btn} onClick={() => download('containment-log.csv', '\ufeff' + csv(log), 'text/csv')}><Download aria-hidden className="size-4" />Download CSV</button>
      </div>
      <ol className="divide-y rounded-xl border bg-fd-background">
        {log.map((e) => (
          <li key={e.id} className="flex items-start gap-2 py-2.5 ps-4 pe-1.5">
            <div className="min-w-0 flex-1">
              <p className="num font-mono text-[0.8125rem] text-fd-muted-foreground">{when(e.t)}</p>
              <a href={toHref(e.path)} onClick={() => openPanel(null)} className="font-medium underline-offset-4 hover:underline">{e.step}</a>
              <p className="text-sm text-fd-muted-foreground">{e.page}</p>
            </div>
            <button type="button" onClick={() => toggleLog(e)} aria-label={`Remove ${e.step} from this list`} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"><X aria-hidden className="size-4" /></button>
          </li>
        ))}
      </ol>
      <button type="button" className={`${btn} mt-5 ${sure ? 'border-attack text-attack' : ''}`} onBlur={() => setSure(false)} onClick={() => (sure ? (clearLog(), clearChecks()) : setSure(true))}><Trash2 aria-hidden className="size-4" />{sure ? 'Press again to clear this list and all ticks' : 'Clear this list and all ticks'}</button>
    </div>
  );
}

const TABS: { v: string; t: string; icon: ReactNode }[] = [
  { v: 'params', t: 'Incident details', icon: <SlidersHorizontal aria-hidden className="size-4" /> },
  { v: 'log', t: 'Steps done', icon: <ClipboardList aria-hidden className="size-4" /> },
];
/** Incident details and the steps that are done, over any page. */
export function Panel() {
  const { open, focus } = usePanel();
  const [shown, setShown] = useState('params');
  if (open && open !== shown) setShown(open);
  return (
    <Dialog.Root open={!!open} onOpenChange={(o) => !o && openPanel(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-fd-overlay backdrop-blur-xs transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-y-0 end-0 z-50 flex w-full max-w-md flex-col border-s bg-fd-card text-[0.9375rem] shadow-2xl outline-hidden transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] data-ending-style:translate-x-full data-starting-style:translate-x-full motion-reduce:transition-none">
          <Dialog.Title className="sr-only">Incident details and steps done</Dialog.Title>
          <Tabs.Root value={shown} onValueChange={(v) => openPanel(String(v))} className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-1 border-b py-2 ps-2 pe-2 sm:ps-4">
              <Tabs.List className="flex flex-1 gap-1">
                {TABS.map((t) => <Tabs.Tab key={t.v} value={t.v} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium text-fd-muted-foreground outline-hidden transition-colors hover:text-fd-foreground focus-visible:ring-2 focus-visible:ring-fd-ring aria-selected:bg-fd-secondary aria-selected:text-fd-foreground">{t.icon}{t.t}</Tabs.Tab>)}
              </Tabs.List>
              <Dialog.Close aria-label="Close" className="grid size-10 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"><X aria-hidden className="size-4.5" /></Dialog.Close>
            </div>
            <Tabs.Panel value="params" className="[overflow-anchor:none] min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 outline-hidden sm:p-6"><Params focus={focus} /></Tabs.Panel>
            <Tabs.Panel value="log" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 outline-hidden sm:p-6"><Log /></Tabs.Panel>
          </Tabs.Root>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
