import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { MARK, STAGES, addSteps, bundle, eventOf, setMarks, stepOf, type Draft } from '../attacker';
import { span, stamp, type Big, type Notes } from '../big';
import { getSession } from '../session';
import { useCase } from '../case';
import type { Who } from '../clues';
import type { Finding, Mark } from '../types';
import { Button, plural } from './bits';
import './grid.css';

const nf = (n: number) => n.toLocaleString('en');
export function Pane({ title, children, end, onClose, no = 'Cancel' }: { title: string; no?: string; children: ReactNode; end: ReactNode; onClose: () => void }) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-fd-overlay backdrop-blur-xs" />
        <Dialog.Popup className="hg fixed inset-x-3 top-1/2 z-50 mx-auto max-h-[92dvh] max-w-2xl -translate-y-1/2 overflow-y-auto rounded-3xl border bg-fd-card p-5 shadow-2xl outline-hidden sm:p-6">
          <Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>
          {children}
          <div className="end"><Button look="quiet" onClick={onClose}>{no}</Button>{end}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export interface Told { text: string; stage: string; mark: '' | Mark }
export const StepForm = ({ v, set }: { v: Told; set: (p: Partial<Told>) => void }) => (
  <>
    <label>What the attacker did<input className="in" value={v.text} maxLength={400} onChange={(e) => set({ text: e.target.value })} /></label>
    <label>Stage<select className="in" value={v.stage} onChange={(e) => set({ stage: e.target.value })}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></label>
    <label>Mark<select className="in" value={v.mark} onChange={(e) => set({ mark: e.target.value as Told['mark'] })}><option value="">No mark</option><option value="sus">{MARK.sus}</option><option value="mal">{MARK.mal}</option></select></label>
  </>
);
const ALONE = 200;
type Way = 'steps' | 'one' | 'each';
/** Rows become entries on the attacker's timeline: bundled into steps, as one sentence, or one by one */
export function SendDialog({ b, rows, f, who, x, timed, where, onClose, onSent, onNone }: { b: Big; rows: number[]; f: Finding; who: Map<string, Who>; x: Notes; timed: boolean; where: string; onClose: () => void; onSent: (n: number) => void; onNone: () => void }) {
  const c = useCase()!, [way, setWay] = useState<Way>('steps'), [when, setWhen] = useState(''), [own, setOwn] = useState<Partial<Told>>({});
  const fresh = useMemo(() => rows.filter((i) => !x.on[i]), []), odd = useMemo(() => fresh.filter((i) => !x.fl[i] && !x.mk[i]).length, []), at = timed ? NaN : Date.parse(when + 'Z'), ready = timed || Number.isFinite(at);
  const ways = useMemo(() => {
    const ev = fresh.map((i) => { const e = eventOf(b, i, who); return timed ? e : { ...e, t: ready ? at : 0, end: ready ? at : 0 }; }).sort((a, z) => a.t - z.t), steps = bundle(ev, f, c.marks);
    if (!ev.length) return { steps, one: [], each: [] };
    const one = stepOf(ev, f, c.marks);
    if (new Set(steps.map((s) => s.stage)).size > 1) one.text = `${nf(ev.length)} actions${one.who ? ` by ${one.who}` : ''}`;
    return { steps, one: [one], each: ev.length <= ALONE ? ev.map((e) => stepOf([e], f, c.marks)) : [] } as Record<Way, Draft[]>;
  }, [at, who]);
  useEffect(() => { if (!fresh.length) onNone(); }, []);
  if (!fresh.length) return null;
  const l = ways[way], alone = l.length === 1, told: Told = { text: own.text ?? l[0].text, stage: own.stage ?? l[0].stage, mark: own.mark ?? l[0].mark ?? '' };
  const go = () => {
    const me = getSession().api?.me.name ?? '';
    addSteps(alone ? [{ ...l[0], text: told.text.trim() || l[0].text, stage: told.stage, mark: told.mark || undefined }] : l, me);
    if (alone && told.mark !== (l[0].mark ?? '')) setMarks(l[0].rows, told.mark || undefined, where);
    onSent(l.length);
  };
  const radio = (k: Way, t: string, s: string, off = false) => <label className={`o${off ? ' off' : ''}`}><input type="radio" name="way" checked={way === k} disabled={off} onChange={() => { setWay(k); setOwn({}); }} /><span>{t}<small>{s}</small></span></label>, old = rows.length - fresh.length;
  return (
    <Pane title={`Send ${plural(fresh.length, 'row')} to the timeline`} onClose={onClose} end={<Button look="main" disabled={!ready} onClick={go}>{alone ? 'Add it' : `Add ${nf(l.length)} ${way === 'steps' ? 'steps' : 'entries'}`}</Button>}>
      {timed && <p className="note">{span(Date.parse(ways.one[0].from), Date.parse(ways.one[0].to))} UTC</p>}
      {old > 0 && <p className="note">{plural(old, 'more row is', 'more rows are')} on it already and {old === 1 ? 'isn’t' : 'aren’t'} added twice.</p>}
      {odd > 0 && fresh.length > 1 && <p className="note"><strong className="font-semibold text-fd-foreground">{plural(odd, 'of these rows has', 'of these rows have')} no IOC of the attacker and no mark,</strong> so normal work may be among them.</p>}
      {!timed && <div className="form"><label>This result has no time. When did it happen, in UTC?<input className="in" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label></div>}
      {fresh.length > 1 && <div className="opts" role="radiogroup" aria-label="How to add them">{radio('steps', `As steps, ${nf(ways.steps.length)}`, 'Rows of the same kind, less than 10 minutes apart, become one step')}{radio('one', 'As one entry', 'With a sentence of your own')}{radio('each', 'Every row by itself', ways.each.length ? `${nf(fresh.length)} entries` : `For up to ${ALONE} rows`, !ways.each.length)}</div>}
      {alone ? <div className="form"><StepForm v={told} set={(p) => setOwn({ ...own, ...p })} /></div>
        : <ol className="prev">{l.slice(0, 300).map((s, i) => <li key={i}><time>{ready ? stamp(Date.parse(s.from)) : ''}</time><span className="[overflow-wrap:anywhere]">{s.text} {s.mark && <span className={`tag ${s.mark}`}>{MARK[s.mark]}</span>}</span><small>{nf(s.n)}</small></li>)}{l.length > 300 && <li><span /><span>And {nf(l.length - 300)} more</span></li>}</ol>}
    </Pane>
  );
}
