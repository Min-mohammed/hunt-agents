import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Clipboard, Download, FileUp, Trash2, TriangleAlert, X } from 'lucide-react';
import { copyText, download } from '../copy';
import { RULE_LIMIT, defang } from '../iocs';
import { MOST, ORDER, OWN, WHY, as, decode, fits, grouped, merge, read, search, type Own, type OwnKind, type Read } from '../own';
import { autoValues, getOwn, setOwn, useOwn, useParamInput } from '../state';

const button = 'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-fd-accent disabled:cursor-default disabled:opacity-50';
const strong = 'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-fd-foreground px-3.5 text-sm font-semibold text-fd-background hover:opacity-90 disabled:cursor-default disabled:opacity-50';
const select = 'h-9 min-w-0 cursor-pointer rounded-lg border bg-fd-background px-2 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm';
const num = (n: number) => n.toLocaleString('en-US'), low = (k: OwnKind) => OWN[k].t.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
const some = (n: number, k: OwnKind) => `${num(n)} ${n === 1 ? OWN[k].one.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : low(k)}`;
const MORE = 40, BIG = 20 * 2 ** 20;
const key = (i: Own) => i.o;

function Copy({ text, children }: { text: () => string; children: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className={button} onClick={() => void copyText(text()).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)))}>{done ? <Check aria-hidden className="size-4" /> : <Clipboard aria-hidden className="size-4" />}{done ? 'Copied' : children}</button>;
}
/** What came out of the last text or file */
function Result({ r, n }: { r: Read & { name?: string }; n: number }) {
  if (r.bad) return <p className="font-medium text-attack">{r.name ? `${r.name}: ` : ''}{r.bad}</p>;
  const g = grouped(r.items), open = r.items.filter((i) => !i.k).length;
  return (
    <div className="space-y-1">
      <p><strong className="font-semibold">{r.items.length ? `Found ${num(r.items.length)}${r.name ? ` in ${r.name}` : ''}:` : `Nothing found${r.name ? ` in ${r.name}` : ''}.`}</strong> {[...g.map((x) => some(x.values.length, x.k)), ...(open ? [`${num(open)} to look at`] : [])].join(', ')}{r.items.length ? '.' : 'Each address, domain, hash, link or name can stand on a line of its own, or anywhere in a text.'}</p>
      {r.twice > 0 && <p className="text-fd-muted-foreground">{num(r.twice)} {r.twice === 1 ? 'was' : 'were'} there already, and counted once.</p>}
      {r.cols && <p className="text-fd-muted-foreground">Columns read: {r.cols[0].join(', ')}.{r.cols[1].length > 0 && ` Left out: ${r.cols[1].slice(0, 8).join(', ')}${r.cols[1].length > 8 ? ` and ${r.cols[1].length - 8} more` : ''}.`}</p>}
      {r.empty > 0 && <p className="text-fd-muted-foreground">{r.empty === 1 ? 'One line' : `${num(r.empty)} lines`} had nothing that we recognize. {r.empty === 1 ? 'It was' : 'They were'} left out.</p>}
      {r.over > 0 && <p className="font-medium text-attack">{num(r.over)} didn’t fit. This page keeps {num(MOST)}. Use a watchlist in Sentinel for more.</p>}
      {n > r.items.length && r.items.length > 0 && <p className="text-fd-muted-foreground">Your list now has {num(n)}.</p>}
    </div>
  );
}
function Row({ i, change, drop }: { i: Own; change: (k: OwnKind | '') => void; drop: () => void }) {
  const can = useMemo(() => fits(i.o), [i.o]), shown = i.k && as(i.o, i.k) ? as(i.o, i.k) : i.o, web = i.k === 'url' || i.k === 'domain';
  return (
    <li className="py-2.5 ps-3.5 pe-1.5" data-own={i.k || 'none'}>
      <p translate="no" title={i.o} className={`line-clamp-3 pe-2 font-mono text-[0.8125rem] leading-relaxed break-all ${i.k ? '' : 'text-fd-muted-foreground'}`}>{web ? defang(shown) : shown}</p>
      <div className="mt-1.5 flex items-center gap-1.5">
        <select aria-label={`Type of ${i.o}`} value={i.k} onChange={(e) => change(e.target.value as OwnKind | '')} className={`${select} flex-1 ${i.w ? 'border-amber/60' : ''}`}>
          <option value="">Not used in searches</option>
          {can.map((k) => <option key={k} value={k}>{OWN[k].one}</option>)}
        </select>
        <button type="button" aria-label={`Remove ${i.o}`} onClick={drop} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"><X aria-hidden className="size-4" /></button>
      </div>
      {i.w && <p className="mt-1 pe-2 text-[0.8125rem] leading-relaxed text-fd-muted-foreground">{WHY[i.w]}.</p>}
    </li>
  );
}

/** One big box or a file, whatever is in it. What was found goes into every search that takes a list, and into one search for all of it */
export function OwnIocs({ focus }: { focus: boolean }) {
  const list = useOwn(), input = useParamInput();
  const [typed, setTyped] = useState(''), [last, setLast] = useState<(Read & { name?: string })[]>([]), [show, setShow] = useState<OwnKind | 'all' | 'look'>('all'), [most, setMost] = useState(MORE), [over, setOver] = useState(false), [sure, setSure] = useState(false), [way, setWay] = useState<'defender' | 'sentinel'>('defender');
  const box = useRef<HTMLTextAreaElement>(null), picker = useRef<HTMLInputElement>(null), top = useRef<HTMLFieldSetElement>(null), said = useRef<HTMLDivElement>(null);
  // the answer stands right below the box, so bring it into view when something new was read
  useEffect(() => { if (last.length) said.current?.scrollIntoView({ block: 'nearest' }); }, [last]);
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => (top.current?.scrollIntoView({ block: 'start' }), box.current?.focus({ preventScroll: true })), 60);
    return () => clearTimeout(t);
  }, [focus]);
  const add = (source: string, name?: string) => {
    const r = read(source), before = getOwn(), m = merge(before, r.items), fresh = m.items.slice(before.length);
    setOwn(m.items);
    return { ...r, items: fresh, twice: r.twice + m.twice, over: r.over + m.over, name };
  };
  const begin = () => { setShow('all'); setMost(MORE); setSure(false); };
  const take = async (files: Iterable<File>) => {
    const out: (Read & { name?: string })[] = [];
    for (const f of files) {
      const no = (bad: string) => out.push({ items: [], empty: 0, twice: 0, over: 0, bad, name: f.name });
      if (f.size > BIG) { no('This file is larger than 20 MB. Split it, or keep only the column with the indicators.'); continue; }
      try { out.push(add(decode(new Uint8Array(await f.arrayBuffer())), f.name)); } catch { no('This file couldn’t be read.'); }
    }
    begin(); setLast(out);
  };
  const put = (i: Own, k: OwnKind | '') => setOwn(getOwn().map((x) => (key(x) === key(i) ? { o: x.o, k } : x)));
  const groups = useMemo(() => grouped(list), [list]), look = list.filter((i) => !i.k || i.w).length;
  const now = show !== 'all' && show !== 'look' && !groups.some((g) => g.k === show) || (show === 'look' && !look) ? 'all' : show;
  // what needs a look comes first
  const rows = useMemo(() => (now === 'all' ? [...list].sort((a, b) => Number(!!b.w) - Number(!!a.w) || Number(!a.k) - Number(!b.k)) : list.filter((i) => (now === 'look' ? !i.k || i.w : i.k === now))), [list, now]);
  const kind = now !== 'all' && now !== 'look' ? now : undefined, others = useMemo(() => (kind ? ORDER.filter((k) => k !== kind && rows.every((i) => as(i.o, k))) : []), [rows, kind]);
  const auto = autoValues(), code = useMemo(() => search(list, way, input.HUNT_START || auto.HUNT_START, input.HUNT_END || auto.HUNT_END), [list, way, input.HUNT_START, input.HUNT_END, auto]);
  return (
    <fieldset ref={top} className="min-w-0 scroll-mt-4 space-y-4 text-sm">
      <legend className="mb-3 text-[0.9375rem] font-semibold">Your indicators (IOCs)</legend>
      <p className="leading-relaxed text-fd-muted-foreground">Paste everything you have, or choose a .csv file. Addresses, domains, links, hashes, accounts, files and IDs can be mixed. We find them and say what each one is, and you can change that.</p>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { if (!e.dataTransfer.files.length) return setOver(false); e.preventDefault(); setOver(false); void take([...e.dataTransfer.files]); }}>
        <textarea ref={box} aria-label="Your indicators, mixed as you have them" value={typed} onChange={(e) => setTyped(e.target.value)} rows={7} spellCheck={false} autoComplete="off" autoCapitalize="off" autoCorrect="off" placeholder={'198.51.100.24\nbad[.]example[.]net\nhxxps://files.example.net/run.sh\n44d88612fea8a8f36de82e1278abb02f\n\nOr a whole report, or a .csv file'}
          className={`block max-h-96 w-full resize-y rounded-xl border px-3.5 py-2.5 font-mono text-base leading-relaxed outline-hidden placeholder:text-fd-muted-foreground/75 focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm ${over ? 'border-signal-ink bg-signal/10' : 'bg-fd-background'}`} />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={strong} disabled={!typed.trim()} onClick={() => { const r = add(typed); begin(); setLast([r]); if (!r.bad && r.items.length + r.twice) setTyped(''); }}>Find the indicators</button>
          <button type="button" className={button} onClick={() => picker.current?.click()}><FileUp aria-hidden className="size-4" />Choose a .csv file</button>
          <input ref={picker} type="file" multiple accept=".csv,.tsv,.txt,text/csv,text/plain" aria-label="Choose a .csv file with indicators" className="sr-only" tabIndex={-1} onChange={(e) => { void take([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>
      </div>
      <div ref={said} role="status" className="scroll-my-4 space-y-3 leading-relaxed empty:hidden">{last.map((r, i) => <Result key={i} r={r} n={list.length} />)}</div>
      {list.length > 0 && (
        <>
          <div className="overflow-hidden rounded-xl border bg-fd-background" data-own-list="">
            <div className="flex flex-wrap items-center gap-2 border-b bg-fd-card p-2">
              <label className="flex min-w-0 flex-1 items-center gap-2"><span className="sr-only">Show</span>
                <select value={now} onChange={(e) => { setShow(e.target.value as typeof show); setMost(MORE); }} className={`${select} w-full`}>
                  <option value="all">All {num(list.length)}</option>
                  {look > 0 && <option value="look">To look at ({num(look)})</option>}
                  {groups.map((g) => <option key={g.k} value={g.k}>{OWN[g.k].t} ({num(list.filter((i) => i.k === g.k).length)})</option>)}
                </select>
              </label>
              {kind && others.length > 0 && rows.length > 1 && (
                <select aria-label={`Change the type of all ${num(rows.length)}`} value="" onChange={(e) => { const k = e.target.value as OwnKind, all = new Set(rows.map(key)); setOwn(getOwn().map((x) => (all.has(key(x)) ? { o: x.o, k } : x))); setShow(k); }} className={`${select} w-full sm:w-44`}>
                  <option value="">Change all {num(rows.length)} to…</option>
                  {others.map((k) => <option key={k} value={k}>{OWN[k].one}</option>)}
                </select>
              )}
            </div>
            <ul className="max-h-96 divide-y overflow-y-auto overscroll-contain">
              {rows.slice(0, most).map((i) => <Row key={key(i)} i={i} change={(k) => put(i, k)} drop={() => setOwn(getOwn().filter((x) => key(x) !== key(i)))} />)}
              {rows.length > most && <li className="p-2"><button type="button" onClick={() => setMost(most + 100)} className="h-10 w-full cursor-pointer rounded-lg text-sm font-medium text-signal-ink hover:bg-fd-accent">Show more. {num(rows.length - most)} left</button></li>}
            </ul>
          </div>
          <p className="leading-relaxed text-fd-muted-foreground">Addresses and IDs are now in every search on this site that takes a list. For all the other types, use this search. It looks for everything in your list:</p>
          <div className="rounded-xl border bg-fd-background p-3" data-own-search="">
            <div role="group" aria-label="Where you search" className="mb-3 inline-flex rounded-lg border p-0.5">
              {(['defender', 'sentinel'] as const).map((w) => <button key={w} type="button" aria-pressed={way === w} onClick={() => setWay(w)} className={`h-8 cursor-pointer rounded-md px-3 text-sm font-medium ${way === w ? 'bg-fd-foreground text-fd-background' : 'text-fd-muted-foreground hover:text-fd-foreground'}`}>{w === 'defender' ? 'Defender XDR' : 'Sentinel'}</button>)}
            </div>
            {code ? (
              <>
                <div className="flex flex-wrap gap-2"><Copy text={() => code}>Copy the search</Copy><button type="button" className={button} onClick={() => download('my-indicators.kql', code, 'text/plain')}><Download aria-hidden className="size-4" />Save</button></div>
                <p className="mt-2 text-[0.8125rem] leading-relaxed text-fd-muted-foreground">It covers the hunt window under “Time, in UTC”, and shows when, where, who and what for each hit. Paste it {way === 'defender' ? 'in the Defender portal under Advanced hunting' : 'in Sentinel under Logs'}.</p>
                {way === 'sentinel' && code.length > RULE_LIMIT && <p className="mt-2 flex items-start gap-2 text-[0.8125rem] leading-relaxed"><TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-amber" />It’s too long for a scheduled rule, which takes {num(RULE_LIMIT)} characters. You can run it by hand.</p>}
                <details className="group mt-2">
                  <summary className="flex min-h-9 cursor-pointer items-center gap-1.5 font-medium text-signal-ink [&::-webkit-details-marker]:hidden">Look at it<ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" /></summary>
                  <pre tabIndex={0} className="mt-1 max-h-72 overflow-auto rounded-lg border bg-fd-card p-3 font-mono text-xs leading-relaxed"><code translate="no">{code.length > 6000 ? code.slice(0, 6000) + '\n… The copy has all of it.' : code}</code></pre>
                </details>
              </>
            ) : <p className="leading-relaxed text-fd-muted-foreground">Choose a type for at least one, and the search appears here.</p>}
          </div>
          <p className="leading-relaxed text-fd-muted-foreground">Scripts that block or switch something off never use this list. They take the single values in the boxes.</p>
          <button type="button" className={`${button} ${sure ? 'border-attack text-attack' : ''}`} onBlur={() => setSure(false)} onClick={() => (sure ? (setOwn([]), setLast([]), setSure(false)) : setSure(true))}><Trash2 aria-hidden className="size-4" />{sure ? 'Press again to remove all indicators' : 'Remove all indicators'}</button>
        </>
      )}
    </fieldset>
  );
}
