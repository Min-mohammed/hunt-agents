import { useState, type ReactNode } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { toHref } from '../../router';
import { CopyButton } from '../../console/ui/bits';
import type { Row } from '../../console/types';
import { REF, clip, readRef, section, snap } from '../facts';

/** What an AI wrote is shown as text. Links, pictures and HTML stay the characters they are, so nothing in an answer can load or open anything. */
export const show = (v: unknown): string => (v === null || v === undefined || v === '' ? '' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : Array.isArray(v) ? v.map(show).filter(Boolean).join(', ') : typeof v === 'object' ? JSON.stringify(v) : /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(String(v)) ? String(v).slice(0, 19).replace('T', ' ') : String(v));
export function RowView({ r, all }: { r: Row; all?: boolean }) {
  const l = Object.entries(r).map(([k, v]) => [k, show(v)] as const).filter(([, v]) => v);
  return <dl className="text-sm">{l.slice(0, all ? undefined : 10).map(([k, v]) => <div key={k} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-0.5"><dt className="pt-px text-xs leading-relaxed text-fd-muted-foreground [overflow-wrap:anywhere]">{k}</dt><dd className="font-mono text-[0.8125rem] leading-relaxed [overflow-wrap:anywhere]">{clip(v, 600)}</dd></div>)}</dl>;
}
/** The row, or the part of the playbook, that a statement rests on */
export function Source({ at, onClose }: { at: string; onClose: () => void }) {
  const { id, row, ok } = readRef(at), s = snap(id), p = section(id);
  const box = (title: string, body: ReactNode, link?: [string, string]) => (
    <div className="my-2.5 rounded-xl border bg-fd-background p-3.5">
      <div className="flex items-start gap-3"><p className="min-w-0 flex-1 text-sm leading-snug font-semibold"><span className="me-2 font-mono text-xs font-medium text-signal-ink">{at.replace(/\W*rows?\W*/, '.')}</span>{title}</p><button type="button" onClick={onClose} aria-label="Close" className="-m-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent"><X aria-hidden className="size-4" /></button></div>
      <div className="mt-2">{body}</div>
      {link && <a href={toHref(link[0])} className="mt-2.5 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline">{link[1]}<ArrowRight aria-hidden className="size-3.5" /></a>}
    </div>
  );
  if (!ok) return box('This doesn’t exist', <p className="text-sm leading-relaxed text-amber">The AI pointed to something that isn’t in your case. Don’t rely on what it says there.</p>);
  if (p) return box(p.t, <p className="text-sm leading-relaxed text-fd-muted-foreground">{clip(p.text, 420)}</p>, [p.path, `Open “${p.page}”`]);
  const rows = row ? [s!.rows[row - 1]] : s!.rows.slice(0, 2);
  return box(`${s!.t}${row ? `, row ${row}` : ''}`, <div className="divide-y">{rows.map((r, i) => <div key={i} className="py-1.5 first:pt-0"><RowView r={r} /></div>)}{!row && s!.rows.length > 2 && <p className="pt-2 text-sm text-fd-muted-foreground">and {s!.rows.length - 2} more rows</p>}{!s!.rows.length && <p className="text-sm text-fd-muted-foreground">No rows.</p>}</div>, s!.hunt ? [`/console/hunt#${s!.hunt}`, 'Open the result'] : undefined);
}
export function Chip({ at, on, onPick }: { at: string; on?: boolean; onPick: (at: string) => void }) {
  const { id, row, ok } = readRef(at), what = snap(id)?.t ?? section(id)?.t ?? 'nothing that exists';
  return <button type="button" aria-expanded={on} aria-label={`${row ? `Row ${row} of ` : ''}${what}`} title={what} onClick={() => onPick(at)} className={`mx-0.5 inline-flex min-h-6 cursor-pointer items-center rounded-md border px-1.5 align-baseline pointer-coarse:min-h-7 pointer-coarse:px-2 font-mono text-xs leading-none font-medium transition-colors ${!ok ? 'border-amber/60 text-amber line-through' : on ? 'border-transparent bg-signal text-on-signal' : 'bg-fd-background text-fd-foreground hover:bg-fd-accent'}`}>{id}{row ? `.${row}` : ''}</button>;
}
/** Chips in a row, with the source under them when one is pressed */
export function Refs({ list }: { list: string[] }) {
  const [at, setAt] = useState('');
  if (!list.length) return null;
  return <><span className="-mx-0.5 inline-flex flex-wrap gap-y-1">{list.map((r) => <Chip key={r} at={r} on={r === at} onPick={(x) => setAt(x === at ? '' : x)} />)}</span>{at && <Source at={at} onClose={() => setAt('')} />}</>;
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function Text({ children, odd = [], onQuery }: { children: string; odd?: string[]; onQuery?: (kql: string) => void }) {
  const [at, setAt] = useState<[number, string] | null>(null), oddRe = odd.length ? new RegExp(`(${odd.map(esc).join('|')})`, 'gi') : null;
  const words = (t: string, key: string): ReactNode[] => (oddRe ? t.split(oddRe).map((x, i) => (i % 2 ? <span key={key + i} title="This isn’t anywhere in your case" className="text-amber underline decoration-wavy decoration-from-font underline-offset-3">{x}</span> : x)) : [t]);
  const line = (t: string, n: number): ReactNode[] => t.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\][]{1,80}\](?!\())/g).flatMap((x, i): ReactNode[] => {
    const key = `${n}-${i}-`;
    if (/^\*\*.+\*\*$/.test(x)) return [<strong key={key} className="font-semibold text-fd-foreground">{words(x.slice(2, -2), key)}</strong>];
    if (/^`.+`$/.test(x)) return [<code translate="no" key={key} className="rounded bg-fd-muted px-1 py-px font-mono text-[0.9em] [overflow-wrap:anywhere]">{words(x.slice(1, -1), key)}</code>];
    const refs = /^\[/.test(x) ? [...x.matchAll(REF)].map((m) => m[0]) : [];
    if (refs.length) return refs.map((r, j) => <Chip key={key + j} at={r} on={at?.[0] === n && at[1] === r} onPick={(v) => setAt(at?.[0] === n && at[1] === v ? null : [n, v])} />);
    return words(x, key);
  });
  const parts: ReactNode[] = [], src = children.replace(/\r/g, '').split('\n');
  let n = 0;
  for (let i = 0; i < src.length; ) {
    const l = src[i], key = n++;
    if (/^\s*```/.test(l)) {
      const kql = /```\s*(kql|kusto)/i.test(l), body: string[] = [];
      for (i++; i < src.length && !/^\s*```/.test(src[i]); i++) body.push(src[i]);
      i++;
      parts.push(<div key={key}><pre translate="no" className="overflow-x-auto rounded-xl border bg-fd-background p-3 font-mono text-[0.8125rem] leading-relaxed">{body.join('\n')}</pre><div className="mt-1 -ms-3 flex flex-wrap"><CopyButton look="quiet" text={() => body.join('\n')} />{kql && onQuery && <button type="button" onClick={() => onQuery(body.join('\n'))} className="min-h-11 cursor-pointer rounded-xl px-3 text-sm font-medium text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground sm:min-h-10">Check it, so I can run it</button>}</div></div>);
    } else if (!l.trim()) { i++; continue; } else if (/^\s*(?:[-*•]|\d+[.)])\s+/.test(l)) {
      const num = /^\s*\d/.test(l), items: string[] = [];
      for (; i < src.length && (/^\s*(?:[-*•]|\d+[.)])\s+/.test(src[i]) || (/^\s{2,}\S/.test(src[i]) && items.length)); i++) if (/^\s*(?:[-*•]|\d+[.)])\s+/.test(src[i])) items.push(src[i].replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')); else items[items.length - 1] += ' ' + src[i].trim();
      const T = num ? 'ol' : 'ul';
      parts.push(<T key={key} className={`space-y-1.5 ps-5 ${num ? 'list-decimal' : 'list-disc'} marker:text-fd-muted-foreground`}>{items.map((x, j) => <li key={j} dir="auto">{line(x, key * 100 + j)}{at?.[0] === key * 100 + j && <Source at={at[1]} onClose={() => setAt(null)} />}</li>)}</T>);
    } else {
      const body: string[] = [];
      for (; i < src.length && src[i].trim() && !/^\s*(```|(?:[-*•]|\d+[.)])\s+)/.test(src[i]); i++) body.push(src[i].replace(/^#{1,6}\s+(.*)$/, '**$1**'));
      parts.push(<div key={key}><p dir="auto">{line(body.join('\n'), key)}</p>{at?.[0] === key && <Source at={at[1]} onClose={() => setAt(null)} />}</div>);
    }
  }
  return <div className="space-y-3 leading-relaxed [overflow-wrap:anywhere] whitespace-pre-line">{parts}</div>;
}
