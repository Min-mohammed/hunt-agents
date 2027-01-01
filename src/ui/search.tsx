import { useEffect, useMemo, useState } from 'react';
import { SearchDialog, SearchDialogClose, SearchDialogContent, SearchDialogHeader, SearchDialogIcon, SearchDialogInput, SearchDialogList, SearchDialogOverlay, type SearchItemType, type SharedProps } from 'fumadocs-ui/components/dialog/search';
import { ClipboardList, FileUp, SlidersHorizontal, SunMoon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { loadSearch } from '#pages';
import { pathOf, urgentOf } from '../data';
import { find, marksOf, rowsOf, snippet, type Entry, type Row } from '../find';
import { openPanel } from '../state';
import { useChosen } from './envs';

let index: Row[] | undefined;
const getIndex = async () => (index ??= rowsOf((await loadSearch()) as Entry[]));

export function Search(props: SharedProps) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[] | undefined>(index);
  const { resolvedTheme, setTheme } = useTheme(), here = useChosen();
  useEffect(() => {
    if (props.open && !rows) void getIndex().then(setRows);
  }, [props.open, rows]);
  const items = useMemo<SearchItemType[] | null>(() => {
    if (!q.trim() || !rows) return null;
    return find(rows, q, here).flatMap(({ r, secs }): SearchItemType[] => [
      { id: r.u, url: r.u, type: 'page', content: r.title, breadcrumbs: r.crumb },
      // the page with the explained words shows the explanation itself
      ...secs.filter((x) => x.s.a).slice(0, 2).map(({ s }): SearchItemType => ({ id: `${r.u}#${s.a}`, url: `${r.u}#${s.a}`, type: 'heading', content: r.u === pathOf('words') ? `${s.t}: ${s.x}` : s.t })),
      ...(secs[0] && !secs[0].s.a && secs[0].s.x ? [{ id: r.u + '~', url: r.u, type: 'text', content: snippet(secs[0].s.x, secs[0].s.lowx, q) } as SearchItemType] : []),
    ]);
  }, [q, rows, here]);
  // the dialog underlines the words of this query, and gets its answers from the list below
  const marks = useMemo(() => ({ query: marksOf(q), items: [] }), [q]);
  const start = useMemo<SearchItemType[]>(() => {
    const page = (id: string, t: string, a?: string): SearchItemType => ({ id: 'go-' + id + (a ?? ''), url: pathOf(id, a), type: 'page', content: t });
    const act = (id: string, t: string, icon: React.ReactNode, onSelect: () => void): SearchItemType => ({ id, type: 'action', node: <span className="inline-flex items-center gap-2 text-fd-muted-foreground [&_svg]:size-4">{icon}{t}</span>, onSelect });
    return [
      page('start', 'New here? Start with this'), page(urgentOf(here).id, 'Under attack? What to do first'), page('hunts', 'Hunting queries'), page('iocs', 'Indicators (IOCs)'), page('kill', 'Choose a kill switch'), page('scenarios', 'Attack scenarios, step by step'), page('before', 'Preparation checklist'), page('words', 'Glossary'),
      act('a-params', 'Fill in the incident details', <SlidersHorizontal />, () => setTimeout(() => openPanel('params'), 120)),
      act('a-iocs', 'Upload or paste your own IOCs', <FileUp />, () => setTimeout(() => openPanel('params', 'iocs'), 120)),
      act('a-log', 'Show the steps that are done', <ClipboardList />, () => setTimeout(() => openPanel('log'), 120)),
      act('a-theme', resolvedTheme === 'dark' ? 'Use the light theme' : 'Use the dark theme', <SunMoon />, () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')),
    ];
  }, [resolvedTheme, setTheme, here]);
  return (
    <SearchDialog {...props} search={q} onSearchChange={setQ} isLoading={!!q && !rows} data={marks}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput placeholder="What are you looking for?" className="text-base sm:text-lg" />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList items={q.trim() ? items : start} className="max-h-[min(460px,70dvh)]" Empty={() => <div role="status" className="px-6 py-10 text-center text-sm leading-relaxed text-fd-muted-foreground">Nothing found. Try one word, such as password, cookie or backup. The number of a technique, such as T1552, and the name of a table work too.</div>} />
      </SearchDialogContent>
    </SearchDialog>
  );
}
