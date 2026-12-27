import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, CircleAlert, CircleCheck, Crosshair, Fingerprint, Loader, RotateCcw, Scissors, Search } from 'lucide-react';
import { Hint } from '#ai';
import { router, toHref } from '../../router';
import { addEntity, entityId, log, patchEntity, setVerdict, useCase } from '../case';
import { HUNTS } from '../hunts';
import { LEVEL, MI_HUNTS, asEntity, signs, urgency, type Identity, type Sign } from '../identities';
import { sure } from '../report';
import { readMi, sweep, useSession } from '../session';
import type { Case } from '../types';
import { Bar, Button, Card, Choice, Title, ago, plural } from './bits';
import { Switches } from './contain';
import { Connected } from './gate';

const TONE = { tenant: 'text-attack', azure: 'text-attack', secrets: 'text-attack', data: 'text-amber', some: 'text-amber', read: 'text-fd-muted-foreground', none: 'text-fd-muted-foreground' } as const;
const strong = (i: Identity) => ['tenant', 'azure', 'secrets'].includes(i.level);
const listed = (l: string[], n = 3) => (l.length <= n ? (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`) : `${l.slice(0, n - 1).join(', ')} and ${l.length - n + 1} more`);
const whose = (i: Identity) => (i.shared ? (i.hosts.length ? `Used by ${listed(i.hosts.map((h) => h.name))}` : 'Shared, attached to nothing you can see') : i.hosts[0] ? `Belongs to ${i.hosts[0].name}` : 'Belongs to one resource');

/** Has any hunt had an answer? One that failed says nothing about these identities. */
const looked = (c: Case) => c.findings.some((f) => f.state === 'hit' || f.state === 'none');
function Why({ s }: { s: Sign }) {
  const hunt = s.hunt && <a href={toHref(`/console/hunt#${s.hunt}`)} className="font-medium underline underline-offset-4">{HUNTS[s.hunt].t}</a>;
  return (
    <li className="flex items-start gap-2 text-sm leading-relaxed"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-attack" />
      <span>{!s.host ? <>A hunt saw it: {hunt}</> : s.state ? <><strong className="font-semibold">{s.host}</strong> {s.state === 'confirmed' ? 'is compromised' : 'is under suspicion'}. Anyone on it can ask for these tokens</> : <><strong className="font-semibold">{s.host}</strong>, which can ask for these tokens, is in a result: {hunt}</>}</span></li>
  );
}
function Row({ i, why, on, flip }: { i: Identity; why?: Sign[]; on: boolean; flip: () => void }) {
  const gaps = !!useSession().mi?.notes.length, c = useCase()!, e = c.entities.find((x) => x.id === entityId('mi', i.id)), cuts = c.cuts.filter((k) => k.target === e?.id && k.ran && k.state !== 'undone'), held = cuts.length > 0 && cuts.every(sure), all = c.cuts.some((k) => k.id === 'switch:k5' && k.ran && k.state === 'done'), kept = e?.verdict === 'cleared', key = `mi-${i.id}`;
  const direct = why?.filter((x) => !x.host) ?? [], near = why?.filter((x) => x.host) ?? [], short = [...direct.slice(0, 2), ...near.slice(0, direct.length ? 1 : 2)];
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3">
        <input id={key} type="checkbox" checked={on} disabled={kept} onChange={flip} className="mt-0.5 size-5.5 cursor-pointer accent-(--signal-ink) disabled:opacity-40" />
        <div className="min-w-0">
          <label htmlFor={key} className="flex cursor-pointer flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <span className="font-semibold [overflow-wrap:anywhere]">{i.name}</span>
            <span className={`text-sm font-medium ${held || (all && !kept) ? 'text-ok' : TONE[i.level]}`}>{held || (all && !kept) ? 'Cut and checked' : LEVEL[i.level]}</span>
            <span className="w-full text-sm text-fd-muted-foreground [overflow-wrap:anywhere]">{whose(i)}{kept ? '. You marked it as fine' : e?.verdict === 'confirmed' ? '. Compromised' : e?.caution ? '. Will be cut to be safe' : ''}</span>
          </label>
          {short.length > 0 && <ul className="mt-2 space-y-1">{short.map((s, n) => <Why key={n} s={s} />)}</ul>}
          <details className="group mt-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-fd-muted-foreground hover:text-fd-foreground sm:pointer-fine:min-h-9 [&::-webkit-details-marker]:hidden"><ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />{i.can.length ? `What it opens, ${i.can.length === 1 ? 'one thing' : `${i.can.length} things`}` : 'More about it'}</summary>
            {i.can.length > 0 ? <ul className="mt-1 divide-y rounded-xl border bg-fd-background text-sm">{i.can.map((r, n) => <li key={n} className="px-3 py-2 leading-relaxed"><span className={`font-medium [overflow-wrap:anywhere] ${r.rank >= 60 ? 'text-attack' : ''}`}>{r.t}</span> <span className="text-fd-muted-foreground [overflow-wrap:anywhere]">on {r.where}{r.group ? `, through the group ${r.group}` : ''}</span></li>)}</ul> : <p className="text-sm leading-relaxed text-fd-muted-foreground">Nothing was found that it opens: no Azure role, vault access, administrator role or Microsoft Graph permission.{gaps ? ' The notes at the end of this page say what couldn’t be read.' : ''}</p>}
            {(why?.length ?? 0) > short.length && <ul className="mt-3 space-y-1">{why!.filter((x) => !short.includes(x)).map((s, n) => <Why key={n} s={s} />)}</ul>}
            <dl className="mt-3 grid gap-x-5 gap-y-1 text-sm sm:grid-cols-[7rem_1fr]">{([['Object ID', i.id], ['Client ID', i.appId], ['Resource', i.rid ?? '']] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-fd-muted-foreground">{k}</dt><dd className="font-mono text-[0.8125rem] [overflow-wrap:anywhere] max-sm:mb-1.5">{v}</dd></div>)}</dl>
            <Button className="mt-3" look="plain" onClick={() => { if (!e) addEntity(asEntity(i), 'From the Managed identities page'); setVerdict(entityId('mi', i.id), kept ? 'suspected' : 'cleared'); if (on) flip(); }}>{kept ? 'Allow cutting it again' : 'It’s fine, never cut it'}</Button>
          </details>
        </div>
      </div>
    </li>
  );
}
const PAGE = 40;
export function Identities() {
  const c = useCase(), s = useSession(), [view, setView] = useState<'risk' | 'strong' | 'all'>(), [q, setQ] = useState(''), [picked, setPicked] = useState(new Set<string>()), [max, setMax] = useState(PAGE);
  useEffect(() => { if (s.api && !s.mi && !s.miBusy && !s.miError) void readMi(); }, [!!s.api, s.mi, s.miBusy]);
  useEffect(() => setMax(PAGE), [view, q]);
  if (!c || !s.api) return <Connected why={c ? 'The list of managed identities is read from the tenant each time and isn’t saved with the case. Sign in to read it. The ones you picked stand on the board.' : undefined} />;
  const l = s.mi?.list ?? [], why = signs(c, l), risk = l.filter((i) => why.has(i.id)).sort((a, b) => urgency(why.get(b.id)) - urgency(why.get(a.id)) || b.rank - a.rank), power = l.filter(strong), now = view ?? (risk.length ? 'risk' : 'all');
  const words = q.trim().toLowerCase(), shown = (now === 'risk' ? risk : now === 'strong' ? power : l).filter((i) => !words || [i.name, i.id, i.appId, i.rid ?? '', ...i.hosts.map((h) => h.name)].some((x) => x.toLowerCase().includes(words)));
  const flip = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; }), n = picked.size, free = shown.filter((i) => c.entities.find((e) => e.id === entityId('mi', i.id))?.verdict !== 'cleared');
  const go = () => {
    const pick = l.filter((i) => picked.has(i.id));
    for (const i of pick) { const id = addEntity(asEntity(i), 'Picked on the Managed identities page'); if (c.entities.find((e) => e.id === id)?.verdict !== 'confirmed') patchEntity(id, { caution: true }); }
    log('board', `${plural(pick.length, 'managed identity', 'managed identities')} picked for the cut`, { d: pick.map((i) => i.name).join(', ') });
    setPicked(new Set());
    void router.push('/console/contain');
  };
  return (
    <>
      <Title sub="Machines and apps sign in to Azure with these. A stolen token works from anywhere for about a day, and nobody can call it back. So take away what it opens." right={s.mi ? <Button disabled={s.miBusy} onClick={() => void readMi()}><RotateCcw aria-hidden className={`size-4 ${s.miBusy ? 'animate-spin' : ''}`} />Read again</Button> : undefined}>Managed identities</Title>
      <Hint at="identities" />
      {!s.mi && !s.miError && <Card className="p-5"><Bar done={0} all={0} label="Reading every managed identity" /><p className="mt-3 text-sm text-fd-muted-foreground">Roles, vaults, groups, permissions, and the machines that use them. This only reads.</p></Card>}
      {s.miError && <p role="alert" className="rounded-xl border border-attack/50 p-4 leading-relaxed text-attack">{s.miError} <button type="button" className="cursor-pointer font-semibold underline underline-offset-4" onClick={() => void readMi()}>Try again</button></p>}
      {s.mi && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Choice label="Which identities" value={now} onChange={setView} items={[{ v: 'risk', t: `Look first, ${risk.length}` }, { v: 'strong', t: `Dangerous, ${power.length}` }, { v: 'all', t: `All, ${l.length}` }]} />
            {l.length > 12 && <label className="relative min-w-0 flex-1 basis-56"><span className="sr-only">Find an identity</span><Search aria-hidden className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-fd-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, ID or machine" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="h-11 w-full rounded-xl border bg-fd-background ps-9 pe-3 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:h-10 sm:text-sm" /></label>}
          </div>
          <p className="mt-3 leading-relaxed text-fd-muted-foreground">{now === 'risk' ? (risk.length ? 'A hunt saw these, or they sit on a machine the attacker may hold.' : looked(c) ? 'The hunts saw none of them, and none sits on a machine that is on your board.' : 'Run the hunts first. Then this shows which identities somebody may be using.') : now === 'strong' ? 'These can change Azure, read secrets or take over the tenant. Losing one of them hurts most.' : 'Everything in the tenant, the most dangerous first.'}</p>
          {shown.length > 0 && <Card className="mt-4"><div className="flex items-center justify-between gap-3 border-b px-4 py-1.5 sm:px-5"><span className="text-sm text-fd-muted-foreground">{plural(shown.length, 'identity', 'identities')}</span><Button look="quiet" className="-me-4" onClick={() => setPicked(new Set(free.every((i) => picked.has(i.id)) ? [] : [...picked, ...free.map((i) => i.id)]))}>{free.length > 0 && free.every((i) => picked.has(i.id)) ? 'Pick none' : 'Pick all of these'}</Button></div>
            <ul className="divide-y">{shown.slice(0, max).map((i) => <Row key={i.id} i={i} why={why.get(i.id)} on={picked.has(i.id)} flip={() => flip(i.id)} />)}</ul></Card>}
          {shown.length > max && <Button className="mt-3 w-full" onClick={() => setMax(max + 100)}>Show {Math.min(100, shown.length - max)} more of {shown.length}</Button>}
          {!shown.length && words && <p className="mt-4 text-fd-muted-foreground">Nothing matches “{q}”.</p>}
          {s.mi.notes.map((x) => <p key={x} className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-amber"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{x}</p>)}
          <div className="mt-5 flex flex-wrap items-center gap-3"><Button disabled={!!s.sweep || !s.src} onClick={() => (void router.push('/console/hunt'), void sweep(MI_HUNTS, 'Hunt for stolen machine tokens'))}><Crosshair aria-hidden className="size-4" />Hunt for stolen machine tokens</Button><span className="text-sm text-fd-muted-foreground">Read {ago(s.mi.at)}</span></div>
          {n > 0 && (
            <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 -mx-4 mt-8 flex items-center gap-4 border-t bg-fd-background/95 px-4 py-3 backdrop-blur-sm sm:-mx-8 sm:px-8 md:bottom-0">
              <div className="min-w-0 flex-1"><p className="font-semibold">{plural(n, 'identity', 'identities')} picked</p><p className="text-sm text-fd-muted-foreground">You see every change first</p></div>
              <Button big look="main" onClick={go}><Scissors aria-hidden className="size-4.5" />Prepare the cut</Button>
            </div>
          )}
          <Switches only={['k5']} title="Or cut all of them at once" sub="When you can’t tell which tokens they hold. Every identity keeps existing, and loses what it could open. You can put it all back. First mark the ones you must keep, such as backups, as fine." />
        </>
      )}
    </>
  );
}
/** The way in from other pages, with what is known so far */
export function IdentityCard({ className = '' }: { className?: string }) {
  const c = useCase(), { api, mi, miBusy } = useSession();
  if (!c || !api) return null;
  const l = mi?.list ?? [], why = signs(c, l), risk = why.size, power = l.filter(strong).length;
  return (
    <a href={toHref('/console/identities')} className={`flex min-h-15 items-center gap-3.5 rounded-2xl border bg-fd-card px-4 py-3.5 transition-colors hover:bg-fd-accent sm:px-5 ${risk ? 'border-attack/50' : ''} ${className}`}>
      <Fingerprint aria-hidden className={`size-5.5 shrink-0 ${risk ? 'text-attack' : 'text-signal-ink'}`} />
      <span className="min-w-0 flex-1"><span className="block font-semibold">Managed identities</span><span className="block text-sm leading-snug text-fd-muted-foreground">{!mi ? (miBusy ? 'Reading them now' : 'See what a stolen machine token opens, and cut it') : risk ? `${risk} to look at first. ${power} of ${l.length} can change Azure or read secrets` : `${l.length} in this tenant. ${power} can change Azure or read secrets`}</span></span>
      {mi && !risk && looked(c) ? <CircleCheck aria-hidden className="size-5 shrink-0 text-ok" /> : miBusy && !mi ? <Loader aria-hidden className="size-4.5 shrink-0 animate-spin text-fd-muted-foreground" /> : <ArrowRight aria-hidden className="size-4.5 shrink-0 text-fd-muted-foreground" />}
    </a>
  );
}
