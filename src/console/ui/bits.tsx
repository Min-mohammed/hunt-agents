import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AppWindow, Boxes, Check, Copy, Database, Fingerprint, Globe, HardDrive, Laptop, Monitor, UserRound, Vault, type LucideIcon } from 'lucide-react';
import { copyText } from '../../copy';
import type { Entity, Kind, Verdict } from '../types';

export const KIND_ICON: Record<Kind, LucideIcon> = { user: UserRound, app: AppWindow, mi: Fingerprint, ip: Globe, device: Laptop, vm: Monitor, vault: Vault, storage: HardDrive, webapp: Boxes, resource: Database };
const LOOK = {
  main: 'bg-signal text-on-signal font-semibold shadow-[0_1px_0_rgb(0_0_0/0.25)] hover:brightness-105',
  plain: 'border bg-fd-card font-medium hover:bg-fd-accent',
  quiet: 'font-medium text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground',
  danger: 'border border-attack/60 bg-fd-card font-medium text-attack hover:bg-attack/10',
};
export function Button({ look = 'plain', big, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOK; big?: boolean }) {
  return <button type="button" {...p} className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl text-center transition active:scale-[0.985] disabled:pointer-events-none disabled:opacity-45 ${big ? 'min-h-12 px-5 text-base' : 'min-h-11 px-4 text-sm sm:min-h-10'} ${LOOK[look]} ${className}`} />;
}
/** A line to type in, with its button. It isn't a real form, because some viewers don't let a page send one, and then the button would be dead. */
export function Entry({ onGo, className = '', children }: { onGo: () => void; className?: string; children: ReactNode }) {
  return <div className={className} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target as Element).tagName === 'INPUT') { e.preventDefault(); onGo(); } }}>{children}</div>;
}
export function CopyButton({ text, label = 'Copy', look = 'plain' }: { text: () => string; label?: string; look?: keyof typeof LOOK }) {
  const [ok, setOk] = useState(false);
  return <Button look={look} onClick={() => void copyText(text()).then(() => (setOk(true), setTimeout(() => setOk(false), 1600)))}>{ok ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}{ok ? 'Copied' : label}</Button>;
}
export function Card({ children, className = '', ...p }: { children: ReactNode; className?: string; id?: string; 'aria-label'?: string }) {
  return <section {...p} className={`rounded-2xl border bg-fd-card ${className}`}>{children}</section>;
}
export function Title({ children, sub, right }: { children: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-[2rem]">{children}</h1>
        {sub && <p className="mt-1.5 max-w-[62ch] leading-relaxed text-pretty text-fd-muted-foreground">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
/** One of a few answers. Big enough to hit with a thumb. */
export function Choice<T extends string>({ value, items, onChange, label }: { value: T | undefined; items: { v: T; t: string; tone?: 'bad' | 'ok' }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full rounded-xl border bg-fd-background p-0.5">
      {items.map((i) => {
        const on = value === i.v;
        return <button key={i.v} type="button" role="radio" aria-checked={on} onClick={() => onChange(i.v)} className={`min-h-10 cursor-pointer rounded-[10px] px-3 text-sm font-medium whitespace-nowrap transition-colors sm:min-h-9 ${on ? (i.tone === 'bad' ? 'bg-attack text-fd-background' : i.tone === 'ok' ? 'bg-ok text-fd-background' : 'bg-fd-secondary text-fd-foreground') : 'text-fd-muted-foreground hover:text-fd-foreground'}`}>{i.t}</button>;
      })}
    </div>
  );
}
/** An address can't be compromised. It is theirs or ours. */
export const Verdicts = ({ e, onChange }: { e: Entity; onChange: (v: Verdict) => void }) => (
  <Choice label={e.kind === 'ip' ? `Whose address is ${e.name}?` : `Is ${e.name} compromised?`} value={e.verdict} onChange={onChange} items={[{ v: 'confirmed', t: e.kind === 'ip' ? 'The attacker’s' : 'Compromised', tone: 'bad' }, { v: 'suspected', t: 'Not sure' }, { v: 'cleared', t: e.kind === 'ip' ? 'Ours' : 'Fine', tone: 'ok' }]} />
);
export function Bar({ done, all, label }: { done: number; all: number; label: string }) {
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={all} aria-valuenow={done} aria-label={label}>
      <div className="flex justify-between gap-4 text-sm"><span className="font-medium">{label}</span>{all > 0 && <span className="num font-mono text-fd-muted-foreground">{done}/{all}</span>}</div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-fd-muted"><div className={`h-full rounded-full bg-signal transition-[width] duration-300 ${all ? '' : 'animate-pulse'}`} style={{ width: `${all ? (done / all) * 100 : 30}%` }} /></div>
    </div>
  );
}
const pad = (n: number) => String(n).padStart(2, '0');
export function useNow(every = 1000) {
  const [t, set] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => set(Date.now()), every); return () => clearInterval(i); }, [every]);
  return t;
}
export function Elapsed({ from }: { from: string }) {
  const s = Math.max(0, Math.floor((useNow() - Date.parse(from)) / 1000)), d = Math.floor(s / 86400);
  return <span className="num font-mono">{d > 0 ? `${d}d ` : ''}{pad(Math.floor((s % 86400) / 3600))}:{pad(Math.floor((s % 3600) / 60))}:{pad(s % 60)}</span>;
}
export const utc = (iso: string) => iso.slice(0, 19).replace('T', ' ');
export const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
export const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** A breaker on its side. Off: nothing happens. On: it goes with the next cut. */
export function Throw({ on, done, bad, onFlip, label }: { on: boolean; done?: boolean; bad?: boolean; onFlip?: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={!onFlip} onClick={onFlip}
      className="relative h-9 w-16 shrink-0 cursor-pointer rounded-[10px] bg-(--slot) p-1 shadow-[0_2px_5px_rgb(0_0_0/0.5)_inset,0_1px_0_rgb(255_255_255/0.12)] outline-offset-3 disabled:cursor-default">
      <span aria-hidden className={`hazard absolute inset-y-1 start-1 w-8 rounded-[6px] transition-opacity duration-150 ${on ? 'opacity-100' : 'opacity-0'}`} />
      <span aria-hidden className={`absolute inset-y-1 start-1 grid w-7 place-items-center rounded-[6px] bg-linear-to-b from-[#fbfaf6] to-[#c9c7bf] shadow-[0_2px_4px_rgb(0_0_0/0.45),0_1px_0_#fff_inset] transition-transform duration-200 ease-[cubic-bezier(.3,1.5,.5,1)] motion-reduce:transition-none ${on ? 'translate-x-7' : ''}`}>
        {done ? <Check className={`size-4 ${bad ? 'text-[#b8321d]' : 'text-[#1c6b45]'}`} strokeWidth={3} /> : <span className="flex gap-[3px]"><i className="block h-3.5 w-px bg-black/35" /><i className="block h-3.5 w-px bg-black/35" /><i className="block h-3.5 w-px bg-black/35" /></span>}
      </span>
    </button>
  );
}
