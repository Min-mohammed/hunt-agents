import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { copyText, download } from '../../copy';
import { router, toHref } from '../../router';
import { MARK, STAGES, addSteps, dropSteps, ours, patchStep, putBack, setMarks, setPick, setSee, type Ours } from '../attacker';
import { cell, day, hm, span, stamp, weekday } from '../big';
import { useCase } from '../case';
import { HUNTS } from '../hunts';
import { useSession } from '../session';
import type { Step } from '../types';
import { Button, Title, plural, utc } from './bits';
import { Connected, useReadOnly } from './gate';
import { Tag, useToast } from './grid';
import { Pane, StepForm, type Told } from './send';

const H = 36e5, ms = (iso: string) => Date.parse(iso), nf = (n: number) => n.toLocaleString('en');
type Item = { s: Step; us?: undefined; a: number; z: number } | { s?: undefined; us: Ours; a: number; z: number };
interface Burst { a: number; z: number; l: Item[] }
/** What happened with less than two hours between, belongs together */
function bursts(l: Item[]): Burst[] {
  const out: Burst[] = [];
  for (const x of l) { const b = out.at(-1); if (b && x.a - b.z < 2 * H) { b.l.push(x); b.z = Math.max(b.z, x.z); } else out.push({ a: x.a, z: x.z, l: [x] }); }
  return out;
}
const pause = (x: number) => { const m = Math.round(x / 6e4), h = Math.floor(m / 60); return h >= 48 ? `${Math.floor(h / 24)} days` : h ? `${h} h ${m % 60} min` : `${m} min`; };

function Lanes({ l, zoom, onPick }: { l: Item[]; zoom?: Burst; onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0);
  useLayoutEffect(() => { const ro = new ResizeObserver(() => setW((box.current?.clientWidth ?? 28) - 28)); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  const left = w < 560 ? 124 : 150, rows = STAGES.filter((s) => l.some((x) => x.s?.stage === s)), lh = 26, top = 24, h = top + rows.length * lh + 24, first = l[0].a, end = l.reduce((a, x) => Math.max(a, x.z), 0);
  const t0 = zoom || end - first < 24 * H ? first - 3e5 : Math.floor(first / (24 * H)) * 24 * H, t1 = end + (zoom || end - first < 24 * H ? 3e5 : 2 * H), x = (t: number) => left + ((t - t0) / (t1 - t0)) * (w - left - 8);
  const size = [3e5, 6e5, 9e5, 18e5, H, 2 * H, 6 * H, 12 * H, 24 * H, 48 * H, 168 * H].find((s) => (t1 - t0) / s <= (w < 560 ? 3 : 7)) ?? 720 * H, out: ReactNode[] = [];
  for (let t = Math.ceil(t0 / size) * size; t < t1; t += size) { const at = x(t); out.push(<line key={`l${t}`} x1={at} x2={at} y1={top - 4} y2={h - 22} stroke="var(--color-fd-border)" />); if (at < w - 92) out.push(<text key={`t${t}`} x={at + 3} y={h - 6}>{size >= 24 * H ? day(t) : stamp(t)}</text>); }
  rows.forEach((r, i) => { const y = top + i * lh; out.push(<text key={r} x="0" y={y + 17}>{r}</text>, <line key={`u${r}`} x1={left} x2={w} y1={y + lh} y2={y + lh} stroke="var(--color-fd-border)" />); for (const { s, a, z } of l) if (s?.stage === r) { const p = x(a), b = Math.max(10, x(z) - p); out.push(<rect key={s.id} className={`s ${s.no ? 'no ' : ''}${s.mark ?? ''}`} x={Math.min(p, w - b)} y={y + 6} width={b} height="14" rx="4" onClick={() => onPick(s.id)}><title>{`${span(a, z)}: ${s.text}`}</title></rect>); } });
  let was = -99; l.forEach(({ us, a }, i) => { if (!us) return; const at = x(a); out.push(<line key={`c${i}`} className="us" x1={at} x2={at} y1={top - 6} y2={h - 22}><title>{us.text}</title></line>); if (at - was > 60) { out.push(<text key={`d${i}`} x={Math.min(at, w - 2)} y="13" textAnchor={at > w - 60 ? 'end' : 'middle'} style={{ fill: 'var(--sky)' }}>Us</text>); was = at; } });
  return <div ref={box} className="lanes">{w > 200 && <svg viewBox={`0 0 ${w} ${h}`} height={h} role="img" aria-label="The steps by stage and time">{out}</svg>}</div>;
}
function Form({ s, onClose }: { s?: Step; onClose: () => void }) {
  const { api } = useSession(), [when, setWhen] = useState((s?.from ?? new Date().toISOString()).slice(0, 16)), [v, set] = useState<Told>({ text: s?.text ?? '', stage: s?.stage ?? 'Other', mark: s?.mark ?? '' }), t = ms(when + 'Z'), ok = v.text.trim() && Number.isFinite(t);
  const go = () => {
    const from = new Date(t).toISOString(), text = v.text.trim(), mark = v.mark || undefined;
    if (!s) addSteps([{ from, to: from, n: 0, bad: 0, stage: v.stage, text, who: '', ip: '', mark, rows: [] }], api?.me.name ?? '');
    else { patchStep(s.id, { text, stage: v.stage, mark, ...(s.hunt ? {} : { from, to: from }) }); if (mark !== s.mark && s.rows.length) setMarks(s.rows, mark, 'On the attacker’s timeline'); }
    onClose();
  };
  return <Pane title={s ? 'Edit this step' : 'Add something you saw elsewhere'} onClose={onClose} end={<Button look="main" disabled={!ok} onClick={go}>{s ? 'Save' : 'Add it'}</Button>}><div className="form">{!s?.hunt && <label>When, in UTC<input className="in" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>}<StepForm v={v} set={(p) => set({ ...v, ...p })} /></div></Pane>;
}
const md = (s: string) => s.replace(/[\\`|[\]<]/g, '\\$&').replace(/\s+/g, ' ');

/** Everything the attacker did, step by step, with what we did in between */
export function Timeline() {
  const c = useCase(), ro = useReadOnly(), { say, toast } = useToast(), [zoom, setZoom] = useState<number | null>(null), [withUs, setWithUs] = useState(true), [form, setForm] = useState<Step | 'new' | null>(null), flash = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(flash.current), []);
  if (!c) return <Connected why="The attacker’s timeline belongs to a case. Connect your tenant, or practice on one that is made up." />;
  const steps = c.steps ?? [], our = ours(c), items = [...steps.map((s): Item => ({ s, a: ms(s.from), z: ms(s.to) })), ...(withUs && steps.length ? our.map((us): Item => ({ us, a: ms(us.from), z: ms(us.to) })) : [])].sort((a, b) => a.a - b.a), all = bursts(items), z = zoom === null ? undefined : all[zoom], shown = z ? [z] : all;
  const cut = our.find((o) => !/^Undid/.test(o.text)), late = (s: Step) => !s.no && !!cut && s.from > cut.from, name = (x: Item): string[] => (x.s ? [utc(x.s.from), utc(x.s.to), x.s.stage, x.s.mark ? MARK[x.s.mark] : '', x.s.text, x.s.who, x.s.ip, x.s.n ? String(x.s.n) : '', x.s.hunt ? (HUNTS[x.s.hunt]?.t ?? x.s.hunt) : 'Added by hand'] : [utc(x.us.from), utc(x.us.to), 'Us', '', [x.us.text, x.us.d].filter(Boolean).join(': '), '', '', '', '']);
  const HEAD = ['From (UTC)', 'To (UTC)', 'Stage', 'Mark', 'What happened', 'Identity', 'Address', 'Rows', 'Found with'];
  const jump = (id: string) => { const el = document.getElementById(`step-${id}`); if (!el) return; el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el.classList.add('flash'); flash.current = setTimeout(() => el.classList.remove('flash'), 1600); };
  const rows = (s: Step) => { setSee({ hunt: s.hunt!, src: s.src!, t: `Behind the step “${s.text.length > 40 ? s.text.slice(0, 39) + '…' : s.text}”`, sigs: new Set(s.rows) }); void router.push(`/console/hunt#${s.hunt}`); };
  const has = (s: Step) => !!s.hunt && c.findings.some((f) => f.hunt === s.hunt && f.src === s.src && f.state === 'hit');
  return (
    <div className="hg">
      <Title sub={steps.length ? `${plural(steps.length, 'step')} from ${plural(steps.reduce((a, s) => a + s.n, 0), 'log row')}, ${span(ms(steps[0].from), Math.max(...steps.map((s) => ms(s.to))))}. All times in UTC.` : 'Everything the attacker did, step by step, with your own cuts in between.'}>Attacker timeline</Title>
      <div className="tools flat !pt-0">
        {all.length > 1 && <div className="seg" role="radiogroup" aria-label="Part of the timeline"><button type="button" role="radio" aria-checked={!z} onClick={() => setZoom(null)}>Everything</button>{all.map((b, i) => <button key={b.a} type="button" role="radio" aria-checked={zoom === i} onClick={() => setZoom(i)}>{stamp(b.a)}</button>)}</div>}
        <span className="gap" />
        {our.length > 0 && steps.length > 0 && <label className="tick"><input type="checkbox" checked={withUs} onChange={(e) => { setWithUs(e.target.checked); setZoom(null); }} />Show what we did</label>}
        {!ro && <button type="button" className="btn" onClick={() => setForm('new')}>Add by hand</button>}
        {steps.length > 0 && <><button type="button" className="btn" onClick={() => void copyText([`| ${HEAD.join(' | ')} |`, `|${' --- |'.repeat(HEAD.length)}`, ...items.map((x) => `| ${name(x).map(md).join(' | ')} |`)].join('\n')).then(() => say('Timeline copied as a table'), () => say('The browser didn’t allow copying here.'))}>Copy for the report</button>
          <button type="button" className="btn" onClick={() => { download('attacker-timeline.csv', '\ufeff' + [HEAD, ...items.map(name)].map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv'); say('Timeline exported'); }}>Export CSV</button>
          <button type="button" className="btn" onClick={() => { setPick(undefined); void router.push('/console/reached'); }}>What they reached</button></>}
      </div>
      {!items.length ? (
        <div className="rounded-2xl border bg-fd-card px-5 py-8 leading-relaxed"><p className="text-lg font-semibold">Nothing on it yet</p><p className="mt-1 max-w-[62ch] text-fd-muted-foreground">Open a result under Hunt, tick the rows that belong to the attacker and press “Send to timeline”.</p><a href={toHref('/console/hunt')} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-signal px-4 text-sm font-semibold text-on-signal">Go to Hunt</a></div>
      ) : (
        <>
          <Lanes l={z ? z.l : items} zoom={z} onPick={jump} />
          {shown.map((b, i) => (
            <section key={b.a}>
              {i > 0 && <p className="pause">Nothing for {pause(b.a - shown[i - 1].z)}</p>}
              <div className="burst"><h2>{weekday(b.a)} {day(b.a)}</h2><span>{hm(b.a)} to {day(b.a) === day(b.z) ? hm(b.z) : stamp(b.z)}, {b.l.every((x) => x.us) ? 'only what we did' : plural(b.l.filter((x) => x.s).length, 'step')}</span></div>
              <ol className="steps">
                {b.l.map((x, k) => x.us
                  ? <li key={`u${k}`} className="st us"><time>{hm(x.a)}</time><span className="phase"><i />Us</span><div className="w"><h3>{x.us.text}</h3>{x.us.d && <p className="d">{x.us.d}</p>}</div></li>
                  : <li key={x.s.id} id={`step-${x.s.id}`} className="st"><time>{x.z - x.a > 6e4 ? `${hm(x.a)} to ${hm(x.z)}` : x.s.from.slice(11, 19)}</time><span className="phase"><i className={`${x.s.no ? 'no ' : ''}${x.s.mark ?? ''}`} />{x.s.stage}</span>
                    <div className="w"><h3>{x.s.text}<Tag m={x.s.mark} /></h3><p className="d">{[x.s.who, x.s.ip, x.s.hunt ? `${plural(x.s.n, 'row')}${x.s.bad && !x.s.no ? `, ${nf(x.s.bad)} refused or failed` : ''}` : 'Added by hand'].filter(Boolean).join(' · ')}</p>{late(x.s) && <p className="warn">After your first cut, and it worked</p>}</div>
                    <div className="a">{has(x.s) && <button type="button" className="btn quiet" onClick={() => rows(x.s)}>Show rows</button>}{!ro && <><button type="button" className="btn quiet" onClick={() => setForm(x.s)}>Edit</button><button type="button" className="btn quiet" onClick={() => { const gone = dropSteps([x.s.id]); setZoom(null); say('Removed from the timeline', 'Undo', () => putBack(gone)); }}>Remove</button></>}</div></li>)}
              </ol>
            </section>
          ))}
        </>
      )}
      {form && <Form s={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
      {toast}
    </div>
  );
}
