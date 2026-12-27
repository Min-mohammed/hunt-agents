import { useRef, useState, type ReactNode } from 'react';
import { CircleAlert, Crosshair, Download, FileUp, MessageSquareText, Pencil, Plus, Radio, RotateCw, Scissors, Search, Send, Trash2, Undo2, Users, type LucideIcon } from 'lucide-react';
import { copyText, download } from '../../copy';
import { pathOf } from '../../data';
import { toHref } from '../../router';
import { edit, log, now, setCase, uid, useCase } from '../case';
import { openFile, caseFile } from '../share';
import { indicatorsCsv, reportMarkdown, statusUpdate, timelineCsv } from '../report';
import { disconnect, useSession } from '../session';
import type { Case, EventKind } from '../types';
import { Button, Card, Choice, Title, plural, Entry } from './bits';
import { Connected, OtherCases, useReadOnly } from './gate';
import { Jobs, jobs } from './tasks';

const Section = ({ title, sub, children, right }: { title: string; sub?: ReactNode; children: ReactNode; right?: ReactNode }) => (
  <section className="mt-12"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold">{title}</h2>{sub && <p className="mt-1.5 max-w-[66ch] leading-relaxed text-fd-muted-foreground">{sub}</p>}</div>{right}</div><div className="mt-4">{children}</div></section>
);
function Update({ c, me }: { c: Case; me: string }) {
  const ro = useReadOnly();
  const [next, setNext] = useState<'30' | '60' | '120'>('60'), [text, setText] = useState<string | null>(null), [ok, setOk] = useState(false), shown = text ?? statusUpdate(c, me, Number(next));
  const copy = async () => { await copyText(shown); setOk(true); setTimeout(() => setOk(false), 1800); if (ro) return; edit(() => ({ lastUpdate: now() })); log('note', 'Status update written', { d: shown }); };
  return (
    <Card className="p-4 sm:p-6">
      <h2 className="flex items-center gap-2.5 text-lg font-semibold"><MessageSquareText aria-hidden className="size-5 text-signal-ink" />An update for people who don’t read logs</h2>
      <p className="mt-1 leading-relaxed text-fd-muted-foreground">It says only what this case can back up. Change it as you like, then send it yourself.</p>
      <textarea value={shown} onChange={(e) => setText(e.target.value)} aria-label="Status update" rows={Math.min(18, Math.max(9, shown.split('\n').length + 3))} className="mt-4 w-full resize-y rounded-xl border bg-fd-background p-3.5 text-base leading-relaxed outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-[0.9375rem]" />
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button look="main" big className="max-sm:w-full" onClick={() => void copy()}><Send aria-hidden className="size-4" />{ok ? 'Copied. Now send it' : 'Copy the update'}</Button>
        <span className="flex items-center gap-2.5 text-sm font-medium">Next one in<Choice label="Next update in" value={next} onChange={(v) => (setNext(v), setText(null))} items={[{ v: '30', t: '30 min' }, { v: '60', t: '1 h' }, { v: '120', t: '2 h' }]} /></span>
        {text !== null && <Button look="quiet" onClick={() => setText(null)}><RotateCw aria-hidden className="size-4" />Write it again from the case</Button>}
      </div>
    </Card>
  );
}
function Team({ c }: { c: Case }) {
  const ro = useReadOnly(), [v, setV] = useState(''), list = jobs(c).sort((a, b) => Number(a.done) - Number(b.done));
  const add = () => { if (!v.trim()) return; edit((x) => ({ tasks: [...x.tasks, { id: uid(), t: v.trim().slice(0, 200), who: '', done: false }] })); setV(''); };
  const start = ['Call incident response, the insurer and a lawyer', 'Tell management what is happening', 'Turn on logs that were off', 'Put somebody in charge of notes'].filter((t) => !ro && !c.tasks.some((x) => x.t === t));
  if (ro && !list.length) return null;
  return (
    <Section title="Who does what" sub={<>Tasks the console can’t do itself appear here when you confirm a name. If you need people, <a className="font-medium text-fd-foreground underline underline-offset-4" href={toHref(pathOf('first15', 'call-for-help-early'))}>call for help early</a>.</>}>
      {list.length > 0 && <Jobs list={list} names />}
      {!ro && <Entry className="mt-3 flex gap-2" onGo={add}><input value={v} onChange={(e) => setV(e.target.value)} aria-label="New task" placeholder="Add a task" className="h-11 min-w-0 flex-1 rounded-xl border bg-fd-card px-3.5 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm" /><Button disabled={!v.trim()} onClick={add}><Plus aria-hidden className="size-4" />Add</Button></Entry>}
      {start.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{start.map((t) => <button key={t} type="button" onClick={() => edit((x) => ({ tasks: [...x.tasks, { id: uid(), t, who: '', done: false }] }))} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-dashed px-3.5 text-start text-sm text-fd-muted-foreground hover:border-solid hover:bg-fd-card hover:text-fd-foreground"><Plus aria-hidden className="size-3.5 shrink-0" />{t}</button>)}</div>}
    </Section>
  );
}
const KIND: Record<EventKind, LucideIcon> = { case: Radio, hunt: Search, finding: Crosshair, board: Users, cut: Scissors, change: Scissors, check: Crosshair, undo: Undo2, watch: CircleAlert, note: Pencil };
function Timeline({ c }: { c: Case }) {
  const ro = useReadOnly(), [only, setOnly] = useState<'all' | 'changes' | 'notes'>('all'), [v, setV] = useState(''), [n, setN] = useState(30);
  const note = () => { if (v.trim()) log('note', v.trim().slice(0, 1000)); setV(''); };
  const l = [...c.log].reverse().filter((e) => only === 'all' || (only === 'notes' ? e.k === 'note' || e.k === 'finding' : ['cut', 'change', 'undo', 'watch'].includes(e.k)));
  return (
    <Section title="What happened, and when" sub={ro ? undefined : 'It fills itself in. Add what you saw or decided, so nobody has to remember it later.'} right={<Choice label="Show" value={only} onChange={setOnly} items={[{ v: 'all', t: 'Everything' }, { v: 'changes', t: 'Changes' }, { v: 'notes', t: 'Findings' }]} />}>
      {!ro && <Entry className="mb-4 flex gap-2" onGo={note}><input value={v} onChange={(e) => setV(e.target.value)} aria-label="New note" placeholder="Write a note" className="h-11 min-w-0 flex-1 rounded-xl border bg-fd-card px-3.5 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm" /><Button disabled={!v.trim()} onClick={note}><Pencil aria-hidden className="size-4" />Note it</Button></Entry>}
      <ol className="divide-y overflow-hidden rounded-2xl border bg-fd-card">
        {l.slice(0, n).map((e) => {
          const I = KIND[e.k];
          return <li key={e.id} className="grid grid-cols-[1.25rem_1fr] gap-x-3 px-4 py-3 sm:grid-cols-[1.25rem_1fr_auto] sm:px-5"><I aria-hidden className={`mt-0.5 size-4 ${e.bad ? 'text-attack' : 'text-fd-muted-foreground'}`} /><div className="min-w-0"><p className={`leading-snug font-medium [overflow-wrap:anywhere] ${e.bad ? 'text-attack' : ''}`}>{e.t}</p>{e.d && <p className="mt-0.5 line-clamp-3 text-sm leading-relaxed text-fd-muted-foreground [overflow-wrap:anywhere]">{e.d}</p>}</div><p className="num font-mono text-xs leading-6 text-fd-muted-foreground max-sm:col-start-2">{e.at.slice(0, 19).replace('T', ' ')} {e.who}</p></li>;
        })}
        {!l.length && <li className="px-5 py-6 text-center text-fd-muted-foreground">Nothing yet.</li>}
      </ol>
      {l.length > n && <Button look="quiet" className="mt-2" onClick={() => setN(n + 100)}>Show more of {l.length}</Button>}
    </Section>
  );
}
function Files({ c }: { c: Case }) {
  const ro = useReadOnly(), [msg, setMsg] = useState(''), [sure, setSure] = useState(false), pick = useRef<HTMLInputElement>(null), stem = `${c.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'case'}-${now().slice(0, 10)}`;
  const files: [string, string, () => void][] = [
    ['Report', 'Names, findings, changes and timeline, as Markdown', () => download(`${stem}-report.md`, reportMarkdown(c), 'text/markdown')],
    ['Timeline', 'Every event with its request ID, as CSV', () => download(`${stem}-timeline.csv`, '\ufeff' + timelineCsv(c), 'text/csv')],
    ['Indicators', 'Names, IDs and addresses, as CSV', () => download(`${stem}-indicators.csv`, '\ufeff' + indicatorsCsv(c), 'text/csv')],
    ['Case file', 'The whole case, for a colleague’s console or the next shift', () => (download(`${stem}-case.json`, caseFile(c), 'application/json'), ro || log('case', 'Case file saved'))],
  ];
  return (
    <Section title="Take it with you" sub="There is no server, so the case lives in this browser and travels as a file. Two people can work on their own copies and merge them here.">
      <ul className="divide-y overflow-hidden rounded-2xl border bg-fd-card">
        {files.map(([t, d, go]) => <li key={t}><button type="button" onClick={go} className="flex min-h-15 w-full cursor-pointer items-center gap-3.5 px-4 py-3 text-start hover:bg-fd-accent sm:px-5"><Download aria-hidden className="size-5 shrink-0 text-fd-muted-foreground" /><span><span className="font-medium">{t}</span><span className="block text-sm text-fd-muted-foreground">{d}</span></span></button></li>)}
        {!ro && <li><button type="button" onClick={() => pick.current?.click()} className="flex min-h-15 w-full cursor-pointer items-center gap-3.5 px-4 py-3 text-start hover:bg-fd-accent sm:px-5"><FileUp aria-hidden className="size-5 shrink-0 text-fd-muted-foreground" /><span><span className="font-medium">Merge a colleague’s case file</span><span className="block text-sm text-fd-muted-foreground">Keeps the later decision, and everything in both timelines</span></span></button></li>}
      </ul>
      <input ref={pick} type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setMsg(openFile(await f.text(), f.name)); }} />
      {msg && <p role="status" className="mt-3 rounded-xl bg-fd-muted px-3.5 py-2.5 leading-relaxed">{msg}</p>}
      <div className="mt-8 flex flex-wrap items-center gap-3 border-t pt-5">
        {sure ? <><p className="leading-relaxed"><strong className="font-semibold">Save the case file first.</strong> Deleting removes the case from this browser for good. It changes nothing in your tenant.</p><Button look="danger" onClick={() => (setCase(null), disconnect())}>Delete the case</Button><Button look="quiet" onClick={() => setSure(false)}>Keep it</Button></> : <Button look="quiet" className="-ms-4" onClick={() => setSure(true)}><Trash2 aria-hidden className="size-4" />Close and delete this case</Button>}
      </div>
    </Section>
  );
}
export function Report() {
  const c = useCase(), { api } = useSession();
  if (!c) return <Connected />;
  return (
    <>
      <Title sub={`${plural(c.log.length, 'event')} so far. Everything you do here is written down with the time, your name and Microsoft’s request ID.`}>Report</Title>
      <Update c={c} me={api?.me.name ?? ''} />
      <Team c={c} />
      <Timeline c={c} />
      <Files c={c} />
      <OtherCases className="mt-8" />
    </>
  );
}
