import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { ArrowRight, ArrowUp, BotMessageSquare, Check, CheckCheck, ChevronDown, CircleAlert, ClipboardPaste, Copy as CopyIcon, Loader, Settings2, Square, SquarePen, TriangleAlert, X } from 'lucide-react';
import { copyText } from '../../copy';
import { useCase, uid } from '../../console/case';
import { inScope } from '../../console/engine';
import { signs } from '../../console/identities';
import { getSession, useSession } from '../../console/session';
import { Button, CopyButton, ago, plural } from '../../console/ui/bits';
import type { Case } from '../../console/types';
import { ask, clear, follow, getDesk, halt, setDesk, task, useDesk } from '../desk';
import { checkKql } from '../kql';
import { TASKS } from '../rules';
import type { Card, Msg } from '../types';
import { CardView } from './cards';
import { Text } from './say';
import { Setup } from './setup';

type Offer = keyof typeof TASKS;
/** What helps most right now comes first. Worked out once per change of the case, because the box to type in draws this again with every letter. */
let last: { c: Case; mi: unknown; l: Offer[] } | undefined;
export function offers(c: Case): Offer[] {
  const mi = getSession().mi;
  if (last?.c !== c || last.mi !== mi) last = { c, mi, l: rank(c) };
  return last.l;
}
function rank(c: Case): Offer[] {
  const hits = c.findings.filter((f) => f.state === 'hit'), open = hits.filter((f) => !f.verdict).length, sure = c.entities.filter((e) => inScope(e) && e.kind !== 'ip'), uncut = sure.filter((e) => !c.cuts.some((k) => k.target === e.id && k.ran && k.state !== 'undone')).length, ran = c.cuts.some((k) => k.ran && k.state !== 'undone');
  if (!hits.length) return ['first', 'iocs'];
  const mi: Offer[] = signs(c, getSession().mi?.list ?? []).size ? ['identities'] : [];
  if (ran && !uncut) return ['missed', 'focus', ...(open ? ['judge' as const] : []), ...mi, 'cuts', 'iocs'];
  if (uncut) return ['cuts', ...mi, 'focus', ...(open ? ['judge' as const] : []), 'missed', 'iocs'];
  return ['focus', ...(open ? ['judge' as const] : []), ...mi, 'cuts', 'missed', 'iocs'];
}
const start = (o: Offer) => (o === 'iocs' ? setDesk({ open: true, view: 'talk', draft: PASTE }) : void task(o));
/** A mark that turns the box at the bottom into the one for pasting a text */
export const PASTE = '\u0000paste';
function Offers({ list, big }: { list: Offer[]; big?: boolean }) {
  const { busy } = useDesk(), s = useSession();
  if (big) return <ul className="mt-5 divide-y overflow-hidden rounded-2xl border bg-fd-card">{list.map((o) => <li key={o}><button type="button" disabled={busy || !!s.sweep} onClick={() => start(o)} className="flex min-h-15 w-full cursor-pointer items-center gap-3 px-4 py-3 text-start hover:bg-fd-accent disabled:opacity-60"><span className="min-w-0 flex-1"><span className="block leading-snug font-semibold">{TASKS[o].t}</span><span className="mt-0.5 block text-sm leading-snug text-fd-muted-foreground">{TASKS[o].d}</span></span><ArrowRight aria-hidden className="size-4 shrink-0 text-fd-muted-foreground" /></button></li>)}</ul>;
  return <ul className="flex gap-2 overflow-x-auto px-4 pb-2.5 [scrollbar-width:none] sm:px-5">{list.map((o) => <li key={o} className="shrink-0"><button type="button" disabled={busy || !!s.sweep} onClick={() => start(o)} className="min-h-10 cursor-pointer rounded-xl border bg-fd-card px-3 text-sm font-medium whitespace-nowrap hover:bg-fd-accent disabled:opacity-50">{TASKS[o].t}</button></li>)}</ul>;
}
/** The console's own check of an answer. It counts and compares, and has no opinion. */
function Checked({ m }: { m: Msg }) {
  const r = m.review, bad: string[] = [];
  if (!r) return null;
  if (r.claims) bad.push(`It writes “${r.claims.trim()}”. It can’t do that, and it didn’t. What was really cut is on the Contain page.`);
  if (r.badRefs.length) bad.push(`It points to ${r.badRefs.join(', ')}, which ${r.badRefs.length > 1 ? 'don’t' : 'doesn’t'} exist.`);
  if (r.strange.length) bad.push(`${r.strange.join(', ')} ${r.strange.length > 1 ? 'aren’t' : 'isn’t'} anywhere in your case. Don’t act on ${r.strange.length > 1 ? 'them' : 'it'}.`);
  if (r.numbers.length) bad.push(`I couldn’t find ${r.numbers.map((n) => `“${n}”`).join(', ')} in the results. Count again before you pass ${r.numbers.length > 1 ? 'them' : 'it'} on.`);
  if (bad.length) return <div className="flex items-start gap-2 text-sm leading-relaxed text-amber"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /><p>{bad.join(' ')}</p></div>;
  if (r.refs) return <p className="flex items-start gap-2 text-sm leading-relaxed text-fd-muted-foreground"><CheckCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />It points to {r.refs === 1 ? 'one row, and it exists. Press it to read it.' : `${r.refs} rows, and they all exist. Press one to read it.`}</p>;
  if (m.text.length > 260 && !m.cards.length) return <p className="text-sm leading-relaxed text-fd-muted-foreground">It points to no rows, so take it as an opinion.</p>;
  return null;
}
function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" aria-label="Copy this answer" title="Copy" onClick={() => void copyText(text).then(() => (setOk(true), setTimeout(() => setOk(false), 1600)))} className="-me-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground">{ok ? <Check aria-hidden className="size-4" /> : <CopyIcon aria-hidden className="size-4" />}</button>;
}
/** Says that it is still at it. A capable model thinks for a while before the first word, and that looks like a page that hangs */
function Waiting({ steps }: { steps: number }) {
  const [long, setLong] = useState(false);
  useEffect(() => { setLong(false); const t = setTimeout(() => setLong(true), 12_000); return () => clearTimeout(t); }, [steps]);
  return <p className="flex items-start gap-2.5 leading-relaxed text-fd-muted-foreground"><Loader aria-hidden className="mt-1 size-4 shrink-0 animate-spin" /><span>{steps ? 'Working on it' : 'Reading your case'}{long && '. A good answer can take a minute or two'}</span></p>;
}
function Message({ m, last }: { m: Msg; last: boolean }) {
  const s = useSession();
  if (m.who === 'you') return <div className="ms-10 rounded-2xl rounded-ee-md bg-fd-secondary px-4 py-2.5"><p dir="auto" className="leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</p>{m.pasted && <details className="mt-1"><summary className="cursor-pointer py-1 text-sm text-fd-muted-foreground">The text you pasted, {m.pasted.length.toLocaleString('en')} characters</summary><p className="mt-1 max-h-48 overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{m.pasted}</p></details>}</div>;
  const query = (kql: string) => { const src = s.src?.use ? 'sentinel' as const : 'defender' as const, c = checkKql(kql, src, s.src), card: Card = { id: uid(), k: 'query', t: 'The query from this answer', why: '', src, kql: c.kql, stop: c.stop, notes: c.notes, state: 'open' }; setDesk({ msgs: getDesk().msgs.map((x) => (x.id === m.id ? { ...x, cards: [...x.cards, card] } : x)) }); };
  return (
    <div className="space-y-3.5">
      {m.steps.length > 0 && <details className="group text-sm text-fd-muted-foreground"><summary className="inline-flex cursor-pointer list-none items-center gap-1.5 py-0.5 pointer-coarse:min-h-9 [&::-webkit-details-marker]:hidden">{m.busy && !m.text ? m.steps.at(-1) : plural(m.steps.length, 'step')}<ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180" /></summary><ul className="mt-1 space-y-0.5 ps-1">{m.steps.map((x, i) => <li key={i}>{x}</li>)}</ul></details>}
      {m.busy && !m.text && <Waiting steps={m.steps.length} />}
      {m.text && <Text odd={m.busy ? [] : m.review?.strange} onQuery={m.busy ? undefined : query}>{m.text}</Text>}
      {!m.busy && m.text && <div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1 pt-1.5"><Checked m={m} /></div><Copy text={m.text} /></div>}
      {m.cards.map((c) => <CardView key={c.id} c={c} again={m.again} />)}
      {m.error && <div role="alert" className="flex items-start gap-2 text-sm leading-relaxed text-amber"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /><p>{m.error}{m.safeguard && <> Anthropic has a programme for people who do incident response, the <a href="https://support.claude.com/en/articles/14604842" target="_blank" rel="noreferrer noopener" className="font-medium underline underline-offset-2">Cyber Verification Program</a>.</>}</p></div>}
      {!m.busy && last && m.error && getDesk().brain && getDesk().msgs.at(-2)?.who === 'you' && <Button onClick={() => { const q = getDesk().msgs.at(-2)!; setDesk({ msgs: getDesk().msgs.slice(0, -2) }); void ask({ say: q.text, tell: q.tell, pasted: q.pasted, task: q.task }); }}>Try again</Button>}
    </div>
  );
}
function Composer() {
  const d = useDesk(), [v, setV] = useState(''), box = useRef<HTMLTextAreaElement>(null), paste = d.draft === PASTE, where = d.brain!.where;
  useEffect(() => { const e = box.current; if (e) { e.style.height = 'auto'; e.style.height = `${Math.min(e.scrollHeight, (paste ? 0.4 : 0.3) * innerHeight, paste ? 320 : 160)}px`; } }, [v, paste]);
  useEffect(() => { if (paste) box.current?.focus(); }, [paste]);
  const send = () => { const t = v.trim(); if (!t || d.busy) return; setV(''); void (paste ? task('iocs', { pasted: t }) : ask({ say: t })); };
  return (
    <div className="border-t bg-fd-background pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {!paste && d.msgs.length > 0 && !d.busy && <div className="[@media(max-height:460px)]:hidden"><Suggest /></div>}
      <div className="px-4 sm:px-5">
        {paste && <div className="mb-2 flex items-center gap-2"><ClipboardPaste aria-hidden className="size-4 text-signal-ink" /><p className="flex-1 text-sm font-medium">Paste a report, an alert, a mail or a chat</p><button type="button" onClick={() => (setDesk({ draft: '' }), setV(''))} className="min-h-9 cursor-pointer px-1 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground">Cancel</button></div>}
        <div className="flex items-end gap-2 rounded-2xl border bg-fd-card p-1.5 focus-within:ring-2 focus-within:ring-fd-ring">
          <textarea ref={box} dir="auto" value={v} rows={paste ? 5 : 1} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !paste && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }} aria-label={paste ? 'The text to read' : 'Ask the AI guide'} placeholder={paste ? 'The whole text. The AI picks out what belongs to the attacker.' : 'Ask about this case'} className="max-h-80 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-2 text-base leading-relaxed outline-hidden placeholder:text-fd-muted-foreground/70 sm:text-[0.9375rem]" />
          {d.busy ? <button type="button" onClick={halt} aria-label="Stop" className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl border bg-fd-background"><Square aria-hidden className="size-3.5 fill-current" /></button>
            : <button type="button" onClick={send} disabled={!v.trim()} aria-label={paste ? 'Find the indicators' : 'Ask'} className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl bg-signal text-on-signal disabled:opacity-35"><ArrowUp aria-hidden className="size-5" /></button>}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-fd-muted-foreground [@media(max-height:460px)]:hidden">{where === 'example' ? 'These are examples, not an AI.' : <>It can be wrong. {where === 'here' ? 'It runs on this computer.' : d.hide ? 'Names are hidden before anything is sent.' : 'Names are sent as they are.'} <button type="button" onClick={() => setDesk({ view: 'sent' })} className="cursor-pointer underline underline-offset-2">What was sent</button></>}</p>
      </div>
    </div>
  );
}
function Suggest() { const c = useCase(); return c ? <Offers list={offers(c)} /> : null; }
function Talk() {
  const d = useDesk(), c = useCase(), box = useRef<HTMLDivElement>(null), n = d.msgs.length, asked = d.msgs.findLast((m) => m.who === 'you')?.id;
  // a new question goes to the top, and the answer grows below it. Nothing moves while somebody reads
  useEffect(() => { const b = box.current, q = asked && b?.querySelector<HTMLElement>(`[data-msg="${asked}"]`); if (b && q) b.scrollTo({ top: q.offsetTop - 16, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }, [asked]);
  if (!c) return null;
  return (
    <>
      <div ref={box} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 [container-type:size] sm:px-5" aria-live="polite" aria-busy={d.busy}>
        {d.brain?.where === 'example' && <p className="mb-5 rounded-xl border border-dashed px-3.5 py-2.5 text-sm leading-relaxed"><strong className="font-semibold">Examples, written in advance.</strong> <span className="text-fd-muted-foreground">No AI is connected and nothing leaves this page. The checks and the buttons are real.</span></p>}
        {!n ? <div><h2 className="text-xl leading-snug font-semibold tracking-tight text-balance">What do you want to know?</h2><p className="mt-1.5 leading-relaxed text-pretty text-fd-muted-foreground">It has read this case. It points to the rows behind everything it says, and it can only suggest.</p><Offers list={offers(c)} big /></div>
          : <ul className="space-y-7">{d.msgs.map((m, i) => <li key={m.id} data-msg={m.id} className={i === n - 1 && m.who === 'ai' && n > 2 ? 'min-h-[calc(100cqh-6rem)]' : ''}><Message m={m} last={i === n - 1} /></li>)}</ul>}
        {n > 0 && !d.busy && <div className="-mx-4 mt-5 hidden sm:-mx-5 [@media(max-height:460px)]:block"><Suggest /></div>}
      </div>
      <Composer />
    </>
  );
}
function SentView() {
  const d = useDesk();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-5">
      <button type="button" onClick={() => setDesk({ view: 'talk' })} className="-ms-2 mb-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground"><ArrowRight aria-hidden className="size-4 rotate-180" />Back</button>
      <h2 className="text-xl font-semibold tracking-tight">What was sent</h2>
      <p className="mt-1.5 leading-relaxed text-fd-muted-foreground">{d.sent.length ? <>Every request, word for word. {Math.max(1, Math.round(d.sentAll / 1000)).toLocaleString('en')} thousand characters so far.{d.brain?.where !== 'claude' && ' If there is a key, it goes with each request and isn’t shown.'}</> : 'Nothing has left this page yet.'}</p>
      <ul className="mt-5 divide-y rounded-2xl border bg-fd-card">{[...d.sent].reverse().map((x) => <li key={x.id} className="px-4 py-2"><details><summary className="min-h-11 cursor-pointer py-2 text-sm"><span className="font-medium">To {x.to}</span> <span className="text-fd-muted-foreground">{ago(x.at)}, {Math.max(1, Math.round(x.body.length / 1000))} thousand characters</span></summary><pre translate="no" className="mb-2 max-h-96 overflow-auto rounded-xl border bg-fd-background p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{pretty(x.body)}</pre><div className="-ms-4 mb-1"><CopyButton look="quiet" text={() => x.body} /></div></details></li>)}</ul>
    </div>
  );
}
const pretty = (s: string) => { try { return JSON.stringify(JSON.parse(s), null, 1).replace(/\\n/g, '\n').replace(/\\"/g, '"'); } catch { return s; } };
function Panel({ onClose, title }: { onClose: ReactNode; title: ReactNode }) {
  const d = useDesk(), icon = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground';
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-1 border-b ps-4 pe-1.5 sm:ps-5">
        <BotMessageSquare aria-hidden className="size-5 shrink-0 text-signal-ink" /><div className="ms-2 min-w-0 flex-1 leading-tight">{title}{d.brain && <p className="truncate text-xs text-fd-muted-foreground">{d.brain.label}, {d.brain.model}</p>}</div>
        {d.brain && d.msgs.length > 0 && <button type="button" onClick={clear} aria-label="Start over" title="Start over" className={icon}><SquarePen aria-hidden className="size-4.5" /></button>}
        {d.brain && <button type="button" onClick={() => setDesk({ view: d.view === 'setup' ? 'talk' : 'setup' })} aria-label="Settings of the AI guide" title="Settings" className={icon}><Settings2 aria-hidden className="size-4.5" /></button>}
        {onClose}
      </header>
      {!d.brain || d.view === 'setup' ? <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><Setup /></div> : d.view === 'sent' ? <SentView /> : <Talk />}
    </>
  );
}
/** With the keyboard open, a phone shows less of the page than the page thinks. The guide then takes only what can be seen, so the box to type in stays above the keys. */
function useKeyboard(on: boolean): { top: number; height: number } | undefined {
  const [v, setV] = useState<{ top: number; height: number }>();
  useEffect(() => {
    const w = window.visualViewport;
    if (!on || !w) return;
    const f = () => setV(w.scale < 1.05 && innerHeight - w.height > 120 ? { top: w.offsetTop, height: w.height } : undefined);
    w.addEventListener('resize', f); w.addEventListener('scroll', f); f();
    return () => { w.removeEventListener('resize', f); w.removeEventListener('scroll', f); setV(undefined); };
  }, [on]);
  return v;
}
const wideQuery = () => matchMedia('(min-width: 1280px)');
const useWide = () => useSyncExternalStore((f) => { const q = wideQuery(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, () => wideQuery().matches, () => false);
const close = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground';
/** Next to the page where there is room for it, over the page where there isn't */
export function Dock() {
  const d = useDesk(), { api } = useSession(), id = useCase()?.id, wide = useWide(), title = 'text-[0.9375rem] font-semibold', shut = () => setDesk({ open: false }), seen = useKeyboard(d.open && !wide);
  useEffect(follow, [id]);
  // on a phone, a link in the guide leads to the page behind it, so the guide steps aside
  useEffect(() => { if (wide) return; const go = () => shut(); addEventListener('popstate', go); return () => removeEventListener('popstate', go); }, [wide]);
  if (!api) return null;
  if (wide) return d.open ? <aside aria-label="AI guide" className="sticky top-0 flex h-dvh w-[26rem] flex-col border-s bg-fd-background min-[1500px]:w-[29rem]"><Panel title={<h2 className={title}>AI guide</h2>} onClose={<button type="button" onClick={shut} aria-label="Close the AI guide" className={close}><X aria-hidden className="size-5" /></button>} /></aside> : null;
  return (
    <Dialog.Root open={d.open} onOpenChange={(open) => setDesk({ open })}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-fd-overlay transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup style={seen && { top: seen.top, bottom: 'auto', height: seen.height }} onClick={(e) => { if ((e.target as Element).closest('a[href]')) shut(); }} className="fixed inset-y-0 end-0 z-50 flex h-dvh w-full flex-col bg-fd-background shadow-2xl outline-hidden transition-transform duration-250 data-ending-style:translate-x-full data-starting-style:translate-x-full sm:w-[27rem] sm:border-s">
          <Panel title={<Dialog.Title className={title}>AI guide</Dialog.Title>} onClose={<Dialog.Close aria-label="Close the AI guide" className={close}><X aria-hidden className="size-5" /></Dialog.Close>} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
