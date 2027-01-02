import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { download } from '../../copy';
import { pathOf } from '../../data';
import { router, toHref } from '../../router';
import { ACTIONS } from '../actions';
import { ApiError, explain } from '../api';
import { MARK, NAMES, ORDER, SCOPES, extract, few, getPick, knownIocs, onBoard, setPick, setSee, story, type Known, type Reached, type Scope } from '../attacker';
import { cell, isWhole, loadRows, onRows, rowsVersion, span } from '../big';
import { addEntity, setVerdict, useCase } from '../case';
import { fromDevice, isGuid, readClues, resolveClues, whoIs, type Who } from '../clues';
import { findDevices, oneDevice, type Device } from '../devices';
import { HUNTS } from '../hunts';
import { decide, offLimits, useSession } from '../session';
import type { Case, Entity } from '../types';
import { Button, Title, plural, utc } from './bits';
import { Connected, useReadOnly } from './gate';
import { useToast } from './grid';
import { Pane } from './send';

const nf = (n: number) => n.toLocaleString('en'), cap = (s: string) => s[0].toUpperCase() + s.slice(1), when = (t: number) => (t ? utc(new Date(t).toISOString()) : '');
/** What this console has no button for, and the page that says how */
const HAND: Record<string, [string, string]> = { device: ['Find the device in Defender, and isolate it there', 'x2'], ip: ['Block the address in Conditional Access and on your firewall', 'policies'], 'Kubernetes cluster': ['Replace the cluster credentials', 's6'], 'Backup vault': ['Check which backups are left, and protect them', 'x4'] };
const OWN: Record<string, string> = { 'Disk snapshot': 'Take back the download link, then delete the copy', Disk: 'Take back the download link', 'Role assignment': 'Remove this role' };
const byHand = (e: Reached) => HAND[e.type || e.k] ?? (OWN[e.type] ? ([OWN[e.type], ''] as [string, string]) : undefined);
/** A device is looked up as a virtual machine in Azure and in Defender for Endpoint, before anybody is sent to do it by hand */
const canCut = (e: Reached) => e.k === 'device' || ACTIONS.some((a) => (a.kinds as string[]).includes(e.k));
const auto = (e: Reached) => e.k === 'device' || ACTIONS.some((a) => a.auto && (a.kinds as string[]).includes(e.k));
/** An account that only stands beside the attacker's address in some list may be a victim of a failed try, so a person ticks it */
const acted = (e: Reached) => !['user', 'app', 'mi'].includes(e.k) || e.signed + e.acts + e.on.size > 0 || e.mark === 'mal';
const cutsOn = (c: Case, e?: Entity) => (e ? c.cuts.filter((k) => k.target === e.id && k.ran && k.state !== 'undone') : []);
const state = (c: Case, e: Reached): [string, string] => { const b = onBoard(c, e), n = cutsOn(c, b).length; return n ? [`${plural(n, 'cut')} made`, 'held'] : b?.verdict === 'confirmed' ? ['On the board', 'part'] : b?.verdict === 'cleared' ? ['Cleared by you', ''] : canCut(e) ? ['Not yet', ''] : ['By hand', '']; };
const csv = (c: Case, l: Reached[]) => [['Kind', 'Name', 'Resource or sign-in name', 'What the attacker did', 'Worked', 'Rows', 'Refused or failed', 'First seen (UTC)', 'Last seen (UTC)', 'Addresses', 'Mark', 'Containment', 'Found with'], ...l.map((e) => [cap(e.type || NAMES[e.k][1]), e.name, e.ref, story(e), e.ok ? 'Yes' : 'No, only tried', e.n, e.bad, when(e.from), when(e.to), [...e.ips].join('; '), e.mark ? MARK[e.mark] : '', state(c, e)[0], [...e.hunts].map((h) => HUNTS[h]?.t ?? h).join('; ')])].map((r) => r.map(cell).join(',')).join('\r\n');

function ContainDialog({ l, hand, onClose }: { l: Reached[]; hand: Reached[]; onClose: () => void }) {
  const s = useSession(), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [left, setLeft] = useState<Reached[] | null>(null), used = l.filter((e) => e.other);
  const go = async () => {
    setBusy(true); setErr('');
    try {
      const api = s.api!, ids: string[] = [], lost: Reached[] = [], put = (e: Parameters<typeof addEntity>[0]) => ids.push(addEntity(e, 'The attacker reached it'));
      const people = l.filter((e) => e.k === 'user' || e.k === 'app' || e.k === 'mi'), sure = people.filter((e) => isGuid(e.ref) || e.ref.includes('@')), named = people.filter((e) => !sure.includes(e)), things = l.filter((e) => !people.includes(e) && e.k !== 'device'), devices = l.filter((e) => e.k === 'device');
      const ask = async (v: string[]) => (v.length ? (await resolveClues(api, readClues(v.join('\n')))).found.map((x) => x.e) : []), q = (v: string) => v.replace(/[^\w.-]/g, '');
      const host = (e: Reached) => q(e.name.split('.')[0]).toLowerCase();
      const [a, b, t, vms, known] = await Promise.all([ask(sure.map((e) => e.ref)), ask(named.map((e) => e.ref)).then((f) => f.filter((x) => x.kind === 'user')), ask(things.map((e) => e.ref)), devices.length ? api.rg<{ id: string; name: string }>(`resources | where type =~ 'microsoft.compute/virtualmachines' and name in~ (${devices.map((e) => `'${host(e)}'`).join(', ')}) | project id, name`) : [], devices.length ? findDevices(api, devices.map((e) => e.name)).catch((x): Device[] => { if (x instanceof ApiError) return []; throw x; }) : []]);
      const vm = vms.length ? await ask(vms.map((x) => x.id)) : [];
      const same = (e: Reached, x: { kind: string; ref: string; name: string; appId?: string }) => { const r = e.ref.toLowerCase(), n = e.name.toLowerCase(); return [x.ref, x.name, x.appId ?? ''].some((v) => v && (v.toLowerCase() === r || v.toLowerCase() === n)) || (x.kind === 'user' && !r.includes('@') && x.name.toLowerCase().split('@')[0] === r); };
      const asDevice = (e: Reached) => { const v = vm.filter((x) => x.name.toLowerCase() === host(e)), d = v.length ? undefined : oneDevice(known, e.name); return v.length ? v : d ? [fromDevice(d)] : []; };
      for (const e of l) { const f = (e.k === 'device' ? asDevice(e) : people.includes(e) ? [...a, ...b].filter((x) => same(e, x)) : t.filter((x) => x.kind === e.k && same(e, x))).filter((x) => !offLimits(x)); if (f.length) f.forEach(put); else lost.push(e); }
      for (const id of ids) setVerdict(id, 'confirmed');
      // what each name leads to is looked up one after the other, while the person goes on
      void (async () => { for (const id of new Set(ids)) await decide(id, 'confirmed'); })();
      setBusy(false);
      if (lost.length) setLeft(lost); else { onClose(); void router.push('/console/contain'); }
    } catch (e) { setErr(explain(e)); setBusy(false); }
  };
  const todo = new Map<string, { page: string; l: string[] }>();
  for (const e of [...hand, ...(left ?? []).filter((x) => x.k === 'device')]) { const h = byHand(e); if (!h) continue; const o = todo.get(h[0]) ?? { page: h[1], l: [] }; o.l.push(e.name); todo.set(h[0], o); }
  const list: ReactNode = todo.size > 0 && <><h3 className="mt-5 font-semibold">By hand, this console has no button for it</h3><ul className="mt-2 divide-y rounded-xl border">{[...todo].map(([t, x]) => <li key={t} className="px-3.5 py-2.5"><span className="block text-[0.9375rem] font-medium">{x.page ? <a href={toHref(pathOf(x.page))} className="underline underline-offset-4">{t}</a> : t}</span><span className="block text-sm text-fd-muted-foreground [overflow-wrap:anywhere]">{few(x.l, 6)}</span></li>)}</ul></>;
  if (left) { const gone = left.filter((e) => e.k !== 'device'), dev = left.filter((e) => e.k === 'device'), n = l.length - left.length; return (
    <Pane title={n ? `${plural(n, 'name')} on the board` : 'None of them can be cut from here'} no="Close" onClose={onClose} end={n > 0 && <Button look="main" onClick={() => { onClose(); void router.push('/console/contain'); }}>Plan the cuts<ArrowRight aria-hidden className="size-4" /></Button>}>
      {gone.length > 0 && <p className="note"><strong className="font-semibold text-fd-foreground">{few(gone.map((e) => e.name), 6)}</strong> couldn’t be found in this tenant, may be gone, or must not be cut. Look at {gone.length === 1 ? 'it' : 'them'} by hand.</p>}
      {dev.length > 0 && <p className="note"><strong className="font-semibold text-fd-foreground">{few(dev.map((e) => e.name), 6)}</strong> couldn’t be found in Defender for Endpoint or among the Azure machines you can see, or more than one device has that name.</p>}
      {list}
    </Pane>
  ); }
  return (
    <Pane title={`Contain ${plural(l.length, 'name')}`} onClose={onClose} end={<Button look="main" disabled={busy} onClick={() => void go()}>{busy ? 'Looking them up' : 'Plan the cuts'}</Button>}>
      <p className="note">They go on the board as compromised, and the Contain page plans every cut for them. You see each change there before anything is cut.</p>
      {used.length > 0 && <p className="note"><strong className="font-semibold text-fd-foreground">Your own work probably uses {few(used.map((e) => e.name), 5)} too,</strong> and a cut would stop that as well.</p>}
      <ul className="mt-4 divide-y rounded-xl border">{ORDER.filter((k) => l.some((e) => e.k === k)).map((k) => <li key={k} className="grid gap-x-4 px-3.5 py-2.5 sm:grid-cols-[10rem_1fr]"><span className="text-sm text-fd-muted-foreground">{NAMES[k][0]}</span><span className="text-[0.9375rem] [overflow-wrap:anywhere]">{few(l.filter((e) => e.k === k).map((e) => e.name), 8)}</span></li>)}</ul>
      {list}
      {err && <p role="alert" className="mt-3 text-sm text-attack">{err}</p>}
    </Pane>
  );
}
/** The names behind the attacker's rows: who was used, what was reached, as a CSV or straight to containment */
export function ReachedPage() {
  const c = useCase(), s = useSession(), ro = useReadOnly(), version = useSyncExternalStore(onRows, rowsVersion, rowsVersion), { say, toast } = useToast();
  const [scope, setScope] = useState<Set<Scope>>(new Set(['att', 'mal'])), [only, setOnly] = useState(getPick()), [q, setQ] = useState(''), [ticks, setTicks] = useState(new Map<string, boolean>()), [who, setWho] = useState<Map<string, Who>>(new Map()), [kn, setKn] = useState<Known>(), [ask, setAsk] = useState(false), [asked] = useState(new Set<string>()), [busy, setBusy] = useState(true);
  useEffect(() => { let on = true; if (c) void Promise.all(c.findings.filter((f) => f.state === 'hit' && !isWhole(c, f)).map((f) => loadRows(c, f))).then(() => on && setBusy(false)); return () => { on = false; }; }, [c?.id]);
  const x = useMemo(() => (c && !busy ? extract(c, who, scope, only?.sigs, kn?.w) : undefined), [c?.findings, c?.marks, c?.entities, c?.iocs, who, scope, only, kn, version, busy]);
  // the directory says who is behind the IDs among these names, each of them once
  useEffect(() => {
    const ids = x?.names.map((e) => e.ref).filter((v) => isGuid(v) && !asked.has(v)) ?? [];
    if (!s.api || !ids.length) return;
    ids.forEach((v) => asked.add(v));
    void whoIs(s.api, ids).then((m) => m.size && setWho((o) => new Map([...o, ...m])), () => undefined);
  }, [x, s.api]);
  if (!c) return <Connected why="This page reads the results of a case. Connect your tenant, or practice on one that is made up." />;
  const all = x?.names ?? [], need = q.trim().toLowerCase(), l = all.filter((e) => !need || [e.name, e.ref, e.type, NAMES[e.k][0]].some((v) => v.toLowerCase().includes(need)));
  const free = (e: Reached) => canCut(e) && !offLimits(e) && !cutsOn(c, onBoard(c, e)).length, ticked = (e: Reached) => free(e) && (ticks.get(e.key) ?? (e.ok > 0 && auto(e) && acted(e) && onBoard(c, e)?.verdict !== 'cleared')), on = all.filter(ticked), part = on.length > 0 && on.length < l.length;
  const set = (list: Reached[], v: boolean) => { const m = new Map(ticks); list.forEach((e) => m.set(e.key, v)); setTicks(m); };
  const see = (e: Reached) => { const [k, sigs] = [...e.rows].sort((a, b) => b[1].size - a[1].size)[0], [hunt, src] = k.split('|'); setSee({ hunt, src: src as 'sentinel', t: `About ${e.name}`, sigs }); void router.push(`/console/hunt#${hunt}`); };
  const flip = (k: Scope, v: boolean) => { const n = new Set(scope); if (v) n.add(k); else n.delete(k); setScope(n); if (k === 'known' && v && !kn) void knownIocs().then(setKn, () => say('The list of known IOCs couldn’t be read.')); };
  const none = [x?.deployments && plural(x.deployments, 'deployment'), x?.directory && plural(x.directory, 'directory request')].filter(Boolean);
  return (
    <div className="hg">
      <Title sub={x ? `${plural(all.length, 'name')} from ${plural(x.rows, 'log row')}. Each one is here because the attacker used it or got to it.` : 'Reading the results of this case.'}>What they reached</Title>
      {x && x.part > 0 && <p className="mb-3 rounded-xl border bg-fd-card px-4 py-3 text-[0.9375rem] leading-relaxed">{plural(x.part, 'result has', 'results have')} more rows than are loaded here, so names can be missing. Open {x.part === 1 ? 'it' : 'them'} under Hunt and press “Get all rows with the attacker’s IOCs”.</p>}
      <div className="scope !mt-0">
        {only ? <><span>From {plural(only.n, 'row')} you selected</span><button type="button" className="link" onClick={() => { setPick(undefined); setOnly(undefined); }}>Use all the attacker’s rows</button></>
          : <><span>Take names from rows</span>{(Object.keys(SCOPES) as Scope[]).map((k) => <label key={k} className="tick"><input type="checkbox" checked={scope.has(k)} onChange={(e) => flip(k, e.target.checked)} />{SCOPES[k]}</label>)}</>}
      </div>
      <div className="tools flat">
        <div className="search"><svg viewBox="0 0 24 24" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names" aria-label="Search names" autoCapitalize="off" autoCorrect="off" spellCheck={false} /></div>
        <span className="gap" />
        <button type="button" className="btn" disabled={!l.length} onClick={() => { const o = part ? on : l; download('attacker-reached.csv', '\ufeff' + csv(c, o), 'text/csv'); say(`${plural(o.length, 'name')} exported`); }}>{part ? `Export ${nf(on.length)} as CSV` : 'Export as CSV'}</button>
        {!ro && <button type="button" className="btn main" disabled={!on.length} onClick={() => setAsk(true)}>{on.length ? `Contain ${plural(on.length, 'name')}` : 'Contain'}</button>}
      </div>
      {ORDER.filter((k) => l.some((e) => e.k === k)).map((k) => { const g = l.filter((e) => e.k === k), can = g.filter(free), n = can.filter(ticked).length; return (
        <section key={k} className="kind">
          <header>{can.length && !ro ? <input type="checkbox" aria-label={`Select all: ${NAMES[k][0]}`} checked={n === can.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < can.length; }} onChange={() => set(can, n < can.length)} /> : <i />}<h2>{NAMES[k][0]}</h2><span>{g.length}</span></header>
          <ul>{g.map((e) => { const [t, tone] = state(c, e), no = offLimits(e); return (
            <li key={e.key} className="nm">
              {free(e) && !ro ? <input type="checkbox" aria-label={`Select ${e.name}`} checked={ticked(e)} onChange={(y) => set([e], y.target.checked)} /> : <i />}
              <div className="w"><h3>{e.name}{e.type && <small>{e.type}</small>}{!e.ok && <span className="tag try">Only tried</span>}{e.mark && <span className={`tag ${e.mark}`}>{MARK[e.mark]}</span>}</h3><p>{story(e)}</p>{e.other > 0 && <p className="d">Also in {plural(e.other, 'other row')}, so your own work probably uses it too</p>}</div>
              <div className="d when">{e.from > 0 && <>{span(e.from, e.to)}<br /></>}{plural(e.n, 'row')}{e.k !== 'ip' && e.ips.size > 0 && `, ${few([...e.ips])}`}</div>
              <div className={`ct how ${tone}`}>{no ? cap(no) : t}</div>
              <button type="button" className="btn quiet" onClick={() => see(e)}>Show rows</button>
            </li>
          ); })}</ul>
        </section>
      ); })}
      {x && !l.length && <p className="none">{all.length ? 'No name matches.' : 'No name yet. Confirm the attacker’s address on the board and run “What did my names do?” under Hunt, or mark rows in a result.'}</p>}
      {x && <p className="note">{none.length > 0 && `Not listed, because there is nothing to cut on them: ${none.join(' and ')}. `}{x.bare > 0 && !only && `${plural(x.bare, 'row has', 'rows have')} no address, such as what an app changes in the directory. Names that are only in those are missing, so look at them in the result.`}</p>}
      {ask && <ContainDialog l={on} hand={all.filter((e) => e.ok > 0 && byHand(e) && e.k !== 'device')} onClose={() => setAsk(false)} />}
      {toast}
    </div>
  );
}
