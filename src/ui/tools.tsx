import { createContext, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';
import { CodeBlock } from 'fumadocs-ui/components/codeblock';
import { ArrowRight, Boxes, Check, Clipboard, Crosshair, Eye, FileUp, Power, Search, Server, ShieldBan, ShieldCheck, Siren, Swords, Target, X } from 'lucide-react';
import { AREAS, ENVS, pageById, pathOf, placeOf, scenariosOf, site, type Area, type Env, type PageInfo, type ProductData, type Ref, type ServiceData, type TargetData } from '../data';
import { toHref, useLoc } from '../router';
import { copyText } from '../copy';
import { huntsOf, kindOf, split, topicId } from '../menu';
import { openPanel, setParam, setStolen, useHydrated, useParamInput, useStolen } from '../state';
import { CodeLines, Html } from './blocks';
import { useChosen } from './envs';
import { mitre } from './hunt';
import { Rate } from './feedback';
import { Icon } from './icons';
import { Where } from './where';

export const chip = (on: boolean) => `h-10 shrink-0 cursor-pointer rounded-full border px-3.5 text-sm font-medium transition-colors ${on ? 'border-transparent bg-fd-foreground text-fd-background' : 'bg-fd-background text-fd-muted-foreground hover:text-fd-foreground'}`;
export function Chips({ items, value, onChange, label }: { items: string[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5 sm:flex-wrap">
      {items.map((t) => <button key={t} type="button" aria-pressed={value === t} onClick={() => onChange(t)} className={chip(value === t)}>{t}</button>)}
    </div>
  );
}
export function Filter({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="relative">
      <Search aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-fd-muted-foreground" />
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} autoComplete="off" spellCheck={false} className="h-11 w-full rounded-xl border bg-fd-background ps-10 pe-11 text-base outline-hidden placeholder:text-fd-muted-foreground focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-[0.9375rem]" />
      {value && <button type="button" onClick={() => onChange('')} aria-label="Clear" className="absolute end-1 top-1 grid size-9 cursor-pointer place-items-center text-fd-muted-foreground hover:text-fd-foreground"><X className="size-4" /></button>}
    </div>
  );
}
const matches = (q: string, ...text: (string | undefined)[]) => {
  const t = text.join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => t.includes(w));
};

// ---------- entry points ----------
export function StartBox({ a: e = 'azure' }: { a?: Env }) {
  const { area, t } = ENVS[e], first = placeOf(e, 'first15'), known = placeOf(e, 'products'), every = AREAS[area].all, azure = e === 'azure', n = scenariosOf(e).length;
  const items = [
    first && { icon: Target, t: 'I know what was stolen', d: azure ? 'Tick it, and get a list of what to shut in which order' : 'Find it in the table, and shut it in the right order', u: azure ? pathOf('first15', 'build-your-cut-list') : `${first.path}#start-from-what-you-know` },
    { icon: Crosshair, t: azure ? 'I have an address, an app or an alert' : 'I have an address or an alert', d: 'Search your logs for everything it touched', u: pathOf('hunts', 'start-here') },
    { icon: Search, t: 'I only have a bad feeling', d: 'Check whether they were here. You need no suspect', u: placeOf(e, 'check')?.path ?? pathOf('recognize') },
    { icon: Swords, t: 'I want to know which attack this is', d: `Compare it with ${n} known attacks, step by step`, u: pathOf('scenarios') },
    known && { icon: Boxes, t: 'I only know which product was hit', d: 'Every way in, product by product', u: known.path },
    { icon: Power, t: 'I can’t tell what they have', d: 'Shut out a whole group at once, with a kill switch', u: pageById[AREAS[area].page].path },
    (azure || e === 'onprem') && { icon: FileUp, t: azure ? 'I have a list of users, apps or resources' : 'I have a list of users', d: 'Get a script that stops everything on it', u: pathOf('lists') },
    every && { icon: e === 'onprem' ? Server : Siren, t: e === 'onprem' ? 'They control our domain' : 'They control our cloud', d: `How to shut down ${azure ? 'Entra ID and Azure' : e === 'onprem' ? 'Active Directory' : t} completely, minute by minute`, u: pathOf(every) },
    { icon: ShieldCheck, t: 'Nothing has happened yet', d: 'What to set up before an attack, and how to practice', u: pathOf('before') },
  ].filter((x) => !!x);
  return (
    <div className="not-prose my-7 grid gap-3 sm:grid-cols-2">
      {items.map((i) => (
        <a key={i.t} href={toHref(i.u)} className="group flex items-start gap-3.5 rounded-xl border bg-fd-card p-4 transition-colors hover:border-signal-ink/60 hover:bg-fd-accent">
          <i.icon aria-hidden className="mt-0.5 size-5 shrink-0 text-signal-ink" />
          <span><span className="font-semibold">{i.t}</span><span className="mt-1 block text-sm leading-relaxed text-fd-muted-foreground">{i.d}</span></span>
        </a>
      ))}
    </div>
  );
}

// ---------- scenario and switch lists ----------
/** true: no heading stands above the list, so the names of its groups are the first level below the title */
export const First = createContext(false);
function Group({ children }: { children: ReactNode }) {
  const As = useContext(First) ? 'h2' : 'h3';
  return <As className="mb-2.5 text-base font-semibold">{children}</As>;
}
/** A label and what it says, for the lists below */
const Fact = ({ t, children }: { t: string; children: ReactNode }) => <span className="block"><span className="font-medium text-fd-foreground">{t}: </span>{children}</span>;
export function ScenarioTable({ a }: { a?: Env }) {
  const here = useChosen(), e = a ?? here, [kind, setKind] = useState('All');
  const all = scenariosOf(e), kinds = [...new Set(all.map((p) => kindOf(p, e)))], shown = kinds.includes(kind) ? kind : 'All';
  const row = (p: PageInfo) => {
    const { t, code } = split(p.nav);
    return (
      <li key={p.id}>
        <a href={toHref(p.path)} className="group grid grid-cols-[1.75rem_1fr] gap-x-2 px-4 py-4 transition-colors hover:bg-fd-accent md:grid-cols-[1.75rem_1.25fr_1fr] md:gap-x-4">
          <span className="num pt-0.5 font-mono text-sm text-fd-muted-foreground">{code}</span>
          <span><span className="font-semibold group-hover:underline group-hover:underline-offset-4">{t}</span><span className="mt-1 block text-[0.9375rem] leading-relaxed text-fd-muted-foreground">{p.desc}</span></span>
          <span className="space-y-1 text-sm leading-relaxed text-fd-muted-foreground max-md:col-start-2 max-md:mt-2 md:pt-0.5"><Fact t="They take">{p.stolen}</Fact><Fact t="What stops it">{p.cut}</Fact></span>
        </a>
      </li>
    );
  };
  return (
    <div className="not-prose my-6">
      {kinds.length > 1 && <Chips label="Show" items={['All', ...kinds]} value={shown} onChange={setKind} />}
      {kinds.filter((k) => shown === 'All' || k === shown).map((k) => (
        <section key={k} className="mt-5">
          {k && <Group>{k}</Group>}
          <ul className="divide-y overflow-hidden rounded-2xl border bg-fd-card">{all.filter((p) => kindOf(p, e) === k).map(row)}</ul>
        </section>
      ))}
    </div>
  );
}
/** Every switch of an area by its name, right at the top of the page that lists them. The menu only names that page. */
export function Switches({ a = 'cloud' }: { a?: Area }) {
  const list = site.pages.filter((p) => p.group === AREAS[a].group && p.id !== AREAS[a].page);
  return (
    <div className="not-prose my-6 overflow-hidden rounded-2xl border bg-fd-card">
      <ul className="grid gap-x-1 p-1.5 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-[repeat(var(--rows),auto)]" style={{ '--rows': Math.ceil(list.length / 2) } as CSSProperties}>
        {list.map((p) => { const { t, code } = split(p.nav); return <li key={p.id}><a href={toHref(p.path)} className="group flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 leading-snug transition-colors hover:bg-fd-accent"><span className="w-8 shrink-0 font-mono text-sm font-semibold text-signal-ink">{code}</span><span className="min-w-0 flex-1 font-medium">{t}</span><ArrowRight aria-hidden className="size-4 shrink-0 text-fd-muted-foreground transition-transform group-hover:translate-x-0.5" /></a></li>; })}
      </ul>
      <p className="border-t px-4.5 py-3 text-[0.9375rem] leading-relaxed text-fd-muted-foreground">Not sure which one, or where the attacker is? <a href={toHref(pageById.kill.path)} className="font-medium text-signal-ink underline underline-offset-4">{split(pageById.kill.nav).t}</a></p>
    </div>
  );
}
export function KillTable({ a = 'cloud' }: { a?: Area }) {
  const { cols } = site.boards[a], ids = [...cols, ...(AREAS[a].all ? [AREAS[a].all] : [])];
  return (
    <ul className="not-prose my-6 divide-y overflow-hidden rounded-2xl border bg-fd-card">
      {ids.map((id) => pageById[id]).map((p) => (
        <li key={p.id}>
          <a href={toHref(p.path)} className="group grid grid-cols-[2rem_1fr] gap-x-2 gap-y-1.5 px-4 py-4 transition-colors hover:bg-fd-accent md:grid-cols-[2rem_1fr_1.15fr] md:gap-x-4">
            <span className="pt-0.5 font-mono text-sm font-semibold text-signal-ink">{p.id.toUpperCase()}</span>
            <span><span className="font-semibold group-hover:underline group-hover:underline-offset-4">{split(p.nav).t}</span><span className="mt-1 block text-[0.9375rem] leading-relaxed text-fd-muted-foreground">{p.desc}</span></span>
            <span className="space-y-1 text-sm leading-relaxed text-fd-muted-foreground max-md:col-start-2 md:pt-0.5"><Fact t="How long it takes">{p.time}</Fact><Fact t="Who it affects">{p.blast}</Fact><Fact t="What it doesn’t stop">{p.survives}</Fact></span>
          </a>
        </li>
      ))}
    </ul>
  );
}

// ---------- hunt library ----------
/** All the hunting queries of an environment, as a list of topics that open on a click. A word in the search opens every topic that has it. */
export function HuntIndex() {
  const [q, setQ] = useState(''), [open, setOpen] = useState<string[]>([]);
  const e = useChosen(), { anchor } = useLoc(), here = huntsOf(e), topics = [...new Set(here.map((h) => h.cat))], word = q.trim();
  // an address can name a topic. The line above the title of every query has such a link
  useEffect(() => { const t = topics.find((c) => topicId(c) === anchor); if (t) setOpen((o) => [...new Set([...o, t])]); }, [anchor, e]);
  const list = word ? here.filter((h) => matches(word, h.t, h.k, h.m, h.tables, h.look, h.cat, h.id)) : here, shown = topics.filter((c) => list.some((h) => h.cat === c));
  return (
    <div className="not-prose my-6">
      <Filter value={q} onChange={setQ} label="Type a word, a table or a technique, for example key vault, SigninLogs or T1552" />
      <p aria-live="polite" className="num mt-3 mb-3 text-sm text-fd-muted-foreground">{word ? `${list.length} of ${here.length} queries for ${ENVS[e].say ?? ENVS[e].t} match.` : `${here.length} queries for ${ENVS[e].say ?? ENVS[e].t}, by topic. The row at the top of the page switches to the others.`}</p>
      {shown.length > 0 && (
        <Accordions multiple value={word ? shown : open} onValueChange={(v) => { if (!word) setOpen(v as string[]); }}>
          {shown.map((c) => {
            const rows = list.filter((h) => h.cat === c);
            return (
              <Accordion key={c} value={c} title={<span id={topicId(c)} className="flex min-h-6 flex-1 scroll-mt-24 items-center justify-between gap-3">{c}<span className="num text-sm font-normal text-fd-muted-foreground"><span className="sr-only">: </span>{rows.length}<span className="sr-only"> queries</span></span></span>}>
                <ul className="-mx-4 -mb-2 divide-y border-t bg-fd-background">
                  {rows.map((h) => (
                    <li key={h.id}>
                      <a href={toHref(h.path)} className="group flex flex-col gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-fd-accent sm:flex-row sm:items-baseline">
                        <span className="flex-1 font-medium group-hover:underline group-hover:underline-offset-4">{h.t}</span>
                        <span className="flex shrink-0 items-baseline gap-3 text-[0.8125rem] text-fd-muted-foreground"><span className="font-mono">{mitre(h.m).id}</span><span className="sm:w-28 sm:text-end">{[h.s && 'Sentinel', h.x && 'XDR'].filter(Boolean).join(' and ')}</span></span>
                      </a>
                    </li>
                  ))}
                </ul>
              </Accordion>
            );
          })}
        </Accordions>
      )}
      {!list.length && <p className="rounded-xl border border-dashed p-6 text-center text-fd-muted-foreground">No query matches. Try a table name such as AzureActivity, or a technique such as T1552.</p>}
    </div>
  );
}

// ---------- services ----------
export function Services({ d }: { d: ServiceData[] }) {
  const [q, setQ] = useState(''), [cat, setCat] = useState('All');
  const list = d.filter((s) => (cat === 'All' || s.cat === cat) && (!q || matches(q, s.n, s.cat)));
  return (
    <div className="not-prose my-6">
      <Filter value={q} onChange={setQ} label="Filter by service, for example Redis" />
      <div className="my-3"><Chips label="Show" items={['All', ...new Set(d.map((s) => s.cat))]} value={cat} onChange={setCat} /></div>
      <Accordions multiple>
        {list.map((s) => (
          <Accordion key={s.n} value={s.n} title={<span className="flex items-center gap-3"><Icon name={s.icon} className="size-4.5 shrink-0 text-fd-muted-foreground" />{s.n}</span>}>
            <div className="space-y-4 pb-1" onClick={(e) => { const k = (e.target as HTMLElement).closest<HTMLElement>('[data-param]')?.dataset.param; if (k) openPanel('params', k); }}>
              <Where id="azure-bash" go="now" c={s.code.flatMap((c) => c.c)} inside />
              {s.code.map((c) => <div key={c.k}><CodeBlock title={c.t} className="my-0!"><CodeLines c={c.c} /></CodeBlock><Rate id={c.i} what="script" className="mt-1 px-1" /></div>)}
              <p className="text-[0.9375rem] leading-relaxed"><span className="font-semibold">What it doesn’t stop: </span><Html as="span" h={s.left} className="md text-fd-muted-foreground" /></p>
              {s.page && <a href={toHref(s.page.u)} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-signal-ink underline underline-offset-4">The whole attack: {split(s.page.t).t}</a>}
            </div>
          </Accordion>
        ))}
      </Accordions>
      {!list.length && <p className="rounded-xl border border-dashed p-6 text-center text-fd-muted-foreground">Not listed. Use the general pattern below.</p>}
    </div>
  );
}

// ---------- target map ----------
export function Targets({ d }: { d: TargetData }) {
  return (
    <div className="not-prose my-7 space-y-7">
      {d.groups.map((g) => (
        <section key={g.name}>
          <Group>{g.name}</Group>
          <Accordions multiple>
            {g.items.map((i) => (
              <Accordion key={i.t} value={i.t} title={<span className="flex items-center gap-3"><Icon name={i.icon} className="size-4.5 shrink-0 text-attack" />{i.t}</span>}>
                <dl className="grid gap-x-5 gap-y-2.5 text-[0.9375rem] leading-relaxed sm:grid-cols-[9rem_1fr]">
                  <dt className="font-medium">What they take</dt><dd className="text-fd-muted-foreground max-sm:-mt-2">{i.take}</dd>
                  <dt className="font-medium">Who saw it</dt><Html as="dd" h={i.who} className="md text-fd-muted-foreground max-sm:-mt-2" />
                  <dt className="font-medium">How long it lasts</dt><dd className="text-fd-muted-foreground max-sm:-mt-2">{i.life}</dd>
                  <dt className="font-medium">Find it and stop it</dt>
                  <dd className="flex flex-wrap gap-x-4 gap-y-1 max-sm:-mt-2">{i.s.map((s) => <a key={s.u} href={toHref(s.u)} className="font-medium text-signal-ink underline underline-offset-4">{split(s.t).t}</a>)}</dd>
                </dl>
              </Accordion>
            ))}
          </Accordions>
        </section>
      ))}
    </div>
  );
}

// ---------- cut list planner ----------
type Move = 1 | 2 | 3 | 4 | 5 | 6 | 7;
const MOVES: Record<Move, string> = { 1: 'Save how it is', 2: 'Throw them out', 3: 'Take rights away', 4: 'Close the network', 5: 'Stop new tokens', 6: 'Wait and check', 7: 'Change secrets' };
interface Cut { m: Move; t: string; u: string; time: string }
const c = (m: Move, t: string, id: string, a: string | undefined, time: string): Cut => ({ m, t, u: pathOf(id, a), time });
const ASSETS: { g: string; items: { id: string; t: string; hold: number; cuts: Cut[] }[] }[] = [
  { g: 'People', items: [
    { id: 'cookie', t: 'Browser cookie or session', hold: 90, cuts: [c(2, 'Disable the user', 's11', 'disable', 'Immediate for new tokens'), c(2, 'End the user’s sessions', 's11', 'revoke', 'Minutes'), c(3, 'Remove the user’s Azure roles', 's11', 'azure', 'Up to 10 min'), c(5, 'Remove sign-in methods they added', 's11', 'methods', 'Minutes'), c(5, 'Disable the user’s devices', 's11', 'devices', 'Minutes'), c(5, 'End sessions in other apps', 's11', 'apps', 'Hours'), c(7, 'Reset, re-register, re-enable', 's11', 'reset', '30 min')] },
    { id: 'password', t: 'User password', hold: 90, cuts: [c(2, 'Disable accounts that answered', 's10', 'disable', 'Immediate for new tokens'), c(3, 'Remove the user’s Azure roles', 's11', 'azure', 'Up to 10 min'), c(4, 'Close trusted-network exceptions', 's10', 'mfa', 'Minutes'), c(4, 'Block older sign-in protocols', 's10', 'legacy', 'Minutes'), c(7, 'Reset passwords', 's10', 'reset', '30 min')] },
    { id: 'admin', t: 'An administrator, or Global Administrator', hold: 90, cuts: [c(2, 'Remove every administrator you didn’t confirm', 's12', 'roles', 'Minutes'), c(3, 'Remove root access to Azure', 's12', 'root', 'Up to 10 min'), c(5, 'Restore domain trust', 's12', 'domains', 'Minutes'), c(5, 'Restore Conditional Access', 's12', 'policies', 'Minutes'), c(5, 'Remove Temporary Access Passes and sign-in methods from administrators', 's12', 'passes', 'Minutes')] },
    { id: 'guest', t: 'A guest or partner account', hold: 90, cuts: [c(2, 'Block other tenants', 'k9', 'xtap', 'Minutes'), c(2, 'Disable guests', 'k9', 'guests', 'Minutes'), c(3, 'Remove Azure delegations', 'k9', 'lighthouse', 'Minutes')] },
  ] },
  { g: 'Applications and pipelines', items: [
    { id: 'secret', t: 'Client secret or certificate', hold: 90, cuts: [c(1, 'Record the app’s credentials', 's2', 'record', '2 min'), c(2, 'Disable the service principal', 's2', 'disable', 'Immediate for new tokens'), c(3, 'Take away the app’s Azure roles', 's2', 'strip', 'Up to 10 min'), c(4, 'Close vault and storage networks', 's2', 'network', 'Minutes'), c(5, 'Remove every credential on the app', 's2', 'creds', 'Minutes'), c(7, 'Change what it could read', 's2', 'rotate', 'Hours')] },
    { id: 'vendor', t: 'A vendor’s application', hold: 90, cuts: [c(2, 'Disable the vendor app in your tenant', 's3', 'disable', 'Immediate for new tokens'), c(3, 'Remove its directory roles', 's3', 'role', 'Minutes'), c(3, 'Take away its Azure roles', 's3', 'strip', 'Up to 10 min'), c(5, 'Remove its consents', 's3', 'grants', 'Minutes'), c(5, 'Remove what it created', 's3', 'rogue', 'Hours'), c(7, 'Change what it could read', 's3', 'rotate', 'Hours')] },
    { id: 'pipeline', t: 'A pipeline or federated identity', hold: 90, cuts: [c(2, 'Revoke access tokens and sessions', 's16', 'tokens', 'Up to an hour'), c(3, 'Take away the deployment identity’s rights', 's16', 'strip', 'Up to 10 min'), c(5, 'Delete the federated credential', 's16', 'fic', 'Minutes'), c(5, 'Remove runners you don’t know', 's16', 'runners', 'Minutes'), c(7, 'Change pipeline secrets', 's16', 'rotate', 'Hours')] },
  ] },
  { g: 'Azure tokens and keys', items: [
    { id: 'mi', t: 'Managed identity token', hold: 1500, cuts: [c(2, 'Throw out the account that ran the command', 's1', 'evict', 'Up to 10 min'), c(3, 'Take away the managed identity’s rights', 's1', 'strip', 'Up to 10 min'), c(4, 'Close the vault’s network', 's1', 'network', 'Minutes'), c(5, 'Stop new tokens on the host', 's1', 'mint', 'Minutes'), c(7, 'Change what was read', 's1', 'rotate', 'Hours')] },
    { id: 'storage', t: 'Storage key or SAS token', hold: 0, cuts: [c(3, 'Remove the right to list keys', 's7', 'rights', 'Up to 10 min'), c(4, 'Close the storage network', 's7', 'network', 'About a minute'), c(5, 'Refuse shared keys', 's7', 'sharedkey', 'Minutes'), c(7, 'Renew both keys and delegation keys', 's7', 'rotate', 'Minutes'), c(7, 'Change what state files held', 's7', 'state', 'Hours')] },
    { id: 'vault', t: 'Secrets read from Key Vault', hold: 0, cuts: [c(4, 'Close the vault’s network', 's1', 'network', 'Minutes'), c(7, 'Change what was read', 's1', 'rotate', 'Hours')] },
    { id: 'kudu', t: 'App Service publishing password', hold: 1500, cuts: [c(3, 'Remove the right to fetch it again', 's4', 'rights', 'Up to 10 min'), c(3, 'Take away the rights of the app’s identity', 's4', 'strip', 'Up to 10 min'), c(4, 'Close Kudu’s network', 's4', 'scm', 'Minutes'), c(5, 'Turn off basic authentication and reset it', 's4', 'basic', 'Minutes'), c(7, 'Change the secrets in the app’s settings', 's4', 'rotate', 'Hours')] },
    { id: 'kube', t: 'Kubernetes credentials', hold: 1500, cuts: [c(3, 'Cut the workload’s identity', 's6', 'identity', 'Up to 10 min'), c(4, 'Limit who reaches the API server', 's6', 'api', 'Minutes'), c(5, 'Renew the cluster’s certificates', 's6', 'certs', 'Up to an hour'), c(5, 'Stop automation, then remove pods', 's6', 'pods', 'Minutes'), c(7, 'Change the cluster’s secrets', 's6', 'rotate', 'Hours')] },
    { id: 'db', t: 'Database login or firewall rule', hold: 0, cuts: [c(3, 'Throw out the account that opened it', 's14', 'evict', 'Up to 10 min'), c(4, 'Turn off public access', 's14', 'close', 'Minutes'), c(5, 'End open sessions', 's14', 'sessions', 'Seconds'), c(7, 'Change the login’s password', 's14', 'login', 'Minutes')] },
    { id: 'ai', t: 'AI service keys', hold: 0, cuts: [c(3, 'Throw out the account that listed them', 's13', 'evict', 'Up to 10 min'), c(4, 'Turn off key authentication', 's13', 'localauth', 'Minutes'), c(7, 'Regenerate both keys', 's13', 'keys', 'Minutes')] },
  ] },
  { g: 'Machines and control', items: [
    { id: 'shell', t: 'A web shell or a shell on a server', hold: 1500, cuts: [c(2, 'Isolate the server', 's18', 'isolate', 'Minutes'), c(2, 'Save memory and disk, once it’s isolated', 's18', 'evidence', '30 min'), c(3, 'Take away the server’s rights in Azure', 's18', 'identity', 'Up to 10 min'), c(5, 'Remove every copy of the page', 's18', 'remove', 'Hours'), c(5, 'Remove tasks, services and accounts', 's20', 'hosts', 'Minutes per host'), c(7, 'Change what the server could read', 's18', 'rotate', 'Hours')] },
    { id: 'owner', t: 'Owner or Contributor in Azure', hold: 90, cuts: [c(2, 'Throw out the account, and take its roles away', 's8', 'evict', 'Up to 10 min'), c(3, 'Remove roles granted during the window', 's8', 'roles', 'Up to 10 min'), c(4, 'Remove network rules they added', 's8', 'net', 'Minutes'), c(5, 'Clean the machines they touched', 's8', 'machines', 'Hours')] },
    { id: 'iis', t: 'An IIS server, without an upload', hold: 1500, cuts: [c(2, 'Take the site offline', 's21', 'offline', 'Minutes'), c(2, 'Save the evidence, once it’s offline', 's21', 'evidence', '30 min'), c(3, 'Take away the server’s rights in Azure', 's18', 'identity', 'Up to 10 min'), c(5, 'Patch, restart and check', 's21', 'patch', 'An hour'), c(5, 'Look for what stayed behind', 's21', 'stayed', 'Hours'), c(7, 'Replace the machine keys', 's21', 'keys', '30 min'), c(7, 'Replace what the server could read', 's21', 'rotate', 'Hours')] },
    { id: 'delete', t: 'Resources are being deleted', hold: 90, cuts: [c(2, 'Take away the rights of every account involved', 's17', 'evict', 'Up to 10 min'), c(4, 'Lock what is left', 's17', 'lock', 'Seconds each'), c(4, 'Refuse deletes by policy', 's17', 'deny', 'About 5 min'), c(4, 'Protect the backups', 's17', 'backups', 'Minutes'), c(7, 'Recover in order', 's17', 'recover', 'Hours to days')] },
  ] },
  { g: 'Your own network', items: [
    { id: 'domadmin', t: 'A domain administrator', hold: 600, cuts: [c(1, 'Make two accounts of your own', 'd1', 'way-in', '10 min'), c(4, 'Block remote access to domain controllers', 'd4', 'close', '1 min each'), c(2, 'Disable every domain administrator', 'd1', 'cut', 'Minutes'), c(5, 'Close the policy share', 'd5', 'stop', 'Under a minute'), c(7, 'Reset krbtgt twice', 'd3', 'first', '10 hours apart')] },
    { id: 'dc', t: 'A domain controller or the sync server', hold: 600, cuts: [c(1, 'Save its memory', 'tier0', 'evidence', '10 min'), c(4, 'Cut its network', 'tier0', 'isolate', '5 min'), c(3, 'Cut Azure’s path to domain controllers', 's15', 'path', 'Up to 10 min'), c(3, 'Remove cloud roles from synced accounts', 's15', 'admins', 'Minutes'), c(5, 'Pause the sync, and change its password or certificate', 's15', 'sync', 'Minutes'), c(5, 'Replace the signing certificate', 's15', 'adfs', 'An hour'), c(7, 'Reset krbtgt twice', 'd3', 'first', '10 hours apart'), c(7, 'Build the controller new', 'tier0', 'rebuild', 'Days')] },
    { id: 'spread', t: 'Many workstations at once', hold: 600, cuts: [c(4, 'Block machine to machine', 'd9', 'close', 'Minutes to 2 hours'), c(5, 'Close the policy share', 'd5', 'stop', 'Under a minute'), c(4, 'Isolate the machines you know', 'x2', 'isolate', '5 min'), c(2, 'Switch off who was signed in there', 'x2', 'accounts', '15 min')] },
    { id: 'vpn', t: 'A VPN or remote support account', hold: 0, cuts: [c(4, 'Refuse new sessions and end open ones', 'x1', 'close', '10 min'), c(5, 'Switch off remote support', 'x1', 'support', '15 min')] },
  ] },
];
export const plannerUrls = ASSETS.flatMap((g) => g.items.flatMap((i) => i.cuts.map((x) => x.u)));

/** Move by move. Within a move, saving evidence comes after the quick cuts, because it takes half an hour. */
const slow = (x: Cut) => +(x.m === 2 && x.u.endsWith('evidence'));
export const inOrder = (cuts: Cut[]) => cuts.sort((a, b) => a.m - b.m || slow(a) - slow(b));
export const cutsOf = (id: string) => ASSETS.flatMap((g) => g.items).find((i) => i.id === id)!.cuts;

export function Planner() {
  const picked = useStolen(), on = useMemo(() => new Set(picked), [picked]);
  const [copied, setCopied] = useState(false);
  const items = ASSETS.flatMap((g) => g.items).filter((i) => on.has(i.id));
  const home = ASSETS.find((g) => g.g === 'Your own network')!.items.some((i) => on.has(i.id)), cloud = items.length > ASSETS.find((g) => g.g === 'Your own network')!.items.filter((i) => on.has(i.id)).length;
  const cuts = useMemo(() => {
    const m = new Map<string, Cut>();
    if (cloud) m.set('save', c(1, 'Export policies, roles and network rules', 'prepare', 'save-the-state-before-you-change-it', '10 min'));
    if (home) m.set('copy', c(1, 'Keep one copy of the domain out of reach', 'd10', 'copy', '20 min'));
    items.flatMap((i) => i.cuts).forEach((x) => m.set(x.u, x));
    if (cloud) m.set('prove', c(6, 'Replay an old token on every service', 'prove', undefined, '1 hour or more'));
    if (home) m.set('try', c(6, 'Try an old administrator password, and compare the krbtgt versions', 'd10', 'prove-it', '15 min'));
    return inOrder([...m.values()]);
  }, [on]);
  const hold = Math.max(0, ...items.map((i) => i.hold)), long = hold >= 1500 ? '25 hours' : hold >= 600 ? '10 hours' : '90 minutes';
  const stretch = cloud && hold < 1500 ? 'If a token lifetime policy applies, or an app asks for long-lived tokens, allow a day. A person’s token with continuous access evaluation can last 28 hours if the cut doesn’t reach the service.' : '';
  const text = () => cuts.map((x, i) => `${i + 1}. [ ] ${MOVES[x.m]}: ${x.t} (${x.time})`).join('\n') + (hold ? `\nHold: ${long} after the last token was issued${stretch && `. ${stretch}`}` : '');
  return (
    <div className="not-prose my-7 overflow-hidden rounded-2xl border bg-fd-card">
      <div className="grid gap-5 p-4 sm:grid-cols-2 sm:p-5">
        {ASSETS.map((g) => (
          <fieldset key={g.g}>
            <legend className="mb-1.5 text-sm font-semibold">{g.g}</legend>
            {g.items.map((i) => (
              <label key={i.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 text-[0.9375rem] leading-snug hover:bg-fd-accent">
                <input type="checkbox" checked={on.has(i.id)} onChange={() => { const n = new Set(on); n.has(i.id) ? n.delete(i.id) : n.add(i.id); setStolen([...n]); }} className="size-4 shrink-0 accent-(--signal-ink)" />{i.t}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="border-t bg-fd-background p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="font-semibold">{cuts.length ? `Your list: ${cuts.length} things to do, in this order` : 'Tick what was stolen, or what you think was stolen'}</p>
          {cuts.length > 0 && <button type="button" onClick={() => void copyText(text()).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border bg-fd-card px-3 text-sm font-medium hover:bg-fd-accent">{copied ? <Check aria-hidden className="size-4" /> : <Clipboard aria-hidden className="size-4" />}{copied ? 'Copied' : 'Copy as checklist'}</button>}
        </div>
        <ol className="space-y-5">
          {([1, 2, 3, 4, 5, 6, 7] as Move[]).filter((m) => cuts.some((x) => x.m === m)).map((m) => (
            <li key={m} className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[9.5rem_1fr]">
              <p className="flex items-baseline gap-2 pt-2 text-sm font-semibold"><span className="num font-mono text-signal-ink">{m}</span>{MOVES[m]}</p>
              <ul className="divide-y rounded-xl border bg-fd-card">
                {cuts.filter((x) => x.m === m).map((x) => (
                  <li key={x.u}><a href={toHref(x.u)} className="group flex min-h-11 flex-wrap items-center justify-between gap-x-4 px-3.5 py-2 text-[0.9375rem] leading-snug hover:bg-fd-accent"><span className="font-medium group-hover:underline group-hover:underline-offset-4">{x.t}</span><span className="text-[0.8125rem] text-fd-muted-foreground">{x.time}</span></a></li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        {hold > 0 && <p className="mt-5 rounded-xl border border-signal-ink/40 bg-signal/10 px-4 py-3 text-[0.9375rem] leading-relaxed"><strong className="font-semibold">Hold for {long}</strong> after the last {cloud ? 'token' : 'ticket'} was issued, before anything gets its rights back. {hold >= 1500 ? 'A managed identity could be involved, and its tokens last about a day.' : hold >= 600 ? 'A Kerberos ticket lasts ten hours, unless your company changed that.' : ''} {stretch}</p>}
        {on.has('admin') && <p className="mt-3 flex flex-wrap items-center gap-x-2 text-[0.9375rem]">If the attacker is active right now, use <a href={toHref(pathOf('k10'))} className="font-medium text-signal-ink underline underline-offset-4">full lockdown</a> instead.</p>}
        {on.has('domadmin') && <p className="mt-3 text-[0.9375rem]">If they undo what you do, use the <a href={toHref(pathOf('d10'))} className="font-medium text-signal-ink underline underline-offset-4">full on-premises lockdown</a> instead.</p>}
      </div>
    </div>
  );
}

// ---------- hold time ----------
const TOKENS = [
  { t: 'Managed identity token', min: 25 * 60, why: 'Azure caches these for about 24 hours. The extra hour covers a token handed out just before your cut.' },
  { t: 'App-only token', min: 90, why: 'Microsoft advises assuming access until 90 minutes after the last token was issued, or longer if a token lifetime policy applies, up to a day. An app that asks for continuous access evaluation can hold a token for up to 24 hours.' },
  { t: 'User access token', min: 90, why: 'Most services accept a token until it expires, 60 to 90 minutes after issue. A token lifetime policy can stretch that to a day.' },
  { t: 'Access token of a guest', min: 90, why: 'Continuous access evaluation doesn’t cover guests, so this counts with the usual 60 to 90 minutes. Microsoft gives no separate number for guests, and a token lifetime policy can stretch it to a day.' },
  { t: 'User token with continuous access evaluation, if you can’t confirm that the cut arrived', min: 28 * 60, why: 'Tokens in these sessions can last up to 28 hours if no revocation event reaches the service.' },
  { t: 'User delegation SAS', min: 7 * 24 * 60, why: 'It can be valid for up to seven days. Revoke the delegation keys instead of waiting.' },
];
export function HoldCalc() {
  const ready = useHydrated(), cut = useParamInput().CUT_TIME;
  const [k, setK] = useState(0), [at, setAt] = useState('');
  useEffect(() => {
    const d = new Date(), z = (n: number) => String(n).padStart(2, '0');
    setAt(`${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}T${z(d.getUTCHours())}:${z(d.getUTCMinutes())}`);
  }, []);
  const end = at ? new Date(Date.parse(at + 'Z') + TOKENS[k].min * 6e4) : null, valid = end && !isNaN(+end);
  return (
    <div className="not-prose my-7 grid gap-5 rounded-2xl border bg-fd-card p-4 sm:grid-cols-2 sm:p-5">
      <div className="space-y-4">
        <label className="block text-sm font-medium">What was stolen
          <select value={k} onChange={(e) => setK(+e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border bg-fd-background px-3 text-base sm:text-[0.9375rem]">{TOKENS.map((t, i) => <option key={t.t} value={i}>{t.t}</option>)}</select>
        </label>
        <label className="block text-sm font-medium">Last token issued, or the time of your cut (UTC)
          <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border bg-fd-background px-3 text-base [color-scheme:light] sm:text-[0.9375rem] dark:[color-scheme:dark]" />
        </label>
      </div>
      <div className="flex flex-col justify-between gap-3 rounded-xl border bg-fd-background p-4">
        <div aria-live="polite">
          <p className="text-sm text-fd-muted-foreground">Don’t give rights back before</p>
          <p className="num mt-1 font-mono text-xl font-semibold text-signal-ink">{ready && valid ? end.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : ' '}</p>
          {ready && valid && <p className="num mt-0.5 text-sm text-fd-muted-foreground">{end.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} your time</p>}
          <p className="mt-3 text-sm leading-relaxed text-fd-muted-foreground">{TOKENS[k].why}</p>
        </div>
        <button type="button" disabled={!at} onClick={() => setParam('CUT_TIME', at.replace('T', ' ') + ':00')} className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-fd-accent">{cut && at && cut === at.replace('T', ' ') + ':00' ? <><Check aria-hidden className="size-4" />Used in every query</> : <>Use this time in the queries<ArrowRight aria-hidden className="size-4" /></>}</button>
      </div>
    </div>
  );
}

// ---------- sources ----------
export function RefList() {
  const [refs, setRefs] = useState<(Ref & { pages: { u: string; t: string }[] })[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => void import('../gen/refs.json').then((m) => setRefs(m.default as never)), []);
  const list = refs.filter((r) => !q || matches(q, r.t, r.o, r.g)), groups = [...new Set(list.map((r) => r.g))];
  return (
    <div className="not-prose my-6">
      <Filter value={q} onChange={setQ} label="Filter sources" />
      <p aria-live="polite" className="num mt-3 text-sm text-fd-muted-foreground">{list.length} sources</p>
      {groups.map((g) => (
        <section key={g} className="mt-6">
          <h2 className="mb-2 text-lg font-semibold">{g}</h2>
          <ul className="divide-y rounded-xl border bg-fd-card">
            {list.filter((r) => r.g === g).map((r) => (
              <li key={r.k} className="px-4 py-3 text-[0.9375rem] leading-snug">
                <a href={r.u} target="_blank" rel="noreferrer noopener" className="font-medium underline decoration-fd-border underline-offset-4 hover:decoration-current">{r.t}</a>
                <p className="mt-1 text-sm text-fd-muted-foreground">{r.o}. Used on: {r.pages.map((p, i): ReactNode => <span key={p.u}>{i ? ', ' : ''}<a href={toHref(p.u)} className="underline-offset-4 hover:underline">{split(p.t).t}</a></span>)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
/** attack.mitre.org link for a technique id, e.g. T1078.004 -> /techniques/T1078/004 */
const attackUrl = (t: string) => 'https://attack.mitre.org/techniques/' + t.trim().replace('.', '/');
export function Products({ d }: { d: ProductData }) {
  return (
    <div className="not-prose my-7 space-y-8">
      {d.groups.map((g) => (
        <section key={g.name}>
          <Group>{g.name}</Group>
          <Accordions multiple>
            {g.items.map((it) => (
              <Accordion key={it.prod} value={it.prod} title={<span className="flex items-center gap-3"><Icon name={it.icon} className="size-4.5 shrink-0 text-attack" />{it.prod}</span>}>
                <Html as="p" h={it.want} className="md -mt-1 mb-4 text-[0.9375rem] leading-relaxed" />
                <ol className="space-y-3.5">
                  {it.paths.map((p, i) => (
                    <li key={i} className="rounded-xl border bg-fd-card p-3.5 sm:p-4">
                      <Html as="p" h={p.t} className="md font-medium [&_code]:[overflow-wrap:anywhere]" />
                      <Html as="p" h={p.how} className="md mt-1.5 text-[0.9375rem] leading-relaxed text-fd-muted-foreground [&_code]:[overflow-wrap:anywhere]" />
                      <p className="mt-2.5 flex items-start gap-2 text-[0.9375rem] leading-relaxed">
                        <Eye aria-hidden className="mt-1 size-4 shrink-0 text-signal-ink" />
                        <span className="min-w-0"><span className="font-medium">What you’d see: </span><Html as="span" h={p.see} className="md text-fd-muted-foreground [&_code]:[overflow-wrap:anywhere]" /></span>
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                        {p.scenario && <a href={toHref(p.scenario.u)} className="inline-flex items-center gap-1.5 font-medium text-signal-ink underline underline-offset-4"><Swords aria-hidden className="size-3.5" />{split(p.scenario.t).t}</a>}
                        {p.hunts.map((h) => <a key={h.u} href={toHref(h.u)} className="inline-flex items-center gap-1.5 font-medium text-signal-ink underline underline-offset-4"><Crosshair aria-hidden className="size-3.5" />{h.t}</a>)}
                        {p.mitre.map((t) => <a key={t} href={attackUrl(t)} target="_blank" rel="noreferrer noopener" className="font-mono text-xs text-fd-muted-foreground underline decoration-dotted underline-offset-4" title="MITRE ATT&CK technique">{t}</a>)}
                      </div>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem]">
                  <ShieldBan aria-hidden className="size-4 shrink-0 text-signal-ink" /><span className="font-medium">Stop it:</span>
                  <a href={toHref(it.contain.u)} className="font-medium text-signal-ink underline underline-offset-4">{it.contain.t}</a>
                </p>
              </Accordion>
            ))}
          </Accordions>
        </section>
      ))}
    </div>
  );
}
export { pageById };
