import { Fragment, useMemo, useState, type ComponentProps, type ComponentType, type MouseEvent, type ReactNode } from 'react';
import { CodeBlock, CodeBlockTab, CodeBlockTabs, CodeBlockTabsList, CodeBlockTabsTrigger, Pre } from 'fumadocs-ui/components/codeblock';
import { Callout } from 'fumadocs-ui/components/callout';
import { Tabs as BaseTabs, TabsContent, TabsList, TabsTrigger } from 'fumadocs-ui/components/tabs';
import { Check, Clock, Download, FileCode2, Link2, ShieldBan, SquareTerminal, TableProperties } from 'lucide-react';
import type { Block, CodeData, Hunt, PageData, Tokens } from '../data';
import { copyText } from '../copy';
import { toHref, toShare } from '../router';
import { openPanel, setTabChoice, toggleCheck, toggleLog, useChecks, useHydrated, useLog, useParamLists, useParamValues, useTabChoice } from '../state';
import { inList, spread } from '../own';
import { RiskBadge } from './icons';
import { HuntCard, HuntMeta } from './hunt';
import { Scene } from './scene';
import { Run } from './run';
import { Areas, Board, Matrix } from './board';
import { KvStrip, SpeedChart } from './charts';
import { FeedbackPage, Rate } from './feedback';
import { Iocs } from './iocs';
import { FromList } from './lists';
import { saveScript, ScriptKit } from './scripts';
import { Steps } from './steps';
import { First, HoldCalc, HuntIndex, KillTable, Planner, Products, RefList, ScenarioTable, Services, StartBox, Switches, Targets } from './tools';
import { Where } from './where';
import { WordList } from './words';

/** The component takes a value from outside, although its published type leaves that out. */
const Tabs = BaseTabs as ComponentType<ComponentProps<typeof BaseTabs> & { value: string; onValueChange: (v: unknown) => void }>;

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** HTML written at build time from this project's own Markdown. */
export function Html({ h, as: Tag = 'div', className }: { h: string; as?: 'div' | 'span' | 'p' | 'li' | 'td' | 'dd'; className?: string }) {
  const values = useParamValues();
  const html = useMemo(
    () =>
      h
        .replace(/\u0001([A-Z_0-9]+)\u0002/g, (_, k) => escape(values[k] || `<${k}>`))
        .replace(/ href="(\/[^"]*)"/g, (_, u) => ` href="${toHref(u)}"`)
        .replaceAll('<code>', '<code translate="no">'), // a browser that translates the page must leave commands and names alone
    [h, values],
  );
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** search: a query, which takes every address and ID that the reader brought. A script only gets the one from its box */
export function CodeLines({ c, search }: { c: Tokens; search?: boolean }) {
  const values = useParamValues(), lists = useParamLists();
  const fill = (k: string, before: string) => (search && lists[k] && inList(before) ? spread(values[k], lists[k], before.slice(-1)) : values[k]);
  return (
    <Pre>
      <code translate="no">
        {c.map((line, i) => {
          const spans: ReactNode[] = [];
          let before = '';
          for (let j = 0; j < line.length; j += 2) {
            const text = line[j + 1] as string;
            const parts = text.split(/\u0001([A-Z_0-9]+)\u0002/);
            spans.push(
              <span key={j} className={`t${line[j]}`}>
                {parts.length === 1 ? text : parts.map((p, n) => {
                  if (!(n % 2)) { before += p; return p; }
                  const v = fill(p, before);
                  return <span key={n} className="param" data-param={p} data-unset={v ? undefined : ''}>{v || `<${p}>`}</span>;
                })}
              </span>,
            );
            if (parts.length === 1) before += text;
          }
          return [<span key={i} className="line">{spans}</span>, i < c.length - 1 ? '\n' : null];
        })}
      </code>
    </Pre>
  );
}
const onParam = (e: MouseEvent) => {
  const k = (e.target as HTMLElement).closest<HTMLElement>('[data-param]')?.dataset.param;
  if (k) openPanel('params', k);
};
const LANG_NAME: Record<string, string> = { kql: 'KQL', azurecli: 'Azure CLI', powershell: 'PowerShell', bash: 'Bash', json: 'JSON', yaml: 'YAML', sql: 'SQL', xml: 'XML', text: 'Text' };
export function Code({ b }: { b: CodeData }) {
  const [open, setOpen] = useState(false);
  const I = b.l === 'kql' ? TableProperties : ['json', 'yaml', 'xml'].includes(b.l) ? FileCode2 : SquareTerminal;
  // A script file holds its settings in the first lines. The rest stays folded, so that the steps around it can be read
  const folded = !!b.f && b.c.length > 24 && !open;
  const save = (e: MouseEvent) => { const pre = (e.currentTarget as HTMLElement).closest('figure')?.querySelector('pre'); if (pre) saveScript(b.f!, `${pre.textContent}\n`); };
  return (<>
    <CodeBlock
      title={b.t || LANG_NAME[b.l] || b.l}
      icon={<I aria-label={LANG_NAME[b.l]} className="size-3.5 shrink-0" />}
      onClick={onParam}
      viewportProps={b.f ? { className: folded ? 'max-h-80 overflow-hidden sm:max-h-60 print:max-h-none' : 'max-h-none' } : undefined}
      Actions={({ className, children }) => (
        <div className={`flex items-center gap-1.5 ${className ?? ''}`}>
          <RiskBadge risk={b.r} compact />
          {b.f && <button type="button" title={`Save as ${b.f}`} onClick={save} className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md hover:bg-fd-accent hover:text-fd-accent-foreground"><Download aria-hidden className="size-4" /><span className="sr-only">Save as {b.f}</span></button>}
          {children}
        </div>
      )}
    >
      <CodeLines c={b.c} search={b.l === 'kql'} />
      {folded && <button type="button" aria-expanded={false} onClick={() => setOpen(true)} className="absolute inset-x-0 bottom-0 flex h-24 cursor-pointer items-end justify-center bg-linear-to-t from-fd-card from-40% to-transparent pb-3 text-[0.8125rem] font-medium text-signal-ink hover:underline print:hidden">Show all {b.c.length} lines</button>}
    </CodeBlock>
    {b.i && <Rate id={b.i} what={['kql', 'sql', 'text'].includes(b.l) ? 'query' : 'script'} className="-mt-2.5 mb-6 px-1" />}
  </>);
}

export function HuntCode({ hunt }: { hunt: Hunt }) {
  const chosen = useTabChoice().hunt === 'x' ? 'x' : 's';
  const sides = { s: hunt.s, x: hunt.x };
  return (
    <CodeBlockTabs value={chosen} onValueChange={(v: unknown) => setTabChoice('hunt', String(v))} onClick={onParam}>
      <CodeBlockTabsList>
        <CodeBlockTabsTrigger value="s">Microsoft Sentinel</CodeBlockTabsTrigger>
        <CodeBlockTabsTrigger value="x">Defender XDR</CodeBlockTabsTrigger>
      </CodeBlockTabsList>
      {(['s', 'x'] as const).map((k) => (
        <CodeBlockTab key={k} value={k}>
          {sides[k].c ? (<>
            <Where id={sides[k].plat?.startsWith('Azure Resource Graph') ? 'kql-graph' : k === 's' ? 'kql-sentinel' : 'kql-defender'} c={sides[k].c} inside />
            <CodeBlock viewportProps={{ className: 'max-h-[min(26rem,60dvh)]' }}>
              <CodeLines c={sides[k].c} search />
            </CodeBlock>
          </>) : (
            <Html h={sides[k].none ?? ''} className="px-4 py-4 text-sm text-fd-muted-foreground" />
          )}
        </CodeBlockTab>
      ))}
    </CodeBlockTabs>
  );
}

const CALL: Record<string, { type: 'info' | 'idea' | 'warning' | 'error'; t: string }> = {
  note: { type: 'info', t: 'Note' }, tip: { type: 'idea', t: 'Tip' }, important: { type: 'warning', t: 'Important' }, warning: { type: 'warning', t: 'Warning' }, caution: { type: 'error', t: 'Caution' },
};

function TabGroup({ items, page }: { items: { t: string; v: string; b: Block[] }[]; page: PageData }) {
  const group = items.map((i) => i.v).join('+');
  const chosen = useTabChoice()[group];
  const value = items.some((i) => i.v === chosen) ? chosen : items[0].v;
  return (
    <Tabs value={value} onValueChange={(v: unknown) => setTabChoice(group, String(v))} className="my-5">
      <TabsList>
        {items.map((i) => (
          <TabsTrigger key={i.v} value={i.v}>{i.t}</TabsTrigger>
        ))}
      </TabsList>
      {items.map((i) => (
        <TabsContent key={i.v} value={i.v}>
          <Blocks blocks={i.b} page={page} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

/** top: no heading stands above the steps, so theirs are the first level below the title */
function Step({ b, page, top }: { b: Extract<Block, { k: 'step' }>; page: PageData; top?: boolean }) {
  const As = top ? 'h2' : 'h3', id = `${page.id}/${b.id}`;
  const entry = useLog().find((e) => e.id === id);
  const toggle = () => toggleLog({ id, path: `${page.path}#${b.id}`, page: page.title, step: b.pt });
  return (
    <section aria-label={`Step ${b.n}: ${b.pt}`} className="step group/step relative not-first:mt-10 sm:ps-13">
      <div aria-hidden className="absolute start-4 top-9 -bottom-10 w-px bg-fd-border group-last/step:bottom-0 max-sm:hidden" />
      <div className="mb-3 flex items-start gap-3">
        <button
          type="button" onClick={toggle} aria-pressed={!!entry}
          aria-label={entry ? `Step ${b.n} is done. Mark it as not done` : `Mark step ${b.n} as done, and note the time`}
          title={entry ? `Done ${entry.t.slice(0, 19).replace('T', ' ')} UTC` : 'Click when this step is done. The time is noted for your report'}
          className={`num z-1 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-sm font-semibold transition-colors sm:absolute sm:start-0 ${entry ? 'bg-signal text-on-signal' : 'bg-fd-secondary text-fd-secondary-foreground hover:bg-fd-muted hover:ring-2 hover:ring-fd-ring'}`}
        >
          {entry ? <Check className="size-4" /> : b.n}
        </button>
        <div className="min-w-0 flex-1">
          <As id={b.id} className="m-0! text-lg leading-8 font-semibold text-balance">
            <a href={`#${b.id}`} data-card=""><Html as="span" h={b.t} /></a>
          </As>
          <div className="not-prose mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fd-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Clock aria-hidden className="size-3.5" />{b.time}</span>
            <span className="inline-flex items-start gap-1.5"><ShieldBan aria-hidden className="mt-[3px] size-3.5 shrink-0" /><span><span className="sr-only">Stops: </span><Html as="span" h={b.stops} /></span></span>
            <RiskBadge risk={b.risk} />
          </div>
        </div>
      </div>
      <Blocks blocks={b.b} page={page} />
    </section>
  );
}

function Tasks({ items }: { items: { id: string; h: string }[] }) {
  const checks = useChecks();
  return (
    <ul className="not-prose my-5 flex flex-col gap-0.5 rounded-xl border bg-fd-card p-2">
      {items.map((t) => (
        <li key={t.id}>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2.5 py-2 text-[0.9375rem] leading-relaxed hover:bg-fd-accent">
            <input type="checkbox" checked={!!checks[t.id]} onChange={() => toggleCheck(t.id)} className="mt-1 size-4 shrink-0 accent-(--signal-ink)" />
            <Html as="span" h={t.h} className={`md ${checks[t.id] ? 'text-fd-muted-foreground line-through decoration-1' : ''}`} />
          </label>
        </li>
      ))}
    </ul>
  );
}

function Heading({ d, id, h, path }: { d: number; id: string; h: string; path: string }) {
  const [done, setDone] = useState(false);
  const As = d === 2 ? 'h2' : 'h3';
  const copy = () => void copyText(toShare(`${path}#${id}`)).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)));
  return (
    <As id={id} className="group/heading flex items-center gap-1.5">
      <a href={`#${id}`} data-card=""><Html as="span" h={h} /></a>
      <button type="button" onClick={copy} aria-label={done ? 'Copied' : 'Copy a link to this section'} className="no-print grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-fd-muted-foreground opacity-0 transition-opacity group-hover/heading:opacity-100 hover:bg-fd-accent focus-visible:opacity-100">{done ? <Check className="size-4" /> : <Link2 className="size-4" />}</button>
    </As>
  );
}

const COMPONENTS: Record<string, ComponentType<{ a?: never }>> = {
  startbox: StartBox, speedchart: SpeedChart, scenariotable: ScenarioTable, killtable: KillTable, switches: Switches, planner: Planner, holdcalc: HoldCalc, kvstrip: KvStrip, board: Board, matrix: Matrix, areas: Areas, huntindex: HuntIndex, reflist: RefList, fromlist: FromList, scriptkit: ScriptKit, feedback: FeedbackPage, steps: Steps,
};

export function Blocks({ blocks, page }: { blocks: Block[]; page: PageData }) {
  return blocks.map((b, i) => {
    const first = !blocks.slice(0, i).some((x) => x.k === 'H');
    switch (b.k) {
      case 'h': return <Html key={i} h={b.h} className="md my-5" />;
      case 'H': return <Heading key={i} d={b.d} id={b.id} h={b.h} path={page.path} />;
      case 'code': return <Fragment key={i}><Where id={b.w} on={b.on} go={b.go} c={b.c} /><Code b={b} /></Fragment>;
      case 'call': {
        const c = CALL[b.t] ?? CALL.note;
        return <Callout key={i} type={c.type} title={c.t}><Blocks blocks={b.b} page={page} /></Callout>;
      }
      case 'tabs': return <TabGroup key={i} items={b.i} page={page} />;
      case 'step': return <Step key={i} b={b} page={page} top={first} />;
      case 'hunt': return <HuntCard key={i} hunt={page.hunts[b.id]} solo={b.solo} />;
      case 'huntmeta': return <HuntMeta key={i} pages={b.pages} related={b.related} />;
      case 'tasks': return <Tasks key={i} items={b.i} />;
      case 'scene': return <Scene key={i} d={b.d} />;
      case 'run': return <Run key={i} d={b.d} />;
      case 'targets': return <First key={i} value={first}><Targets d={b.d} /></First>;
      case 'services': return <Services key={i} d={b.d} />;
      case 'products': return <First key={i} value={first}><Products d={b.d} /></First>;
      case 'iocs': return <Iocs key={i} d={b.d} />;
      case 'words': return <WordList key={i} d={b.d} />;
      case 'comp': {
        const C = COMPONENTS[b.n];
        return C ? <First key={i} value={first}><C a={b.a as never | undefined} /></First> : null;
      }
    }
  });
}
export { useHydrated };
