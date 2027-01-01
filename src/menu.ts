import { AREAS, ENVS, ENV_IDS, pageById, placeOf, scenariosOf, site, type Env, type PageInfo } from './data';

// The whole site in the order in which somebody needs it. The menu, the home page, the line above every title and the links
// below every page all come from here. Opening a step shows one short list. A series, such as the hunting queries, is a single
// line in it, and the page behind that line lists them all. tests/menu.mjs checks that every page has exactly one place, and
// that no list gets long.

export type StepId = 'learn' | 'ready' | 'find' | 'stop' | 'recover' | 'about';
/** t: the name in the menu. s: a single word for the bar at the top of the home page. d: what it's for */
export const STEPS: { id: StepId; n?: number; t: string; s: string; d: string }[] = [
  { id: 'learn', n: 1, t: 'Learn how they attack', s: 'Learn', d: 'What ARTEX is, the attack paths it takes, and the credentials and data it goes after.' },
  { id: 'ready', n: 2, t: 'Get ready', s: 'Get ready', d: 'Emergency access accounts, permissions, logging and tools, set up before you need them.' },
  { id: 'find', n: 3, t: 'Find the attacker', s: 'Find', d: 'A first check, published IOCs, KQL hunting queries and detection rules.' },
  { id: 'stop', n: 4, t: 'Stop the attacker', s: 'Stop', d: 'Containment, from a single identity to a full lockdown.' },
  { id: 'recover', n: 5, t: 'Check and recover', s: 'Recover', d: 'Remove persistence, verify the containment, then restore access step by step.' },
  { id: 'about', t: 'About this site', s: 'About', d: 'Who built it, what was tested, where the facts come from, and the code.' },
];
export const stepById = Object.fromEntries(STEPS.map((x) => [x.id, x])) as Record<StepId, (typeof STEPS)[number]>;

/** A page in the menu. Other pages call it by its code (K5) or number (12), so that is shown too, but the name comes first. */
export interface Entry { t: string; u: string; code?: string }
/** One line of a step. n: how many pages there are behind it. pages: its own page and those, in the order of the links at the foot of a page */
export interface Line extends Entry { n?: number; pages: Entry[] }

const CODE = /^([A-Z]?\d+)\. (.+)$/;
/** "K5. Cut every app off" becomes the name and the code */
export function split(name: string): { t: string; code?: string } {
  const m = name.match(CODE);
  return m ? { t: m[2], code: m[1] } : { t: name };
}
export const entry = (p: PageInfo): Entry => ({ ...split(p.nav), u: p.path });

const KIND: Record<string, string> = { 'Azure attack scenarios': 'Azure', 'Entra ID attack scenarios': 'Entra ID', 'Web shells and footholds': 'Web shells and footholds' };
/** What kind of attack it is, seen from one environment. Empty where there is only one kind */
export const kindOf = (p: PageInfo, e: Env) => (e === 'onprem' && p.group !== 'Web shells and footholds' ? 'Your own network' : (KIND[p.group] ?? ''));
/** The kill switches of one environment, without the page that lists them */
export const switchesOf = (e: Env) => { const { group, page } = AREAS[ENVS[e].area]; return site.pages.filter((p) => p.group === group && p.id !== page); };
export const huntsOf = (e: Env) => site.hunts.filter((h) => h.env.includes(e));
/** The address of a topic on the page with the hunting queries */
export const topicId = (topic: string) => 'topic-' + topic.toLowerCase().replace(/[^a-z]+/g, '-');

function linesOf(e: Env): Record<StepId, Line[]> {
  const slot = (s: string) => placeOf(e, s)?.id;
  const pick = (...ids: (string | undefined)[]) => ids.map((id) => id && pageById[id]).filter((p): p is PageInfo => !!p && p.env.includes(e)).map(entry);
  const lines = (...ids: (string | undefined)[]): Line[] => pick(...ids).map((x) => ({ ...x, pages: [x] }));
  /** A single line for a page and all those that it lists */
  const series = (id: string, list: Entry[], before: Entry[] = []): Line[] => pick(id).map((x) => ({ ...x, n: list.length, pages: [...before, x, ...list] }));
  return {
    learn: [...lines('artex', 'questions', 'run', slot('surface'), slot('products')), ...series('scenarios', scenariosOf(e).map(entry))],
    ready: lines('before', 'roles', slot('prepare'), slot('how')),
    find: [...lines(slot('check'), 'recognize', 'iocs'), ...series('hunts', huntsOf(e).map((h) => ({ t: h.t, u: h.path }))), ...lines(slot('detections'), 'sentinel-workbook')],
    stop: [...lines(slot('first15')), ...series(AREAS[ENVS[e].area].page, switchesOf(e).map(entry), pick('kill')), ...lines(slot('tokens'), 'policies', 'vault', 'services', 'lists', slot('works'))],
    recover: lines('remove', slot('prove'), 'sweep', 'recover'),
    about: [...lines('author'), ...pick('limits').map((x) => ({ ...x, pages: [x, ...pick('notices')] })), ...lines('changes', 'feedback', 'references', 'source', 'disclaimer')],
  };
}
export const MENU = Object.fromEntries(ENV_IDS.map((e) => [e, linesOf(e)])) as Record<Env, Record<StepId, Line[]>>;
export interface Place { step?: StepId; line?: Line; entry: Entry }
/** Every page of an environment, in the order of its menu */
export const ORDER = Object.fromEntries(ENV_IDS.map((e) => [e, [
  { entry: entry(pageById.start) },
  ...STEPS.flatMap(({ id: step }) => MENU[e][step].flatMap((line) => line.pages.map((x): Place => ({ step, line, entry: x })))),
]])) as Record<Env, Place[]>;
export const placeAt = (e: Env, path: string): Place | undefined => ORDER[e].find((x) => x.entry.u === path);
/** The page that lists this one, where there is one. The page for choosing a kind of switch stands before the switches, so it isn't one of them. */
export function listOf({ line, entry }: Place): Line | undefined {
  const at = (u: string) => line!.pages.findIndex((x) => x.u === u);
  return line && at(line.u) < at(entry.u) ? line : undefined;
}
