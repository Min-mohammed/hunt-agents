import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronDown, CircleAlert, Cloud, Cpu, KeyRound, Loader, MessageCircle, NotebookText, Plug, Unplug, type LucideIcon } from 'lucide-react';
import { useSession } from '../../console/session';
import { Button, CopyButton, Entry } from '../../console/ui/bits';
import { site } from '../../data';
import { claudeHere, type Brain } from '../brains';
import { connect, disconnect, setDesk, setHide, useDesk } from '../desk';
import { example } from '../example';
import { HOSTS, allowed, askModels, baseOf, tryOut, type Form, type Way } from '../reach';

const LOCAL = [['Ollama', 'http://localhost:11434/v1'], ['LM Studio', 'http://localhost:1234/v1'], ['Hermes', 'http://127.0.0.1:8642/v1']] as const;
const WAYS: { v: Way; t: string; d: string; icon: LucideIcon }[] = [
  { v: 'here', t: 'On this computer', d: 'Ollama, LM Studio, Hermes or another local server. Nothing about the case leaves this machine.', icon: Cpu },
  { v: 'azure', t: 'Azure OpenAI', d: 'Your own resource. Take one outside the tenant that is under attack.', icon: Cloud },
  { v: 'anthropic', t: 'Anthropic', d: 'Claude, with your API key.', icon: KeyRound },
  { v: 'openai', t: 'OpenAI', d: 'With your API key.', icon: KeyRound },
  { v: 'other', t: 'Something else', d: 'Any service that speaks the OpenAI format, such as OpenRouter.', icon: Plug },
];
const field = 'mt-1.5 h-12 w-full rounded-xl border bg-fd-background px-3 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:h-11 sm:text-sm';
const Line = ({ t }: { t: string }) => <div className="mt-2 flex items-start gap-1 rounded-xl border bg-fd-background ps-3"><code translate="no" className="min-w-0 flex-1 py-3 font-mono text-[0.8125rem] leading-relaxed [overflow-wrap:anywhere]">{t}</code><CopyButton look="quiet" label="Copy" text={() => t} /></div>;
function Toggle({ on, onChange, t, d }: { on: boolean; onChange: (on: boolean) => void; t: string; d: string }) {
  return <label className="flex cursor-pointer items-start gap-3 py-3"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-4.5 shrink-0 accent-(--signal-ink)" /><span><span className="font-medium">{t}</span><span className="mt-0.5 block text-sm leading-relaxed text-fd-muted-foreground">{d}</span></span></label>;
}
function LocalHelp({ base }: { base: string }) {
  const here = location.origin.startsWith('http') ? location.origin : 'http://localhost:8080';
  if (/11434/.test(base)) return <><p>Ollama gives most models little room, and then they lose the start of a case. Start it like this:</p><Line t="OLLAMA_CONTEXT_LENGTH=64000 ollama serve" />{!/^http:\/\/(localhost|127\.0\.0\.1)/.test(here) && <><p className="mt-3">This page isn’t open from localhost, so Ollama also has to be told to answer it:</p><Line t={`OLLAMA_ORIGINS=${here} ollama serve`} /></>}</>;
  if (/:1234/.test(base)) return <p>In LM Studio, turn on CORS in the server settings, and load the model with a context of 32,000 tokens or more.</p>;
  if (/:8642/.test(base)) return <><p>Hermes answers a web page only if you allow it. Set these before you start it:</p><Line t={`API_SERVER_ENABLED=true API_SERVER_KEY=<a long random value> API_SERVER_CORS_ORIGINS=${here}`} /><p className="mt-3 text-amber">Hermes brings its own terminal, files and web access. This page can’t limit those, and the logs it reads may hold text from the attacker. Turn those tools off for this.</p></>;
  return <p>The server has to allow requests from {here}, which most call CORS.</p>;
}
export function Setup() {
  const d = useDesk(), s = useSession(), demo = s.api?.kind === 'demo', [claude, setClaude] = useState<Brain | null>(null), [inside] = useState(() => !!(window as { claude?: { use?: unknown } }).claude?.use), [looking, setLooking] = useState(inside);
  const [f, setF] = useState<Form | null>(null), [list, setList] = useState<string[] | null>(null), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [hide, setHidden] = useState(true), [auto, setAuto] = useState(false), [twice, setTwice] = useState(true), ctl = useRef<AbortController | null>(null);
  useEffect(() => { if (inside) void claudeHere().then((b) => { setClaude(b); setLooking(false); }); return () => ctl.current?.abort(); }, []);
  const pick = (way: Way) => { setF({ way, base: way === 'here' ? LOCAL[0][1] : '', key: '', model: way === 'anthropic' ? 'claude-opus-5-6' : '' }); setList(null); setErr(''); setHidden(way !== 'here'); };
  const on = (p: Partial<Form>) => { setF({ ...f!, ...p }); setErr(''); };
  const own = f && f.way !== 'anthropic' && f.way !== 'openai', bad = f && own && f.base.trim() && !allowed(baseOf(f)), need = f && (f.way === 'here' || f.way === 'other' ? true : !!f.key.trim());
  const find = async () => { setBusy('models'); setErr(''); try { const l = await askModels(f!); setList(l); if (l.length && !l.includes(f!.model)) setF({ ...f!, model: f!.way === 'anthropic' && l.find((x) => x.startsWith('claude-opus')) ? l.filter((x) => x.startsWith('claude-opus')).sort().at(-1)! : l[0] }); if (!l.length) setErr('It didn’t name any models. Type the name yourself.'); } catch (e) { setErr(`${(e as Error).name === 'AiError' ? (e as Error).message : 'It didn’t answer.'} You can type the model’s name yourself.`); } setBusy(''); };
  const go = async () => {
    setBusy('test'); setErr('');
    ctl.current = new AbortController();
    try { const { brain, note } = await tryOut(f!, ctl.current.signal); setF(null); connect(brain, { hide, auto, twice }); if (note) setDesk({ draft: '', msgs: [...d.msgs, { id: 'note' + Date.now(), who: 'ai', at: new Date().toISOString(), text: '', steps: [], cards: [], error: note }] }); } catch (e) { if ((e as Error).name !== 'AbortError') setErr((e as Error).message); }
    setBusy('');
  };
  const options = (
    <div className="mt-6 divide-y border-y">
      <Toggle on={hide} onChange={setHidden} t="Hide names before sending" d="Names, addresses and IDs become stand-ins such as person-3, and turn back into the real ones here. It is a filter, not a promise: free text in a log can still hold something. You can read every request that was sent." />
      <Toggle on={auto} onChange={setAuto} t="Let it run the tested hunts by itself" d="They only read. If this is off, it asks first." />
      <Toggle on={twice} onChange={setTwice} t="Check every suggestion twice" d="The AI looks at its own suggestions again with fresh eyes and tries to prove them wrong. Slower, and it costs a second request." />
    </div>
  );
  const head = (t: string, sub?: ReactNode) => <><h2 className="text-xl leading-snug font-semibold tracking-tight text-balance">{t}</h2>{sub && <p className="mt-1.5 leading-relaxed text-pretty text-fd-muted-foreground">{sub}</p>}</>;
  const back = <button type="button" onClick={() => (f ? (ctl.current?.abort(), setF(null), setBusy('')) : setDesk({ view: 'talk' }))} className="-ms-2 mb-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground"><ArrowLeft aria-hidden className="size-4" />Back</button>;

  if (d.brain && !f)
    return (
      <div className="px-4 py-5 sm:px-5">
        {back}
        {head(d.brain.where === 'example' ? 'Trying the examples' : `Connected to ${d.brain.label}`, d.brain.where === 'example' ? 'No AI is connected. The answers were written in advance for the practice case.' : d.brain.where === 'claude' ? 'It asks your own account, and that counts toward your usage.' : `${d.brain.model}. The key stays in this page’s memory and is gone when you close it.`)}
        {d.brain.where !== 'example' && <div className="mt-6 divide-y border-y">
          <Toggle on={d.hide} onChange={setHide} t="Hide names before sending" d="Names, addresses and IDs become stand-ins such as person-3." />
          <Toggle on={d.auto} onChange={(auto) => setDesk({ auto })} t="Let it run the tested hunts by itself" d="They only read. If this is off, it asks first." />
          <Toggle on={d.twice} onChange={(twice) => setDesk({ twice })} t="Check every suggestion twice" d="The AI tries to prove its own suggestions wrong before you act on them." />
        </div>}
        <div className="mt-5 flex flex-wrap gap-2">{d.brain.where !== 'example' && <Button onClick={() => setDesk({ view: 'sent' })}><NotebookText aria-hidden className="size-4" />What was sent</Button>}<Button onClick={disconnect}><Unplug aria-hidden className="size-4" />{d.brain.where === 'example' ? 'Connect an AI instead' : 'Switch the AI off'}</Button></div>
      </div>
    );
  if (!f)
    return (
      <div className="px-4 py-5 sm:px-5">
        {d.msgs.length > 0 && back}
        {head('Bring your own AI, if you want one', 'It reads the results with you, says where to look next, pulls indicators out of reports, and drafts what to cut. It can only read and suggest. You decide.')}
        <ul className="mt-5 divide-y overflow-hidden rounded-2xl border bg-fd-card">
          {inside && <Way1 icon={MessageCircle} t="Your Claude" d={looking ? 'Looking for it' : claude ? 'Your own Claude account. It asks you first, and it counts toward your usage.' : 'It can’t be reached right now.'} off={!claude} onClick={() => connect(claude!, { hide: !demo, auto: true, twice: true })} />}
          {demo && <Way1 icon={NotebookText} t="Just show me" d="Example answers for the practice case, written in advance. No AI, and nothing leaves this page." onClick={() => connect(example(), { hide: false, auto: false, twice: true })} />}
          {!inside && WAYS.map((w) => <Way1 key={w.v} icon={w.icon} t={w.t} d={w.d} onClick={() => pick(w.v)} />)}
        </ul>
        {inside && <p className="mt-4 text-sm leading-relaxed text-fd-muted-foreground">On the <a href={site.url} target="_blank" rel="noreferrer noopener" className="font-medium text-fd-foreground underline underline-offset-4">live site</a> you can also connect a model on your own computer, Azure OpenAI, Anthropic or OpenAI.</p>}
        <details className="group mt-5"><summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden">What it gets to see<ChevronDown aria-hidden className="size-4 text-fd-muted-foreground transition-transform group-open:rotate-180" /></summary><div className="space-y-2.5 text-sm leading-relaxed text-fd-muted-foreground"><p>Your questions, the board, and the rows that the hunts found, cut to what it can read. Tokens, passwords and keys are taken out first, always.</p><p>It never gets your Microsoft sign-in, and it has no way to change anything: not the tenant, not the board, not a verdict.</p><p>An attacker can write into logs, also for an AI to read. The guide is told not to follow such text and points it out, and it couldn’t do much with it, because it can only read and suggest.</p></div></details>
      </div>
    );
  const w = WAYS.find((x) => x.v === f.way)!, ready = need && !bad && !!f.model.trim() && !busy && (!own || !!f.base.trim());
  return (
    <div className="px-4 py-5 sm:px-5">
      {back}
      {head(w.t, f.way === 'azure' ? 'Whoever holds rights on your subscription can read this resource’s keys and logs. If yours sits in the tenant under attack, use another one.' : f.way === 'here' ? 'Larger models are much better at this. A small one may sound sure and be wrong.' : undefined)}
      <Entry className="mt-5 space-y-4" onGo={() => ready && void go()}>
        {f.way === 'here' && <div className="flex flex-wrap gap-2" role="group" aria-label="Local servers">{LOCAL.map(([t, u]) => <Button key={t} look={f.base === u ? 'main' : 'plain'} aria-pressed={f.base === u} onClick={() => (setList(null), on({ base: u, model: '' }))}>{t}</Button>)}</div>}
        {own && <label className="block text-sm font-medium">{f.way === 'azure' ? 'Endpoint' : 'Address'}<input value={f.base} onChange={(e) => (setList(null), on({ base: e.target.value }))} placeholder={f.way === 'azure' ? 'https://my-resource.openai.azure.com' : f.way === 'other' ? 'https://openrouter.ai/api/v1' : ''} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={`${field} font-mono`} /></label>}
        {bad && <p role="alert" className="text-sm leading-relaxed text-amber">This page can only reach {HOSTS.map((h) => h.replace(/^https?:\/\//, '')).join(', ')}. To add your own server, build it with AI_HOSTS set to its address. The README shows how.</p>}
        <label className="block text-sm font-medium">{f.way === 'here' ? 'Key, if it wants one' : 'API key'}<input type="password" value={f.key} onChange={(e) => on({ key: e.target.value })} autoComplete="off" data-1p-ignore data-lpignore="true" className={`${field} font-mono`} /><span className="mt-1.5 block text-xs leading-relaxed font-normal text-fd-muted-foreground">It stays in this page’s memory until you close it. It is never stored, and never part of a case file.</span></label>
        <div><label className="block text-sm font-medium">{f.way === 'azure' ? 'Name of the deployment' : 'Model'}{list?.length ? <select value={f.model} onChange={(e) => on({ model: e.target.value })} className={field}>{list.map((m) => <option key={m}>{m}</option>)}</select> : <input value={f.model} onChange={(e) => on({ model: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} className={`${field} font-mono`} />}</label>{f.way !== 'azure' && !list?.length && <Button look="quiet" className="mt-1 -ms-4" disabled={!need || !!bad || !!busy || (own ? !f.base.trim() : false)} onClick={() => void find()}>{busy === 'models' && <Loader aria-hidden className="size-4 animate-spin" />}Show me its models</Button>}</div>
        {f.way === 'here' && <div className="text-sm leading-relaxed text-fd-muted-foreground"><LocalHelp base={f.base} /></div>}
        {options}
        {err && <p role="alert" className="flex items-start gap-2 text-sm leading-relaxed text-attack"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{err}</p>}
        <Button look="main" big className="w-full" disabled={!ready} onClick={() => void go()}>{busy === 'test' ? <Loader aria-hidden className="size-4.5 animate-spin" /> : <Check aria-hidden className="size-4.5" />}{busy === 'test' ? 'Trying it out' : 'Try it out and connect'}</Button>
        {busy === 'test' && f.way === 'here' && <p role="status" className="text-sm leading-relaxed text-fd-muted-foreground">It gets a text as long as a real case, to see whether it has the room. On your own computer that can take a few minutes.</p>}
      </Entry>
    </div>
  );
}
function Way1({ icon: I, t, d, onClick, off }: { icon: LucideIcon; t: string; d: string; onClick: () => void; off?: boolean }) {
  return <li><button type="button" disabled={off} onClick={onClick} className="flex min-h-15 w-full cursor-pointer items-start gap-3.5 px-4 py-3.5 text-start hover:bg-fd-accent disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"><I aria-hidden className="mt-0.5 size-5 shrink-0 text-signal-ink" /><span><span className="font-semibold">{t}</span><span className="mt-0.5 block text-sm leading-relaxed text-fd-muted-foreground">{d}</span></span></button></li>;
}
