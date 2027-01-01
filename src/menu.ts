import { AREAS, ENVS, ENV_IDS, pageById, placeOf, scenariosOf, site, type Env, type PageInfo } from './data';

// The whole site in the order in which somebody needs it. The menu, the home page, the line above every title and the links
// below every page all come from here. tests/menu.mjs checks that every page of an environment is in its menu exactly once.

export type StepId = 'learn' | 'ready' | 'find' | 'stop' | 'recover' | 'about';
/** t: the name in the menu. s: a single word for the bar at the top of the home page. d: what it's for */
export const STEPS: { id: StepId; n?: number; t: string; s: string; d: string }[] = [
  { id: 'learn', n: 1, t: 'Learn how they attack', s: 'Learn', d: 'What these AI agents are, which doors they use, and what they take.' },
  { id: 'ready', n: 2, t: 'Get ready', s: 'Get ready', d: 'What to set up on a quiet day, so that a bad day goes better.' },
  { id: 'find', n: 3, t: 'Find the attacker', s: 'Find', d: 'A first check, and ready-made searches that show whether they’ve been in your systems.' },
  { id: 'stop', n: 4, t: 'Stop the attacker', s: 'Stop', d: 'Shut them out, from a single account to everything at once.' },
  { id: 'recover', n: 5, t: 'Check and recover', s: 'Recover', d: 'Take out what they left, make sure they’re really out, then open up again step by step.' },
  { id: 'about', t: 'About this site', s: 'About', d: 'Who built it, what was tested, where the facts come from, and the code.' },
];
export const stepById = Object.fromEntries(STEPS.map((x) => [x.id, x])) as Record<StepId, (typeof STEPS)[number]>;

/** One line of the menu. Other pages call it by its code (K5) or number (12), so that is shown too, but the name comes first. */
export interface Entry { t: string; u: string; code?: string }
/** Lines that belong together: right away, under a heading (t), or folded behind their name. hub is the page that lists them all. */
export interface Part { t?: string; hub?: string; items: Entry[]; folds?: Part[] }

const CODE = /^([A-Z]?\d+)\. (.+)$/;
/** "K5. Cut every app off" becomes the name and the code */
export function split(name: string): { t: string; code?: string } {
  const m = name.match(CODE);
  return m ? { t: m[2], code: m[1] } : { t: name };
}
export const entry = (p: PageInfo): Entry => ({ ...split(p.nav), u: p.path });
const pick = (e: Env, ...ids: (string | undefined)[]): Entry[] => ids.map((id) => id && pageById[id]).filter((p): p is PageInfo => !!p && p.env.includes(e)).map(entry);

const KIND: Record<string, string> = { 'Azure attack scenarios': 'In Azure', 'Entra ID attack scenarios': 'In Entra ID, the sign-in', 'Web shells and footholds': 'On your servers' };
/** What kind of attack it is, seen from one environment. Empty where there is only one kind */
export const kindOf = (p: PageInfo, e: Env) => (e === 'onprem' && p.group !== 'Web shells and footholds' ? 'In your network' : (KIND[p.group] ?? ''));

function partsOf(e: Env): Record<StepId, Part[]> {
  const slot = (s: string) => placeOf(e, s)?.id, area = ENVS[e].area, hub = AREAS[area].page;
  const attacks = scenariosOf(e), kinds = [...new Set(attacks.map((p) => kindOf(p, e)))];
  const hunts = site.hunts.filter((h) => h.env.includes(e)), topics = [...new Set(hunts.map((h) => h.cat))];
  const switches = site.pages.filter((p) => p.group === AREAS[area].group && p.id !== hub).map(entry);
  return {
    learn: [
      { items: pick(e, 'artex', 'questions', 'run', slot('surface'), slot('products')) },
      kinds.length > 1
        ? { t: 'Attacks', hub: 'scenarios', items: pick(e, 'scenarios'), folds: kinds.map((k) => ({ t: k, hub: 'scenarios', items: attacks.filter((p) => kindOf(p, e) === k).map(entry) })) }
        : { t: 'Attacks', hub: 'scenarios', items: [...pick(e, 'scenarios'), ...attacks.map(entry)] },
    ],
    ready: [{ items: pick(e, 'before', 'roles', slot('prepare')) }],
    find: [
      { items: pick(e, slot('check'), 'recognize', 'iocs', 'hunts', slot('detections'), 'sentinel-workbook') },
      { t: 'Hunts by topic', hub: 'hunts', items: [], folds: topics.map((c) => ({ t: c, hub: 'hunts', items: hunts.filter((h) => h.cat === c).map((h) => ({ t: h.t, u: h.path })) })) },
    ],
    stop: [
      { items: pick(e, slot('first15'), slot('how'), slot('works'), slot('tokens')) },
      { t: 'Kill switches', hub, items: [...pick(e, 'kill', hub), ...switches] },
      { t: 'Other ways to stop them', items: pick(e, 'lists', 'vault', 'services', 'policies') },
    ].filter((p) => p.items.length),
    recover: [{ items: pick(e, 'remove', slot('prove'), 'sweep', 'recover') }],
    about: [{ items: pick(e, 'author', 'limits', 'changes', 'feedback', 'references', 'source', 'disclaimer', 'notices') }],
  };
}
export const MENU = Object.fromEntries(ENV_IDS.map((e) => [e, partsOf(e)])) as Record<Env, Record<StepId, Part[]>>;
export interface Place { step?: StepId; part?: Part; fold?: Part; entry: Entry }
const flat = (e: Env): Place[] => [
  { entry: entry(pageById.start) },
  ...STEPS.flatMap(({ id: step }) => MENU[e][step].flatMap((part) => [...part.items.map((x) => ({ step, part, entry: x })), ...(part.folds ?? []).flatMap((fold) => fold.items.map((x) => ({ step, part, fold, entry: x })))])),
];
/** Every page of an environment, in the order of its menu */
export const ORDER = Object.fromEntries(ENV_IDS.map((e) => [e, flat(e)])) as Record<Env, Place[]>;
export const placeAt = (e: Env, path: string): Place | undefined => ORDER[e].find((x) => x.entry.u === path);
