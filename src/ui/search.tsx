import { useEffect, useMemo, useState } from 'react';
import { SearchDialog, SearchDialogClose, SearchDialogContent, SearchDialogHeader, SearchDialogIcon, SearchDialogInput, SearchDialogList, SearchDialogOverlay, type SearchItemType, type SharedProps } from 'fumadocs-ui/components/dialog/search';
import { ClipboardList, SlidersHorizontal, SunMoon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { loadSearch } from '#pages';
import { pathOf } from '../data';
import { openPanel } from '../state';

interface Entry { u: string; t: string; b: string; d: string; s: string[][] }
interface Row { u: string; title: string; low: string; crumb: string; secs: { a: string; t: string; x: string; low: string; lowx: string }[] }
let index: Row[] | undefined;
async function getIndex() {
  return (index ??= ((await loadSearch()) as Entry[]).map((e) => ({
    u: e.u, title: e.t, low: e.t.toLowerCase(), crumb: e.b,
    secs: [{ a: '', t: '', x: e.d, low: '', lowx: e.d.toLowerCase() }, ...e.s.map(([a, t, x]) => ({ a, t, x, low: t.toLowerCase(), lowx: x.toLowerCase() }))],
  })));
}
/** Other words people use for what is on the page. */
const ALSO: Record<string, string> = {
  cookies: 'cookie', msi: 'managed identity', mi: 'managed identity', spn: 'service principal', sp: 'service principal', mfa: 'multifactor', ga: 'global administrator', aks: 'kubernetes', k8s: 'kubernetes',
  webshell: 'web shell', webshells: 'web shell', shutdown: 'lockdown', dcsync: 'domain controller', prt: 'primary refresh', imds: 'metadata', keyvault: 'key vault', runcommand: 'run command', pim: 'eligible',
  ad: 'active directory', dc: 'domain controller', dcs: 'domain controller', gpo: 'group policy', gpos: 'group policy', adcs: 'certificate', pki: 'certificate', laps: 'local administrator', onprem: 'on-premises', premises: 'on-premises', tier0: 'tier 0', t0: 'tier 0', rmm: 'remote support', vpn: 'vpn', viewstate: 'machine key', machinekey: 'machine key', machinekeys: 'machine key',
};
/** Pages that should come first for a word, whatever their text says. Somebody who types “contain” wants the ways to contain. */
const START: Record<string, string[]> = {};
for (const [words, ids] of [['contain containment containing stop cut block isolate', ['first15', 'kill', 'lists']], ['list lists csv upload bulk script scripts powershell', ['lists']], ['kill switch switches', ['kill']], ['lockdown lock', ['k10', 'd10', 'kill']], ['onprem on-prem premises domain active directory', ['onprem', 'd10']], ['krbtgt golden kerberos', ['d3']], ['tier tier0 t0', ['tier0', 'onprem']], ['agents agentic copilot', ['k4']], ['iis nemesiis nemesis', ['s21']], ['prevent prevention harden hardening baseline', ['before']], ['vpn firewall vcenter hypervisor linux', ['other']], ['code source github repo repository trust open', ['source']]] as const)
  for (const w of words.split(' ')) START[w] = ids.map((id) => pathOf(id));
const wordStart = (text: string, w: string) => {
  for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) if (i === 0 || /[^a-z0-9]/.test(text[i - 1])) return i;
  return -1;
};
const has = (text: string, w: string) => (wordStart(text, w) >= 0 ? 2 : text.includes(w) ? 1 : 0);
export function find(rows: Row[], q: string, max = 9) {
  const words = q.toLowerCase().split(/[\s,]+/).filter((w) => w.length > 1 || /\d/.test(w)).slice(0, 8);
  if (!words.length) return [];
  const score = (get: (w: string) => number) => {
    let sum = 0;
    for (const w of words) {
      const s = Math.max(get(w), ALSO[w] ? get(ALSO[w]) : 0);
      if (!s) return 0;
      sum += s;
    }
    return sum;
  };
  const lead = words.length < 3 ? words.flatMap((w) => START[w] ?? []) : [];
  return rows
    .map((r) => {
      const title = score((w) => has(r.low, w) * 12);
      const secs = r.secs.map((s) => ({ s, n: score((w) => Math.max(has(s.low, w) * 6, has(s.lowx, w), has(r.low, w) * 2)) })).filter((x) => x.n && (x.s.low ? true : x.n > 0)).sort((a, b) => b.n - a.n);
      const total = title + (secs[0]?.n ?? 0) + Math.min(secs.length, 4) * 0.4 + (r.u.startsWith('/hunts/') ? 0 : 1.5);
      const first = lead.indexOf(r.u);
      return { r, secs, total: first >= 0 ? 1000 - first : title || secs.length ? total : 0 };
    })
    .filter((x) => x.total)
    .sort((a, b) => b.total - a.total)
    .slice(0, max);
}
const snippet = (x: string, low: string, q: string) => {
  const w = q.toLowerCase().split(/\s+/).find((v) => v.length > 1 && low.includes(v));
  const at = w ? Math.max(0, wordStart(low, w) >= 0 ? wordStart(low, w) : low.indexOf(w)) : 0;
  const from = at < 50 ? 0 : x.indexOf(' ', at - 40) + 1;
  return (from ? '… ' : '') + x.slice(from, from + 130).replace(/\s\S*$/, '') + (from + 130 < x.length ? ' …' : '');
};

export function Search(props: SharedProps) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[] | undefined>(index);
  const { resolvedTheme, setTheme } = useTheme();
  useEffect(() => {
    if (props.open && !rows) void getIndex().then(setRows);
  }, [props.open, rows]);
  const items = useMemo<SearchItemType[] | null>(() => {
    if (!q.trim() || !rows) return null;
    return find(rows, q).flatMap(({ r, secs }): SearchItemType[] => [
      { id: r.u, url: r.u, type: 'page', content: r.title, breadcrumbs: [r.crumb] },
      ...secs.filter((x) => x.s.a).slice(0, 2).map(({ s }): SearchItemType => ({ id: `${r.u}#${s.a}`, url: `${r.u}#${s.a}`, type: 'heading', content: s.t })),
      ...(secs[0] && !secs[0].s.a && secs[0].s.x ? [{ id: r.u + '~', url: r.u, type: 'text', content: snippet(secs[0].s.x, secs[0].s.lowx, q) } as SearchItemType] : []),
    ]);
  }, [q, rows]);
  const start = useMemo<SearchItemType[]>(() => {
    const page = (id: string, t: string, a?: string): SearchItemType => ({ id: 'go-' + id + (a ?? ''), url: pathOf(id, a), type: 'page', content: t });
    const act = (id: string, t: string, icon: React.ReactNode, onSelect: () => void): SearchItemType => ({ id, type: 'action', node: <span className="inline-flex items-center gap-2 text-fd-muted-foreground [&_svg]:size-4">{icon}{t}</span>, onSelect });
    return [
      page('first15', 'The first 15 minutes'), page('first15', 'Build a cut list from what was stolen', 'build-your-cut-list'), page('kill', 'Choose a kill switch'), page('k10', 'Full lockdown of the cloud'), page('d10', 'Full lockdown on-premises'), page('before', 'Before an attack'), page('hunts', 'Hunt library'), page('tokens', 'How long a stolen token lives'),
      act('a-params', 'Enter incident parameters', <SlidersHorizontal />, () => setTimeout(() => openPanel('params'), 120)),
      act('a-log', 'Open the containment log', <ClipboardList />, () => setTimeout(() => openPanel('log'), 120)),
      act('a-theme', resolvedTheme === 'dark' ? 'Use the light theme' : 'Use the dark theme', <SunMoon />, () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')),
    ];
  }, [resolvedTheme, setTheme]);
  return (
    <SearchDialog {...props} search={q} onSearchChange={setQ} isLoading={!!q && !rows}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput placeholder="Search attacks, hunts, tables and commands" className="text-base sm:text-lg" />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList items={items} defaultItems={start} className="max-h-[min(460px,70dvh)]" Empty={() => <div role="status" className="px-6 py-10 text-center text-sm leading-relaxed text-fd-muted-foreground">Nothing matches. Try a table such as AzureActivity, a technique such as T1552, or a thing such as cookie.</div>} />
      </SearchDialogContent>
    </SearchDialog>
  );
}
