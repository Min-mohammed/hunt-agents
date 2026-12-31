import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Scissors, Swords } from 'lucide-react';
import type { SceneCut, SceneData } from '../data';
import { ICONS } from './icons';

type Pt = { x: number; y: number };
interface Box extends Pt { w: number; h: number; icon: string; title: string[]; sub: string[] }

/** Break a label into lines of at most `max` characters, at spaces only. */
function wrap(s: string, max: number) {
  const out: string[] = [];
  for (const w of s.split(' ')) {
    const last = out[out.length - 1];
    if (last !== undefined && (last + ' ' + w).length <= max) out[out.length - 1] = last + ' ' + w;
    else out.push(w);
  }
  return out;
}
/** Wide: the drawing as authored, spread over the space there is, with type that keeps its size.
    Narrow: turned on its side, so that nothing shrinks below reading size on a phone. */
function layout(d: SceneData, width: number) {
  const wide = width === 0 || width >= 620;
  const boxes: Record<string, Box> = {};
  const ids = Object.keys(d.nodes);
  if (wide) {
    const w = Math.max(680, Math.min(width || 976, 976)), bw = Math.max(150, Math.min(200, w * 0.206)), roomy = w > 860;
    const type = roomy ? { fs: 16, ss: 13, lh: 19, sh: 16, ix: 44 } : { fs: 14.5, ss: 12, lh: 17, sh: 14.5, ix: 38 };
    const text = bw - type.ix - 8, xs = ids.map((id) => d.nodes[id].x), lo = Math.min(96, ...xs), hi = Math.max(864, ...xs), m = bw / 2 + 12;
    for (const id of ids) {
      const n = d.nodes[id], title = wrap(n.t, Math.floor(text / (type.fs * 0.51))), sub = n.s ? wrap(n.s, Math.floor(text / (type.ss * 0.5))) : [];
      boxes[id] = { x: m + ((n.x - lo) / (hi - lo)) * (w - 2 * m), y: n.y, w: bw, h: Math.max(56, 22 + title.length * type.lh + sub.length * type.sh), icon: n.icon, title, sub };
    }
    const pad = Math.max(0, ...ids.map((id) => Math.max(boxes[id].h / 2 + 14 - boxes[id].y, boxes[id].y + boxes[id].h / 2 + 14 - 380)));
    return { wide, type: { ...type, room: text }, boxes, w, h: 380 + pad * 2, dy: pad, dx: 0 };
  }
  const xs = [...new Set(ids.map((id) => d.nodes[id].x))].sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 40);
  for (const id of ids) {
    const n = d.nodes[id], title = wrap(n.t, 13), sub = n.s ? wrap(n.s, 17) : [];
    const row = xs.findIndex((x) => Math.abs(x - n.x) <= 40), col = n.y <= 120 ? 0 : n.y < 250 ? 1 : 2;
    boxes[id] = { x: 60 + col * 130, y: 62 + row * 132, w: 106, h: 40 + title.length * 15 + sub.length * 13, icon: n.icon, title, sub };
  }
  return { wide, type: { fs: 13, ss: 11, lh: 15, sh: 13, ix: 0, room: 98 }, boxes, w: 380, h: 124 + (xs.length - 1) * 132, dy: 0, dx: 0 };
}
/** Where the line between two boxes leaves the first one. */
function edgePoint(a: Box, b: Pt): Pt {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.min(dx ? (a.w / 2 + 3) / Math.abs(dx) : Infinity, dy ? (a.h / 2 + 3) / Math.abs(dy) : Infinity, 0.5);
  return { x: a.x + dx * t, y: a.y + dy * t };
}
/** One long word, such as a host name, is narrowed a little rather than allowed out of its box. */
const squeeze = (t: string, char: number, room: number) => (t.length * char > room ? { textLength: room, lengthAdjust: 'spacingAndGlyphs' as const } : {});
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const pair = (a: string, b: string) => [a, b].sort().join('|');

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    setW(ref.current.clientWidth);
    const o = new ResizeObserver(([e]) => setW(e.contentRect.width));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

export function Scene({ d, autoPlay = false }: { d: SceneData; autoPlay?: boolean }) {
  const uid = useId().replace(/[^\w-]/g, '');
  const [ref, width] = useWidth<HTMLDivElement>();
  const { wide, type, boxes, w, h, dx, dy } = useMemo(() => layout(d, width), [d, width]);
  const [mode, setMode] = useState<'attack' | 'contain'>('attack');
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [run, setRun] = useState(0);
  const cuts = d.cuts ?? [];
  const list = mode === 'attack' ? d.steps : cuts;
  const step = mode === 'attack' ? d.steps[i] : undefined;
  const cut = mode === 'contain' ? cuts[i] : undefined;

  const go = (n: number) => {
    setI(Math.max(0, Math.min(list.length - 1, n)));
    setRun((r) => r + 1);
  };
  const switchTo = (m: 'attack' | 'contain') => {
    setMode(m);
    setI(0);
    setPlaying(false);
    setRun((r) => r + 1);
  };
  useEffect(() => {
    if (autoPlay && !matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true);
  }, [autoPlay]);
  // stay on each step long enough to read it
  useEffect(() => {
    if (!playing) return;
    const cur = list[i], read = 1700 + (cur.t.length + cur.d.length) * 38;
    const t = setTimeout(() => (i < list.length - 1 ? go(i + 1) : setPlaying(false)), read);
    return () => clearTimeout(t);
  }, [playing, i, mode]);

  // the packet: runs once along the current path, or into the cut and stops there
  const packet = useRef<SVGGElement>(null);
  useEffect(() => {
    const g = packet.current;
    if (!g) return;
    g.style.opacity = '0';
    if (run === 0 && !autoPlay) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let pts: Pt[] = [];
    if (step) pts = step.path.map((p) => boxes[p]);
    else if (cut && typeof cut.at !== 'string') pts = [boxes[cut.at[0]], cutPoint(cut)];
    if (pts.length < 2) return;
    const seg = pts.slice(1).map((p, n) => Math.hypot(p.x - pts[n].x, p.y - pts[n].y));
    const total = seg.reduce((a, b) => a + b, 0), time = Math.min(2600, 500 + total * 2.1), t0 = performance.now();
    const at = (dist: number) => {
      let n = 0;
      while (n < seg.length - 1 && dist > seg[n]) dist -= seg[n++];
      return lerp(pts[n], pts[n + 1], seg[n] ? Math.min(1, Math.max(0, dist / seg[n])) : 1);
    };
    let raf = 0;
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / time), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      [...g.children].forEach((c, n) => {
        const p = at(Math.max(0, e * total - n * 11));
        c.setAttribute('cx', String(p.x));
        c.setAttribute('cy', String(p.y));
      });
      g.style.opacity = t < 1 ? '1' : '0';
      if (t < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [run, mode, i, boxes]);

  function cutPoint(c: SceneCut): Pt {
    if (typeof c.at === 'string') {
      const b = boxes[c.at.replace('node:', '')];
      return { x: b.x + b.w / 2 - 6, y: b.y - b.h / 2 + 4 };
    }
    const a = boxes[c.at[0]], b = boxes[c.at[1]];
    return lerp(edgePoint(a, b), edgePoint(b, a), c.pos ?? 0.5);
  }

  const edges = useMemo(() => {
    const m = new Map<string, [string, string]>();
    for (const s of d.steps) s.path.slice(1).forEach((p, n) => m.has(pair(s.path[n], p)) || m.set(pair(s.path[n], p), [s.path[n], p]));
    for (const c of cuts) if (typeof c.at !== 'string' && !m.has(pair(...c.at))) m.set(pair(...c.at), c.at);
    return [...m.entries()];
  }, [d]);

  const past = new Set<string>(), live: [string, string][] = [], held = new Set<string>(), on = new Set<string>(), dead = new Set<string>(), shut = new Set<string>();
  const upto = mode === 'attack' ? i : d.steps.length;
  d.steps.slice(0, upto).forEach((s) => s.path.forEach((p, n) => (held.add(p), n && past.add(pair(s.path[n - 1], p)))));
  if (step) step.path.forEach((p, n) => (on.add(p), n && live.push([step.path[n - 1], p])));
  const applied = mode === 'contain' ? cuts.slice(0, i + 1) : [];
  for (const c of applied) typeof c.at === 'string' ? shut.add(c.at.replace('node:', '')) : dead.add(pair(...c.at));

  const lootState = (k: string) => {
    const start = d.start?.includes(k);
    const got = start || d.steps.slice(0, mode === 'attack' ? i + 1 : undefined).some((s) => s.gain?.includes(k));
    const lost = (mode === 'attack' && d.steps.slice(0, i + 1).some((s) => s.lose?.includes(k))) || applied.some((c) => c.kill?.includes(k));
    return lost ? 'lost' : got ? 'held' : 'not yet';
  };
  const line = (a: string, b: string) => {
    const p = edgePoint(boxes[a], boxes[b]), q = edgePoint(boxes[b], boxes[a]);
    return { x1: p.x, y1: p.y, x2: q.x, y2: q.y };
  };
  const cur = list[i];
  const btn = 'grid size-10 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground disabled:cursor-default disabled:opacity-35';

  return (
    <figure className="not-prose my-7 overflow-hidden rounded-2xl border bg-fd-card" aria-label="Animated walk-through">
      <div className="no-print flex items-center gap-1 border-b p-1.5">
        {cuts.length > 0 ? (
          <div role="group" aria-label="View" className="flex rounded-lg bg-fd-background p-0.5">
            {(['attack', 'contain'] as const).map((m) => (
              <button
                key={m} type="button" aria-pressed={mode === m} onClick={() => switchTo(m)}
                className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors ${mode === m ? (m === 'attack' ? 'bg-attack/15 text-attack' : 'bg-signal text-on-signal') : 'text-fd-muted-foreground hover:text-fd-foreground'}`}
              >
                {m === 'attack' ? <Swords aria-hidden className="size-4" /> : <Scissors aria-hidden className="size-4" />}
                {d.labels?.[m] ?? (m === 'attack' ? 'Attack' : 'Contain')}
              </button>
            ))}
          </div>
        ) : (
          <span className="px-2.5 text-sm font-medium">{d.labels?.attack ?? 'Attack'}</span>
        )}
        <div className="ms-auto flex items-center">
          <button type="button" className={btn} onClick={() => (setPlaying(false), go(i - 1))} disabled={i === 0} aria-label="Previous step"><ChevronLeft className="size-5" /></button>
          <button
            type="button" aria-label={playing ? 'Pause' : 'Play'}
            className="grid size-10 cursor-pointer place-items-center rounded-full bg-signal text-on-signal transition-transform active:scale-95"
            onClick={() => {
              if (playing) return setPlaying(false);
              go(i === list.length - 1 ? 0 : i);
              setPlaying(true);
            }}
          >
            {playing ? <Pause className="size-4.5" fill="currentColor" /> : <Play className="ms-0.5 size-4.5" fill="currentColor" />}
          </button>
          <button type="button" className={btn} onClick={() => (setPlaying(false), go(i + 1))} disabled={i === list.length - 1} aria-label="Next step"><ChevronRight className="size-5" /></button>
        </div>
      </div>

      <div ref={ref} className="stage">
        <svg viewBox={`${-dx} ${-dy} ${w} ${h}`} className="mx-auto block w-full" style={{ maxWidth: wide ? undefined : 440 }} aria-hidden>
          <defs>
            <marker id={`${uid}a`} viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0.6 7.4 4 0 7.4z" fill="var(--attack)" /></marker>
          </defs>
          {edges.map(([k, [a, b]]) => (
            <line key={k} {...line(a, b)} className={`edge ${dead.has(k) ? 'dead' : past.has(k) ? 'past' : ''}`} />
          ))}
          {live.map(([a, b], n) => <line key={n} {...line(a, b)} className="edge live" markerEnd={`url(#${uid}a)`} />)}
          <g ref={packet} style={{ opacity: 0 }}>
            <circle r="7" className="packet" /><circle r="5.5" className="packet" opacity=".5" /><circle r="4" className="packet" opacity=".25" />
          </g>
          {Object.entries(boxes).map(([id, b]) => {
            const I = ICONS[b.icon] ?? ICONS.box, top = b.y - b.h / 2;
            const hot = b.icon === 'actor';
            return (
              <g key={id} className={`${on.has(id) ? 'on' : held.has(id) ? 'held' : ''} ${shut.has(id) ? 'shut' : ''}`}>
                <rect className="node" x={b.x - b.w / 2} y={top} width={b.w} height={b.h} rx={wide ? 12 : 10} />
                {wide ? (
                  <>
                    <I x={b.x - b.w / 2 + 12} y={b.y - 10} width={20} height={20} strokeWidth={1.7} color={hot ? 'var(--attack)' : 'var(--color-fd-muted-foreground)'} />
                    {b.title.map((t, n) => <text key={n} x={b.x - b.w / 2 + type.ix} y={b.y - (b.title.length * type.lh + b.sub.length * type.sh) / 2 + type.lh * 0.76 + n * type.lh} fontSize={type.fs} fontWeight="600" {...squeeze(t, type.fs * 0.56, type.room)}>{t}</text>)}
                    {b.sub.map((t, n) => <text key={n} className="sub" x={b.x - b.w / 2 + type.ix} y={b.y - (b.title.length * type.lh + b.sub.length * type.sh) / 2 + b.title.length * type.lh + type.sh * 0.76 + n * type.sh} fontSize={type.ss} {...squeeze(t, type.ss * 0.53, type.room)}>{t}</text>)}
                  </>
                ) : (
                  <>
                    <I x={b.x - 9} y={top + 8} width={18} height={18} strokeWidth={1.7} color={hot ? 'var(--attack)' : 'var(--color-fd-muted-foreground)'} />
                    {b.title.map((t, n) => <text key={n} textAnchor="middle" x={b.x} y={top + 41 + n * 15} fontSize="13" fontWeight="600" {...(t.length > 14 ? { textLength: 98, lengthAdjust: 'spacingAndGlyphs' as const } : {})}>{t}</text>)}
                    {b.sub.map((t, n) => <text key={n} className="sub" textAnchor="middle" x={b.x} y={top + 40 + b.title.length * 15 + n * 13} fontSize="11" {...(t.length > 18 ? { textLength: 98, lengthAdjust: 'spacingAndGlyphs' as const } : {})}>{t}</text>)}
                  </>
                )}
              </g>
            );
          })}
          {applied.map((c, n) => {
            const p = cutPoint(c), now = n === i;
            return (
              <g key={n} transform={`translate(${p.x} ${p.y})`}>
                {now && <circle r="19" fill="none" stroke="var(--signal-ink)" strokeWidth="1.5" className="motion-safe:animate-ping" style={{ transformOrigin: 'center', transformBox: 'fill-box', animationIterationCount: 2 }} />}
                <circle r="13.5" fill="var(--signal)" stroke="var(--stage)" strokeWidth="3" />
                <Scissors x={-7.5} y={-7.5} width={15} height={15} strokeWidth={2.2} color="var(--on-signal)" />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="border-t p-4 sm:p-5">
        <div className="no-print mb-3 flex gap-1" role="group" aria-label="Go to a step">
          {list.map((x, n) => (
            <button key={n} type="button" onClick={() => (setPlaying(false), go(n))} aria-label={`${n + 1}: ${x.t}`} aria-current={n === i ? 'step' : undefined} className="group h-6 flex-1 cursor-pointer">
              <span className={`block h-1 rounded-full transition-colors ${n === i ? (mode === 'attack' && cuts.length ? 'bg-attack' : 'bg-signal-ink') : n < i ? 'bg-fd-muted-foreground' : 'bg-fd-border group-hover:bg-fd-muted-foreground'}`} />
            </button>
          ))}
        </div>
        <div aria-live="polite" className="min-h-28 sm:min-h-24">
          <p className="text-[1.0625rem] leading-snug font-semibold">
            <span className="num me-2 font-mono text-sm font-medium text-fd-muted-foreground">{i + 1}/{list.length}</span>
            {cur.t}
          </p>
          <p className="mt-1.5 max-w-[68ch] text-[0.9375rem] leading-relaxed text-fd-muted-foreground">{cur.d}</p>
          {step?.log && (
            <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border bg-fd-background px-3 py-2 font-mono text-[0.8125rem] leading-relaxed">
              <span className="font-medium text-signal-ink">{step.log.s}</span>
              <span className="min-w-0 wrap-anywhere text-fd-foreground/85">{step.log.v}</span>
            </p>
          )}
          {cut && (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="font-medium">Takes effect: {cut.time}</span>
              {cut.step && <a href={`#${cut.step}`} className="inline-flex min-h-9 items-center font-medium text-signal-ink underline underline-offset-4">Go to this step</a>}
            </p>
          )}
        </div>
        {d.loot && Object.keys(d.loot).length > 0 && (
          <div className="mt-4 border-t pt-4">
            <p className="mb-2 text-sm font-medium">{d.start ? 'What the attacker still holds' : 'What the attacker now holds'}</p>
            <ul className="flex flex-wrap gap-1.5">
              {Object.entries(d.loot).map(([k, l]) => {
                const s = lootState(k);
                return (
                  <li key={k} className={`rounded-md border px-2 py-1 text-[0.8125rem] leading-tight transition-colors duration-300 ${s === 'held' ? 'border-attack/50 bg-attack/10 text-attack' : s === 'lost' ? 'border-transparent bg-signal text-on-signal line-through decoration-2' : 'border-dashed text-fd-muted-foreground opacity-80'}`}>
                    {l.t}
                    <span className="sr-only">: {s === 'lost' ? 'cut off' : s}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <details className="group border-t">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-fd-muted-foreground select-none hover:text-fd-foreground sm:px-5">Read it as text</summary>
        <ol className="ms-9 list-decimal space-y-2 pe-5 pb-5 text-sm leading-relaxed marker:text-fd-muted-foreground">
          {d.steps.map((s, n) => <li key={n}><strong className="font-semibold">{s.t}.</strong> {s.d}{s.log && <> <code translate="no" className="font-mono text-xs text-fd-muted-foreground">{s.log.s}: {s.log.v}</code></>}</li>)}
        </ol>
        {cuts.length > 0 && (
          <div className="px-5 pb-5 text-sm">
            <p className="mb-2 font-semibold">Where to cut</p>
            <ul className="ms-4 list-disc space-y-2 leading-relaxed marker:text-fd-muted-foreground">
              {cuts.map((c, n) => <li key={n}><strong className="font-semibold">{c.t}</strong> ({c.time}). {c.d}</li>)}
            </ul>
          </div>
        )}
      </details>
    </figure>
  );
}
