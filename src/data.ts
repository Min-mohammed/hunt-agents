import siteJson from './gen/site.json';
import { load } from '#pages';

export type Risk = 'readonly' | 'reversible' | 'disruptive' | 'irreversible' | '';
export type Tokens = (string | number)[][];
export interface CodeData { k: 'code'; l: string; t: string; r: Risk; c: Tokens }
export interface HuntSide { plat?: string; src?: string; c?: Tokens; none?: string }
export interface Hunt { id: string; t: string; cat: string; m: string; s: HuntSide; x: HuntSide; lib: { id: string; u: string; t: string }[]; look: string; noise: string; next: string; pages: { u: string; t: string }[] }
export interface SceneNode { x: number; y: number; icon: string; t: string; s?: string }
export interface SceneStep { path: string[]; t: string; d: string; log?: { s: string; v: string }; gain?: string[]; lose?: string[] }
export interface SceneCut { at: string | [string, string]; pos?: number; t: string; d: string; time: string; kill?: string[]; step?: string }
export interface SceneData { id?: string; labels?: { attack?: string; contain?: string }; nodes: Record<string, SceneNode>; steps: SceneStep[]; loot?: Record<string, { t: string }>; cuts?: SceneCut[]; start?: string[] }
export interface RunEvent { id: string; t: string; plane: string; h: string; d: string; needs?: string[]; gives?: string[]; link?: string; note?: string; goal?: boolean }
export interface RunData { planes: Record<string, string>; events: RunEvent[]; cuts: { id: string; t: string; kind: 'Before' | 'During'; blocks: string[]; d: string }[] }
export interface TargetData { groups: { name: string; items: { t: string; icon: string; take: string; who: string; life: string; s: { u: string; t: string }[] }[] }[] }
export interface ServiceData { n: string; icon: string; cat: string; page?: { u: string; t: string }; left: string; code: { k: string; t: string; c: Tokens }[] }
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
  | { k: 'comp'; n: string };
export interface Ref { k: string; g: string; o: string; t: string; u: string }
export interface PageData {
  id: string; path: string; title: string; desc: string; descText: string; tab: string; group: string;
  toc: { title: string; url: string; depth: number; _step?: number }[];
  blocks: Block[]; refs: Ref[]; hunts: Record<string, Hunt>;
  meta: Partial<Record<'stolen' | 'cut' | 'seen' | 'mitre' | 'blast' | 'time' | 'undo' | 'who' | 'survives', string>>;
}
export interface PageInfo { id: string; path: string; title: string; nav: string; desc: string; tab: string; group: string; short?: string; stolen?: string; cut?: string; seen?: string; mitre?: string; blast?: string; time?: string; undo?: string; who?: string; survives?: string; steps: number; hunts: number }
export interface HuntInfo { id: string; path: string; t: string; cat: string; m: string; s: boolean; x: boolean; look: string; tables: string; pages: string[] }
export type Effect = 'stop' | 'part' | 'new' | 'no';
export interface MatrixRow { id: string; t: string; s: string; icon: string; v: Record<string, [Effect, string]> }
export interface SiteData { name: string; url: string; tagline: string; description: string; library: string; repo: string; built: string; pages: PageInfo[]; hunts: HuntInfo[]; matrix: { cols: string[]; rows: MatrixRow[] }; chart: Record<string, { o: string; t: string; u: string }> }

export const site = siteJson as unknown as SiteData;
export const pageById = Object.fromEntries(site.pages.map((p) => [p.id, p])) as Record<string, PageInfo>;
const idByPath = new Map<string, string>([
  ...site.pages.map((p) => [p.path, p.id] as const),
  ...site.hunts.map((h) => [h.path, 'hunt-' + h.id] as const),
]);
export const pathOf = (id: string, anchor?: string) => pageById[id].path + (anchor ? '#' + anchor : '');
export const allPaths = () => ['/', ...idByPath.keys()];

const cache = new Map<string, PageData>();
export const isPage = (path: string) => idByPath.has(path);
export const getPage = (path: string) => cache.get(path);
export const setPage = (p: PageData) => void cache.set(p.path, p);
export async function loadPage(path: string) {
  const id = idByPath.get(path);
  if (id && !cache.has(path)) cache.set(path, await load(id));
}
