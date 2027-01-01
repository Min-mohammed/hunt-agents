import siteJson from './gen/site.json';
import { load } from '#pages';

export type Risk = 'readonly' | 'reversible' | 'disruptive' | 'irreversible' | '';
export type Tokens = (string | number)[][];
/** f is the name of the script file that it came from, when it has one. n says what in it is newer than its last run on Windows.
 * w is the place to run it, from data/places.yaml, on the machine, and go the setting that starts it: 'now' has none and starts right away */
export interface CodeData { k: 'code'; l: string; t: string; r: Risk; c: Tokens; f?: string; n?: string; w?: string; on?: string; go?: 'RUN' | '$Run' | '$Action' | 'now'; /** its name for feedback, in the few that aren't left out */ i?: string }
/** Where scripts and queries run, step by step */
export interface PlaceToRun { t: string; d: string; g: string; open: string[]; paste: string; bad: string }
export interface HuntSide { plat?: string; src?: string; c?: Tokens; none?: string }
export interface Hunt { id: string; t: string; cat: string; m: string; s: HuntSide; x: HuntSide; lib: { id: string; u: string; t: string }[]; look: string; noise: string; next: string; pages: { u: string; t: string }[] }
export interface SceneNode { x: number; y: number; icon: string; t: string; s?: string }
export interface SceneStep { path: string[]; t: string; d: string; log?: { s: string; v: string }; gain?: string[]; lose?: string[] }
export interface SceneCut { at: string | [string, string]; pos?: number; t: string; d: string; time: string; kill?: string[]; step?: string }
export interface SceneData { id?: string; labels?: { attack?: string; contain?: string }; nodes: Record<string, SceneNode>; steps: SceneStep[]; loot?: Record<string, { t: string }>; cuts?: SceneCut[]; start?: string[] }
export interface RunEvent { id: string; t: string; plane: string; h: string; d: string; needs?: string[]; gives?: string[]; link?: string; note?: string; goal?: boolean }
export interface RunData { planes: Record<string, string>; events: RunEvent[]; cuts: { id: string; t: string; kind: 'Before' | 'During'; blocks: string[]; d: string }[] }
export interface TargetData { groups: { name: string; items: { t: string; icon: string; take: string; who: string; life: string; s: { u: string; t: string }[] }[] }[] }
export interface ServiceData { n: string; icon: string; cat: string; page?: { u: string; t: string }; left: string; code: { k: string; t: string; c: Tokens; i: string }[] }
export interface ProductPath { t: string; how: string; see: string; mitre: string[]; scenario?: { u: string; t: string }; hunts: { u: string; t: string }[] }
export interface ProductItem { prod: string; icon: string; want: string; paths: ProductPath[]; contain: { u: string; t: string } }
export interface ProductData { groups: { name: string; items: ProductItem[] }[] }
export type Block =
  | { k: 'h'; h: string }
  | { k: 'H'; d: number; id: string; h: string }
  | CodeData
  | { k: 'call'; t: string; b: Block[] }
  | { k: 'tabs'; i: { t: string; v: string; b: Block[] }[] }
  | { k: 'step'; id: string; n: number; t: string; pt: string; time: string; stops: string; risk: Risk; b: Block[] }
  | { k: 'hunt'; id: string; solo?: boolean }
  | { k: 'huntmeta'; pages: { u: string; t: string; d: string }[]; related: { u: string; t: string }[] }
  | { k: 'tasks'; i: { id: string; h: string }[] }
  | { k: 'scene'; d: SceneData }
  | { k: 'run'; d: RunData }
  | { k: 'targets'; d: TargetData }
  | { k: 'services'; d: ServiceData[] }
  | { k: 'products'; d: ProductData }
  | { k: 'iocs'; d: import('./iocs').IocData }
  | { k: 'words'; d: { id: string; t: string; w: string[] }[] }
  | { k: 'comp'; n: string; a?: string };
/** Something that people can send feedback on: its name, what it's called, and the page it's on */
export interface Rated { id: string; t: string; u: string }
export interface Ref { k: string; g: string; o: string; t: string; u: string }
export interface PageData {
  id: string; path: string; title: string; desc: string; descText: string; tab: string; group: string;
  toc: { title: string; url: string; depth: number; _step?: number }[];
  blocks: Block[]; refs: Ref[]; hunts: Record<string, Hunt>;
  /** The words that this page explains under its title: ids in site.words */
  words: string[];
  /** The day on which somebody last compared this page with its sources */
  checked: string;
  /** The day on which it came, and the day of its last change (data/dates.json) */
  dates: [string, string];
  meta: Partial<Record<'tech' | 'stolen' | 'cut' | 'seen' | 'mitre' | 'blast' | 'time' | 'undo' | 'who' | 'survives', string>>;
}
export interface PageInfo { id: string; path: string; title: string; nav: string; desc: string; tab: string; group: string; env: Env[]; slot?: string; short?: string; stolen?: string; cut?: string; seen?: string; mitre?: string; blast?: string; time?: string; undo?: string; who?: string; survives?: string; steps: number; hunts: number; waiting?: string[]; held?: boolean }
/** k: the name inside the query, where it isn't t */
export interface HuntInfo { id: string; path: string; t: string; k?: string; cat: string; env: Env[]; m: string; s: boolean; x: boolean; look: string; tables: string; pages: string[] }
export type Effect = 'stop' | 'part' | 'new' | 'no';
/** Where a kill switch acts */
export type Area = 'cloud' | 'aws' | 'gcp' | 'onprem' | 'other';
/** Where the reader works: the tabs above every page */
export type Env = 'azure' | 'aws' | 'gcp' | 'onprem' | 'other';
/** t and s: what an attacker holds */
export interface MatrixRow { id: string; t: string; s: string; icon: string; v: Record<string, [Effect, string]>; /** Only where no switch stops it in full: why that is, what does end it, and the page that shows how */ w?: { why: string; do: string; u: string; t: string } }
export interface SiteData { name: string; url: string; title: string; tagline: string; description: string; library: string; repo: string; /** Without a name, the pages only say the role */ author: { role: string; name?: string; link?: string }; /** Where feedback goes: the address of the function in inbox/. Empty means GitHub */ feedback: string; built: string; pages: PageInfo[]; hunts: HuntInfo[]; boards: Record<Area, { cols: string[]; rows: MatrixRow[] }>; places: Record<string, PlaceToRun>; words: Record<string, { t: string; d: string }>; chart: Record<string, { o: string; t: string; u: string }> }

export const site = siteJson as unknown as SiteData;
/** The first choice: where to cut */
export const TOP: Area[] = ['cloud', 'onprem', 'other'];
/** The cloud area has a hub page and a series for every provider */
export const CLOUDS: Area[] = ['cloud', 'aws', 'gcp'];
/** Every area has its own hub page and its own series of switches. All but one have a page that pulls everything in order. */
export const AREAS: Record<Area, { t: string; page: string; group: string; all?: string; left: string }> = {
  cloud: { t: 'Cloud', page: 'cloud', group: 'Cloud kill switches', all: 'k10', left: 'Passwords and keys that they copied still work. No switch reaches those. Change them where they were made.' },
  aws: { t: 'AWS', page: 'aws', group: 'AWS kill switches', all: 'a8', left: 'Passwords and keys that they copied still work. No switch reaches those. Change them where they were made.' },
  gcp: { t: 'Google Cloud', page: 'gcp', group: 'Google Cloud kill switches', all: 'g6', left: 'Passwords and keys that they copied still work. No switch reaches those. Change them where they were made.' },
  onprem: { t: 'On-premises', page: 'onprem', group: 'On-premises kill switches', all: 'd10', left: 'Programs that already run on a machine keep running. Take those machines off the network and set them up again, one by one.' },
  other: { t: 'Other', page: 'other', group: 'Other kill switches', left: 'Accounts and copied passwords still work. The switches for the cloud and for your own network stop those.' },
};
export const pageById = Object.fromEntries(site.pages.map((p) => [p.id, p])) as Record<string, PageInfo>;
const idByPath = new Map<string, string>([
  ...site.pages.map((p) => [p.path, p.id] as const),
  ...site.hunts.map((h) => [h.path, 'hunt-' + h.id] as const),
]);
export const pathOf = (id: string, anchor?: string) => pageById[id].path + (anchor ? '#' + anchor : '');
export const allPaths = () => ['/', ...idByPath.keys()];

/** s: the name on a narrow screen. say: the name in the middle of a sentence, where it isn't t. d: what it stands for */
export const ENVS: Record<Env, { t: string; s?: string; say?: string; d: string; area: Area; scenarios: string[] }> = {
  azure: { t: 'Azure', d: 'Entra ID, Microsoft 365 and Azure subscriptions', area: 'cloud', scenarios: ['Azure attack scenarios', 'Entra ID attack scenarios', 'Web shells and footholds'] },
  aws: { t: 'AWS', d: 'AWS accounts and organizations, with IAM', area: 'aws', scenarios: ['AWS attack scenarios'] },
  gcp: { t: 'Google Cloud', s: 'Google', d: 'Google Cloud projects and organizations, with IAM', area: 'gcp', scenarios: ['Google Cloud attack scenarios'] },
  onprem: { t: 'On-premises', s: 'On-prem', say: 'your own network', d: 'Active Directory, and Windows and Linux machines in your own network', area: 'onprem', scenarios: ['On-premises attack scenarios', 'Entra ID attack scenarios', 'Web shells and footholds'] },
  other: { t: 'Other', say: 'other systems', d: 'VPN, backups, hypervisors, GitHub, Okta and Kubernetes', area: 'other', scenarios: ['Other attack scenarios'] },
};
export const ENV_IDS = Object.keys(ENVS) as Env[];
const byPath = new Map<string, { env: Env[]; slot?: string }>([...site.pages, ...site.hunts].map((p) => [p.path, p]));
export const envsOf = (path: string) => byPath.get(path)?.env ?? ENV_IDS;
const only = (e: Env, slot?: string) => slot && site.pages.find((p) => p.slot === slot && p.env.length === 1 && p.env[0] === e);
/** The attack scenarios of one environment, kind by kind */
export const scenariosOf = (e: Env) => ENVS[e].scenarios.flatMap((g) => site.pages.filter((p) => p.group === g && p.env.includes(e)));
/** The page of one environment for a given place, such as its first 15 minutes, where it has one */
export const placeOf = (e: Env, slot: string) => only(e, slot) || undefined;
/** Where to go first when an attack is going on: the first 15 minutes, or the switches where an environment has no such page */
export const urgentOf = (e: Env) => only(e, 'first15') || pageById[AREAS[ENVS[e].area].page];
/** Where the tab of an environment leads from this page: to the same place over there. A page that belongs to both stays open, and only its menu changes. Else to where that environment starts. */
export const envPath = (e: Env, from: string) => !byPath.get(from)?.slot && byPath.get(from)?.env.includes(e) ? from : (only(e, byPath.get(from)?.slot) || only(e, 'works') || pageById[AREAS[ENVS[e].area].page]).path;

const cache = new Map<string, PageData>();
export const isPage = (path: string) => idByPath.has(path);
export const getPage = (path: string) => cache.get(path);
export const setPage = (p: PageData) => void cache.set(p.path, p);
export async function loadPage(path: string) {
  const id = idByPath.get(path);
  if (id && !cache.has(path)) cache.set(path, await load(id));
}
