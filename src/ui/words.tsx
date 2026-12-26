import { useState } from 'react';
import { site } from '../data';
import { toHref } from '../router';
import { Filter } from './tools';

/** The difficult words of a page, right under its title. Press one to read what it means, without leaving the page. */
export function PageWords({ ids }: { ids: string[] }) {
  const [open, setOpen] = useState('');
  if (!ids.length) return null;
  const word = site.words[open];
  return (
    <section aria-label="Words on this page" className="no-print not-prose mb-3 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="me-1.5 text-fd-muted-foreground">Words on this page</p>
        {ids.map((id) => <button key={id} type="button" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)} className={`h-8 cursor-pointer rounded-full border px-3 font-medium transition-colors ${open === id ? 'border-transparent bg-fd-foreground text-fd-background' : 'hover:bg-fd-accent'}`}>{site.words[id].t}</button>)}
      </div>
      <div aria-live="polite">
        {word && <p className="mt-2.5 rounded-xl border bg-fd-card px-4 py-3 text-[0.9375rem] leading-relaxed"><strong className="font-semibold">{word.t}.</strong> {word.d} <a href={toHref(`/words#${open}`)} className="font-medium whitespace-nowrap text-signal-ink underline underline-offset-4">All words</a></p>}
      </div>
    </section>
  );
}
/** The page with all of them */
export function WordList({ d }: { d: { id: string; t: string; w: string[] }[] }) {
  const [q, setQ] = useState(''), low = q.trim().toLowerCase();
  const list = d.map((g) => ({ ...g, w: g.w.filter((id) => !low || `${site.words[id].t} ${site.words[id].d}`.toLowerCase().includes(low)) })).filter((g) => g.w.length);
  // the word itself comes before the words that only mention it
  const named = low ? d.flatMap((g) => g.w).filter((id) => site.words[id].t.toLowerCase().includes(low)) : [];
  const row = (id: string, anchor?: boolean) => (
    <div key={id} id={anchor ? id : undefined} className="grid gap-x-6 gap-y-0.5 px-4 py-3.5 target:bg-signal/15 sm:grid-cols-[11rem_1fr] sm:px-5">
      <dt className="font-semibold">{site.words[id].t}</dt>
      <dd className="leading-relaxed text-fd-foreground/85">{site.words[id].d}</dd>
    </div>
  );
  return (
    <div className="not-prose my-6">
      <Filter value={q} onChange={setQ} label="Type a word, for example token" />
      {named.length > 0 && <dl className="mt-5 divide-y overflow-hidden rounded-2xl border bg-fd-card">{named.map((id) => row(id))}</dl>}
      {(low ? [] : list).map((g) => (
        <section key={g.id} className="mt-9">
          <h2 id={g.id} className="mb-3 text-xl font-semibold">{g.t}</h2>
          <dl className="divide-y overflow-hidden rounded-2xl border bg-fd-card">{g.w.map((id) => row(id, true))}</dl>
        </section>
      ))}
      {low && list.some((g) => g.w.some((id) => !named.includes(id))) && (
        <section className="mt-9">
          <h2 className="mb-3 text-xl font-semibold">Also in the explanation of</h2>
          <dl className="divide-y overflow-hidden rounded-2xl border bg-fd-card">{list.flatMap((g) => g.w).filter((id) => !named.includes(id)).map((id) => row(id))}</dl>
        </section>
      )}
      {low && !list.length && <p className="mt-5 rounded-xl border border-dashed p-6 text-center leading-relaxed text-fd-muted-foreground">That word isn’t here yet. The search at the top looks through every page.</p>}
    </div>
  );
}
