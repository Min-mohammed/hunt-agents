import { useEffect, useId, useState, type ReactNode } from 'react';
import { Check, ExternalLink, Flag, MessageSquare, Send, ThumbsDown, ThumbsUp } from 'lucide-react';
import { loadFeedback } from '#pages';
import { pathOf, site, type PageData, type Rated } from '../data';
import { addressOf } from '../paths';
import { looksPrivate } from '../private';
import { OFFLINE, toHref, usePathname } from '../router';
import { useHydrated } from '../state';

// Thumbs and written feedback, below every query and script and at the end of every page.
// The pages of the website send it themselves, and only there. The console and the playbook in one file send nothing: their buttons
// open the feedback page of the live site in a new tab. So the console still talks to Microsoft only. inbox/ is what receives it.

type Vote = 'up' | 'down';
const MAX = 2000;
/** Everything that is sent: which query, script or page it's about, the thumb, and the words */
async function send(item: string, vote?: Vote, text?: string) {
  const r = await fetch(site.feedback, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item, vote, text }), credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(String(r.status));
}
const live = (item: string, vote?: Vote) => `${site.url}${addressOf('/feedback')}?item=${item}${vote ? `&vote=${vote}` : ''}`;
const onGitHub = (item: string, path: string) => `${site.repo}/issues/new?${new URLSearchParams({ title: `Feedback on ${item}`, body: `Page: ${site.url}${addressOf(path)}\n\nWhat is wrong, or what should be better?\n\n(Everybody can read this. Leave out names, addresses and keys from your own systems.)` })}`;
const quiet = 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-foreground disabled:cursor-default disabled:hover:bg-transparent';
const strong = 'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-fd-foreground px-3.5 text-sm font-semibold text-fd-background hover:opacity-90 disabled:cursor-default disabled:opacity-50';
const link = 'font-medium text-fd-foreground underline underline-offset-4';
const Out = ({ href, children, className = link, label }: { href: string; children: ReactNode; className?: string; label?: string }) => <a href={href} target="_blank" rel="noreferrer noopener" aria-label={label} title={label} className={className}>{children}</a>;
const THUMB = { up: ThumbsUp, down: ThumbsDown }, SAY = { up: 'Yes, this helped', down: 'No, something is wrong' };

const Failed = ({ item }: { item: string }) => <>It couldn’t be sent, and nothing was kept. Try again in a minute{site.repo && <>, or <Out href={onGitHub(item, usePathname())}>report it on GitHub</Out>. That needs an account, and everybody can read it</>}.</>;

function Form({ item, vote, ask, onSent }: { item: string; vote?: Vote; ask: string; onSent: () => void }) {
  const [text, setText] = useState(''), [state, setState] = useState<'' | 'sending' | 'failed'>(''), [warned, setWarned] = useState(''), id = useId();
  const found = looksPrivate(text), stop = found.length > 0 && warned !== text;
  const go = async () => {
    if (warned !== text && found.length) return setWarned(text);
    setState('sending');
    try { await send(item, vote, text.trim()); onSent(); } catch { setState('failed'); }
  };
  return (
    <form className="mt-2 max-w-2xl" onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <label htmlFor={id} className="block text-sm font-semibold">{ask}</label>
      <textarea id={id} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX} rows={4} aria-describedby={`${id}-note`} className="mt-1.5 block w-full resize-y rounded-xl border bg-fd-background px-3.5 py-2.5 text-base leading-relaxed outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring" />
      <p id={`${id}-note`} className="mt-1.5 text-sm leading-relaxed text-fd-muted-foreground">Leave out names, addresses and keys from your own systems. Nobody answers here, so don’t report an attack this way. <a href={toHref(pathOf('feedback'))} className={link}>What is sent</a></p>
      <div role="alert" className="text-sm leading-relaxed">
        {found.length > 0 && warned === text && <p className="mt-2 rounded-lg border border-amber/40 bg-amber/5 px-3 py-2">This looks like it holds {found.join(' and ')}. Take it out, or press the button again if it isn’t yours.</p>}
        {state === 'failed' && <p className="mt-2 rounded-lg border border-amber/40 bg-amber/5 px-3 py-2"><Failed item={item} /></p>}
      </div>
      <button type="submit" disabled={!text.trim() || state === 'sending'} className={`mt-2.5 ${strong}`}><Send aria-hidden className="size-4" />{state === 'sending' ? 'Sending' : !stop && found.length ? 'Send it anyway' : 'Send'}</button>
    </form>
  );
}
const Done = ({ children }: { children: ReactNode }) => <span className="inline-flex items-start gap-1.5"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" /><span>{children}</span></span>;

/** Below a query or a script */
export function Rate({ id, what, className = '' }: { id: string; what: 'query' | 'script'; className?: string }) {
  const [vote, setVote] = useState<Vote>(), [state, setState] = useState<'' | 'sending' | 'sent' | 'failed'>(''), [open, setOpen] = useState(false), [wrote, setWrote] = useState(false), path = usePathname();
  const box = `no-print not-prose text-sm text-fd-muted-foreground ${className}`;
  if (!site.feedback) return <p className={box}><Out href={onGitHub(id, path)} className={quiet}><Flag aria-hidden className="size-3.5" />Something wrong with this {what}? Tell us on GitHub</Out></p>;
  if (OFFLINE) return (
    <div role="group" aria-label={`Feedback on this ${what}`} className={`flex flex-wrap items-center gap-x-1 ${box}`}>
      <span className="me-1">Did this {what} help?</span>
      {(['up', 'down'] as const).map((v) => { const I = THUMB[v]; return <Out key={v} href={live(id, v)} label={`${SAY[v]}. Opens a new tab`} className={quiet}><I aria-hidden className="size-4" /></Out>; })}
      <Out href={live(id)} label="Write feedback. Opens a new tab" className={quiet}><MessageSquare aria-hidden className="size-4" />Write feedback</Out>
    </div>
  );
  const rate = async (v: Vote) => {
    setVote(v); setState('sending');
    try { await send(id, v); setState('sent'); if (v === 'down') setOpen(true); } catch { setVote(undefined); setState('failed'); }
  };
  return (
    <div role="group" aria-label={`Feedback on this ${what}`} className={box}>
      <div className="flex flex-wrap items-center gap-x-1">
        <span className="me-1">Did this {what} help?</span>
        {(['up', 'down'] as const).map((v) => { const I = THUMB[v]; return <button key={v} type="button" aria-label={SAY[v]} title={SAY[v]} aria-pressed={vote === v} disabled={!!vote} onClick={() => void rate(v)} className={`${quiet} ${vote === v ? 'text-signal-ink' : vote ? 'opacity-40' : ''}`}><I aria-hidden className="size-4" fill={vote === v ? 'currentColor' : 'none'} fillOpacity={0.25} /></button>; })}
        {!wrote && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={quiet}><MessageSquare aria-hidden className="size-4" />Write feedback</button>}
      </div>
      <p role="status" className="leading-relaxed">
        {wrote ? <Done>Thank you. Your words were sent.</Done> : state === 'sent' ? <Done>Thank you. A thumbs {vote} for this {what} was sent, and nothing else.</Done> : state === 'failed' ? <Failed item={id} /> : null}
      </p>
      {open && !wrote && <Form item={id} vote={vote} ask={vote === 'down' ? 'What went wrong?' : 'What should be better, or what did you like?'} onSent={() => { setWrote(true); setOpen(false); }} />}
    </div>
  );
}

/** At the end of every page: when it was checked, and a way to say that something is wrong */
export function PageRate({ page }: { page: PageData }) {
  const [open, setOpen] = useState(false), [wrote, setWrote] = useState(false), id = `${page.id}/page`;
  const name = <><Flag aria-hidden className="size-4" />Something wrong here?</>, look = 'inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border bg-fd-background px-3.5 text-sm font-medium hover:bg-fd-accent';
  return (
    <section aria-label="Is this page right?" className="no-print not-prose mt-12 rounded-2xl border bg-fd-card p-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <p className="text-[0.9375rem] leading-relaxed">Last checked on {page.checked}. <a href={toHref(pathOf('changes'))} className={link}>What changed</a></p>
        {!site.feedback ? <Out href={onGitHub(id, page.path)} className={look}>{name}</Out> : OFFLINE ? <Out href={live(id)} className={look} label="Something wrong here? Opens a new tab">{name}</Out> : !wrote && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={look}>{name}</button>}
      </div>
      <p role="status" className="text-sm leading-relaxed text-fd-muted-foreground">{wrote && <Done>Thank you. Your words were sent.</Done>}</p>
      {open && !wrote && <Form item={id} ask="What is wrong, or missing?" onSent={() => { setWrote(true); setOpen(false); }} />}
    </section>
  );
}

const WHOLE: Rated = { id: 'feedback/page', t: 'The whole site', u: '/feedback' };
/** The page that the console and the single files lead to. The address says what it is about, and nothing is sent until somebody presses the button. */
export function FeedbackPage() {
  const ready = useHydrated(), [about, setAbout] = useState(WHOLE), [vote, setVote] = useState<Vote>(), [sent, setSent] = useState<'vote' | 'text'>(), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (OFFLINE || !site.feedback) return;
    const q = new URLSearchParams(location.search), item = q.get('item'), v = q.get('vote');
    if (v === 'up' || v === 'down') setVote(v);
    if (item) void loadFeedback().then((all) => { const x = all.find((y) => y.id === item); if (x) setAbout(x); });
  }, []);
  const frame = 'not-prose my-6 rounded-2xl border bg-fd-card p-4 sm:p-5';
  if (!site.feedback) return <div className={frame}><Out href={onGitHub('the site', '/feedback')} className={strong}><ExternalLink aria-hidden className="size-4" />Write an issue on GitHub</Out></div>;
  if (OFFLINE) return <div className={frame}><Out href={live(WHOLE.id)} className={strong}><ExternalLink aria-hidden className="size-4" />Send feedback on the live site</Out></div>;
  const only = async () => { setBusy(true); setFailed(false); try { await send(about.id, vote); setSent('vote'); } catch { setFailed(true); } setBusy(false); };
  return (
    <div className={frame}>
      <p className="text-[0.9375rem] leading-relaxed"><span className="text-fd-muted-foreground">About: </span>{about === WHOLE ? <strong className="font-semibold">{WHOLE.t}</strong> : <a href={toHref(about.u)} className="font-semibold underline underline-offset-4">{about.t}</a>}</p>
      {sent === 'text' ? <p role="status" className="mt-3 text-sm"><Done>Thank you. Your words were sent. You can close this tab.</Done></p> : (
        <>
          <div role="group" aria-label="Did this help?" className="mt-3 flex flex-wrap items-center gap-2">
            {(['up', 'down'] as const).map((v) => { const I = THUMB[v]; return <button key={v} type="button" aria-pressed={vote === v} disabled={!ready || !!sent} onClick={() => setVote(vote === v ? undefined : v)} className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3.5 text-sm font-medium disabled:cursor-default ${vote === v ? 'border-signal-ink bg-signal/10' : 'bg-fd-background hover:bg-fd-accent'}`}><I aria-hidden className="size-4" />{SAY[v]}</button>; })}
            {vote && !sent && <button type="button" disabled={busy} onClick={() => void only()} className={strong}><Send aria-hidden className="size-4" />Send only the thumb</button>}
          </div>
          <p role="status" className="text-sm leading-relaxed text-fd-muted-foreground">{sent === 'vote' ? <span className="mt-2 block"><Done>Thank you. The thumb was sent. You can close this tab, or add a few words.</Done></span> : failed && <span className="mt-2 block"><Failed item={about.id} /></span>}</p>
          <div className="mt-3"><Form item={about.id} vote={vote} ask="In your own words" onSent={() => setSent('text')} /></div>
        </>
      )}
    </div>
  );
}
