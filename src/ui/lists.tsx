import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { CodeBlock, Pre } from 'fumadocs-ui/components/codeblock';
import { Check, ChevronDown, Clipboard, Download, FileUp, Lock, Trash2, TriangleAlert, Undo2, X } from 'lucide-react';
import { copyText, download } from '../copy';
import { pathOf } from '../data';
import { DEFAULTS, KINDS, ORDER, TEMPLATE, fileScript, forWindows, isGuid, kindOf, kit, pasteScript, readList, toCsv, undoPaste, type Choice, type Item, type Kind, type Reading } from '../lists/lists';
import { toHref } from '../router';
import { openPanel, useParamValues } from '../state';
import { Rate } from './feedback';
import { Icon, RiskBadge } from './icons';

// ---------- the list, in memory only ----------
interface Source { id: number; name: string; text: string; as: Kind | '' }
interface Mine { typed: Source; files: Source[]; dropped: string[]; choice: Choice; open: Kind[]; way: Way; run: boolean }
type Way = 'paste' | 'file' | 'undo';
const EMPTY: Mine = { typed: { id: 0, name: '', text: '', as: '' }, files: [], dropped: [], choice: DEFAULTS, open: [], way: 'paste', run: false };
/** Deliberately not in the browser's storage: a list of accounts under attack shouldn't outlive the tab. It does survive a look at another page. */
let mine = EMPTY, next = 1;
const subs = new Set<() => void>();
const set = (m: Partial<Mine>) => { mine = { ...mine, ...m }; subs.forEach((f) => f()); };
const useMine = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => mine, () => EMPTY);
const keyOf = (i: Item) => `${i.kind}|${i.ref.toLowerCase()}`;
const LIMIT = 5_000_000;
async function take(list: Iterable<File>) {
  for (const f of list) {
    const text = f.size > LIMIT ? '\u0000' : await f.text();
    set({ files: [...mine.files, { id: next++, name: f.name, text, as: kindOf(f.name.replace(/\.[^.]*$/, '')) }] });
  }
}
const read = new WeakMap<Source, Reading>();
const readSource = (s: Source) => read.get(s) ?? (read.set(s, readList(s.text, s.as)), read.get(s)!);

// ---------- small parts ----------
const button = 'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border bg-fd-card px-3.5 text-sm font-medium hover:bg-fd-accent disabled:cursor-default disabled:opacity-50';
const strong = 'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-fd-foreground px-3.5 text-sm font-semibold text-fd-background hover:opacity-90';
function Copy({ text, children, className = button }: { text: string; children: string; className?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className={className} onClick={() => void copyText(text).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)))}>{done ? <Check aria-hidden className="size-4" /> : <Clipboard aria-hidden className="size-4" />}{done ? 'Copied' : children}</button>;
}
const save = (name: string, text: string, type = 'text/plain') => download(name, forWindows(text), type);
function Part({ n, t, children }: { n: number; t: string; children: ReactNode }) {
  return (
    <section aria-label={t} className="border-t p-4 first:border-t-0 sm:p-5">
      <p className="mb-3 flex items-baseline gap-2.5 text-base font-semibold"><span aria-hidden className="num font-mono text-signal-ink">{n}</span>{t}</p>
      {children}
    </section>
  );
}
function Notice({ children }: { children: ReactNode }) {
  return <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber/40 bg-amber/5 px-3.5 py-3 text-sm leading-relaxed"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber" /><div className="min-w-0 flex-1">{children}</div></div>;
}
function As({ s, onChange }: { s: Source; onChange: (k: Kind | '') => void }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm whitespace-nowrap text-fd-muted-foreground">Everything is
      <select value={s.as} onChange={(e) => onChange(e.target.value as Kind | '')} className="h-10 rounded-lg border bg-fd-background px-2 text-base text-fd-foreground sm:text-sm">
        <option value="">worked out for you</option>
        {ORDER.map((k) => <option key={k} value={k}>{k === 'app' || k === 'other' ? 'an' : 'a'} {KINDS[k].one}</option>)}
      </select>
    </label>
  );
}
const count = (n: number, k: Kind) => `${n} ${n === 1 ? KINDS[k].one : KINDS[k].many}`;
const short = (ref: string) => (ref.startsWith('/') ? `${ref.split('/').at(-1)} in ${ref.split('/')[4]}` : ref);
const step = (u: string) => { const [, id, at] = u.split('/'); return toHref(pathOf(id, at)); };
/** Comments quieter and text in quotes marked, which is enough to find your way in a script. */
function Script({ text, title, name }: { text: string; title: string; name: string }) {
  const lines = useMemo(() => {
    let block = false;
    return text.trimEnd().split('\n').map((l, i) => {
      const was = block;
      if (l.startsWith('<#')) block = true;
      const quiet = block || was || /^\s*#/.test(l);
      if (l.startsWith('#>')) block = false;
      const parts = quiet ? [l] : l.split(/('(?:[^']|'')*'|"(?:[^"`]|`.)*")/);
      return [<span key={i} className="line" style={quiet ? { color: 'var(--color-fd-muted-foreground)' } : undefined}>{parts.map((p, n) => (n % 2 ? <span key={n} style={{ color: 'var(--sky)' }}>{p}</span> : p))}</span>, '\n'];
    });
  }, [text]);
  return (
    <div data-script={name}>
      <CodeBlock title={title} viewportProps={{ className: 'max-h-[min(24rem,55dvh)]', tabIndex: 0, 'aria-label': title }}><Pre><code translate="no">{lines}</code></Pre></CodeBlock>
      <Rate id={`lists/from-list-${name}`} what="script" className="-mt-1 px-1" />
    </div>
  );
}
const Line = ({ text }: { text: string }) => <CodeBlock><Pre><code translate="no">{text.split('\n').map((l, i) => [<span key={i} className="line">{l}</span>, '\n'])}</code></Pre></CodeBlock>;

// ---------- the tool ----------
export function FromList() {
  const m = useMine(), values = useParamValues();
  const [over, setOver] = useState(false), picker = useRef<HTMLInputElement>(null);
  const { items, skipped, twice } = useMemo(() => {
    const all = new Map<string, Item>(), skipped: (Reading['skipped'][number] & { from: string })[] = [], gone = new Set(m.dropped);
    let twice = 0;
    for (const s of [m.typed, ...m.files]) {
      const r = readSource(s);
      twice += r.twice;
      for (const i of r.items) if (all.has(keyOf(i))) twice++; else if (!gone.has(keyOf(i))) all.set(keyOf(i), i);
      skipped.push(...r.skipped.map((x) => ({ ...x, from: s.name })));
    }
    return { items: [...all.values()], skipped, twice };
  }, [m.typed, m.files, m.dropped]);
  const here = ORDER.filter((k) => items.some((i) => i.kind === k)), shown = m.way === 'file' || !here.length ? ORDER : here;
  const safety = { tenant: values.TENANT_ID ?? '', keep: [values.BREAKGLASS_1, values.BREAKGLASS_2, values.RESPONDER_ID].map((x) => x ?? '') };
  const kept = safety.keep.slice(0, 2).filter(isGuid).length;
  const paste = useMemo(() => pasteScript(items, m.choice, safety, m.run), [items, m.choice, m.run, safety.tenant, ...safety.keep]);
  const file = useMemo(() => fileScript(m.choice, safety), [m.choice, safety.tenant, ...safety.keep]);
  const undo = useMemo(() => undoPaste(safety, m.run), [safety.tenant, m.run]);
  const change = (s: Source, p: Partial<Source>) => (s.id ? set({ files: m.files.map((f) => (f.id === s.id ? { ...f, ...p } : f)) }) : set({ typed: { ...m.typed, ...p } }));
  const flip = (k: Kind, a: string) => set({ choice: { ...m.choice, [k]: m.choice[k].includes(a) ? m.choice[k].filter((x) => x !== a) : [...m.choice[k], a] } });
  const final = here.flatMap((k) => KINDS[k].acts.filter((a) => a.risk === 'irreversible' && m.choice[k].includes(a.id)).map((a) => `${KINDS[k].many}: ${a.t.toLowerCase()}`));
  const tell = (s: Source) => { const r = readSource(s), n = ORDER.map((k) => [r.items.filter((i) => i.kind === k).length, k] as const).filter(([c]) => c); return n.length ? n.map(([c, k]) => count(c, k)).join(', ') : 'nothing usable yet'; };
  const mode = (
    <div role="group" aria-label="What the script does" className="inline-flex rounded-lg border bg-fd-background p-0.5">
      {[false, true].map((r) => <button key={String(r)} type="button" aria-pressed={m.run === r} onClick={() => set({ run: r })} className={`h-9 cursor-pointer rounded-md px-3 text-sm font-medium ${m.run === r ? (r ? 'bg-attack text-fd-background' : 'bg-fd-foreground text-fd-background') : 'text-fd-muted-foreground hover:text-fd-foreground'}`}>{r ? 'Make the changes' : 'Practice run'}</button>)}
    </div>
  );
  return (
    <div className="not-prose my-7 overflow-hidden rounded-2xl border bg-fd-card" data-lists="">
      <Part n={1} t="Your list">
        <p className="mb-3 flex items-start gap-2.5 text-[0.9375rem] leading-relaxed"><Lock aria-hidden className="mt-1 size-4 shrink-0 text-signal-ink" /><span><strong className="font-semibold">Your list stays in this browser tab.</strong> It isn’t uploaded, sent or saved anywhere, and it’s gone when you close or reload the page. A list is optional: the .csv script in part 3 works without one.</span></p>
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}
          className={`flex flex-col items-center gap-3 rounded-xl border border-dashed p-5 text-center transition-colors ${over ? 'border-signal-ink bg-signal/10' : 'bg-fd-background'}`}
        >
          <FileUp aria-hidden className="size-6 text-signal-ink" />
          <p className="text-[0.9375rem] leading-relaxed">Drop your .csv files here. Lists that you download from the Azure or Entra portal work as they are.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className={strong} onClick={() => picker.current?.click()}>Choose files</button>
            <button type="button" className={button} onClick={() => save('list-template.csv', TEMPLATE, 'text/csv')}><Download aria-hidden className="size-4" />Get a template</button>
          </div>
          <input ref={picker} type="file" multiple accept=".csv,.txt,.tsv,text/csv,text/plain" aria-label="Choose list files" className="sr-only" tabIndex={-1} onChange={(e) => { void take([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>
        {m.files.length > 0 && (
          <ul className="mt-3 divide-y rounded-xl border bg-fd-background">
            {m.files.map((f) => (
              <li key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-2 ps-3.5 pe-2 sm:grid-cols-[1fr_auto_auto]">
                <span className="min-w-0"><span className="block truncate text-[0.9375rem] font-medium">{f.name}</span><span className="block text-sm text-fd-muted-foreground">{tell(f)}</span></span>
                <div className="max-sm:order-3 max-sm:col-span-2"><As s={f} onChange={(as) => change(f, { as })} /></div>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => set({ files: m.files.filter((x) => x.id !== f.id) })} className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"><X aria-hidden className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <label className="mt-4 block text-sm font-semibold" htmlFor="list-typed">Or paste them, one on each line</label>
        <textarea id="list-typed" value={m.typed.text} onChange={(e) => change(m.typed, { text: e.target.value })} rows={4} spellCheck={false} autoComplete="off" autoCapitalize="off" placeholder={'dana@contoso.com\napp, 00000000-0000-0000-0000-000000000000\nvault, kv-app-prod'} className="mt-1.5 block w-full resize-y rounded-xl border bg-fd-background px-3.5 py-2.5 font-mono text-base leading-relaxed outline-hidden placeholder:text-fd-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm" />
        {m.typed.text.trim() && <div className="mt-2"><As s={m.typed} onChange={(as) => change(m.typed, { as })} /></div>}

        <div aria-live="polite">
          {items.length > 0 && <p className="mt-4 text-[0.9375rem]"><strong className="font-semibold">Ready:</strong> {here.map((k) => count(items.filter((i) => i.kind === k).length, k)).join(', ')}.{twice > 0 && ` ${twice} listed twice, and counted once.`}</p>}
          {skipped.length > 0 && (
            <Notice>
              <p><strong className="font-semibold">{skipped.length === 1 ? 'One line can’t be used' : `${skipped.length} lines can’t be used`}</strong>, so nothing will happen to {skipped.length === 1 ? 'it' : 'them'}.</p>
              <ul className="mt-1.5 max-h-52 space-y-1.5 overflow-y-auto">{skipped.slice(0, 50).map((s, i) => <li key={i}><span className="text-fd-muted-foreground">{s.from ? `${s.from}, line` : 'Line'} {s.line}:</span> <span className="font-mono text-[0.8125rem] break-all">{s.text}</span><br />{s.why}</li>)}</ul>
              {skipped.length > 50 && <p className="mt-1.5">And {skipped.length - 50} more.</p>}
            </Notice>
          )}
        </div>
        {items.length > 0 && (
          <details className="group mt-3 rounded-xl border bg-fd-background">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3.5 text-sm font-medium">Check the list, and take out what you don’t want<ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180" /></summary>
            <ul className="max-h-72 divide-y overflow-y-auto border-t">
              {items.slice(0, 300).map((i) => (
                <li key={keyOf(i)} className="flex items-center gap-3 ps-3.5 pe-1.5">
                  <Icon name={KINDS[i.kind].icon} className="size-4 shrink-0 text-fd-muted-foreground" />
                  <span title={i.ref} className="min-w-0 flex-1 py-1.5 font-mono text-[0.8125rem] break-all">{short(i.ref)}</span>
                  <span className="shrink-0 text-xs text-fd-muted-foreground max-sm:hidden">{KINDS[i.kind].one}</span>
                  <button type="button" aria-label={`Take ${short(i.ref)} out`} onClick={() => set({ dropped: [...m.dropped, keyOf(i)] })} className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"><X aria-hidden className="size-4" /></button>
                </li>
              ))}
            </ul>
            {items.length > 300 && <p className="border-t px-3.5 py-2.5 text-sm text-fd-muted-foreground">The first 300 of {items.length} are shown. All of them are in the script.</p>}
          </details>
        )}
        {(items.length > 0 || skipped.length > 0 || m.dropped.length > 0) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {m.dropped.length > 0 && <button type="button" className={button} onClick={() => set({ dropped: [] })}><Undo2 aria-hidden className="size-4" />Put back {m.dropped.length} you took out</button>}
            <button type="button" className={button} onClick={() => set({ typed: EMPTY.typed, files: [], dropped: [] })}><Trash2 aria-hidden className="size-4" />Clear the list</button>
          </div>
        )}
      </Part>

      <Part n={2} t="What should happen to them">
        <div className="space-y-2">
          {shown.map((k) => {
            const open = m.open.includes(k) !== here.includes(k), on = KINDS[k].acts.filter((a) => m.choice[k].includes(a.id));
            return (
              <div key={k} data-kind={k} className="rounded-xl border bg-fd-background">
                <button type="button" aria-expanded={open} onClick={() => set({ open: m.open.includes(k) ? m.open.filter((x) => x !== k) : [...m.open, k] })} className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-3.5 py-2 text-start">
                  <Icon name={KINDS[k].icon} className="size-4.5 shrink-0 text-signal-ink" />
                  <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug"><span className="font-semibold">{KINDS[k].many[0].toUpperCase() + KINDS[k].many.slice(1)}</span>{!open && <span className="block text-sm text-fd-muted-foreground">{on.length ? on.map((a) => a.t).join(', ') : 'Nothing'}</span>}</span>
                  <ChevronDown aria-hidden className={`size-4 shrink-0 text-fd-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && (
                  <ul className="border-t py-1">
                    {KINDS[k].acts.map((a) => (
                      <li key={a.id} className="flex items-start gap-3 px-3.5 py-2">
                        <input id={`do-${k}-${a.id}`} type="checkbox" checked={m.choice[k].includes(a.id)} onChange={() => flip(k, a.id)} className="mt-1 size-4 shrink-0 cursor-pointer accent-(--signal-ink)" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3"><label htmlFor={`do-${k}-${a.id}`} className="cursor-pointer text-[0.9375rem] font-medium">{a.t}</label><RiskBadge risk={a.risk} /></div>
                          <p className="text-sm leading-relaxed text-fd-muted-foreground">{a.d} <a href={step(a.page)} className="font-medium whitespace-nowrap text-signal-ink underline underline-offset-4">Read the step</a></p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
        {kept < 2 && <Notice><strong className="font-semibold">{kept ? 'Only one emergency account is' : 'Your emergency accounts aren’t'} set.</strong> Add the object IDs, and every script leaves them alone even if the list names them. The account you run it with is left alone too. If the script can’t look it up, a real run stops before it changes anything and asks for its ID. <button type="button" onClick={() => openPanel('params', kept && isGuid(safety.keep[0]) ? 'BREAKGLASS_2' : 'BREAKGLASS_1')} className="cursor-pointer font-medium text-signal-ink underline underline-offset-4">Add them</button></Notice>}
        {!isGuid(safety.tenant) && <Notice><strong className="font-semibold">No tenant ID is set.</strong> With one, the script refuses to run if you’re signed in to the wrong tenant. <button type="button" onClick={() => openPanel('params', 'TENANT_ID')} className="cursor-pointer font-medium text-signal-ink underline underline-offset-4">Add it</button></Notice>}
      </Part>

      <Part n={3} t="Your script">
        <div role="tablist" aria-label="How to run it" className="mb-4 grid grid-cols-3 gap-1 rounded-xl border bg-fd-background p-1">
          {([['paste', 'Copy and paste'], ['file', 'Use a .csv file'], ['undo', 'Undo']] as [Way, string][]).map(([w, t]) => <button key={w} type="button" role="tab" id={`way-${w}`} aria-selected={m.way === w} aria-controls="way-panel" onClick={() => set({ way: w, run: false })} className={`min-h-10 cursor-pointer rounded-lg px-2 text-sm leading-tight font-medium ${m.way === w ? 'bg-fd-foreground text-fd-background' : 'text-fd-muted-foreground hover:text-fd-foreground'}`}>{t}</button>)}
        </div>
        <div role="tabpanel" id="way-panel" aria-labelledby={`way-${m.way}`}>
          {m.way === 'paste' && (paste ? (
            <>
              <p className="mb-3 text-[0.9375rem] leading-relaxed">Your list is inside the script, so you can paste it into a PowerShell window as it is. Start with the practice run: it only looks, and prints what it would do.</p>
              <div className="mb-3 flex flex-wrap items-center gap-2">{mode}<Copy text={paste} className={strong}>Copy the script</Copy><button type="button" className={button} onClick={() => save(m.run ? 'contain-now.txt' : 'contain-practice.txt', paste)}><Download aria-hidden className="size-4" />Download</button></div>
              {m.run && <Notice><strong className="font-semibold">This one makes the changes</strong> to {items.filter((i) => m.choice[i.kind].length).length === 1 ? 'the one thing' : `all ${items.filter((i) => m.choice[i.kind].length).length} things`} in your list, without asking again. {final.length > 0 && `You can’t undo these: ${final.join('; ')}.`}</Notice>}
              {items.length > 300 && <Notice>This is a long list to paste. For more than a few hundred, <button type="button" onClick={() => set({ way: 'file' })} className="cursor-pointer font-medium text-signal-ink underline underline-offset-4">use the .csv script</button>.</Notice>}
              <div className="mt-3"><Script text={paste} name="paste" title={m.run ? 'Contain your list: makes the changes' : 'Contain your list: practice run'} /></div>
            </>
          ) : <p className="rounded-xl border border-dashed bg-fd-background px-4 py-6 text-center text-[0.9375rem] leading-relaxed text-fd-muted-foreground">{items.length ? 'Tick at least one thing to do in part 2.' : 'Add your list in part 1, and the script appears here.'}</p>)}
          {m.way === 'file' && (
            <>
              <p className="mb-3 text-[0.9375rem] leading-relaxed">This script reads a .csv file on your own server, so the list never has to touch this page. It holds the choices from part 2 for every kind. The .zip has the script, its undo, and {items.length ? 'your list as list.csv' : 'a template for the list'}.</p>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button type="button" className={strong} onClick={() => download('contain-from-list.zip', kit(items, m.choice, safety), 'application/zip')}><Download aria-hidden className="size-4" />Download the .zip</button>
                <Copy text={file}>Copy the script</Copy>
                {items.length > 0 && <button type="button" className={button} onClick={() => save('list.csv', toCsv(items), 'text/csv')}><Download aria-hidden className="size-4" />Only the list</button>}
              </div>
              <ol className="space-y-4 text-[0.9375rem] leading-relaxed">
                <li><p>Extract the .zip{items.length ? '' : ', put your list.csv beside the script'}, and open PowerShell in that folder. Look first:</p><Line text={'Unblock-File .\\*.ps1\n.\\contain-from-list.ps1 -Path .\\list.csv'} /></li>
                <li><p>Read what it would do. Then make the changes:</p><Line text={'.\\contain-from-list.ps1 -Path .\\list.csv -Run'} /></li>
              </ol>
              <p className="mt-3 mb-4 text-sm leading-relaxed text-fd-muted-foreground">If the file has only IDs or names, say what they are: <code translate="no" className="rounded bg-fd-muted px-1 py-0.5 font-mono text-[0.8125rem]">-Type vault</code>. It can be user, app, identity, vm, webapp, vault, storage or other.</p>
              <Script text={file} name="file" title="contain-from-list.ps1" />
            </>
          )}
          {m.way === 'undo' && (
            <>
              <p className="mb-3 text-[0.9375rem] leading-relaxed">Before each change that can be undone, the script writes down how to put it back, in a file that ends in <code translate="no" className="rounded bg-fd-muted px-1 py-0.5 font-mono text-[0.8125rem]">-undo.jsonl</code>. This reads the newest of those files and puts back that run, the last change first. Every run has its own file. To put back an earlier run, change the line that starts with <code translate="no" className="rounded bg-fd-muted px-1 py-0.5 font-mono text-[0.8125rem]">$File =</code> to the name of that file, in quotes. Changes that failed are skipped. Run it in the same folder. It restores what was there: an owner, a role or an address that the attacker added comes back too, so read the practice run first. It can’t bring back sessions, passwords, keys, secrets, certificates or federated credentials, and it only prints the command for an account that was disabled in Active Directory. The .zip in “Use a .csv file” has it as a script too.</p>
              <div className="mb-3 flex flex-wrap items-center gap-2">{mode}<Copy text={undo} className={strong}>Copy the undo</Copy></div>
              <Script text={undo} name="undo" title={m.run ? 'Undo the newest run here: makes the changes' : 'Undo the newest run here: practice run'} />
            </>
          )}
        </div>
      </Part>
    </div>
  );
}
