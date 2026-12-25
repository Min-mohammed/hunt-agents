import { useMemo, useState } from 'react';
import kv from '../gen/kv.json';
import { site } from '../data';
import { useWidth } from './scene';

// ---------- how fast each side moves ----------
interface Item { t: string; s: number; v: string; r: string; lab?: boolean }
const M = 60, H = 3600, D = 86400;
const THEM: Item[] = [
  { t: 'Test a stolen storage key with a throwaway blob', s: 0.36, v: '0.4 seconds', r: 'gtig' },
  { t: 'Find out what an identity may create in Azure', s: 8, v: '8 seconds', r: 'gtig' },
  { t: 'From web shell to three vault secrets', s: 19, v: '19 seconds', r: 'mizan2', lab: true },
  { t: 'From a secret on GitHub to Key Vault data', s: 5 * M, v: 'about 5 minutes', r: 'ms-secrets' },
  { t: 'From a vault secret to SYSTEM on a domain controller', s: 6.5 * M, v: '6.5 minutes', r: 'mizan2', lab: true },
  { t: 'Try to delete 100 storage accounts', s: 7 * M, v: 'about 7 minutes', r: 'storm3168' },
];
const US: Item[] = [
  { t: 'Microsoft Graph refuses a disabled app', s: 90, v: '1 to 2 minutes', r: 'lab', lab: true },
  { t: 'Azure stops honoring a removed role', s: 10 * M, v: 'up to 10 minutes', r: 'rbac-ts' },
  { t: 'A revoked session ends in Exchange or Teams', s: 15 * M, v: 'up to 15 minutes', r: 'cae' },
  { t: 'An ordinary access token expires', s: 90 * M, v: 'up to 90 minutes', r: 'access-tokens' },
  { t: 'A managed identity token expires', s: D, v: 'about 24 hours', r: 'mi-faq' },
  { t: 'A refresh token expires, if nobody revokes it', s: 90 * D, v: '90 days', r: 'refresh-tokens' },
];
const LO = 0.1, HI = 90 * D * 1.6;
const pos = (s: number) => (Math.log(s / LO) / Math.log(HI / LO)) * 100;
const TICKS: [number, string][] = [[1, '1 s'], [M, '1 min'], [H, '1 h'], [D, '1 day'], [30 * D, '30 days']];
const sources = site.chart;

function Lane({ title, items, color }: { title: string; items: Item[]; color: string }) {
  return (
    <div>
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />{title}</p>
      <ul className="space-y-3.5">
        {items.map((i) => (
          <li key={i.t} className="group/row">
            <p className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm leading-snug">
              <span>{i.t}{i.lab && <span className="text-fd-muted-foreground"> (one lab)</span>}</span>
              <a href={sources[i.r].u} title={sources[i.r].t} target="_blank" rel="noreferrer noopener" className="text-xs text-fd-muted-foreground underline decoration-fd-border underline-offset-4 hover:text-fd-foreground">{sources[i.r].o}</a>
            </p>
            <div className="relative h-5">
              {TICKS.map(([s]) => <i key={s} aria-hidden className="absolute inset-y-0 w-px bg-fd-border" style={{ insetInlineStart: `${pos(s)}%` }} />)}
              <div className="absolute inset-y-1 start-0 rounded-e-[4px]" style={{ width: `${pos(i.s)}%`, background: color }} />
              <span className="num absolute inset-y-0 flex items-center px-2 text-[0.8125rem] font-medium whitespace-nowrap" style={pos(i.s) > 68 ? { insetInlineEnd: `${100 - pos(i.s)}%`, color: 'var(--bar-ink)' } : { insetInlineStart: `${pos(i.s)}%` }}>{i.v}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
export function SpeedChart() {
  return (
    <figure className="not-prose my-7 rounded-2xl border bg-fd-card p-4 sm:p-5">
      <div className="relative">
        <div className="relative space-y-8">
          <Lane title="How long the agents need" items={THEM} color="var(--bar-them)" />
          <Lane title="How long your controls need" items={US} color="var(--bar-us)" />
        </div>
        <div aria-hidden className="relative mt-3 h-5 border-t">{TICKS.map(([s, t]) => <span key={s} className="num absolute top-1.5 -translate-x-1/2 text-xs whitespace-nowrap text-fd-muted-foreground" style={{ insetInlineStart: `${Math.min(pos(s), 95)}%` }}>{t}</span>)}</div>
      </div>
      <figcaption className="mt-4 text-sm leading-relaxed text-fd-muted-foreground">Each tick is a much bigger jump than the one before it, because the scale is logarithmic.</figcaption>
    </figure>
  );
}

// ---------- one real vault being emptied ----------
type P = [number, number, string, string];
export function KvStrip() {
  const pts = kv.pts as unknown as P[];
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hit, setHit] = useState<number | null>(null);
  const vaults = useMemo(() => {
    const n = new Map<string, number>();
    pts.forEach((p) => n.set(p[2], (n.get(p[2]) ?? 0) + 1));
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [pts]);
  const w = Math.max(300, width || 720), left = 58, right = 14, laneH = 30, big = 74, max = 26.5 * 60;
  const x = (t: number) => left + (t / max) * (w - left - right);
  const tops = vaults.map((_, i) => (i === 0 ? 8 : 8 + big + 6 + (i - 1) * laneH));
  const h = 8 + big + 6 + (vaults.length - 1) * laneH + 26;
  // inside the busy lane, stack calls that share a moment
  const placed = useMemo(() => {
    const seen = new Map<string, number>();
    return pts.map((p) => {
      const lane = vaults.findIndex((v) => v[0] === p[2]), key = lane + ':' + Math.round(x(p[0]) / 6), n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      const mid = tops[lane] + (lane ? laneH / 2 : big / 2), off = lane ? 0 : ((n % 2 ? 1 : -1) * Math.ceil(n / 2) * 6.5);
      return { x: x(p[0]), y: mid + Math.max(-32, Math.min(32, off)), p };
    });
  }, [pts, w]);
  const move = (cx: number, cy: number) => {
    let b = -1, d = 26 ** 2;
    placed.forEach((q, i) => {
      const k = (q.x - cx) ** 2 + (q.y - cy) ** 2;
      if (k < d) (d = k), (b = i);
    });
    setHit(b < 0 ? null : b);
  };
  const cur = hit === null ? null : placed[hit], ok = pts.filter((p) => p[1]).length;
  const clock = (s: number) => `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, '0')} s`;
  return (
    <figure className="not-prose my-7 overflow-hidden rounded-2xl border bg-fd-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 pt-4 sm:px-5">
        <p className="font-semibold">One stolen identity, 25 minutes, six vaults</p>
        <ul className="flex gap-4 text-sm text-fd-muted-foreground"><li className="flex items-center gap-1.5"><svg width="10" height="10" aria-hidden><circle cx="5" cy="5" r="4" fill="var(--bar-them)" /></svg>Allowed ({ok})</li><li className="flex items-center gap-1.5"><svg width="10" height="10" aria-hidden><circle cx="5" cy="5" r="3.5" fill="none" stroke="var(--bar-us)" strokeWidth="2" /></svg>Refused ({pts.length - ok})</li></ul>
      </div>
      <div ref={ref} className="relative px-0">
        <svg width={w} height={h} className="block touch-pan-y" role="img" aria-label={`${pts.length} Key Vault calls in 25 minutes, ${ok} allowed`}
          onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); move(e.clientX - r.left, e.clientY - r.top); }}
          onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); move(e.clientX - r.left, e.clientY - r.top); }} onPointerLeave={() => setHit(null)}>
          {[0, 5, 10, 15, 20, 25].map((m) => <g key={m}><line x1={x(m * 60)} x2={x(m * 60)} y1={6} y2={h - 22} stroke="var(--color-fd-border)" /><text x={x(m * 60)} y={h - 7} fontSize="12" textAnchor="middle" fill="var(--color-fd-muted-foreground)">{m === 0 ? 'Start' : `${m} min`}</text></g>)}
          {vaults.map(([v], i) => <text key={v} x={14} y={tops[i] + (i ? laneH / 2 : big / 2) + 4} fontSize="12" fill="var(--color-fd-muted-foreground)" fontFamily="var(--font-mono)">{v.toLowerCase()}</text>)}
          {placed.map((q, i) => (q.p[1] ? <circle key={i} cx={q.x} cy={q.y} r={hit === i ? 5.5 : 3.6} fill="var(--bar-them)" stroke="var(--color-fd-card)" strokeWidth="1" /> : <circle key={i} cx={q.x} cy={q.y} r={hit === i ? 5.5 : 3.8} fill="var(--color-fd-card)" stroke="var(--bar-us)" strokeWidth="2" />))}
        </svg>
        {cur && (
          <div className="pointer-events-none absolute z-2 w-52 rounded-lg border bg-fd-popover px-3 py-2 text-[0.8125rem] leading-snug shadow-lg" style={{ left: Math.max(8, Math.min(w - 216, cur.x - 104)), top: cur.y > 70 ? cur.y - 74 : cur.y + 14 }}>
            <span className="font-medium">{cur.p[3]}</span> on {cur.p[2].toLowerCase()}<br /><span className="num text-fd-muted-foreground">{clock(cur.p[0])} after the first call. {cur.p[1] ? 'Allowed' : 'Refused'}</span>
          </div>
        )}
      </div>
      <figcaption className="border-t px-4 py-3 text-sm leading-relaxed text-fd-muted-foreground sm:px-5">
        Real events from an anonymised intrusion, published by ThreatDefence. {kv.shown} of the attacker's {kv.total} vault calls fall in these 25 minutes. <a href={sources['real-sp'].u} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">Source data</a>
      </figcaption>
    </figure>
  );
}
