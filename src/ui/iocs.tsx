import { useMemo, useState, type ReactNode } from 'react';
import { CodeBlock, Pre } from 'fumadocs-ui/components/codeblock';
import { Check, Clipboard, Download, Search, TriangleAlert } from 'lucide-react';
import { copyText, download } from '../copy';
import { FIRST, KINDS, RULE_LIMIT, SURE, TOOLS, WARN, ageOf, choose, csv, defang, kql, raw, rowsOf, usable, type Filter, type IocData, type KindId, type Row, type ToolId, type Way } from '../iocs';
import { absolute } from '../seo';
import { useHydrated } from '../state';
import { Rate } from './feedback';

const button = 'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border bg-fd-card px-3.5 text-sm font-medium hover:bg-fd-accent disabled:cursor-default disabled:opacity-50';
const strong = 'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-fd-foreground px-3.5 text-sm font-semibold text-fd-background hover:opacity-90 disabled:cursor-default disabled:opacity-50';
const field = 'h-10 w-full rounded-lg border bg-fd-background px-2.5 text-base sm:text-sm';
const num = (n: number) => n.toLocaleString('en-US');
const WEB = new Set<KindId>(['ip', 'range', 'domain', 'url']), MORE = 50, PREVIEW = 40;

function Copy({ text, children, className = button, label, disabled }: { text: () => string; children?: string; className?: string; label?: string; disabled?: boolean }) {
  const [done, setDone] = useState(false);
  return <button type="button" disabled={disabled} aria-label={done ? 'Copied' : label} className={className} onClick={() => void copyText(text()).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)))}>{done ? <Check aria-hidden className="size-4" /> : <Clipboard aria-hidden className="size-4" />}{children && (done ? 'Copied' : children)}</button>;
}
const Tag = ({ children, tone = '' }: { children: ReactNode; tone?: string }) => <span className={`rounded-md border px-1.5 py-0.5 text-xs leading-tight font-medium ${tone || 'text-fd-muted-foreground'}`}>{children}</span>;
const AMBER = 'border-amber/40 bg-amber/5';

function Line({ r, d, now }: { r: Row; d: IocData; now: number }) {
  const { age, days } = ageOf(r, now), web = WEB.has(r.k), on = r.l ?? r.d;
  return (
    <li className="px-4 py-3 sm:px-5" data-ioc={r.k}>
      <div className="flex items-start gap-2">
        <code translate="no" className="min-w-0 flex-1 py-1 font-mono text-[0.8125rem] leading-relaxed break-all">{web ? defang(raw(r.v)) : r.v}</code>
        <Copy text={() => raw(r.v)} label={`Copy ${web ? defang(raw(r.v)) : r.v}`} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground" />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <Tag>{KINDS[r.k].one}</Tag>
        {r.f.map((t) => <Tag key={t}>{TOOLS[t]}</Tag>)}
        <Tag tone={r.c === 2 ? 'border-signal-ink/40 text-signal-ink' : r.c <= 0 ? AMBER : ''}>{r.c === -1 ? SURE[-1] : `${SURE[r.c]} confidence`}</Tag>
        {age === 'old' && <Tag tone={AMBER}>Old: {num(days!)} days. {r.k === 'ip' || r.k === 'range' ? 'The address may be somebody else’s by now' : 'It may be somebody else’s by now'}</Tag>}
        {age === 'aging' && <Tag tone={AMBER}>Getting old: {days} days</Tag>}
        {age === 'unknown' && <Tag tone={AMBER}>No date known</Tag>}
      </div>
      {(r.n || r.g) && <p className="mt-1.5 text-sm leading-relaxed">{r.n && (/[.!?]$/.test(r.n) ? r.n : r.n + '.')}{r.g?.map((g) => <span key={g} className="text-fd-muted-foreground"> {WARN[g]}.</span>)}</p>}
      <p className="mt-1 text-sm leading-relaxed text-fd-muted-foreground">
        {r.l ? `Last seen ${r.l}. ` : on ? `Reported ${on}. ` : ''}Source: {r.s.map((i, n) => { const s = d.sources[i]; return <span key={i}>{n > 0 && ', '}<a href={s.u} title={s.t || undefined} target="_blank" rel="noreferrer nofollow" className="text-fd-foreground underline underline-offset-4">{s.p}</a></span>; })}{r.m ? ` and ${r.m} more` : ''}. {r.h === 2 ? 'Compared with the original.' : r.h === 1 ? 'A sample of this report was compared with the original.' : 'Taken from a collection, not compared with the original.'}
      </p>
    </li>
  );
}

export function Iocs({ d }: { d: IocData }) {
  const [f, setF] = useState<Filter>(FIRST), [way, setWay] = useState<Way>('lists'), [shared, setShared] = useState(false), [shown, setShown] = useState(MORE);
  // the page is made on a build server, so the age counts from the day of the list until the browser knows better
  const ready = useHydrated(), now = useMemo(() => (ready ? Date.now() : Date.parse(d.date)), [ready, d.date]);
  const all = useMemo(() => rowsOf(d), [d]), rows = useMemo(() => choose(all, f, d, now), [all, f, d, now]);
  const set = (x: Partial<Filter>) => { setF((o) => ({ ...o, ...x })); setShown(MORE); };
  // how many there are behind each choice, with the other choices as they are
  const counts = useMemo(() => {
    const tool: Partial<Record<ToolId, number>> = {}, kind: Partial<Record<KindId, number>> = {}, sure: Record<number, number> = {};
    for (const r of choose(all, { ...f, tool: '' }, d, now)) for (const t of r.f) tool[t] = (tool[t] ?? 0) + 1;
    for (const r of choose(all, { ...f, kind: '' }, d, now)) kind[r.k] = (kind[r.k] ?? 0) + 1;
    for (const r of choose(all, { ...f, sure: [2, 1, 0], screens: true }, d, now)) sure[r.c] = (sure[r.c] ?? 0) + 1;
    return { tool, kind, sure };
  }, [all, f, d, now]);
  const made = useMemo(() => kql(rows, d, { tool: f.tool, way, shared, now, page: absolute('/playbook/iocs') }), [rows, d, f.tool, way, shared, now]);
  const sharedHere = useMemo(() => rows.filter((r) => r.g?.includes('shared')).length, [rows]), vague = made.left.length - (shared ? 0 : sharedHere);
  const lines = useMemo(() => made.code.trimEnd().split('\n'), [made.code]), name = `${f.tool || 'ai-agent'}-indicators-${d.date}`;
  const box = (label: string, n: number | undefined, on: boolean, flip: () => void) => <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={flip} className="size-4 shrink-0 accent-(--signal-ink)" />{label}{n !== undefined && <span className="num text-fd-muted-foreground">{num(n)}</span>}</label>;
  return (
    <div className="not-prose my-7 overflow-hidden rounded-2xl border bg-fd-card" data-iocs="">
      <section aria-label="Choose" className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">Tool
            <select value={f.tool} onChange={(e) => set({ tool: e.target.value as ToolId | '' })} className={`mt-1.5 font-normal ${field}`}>
              <option value="">All tools</option>
              {(Object.keys(TOOLS) as ToolId[]).map((t) => <option key={t} value={t}>{TOOLS[t]} ({num(counts.tool[t] ?? 0)})</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">Kind of trace
            <select value={f.kind} onChange={(e) => set({ kind: e.target.value as KindId | '' })} className={`mt-1.5 font-normal ${field}`}>
              <option value="">All kinds</option>
              {(Object.keys(KINDS) as KindId[]).map((k) => <option key={k} value={k}>{KINDS[k].t} ({num(counts.kind[k] ?? 0)})</option>)}
            </select>
          </label>
        </div>
        <label className="relative mt-3 block"><span className="sr-only">Search the indicators</span><Search aria-hidden className="pointer-events-none absolute start-3 top-3 size-4 text-fd-muted-foreground" />
          <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} spellCheck={false} autoComplete="off" autoCapitalize="off" placeholder="Search for an address, a file name, a source" className={`ps-9 ${field}`} />
        </label>
        <fieldset className="mt-3"><legend className="text-sm font-semibold">How sure the sources are</legend>
          <div className="flex flex-wrap gap-x-5">{([2, 1, 0] as const).map((c) => <span key={c}>{box(SURE[c], counts.sure[c] ?? 0, f.sure.includes(c), () => set({ sure: f.sure.includes(c) ? f.sure.filter((x) => x !== c) : [...f.sure, c] }))}</span>)}
            {box('Servers where only the tool’s screen was seen', counts.sure[-1] ?? 0, f.screens, () => set({ screens: !f.screens }))}
            {box('Leave out old addresses', undefined, f.recent, () => set({ recent: !f.recent }))}</div>
        </fieldset>
      </section>

      <section aria-label="Copy" className="border-t p-4 sm:p-5">
        <p aria-live="polite" className="text-base font-semibold"><span className="num">{num(rows.length)}</span> {rows.length === 1 ? 'indicator matches' : 'indicators match'}</p>
        <div role="group" aria-label="What to copy" className="mt-3 grid grid-cols-3 gap-1 rounded-xl border bg-fd-background p-1">
          {([['lists', 'Only the lists'], ['defender', 'Search for Defender'], ['sentinel', 'Search for Sentinel']] as [Way, string][]).map(([w, t]) => <button key={w} type="button" aria-pressed={way === w} onClick={() => setWay(w)} className={`min-h-10 cursor-pointer rounded-lg px-2 text-sm leading-tight font-medium ${way === w ? 'bg-fd-foreground text-fd-background' : 'text-fd-muted-foreground hover:text-fd-foreground'}`}>{t}</button>)}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-fd-muted-foreground">{way === 'lists' ? 'One let statement for each kind of trace, to paste above your own query.' : `The same lists, with a ready search over the tables of ${way === 'defender' ? 'Defender XDR' : 'Microsoft Sentinel'} below them.`}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Copy text={() => made.code} className={strong} disabled={!made.values}>Copy as KQL</Copy>
          <Copy text={() => rows.map((r) => usable(r, d, shared)).filter(Boolean).join('\n') + '\n'} disabled={!made.values}>Copy as plain list</Copy>
          <button type="button" className={button} disabled={!rows.length} onClick={() => download(`${name}.csv`, '\ufeff' + csv(rows, d, now), 'text/csv')}><Download aria-hidden className="size-4" />Download .csv with sources</button>
        </div>
        {sharedHere > 0 && <div className="mt-2">{box('Also copy shared addresses (Tor, VPN, Cloudflare)', sharedHere, shared, () => setShared(!shared))}</div>}
        {made.values > 0 && <p className="mt-2 text-sm leading-relaxed text-fd-muted-foreground"><span className="num">{num(made.values)}</span> values, <span className="num">{num(made.code.length)}</span> characters.{vague > 0 && ` ${num(vague)} ${vague === 1 ? 'isn’t' : 'aren’t'} in it, because a search for ${vague === 1 ? 'it' : 'them'} would find ordinary things.`}</p>}
        {(made.old > 0 || made.code.length > RULE_LIMIT) && (
          <div className={`mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${AMBER}`}><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber" />
            <div className="space-y-1.5">
              {made.old > 0 && <p><strong className="font-semibold">{num(made.old)} of these {made.old === 1 ? 'is' : 'are'} old.</strong> Addresses get new owners, so a hit may be harmless today. They’re still worth a search in logs from that time.</p>}
              {made.code.length > RULE_LIMIT && <p><strong className="font-semibold">Too long for a scheduled rule in Sentinel,</strong> which takes 10,000 characters. Use it in a search by hand, choose fewer, or upload the .csv as a watchlist.</p>}
            </div>
          </div>
        )}
        {made.values > 0 && (
          <div className="mt-3" data-kql="">
            <CodeBlock title={lines.length > PREVIEW ? `KQL: the first ${PREVIEW} of ${num(lines.length)} lines` : 'KQL'} allowCopy={false} viewportProps={{ className: 'max-h-[min(22rem,50dvh)]', tabIndex: 0, 'aria-label': 'The KQL to copy' }}><Pre><code translate="no">{lines.slice(0, PREVIEW).map((l, i) => [<span key={i} className="line" style={l.startsWith('//') ? { color: 'var(--color-fd-muted-foreground)' } : undefined}>{l}</span>, '\n'])}</code></Pre></CodeBlock>
            <Rate id="iocs/kql" what="query" className="-mt-1 px-1" />
          </div>
        )}
      </section>

      <section aria-label="The indicators" className="border-t">
        {rows.length ? <ul className="divide-y">{rows.slice(0, shown).map((r) => <Line key={`${r.k}|${r.v}|${r.f}`} r={r} d={d} now={now} />)}</ul> : <p className="px-5 py-8 text-center text-[0.9375rem] text-fd-muted-foreground">Nothing matches. That isn’t proof that a value is harmless.</p>}
        {rows.length > shown && <div className="flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-5"><span className="text-sm text-fd-muted-foreground">{num(shown)} of {num(rows.length)}</span><button type="button" className={button} onClick={() => setShown(shown + 2 * MORE)}>Show more</button></div>}
      </section>
    </div>
  );
}
