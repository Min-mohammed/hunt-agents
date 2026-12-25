import type { Clue } from '../console/clues';
import type { Finding, Kind, Table } from '../console/types';

/** What a second look, by the same AI with fresh eyes, said about a suggestion */
export interface Second { holds: 'yes' | 'partly' | 'no'; why: string }
/** `flaw` is what the console's own check found wrong. It doesn't depend on any AI. */
interface Backed { why: string; refs: string[]; flaw?: string; second?: Second }
export interface Area extends Backed { t: string; sure: 'high' | 'medium' | 'low'; wrong: string; hunts: string[]; ran?: boolean }
export interface Judge extends Backed { id: string; v: NonNullable<Finding['verdict']>; names: string[]; done?: NonNullable<Finding['verdict']> }
export interface Step extends Backed { entity?: string; name: string; notice?: string }
export interface Found { kind: Kind; ref: string; name: string; appId?: string; facts?: [string, string][] }
/** `here`: it is in this tenant. `script`: only a value for scripts and queries. `away`: not in this tenant */
export interface Ioc { v: string; what: string; why: string; on: boolean; place: 'here' | 'script' | 'away'; e?: Found; param?: string }
export type Card = { id: string } & (
  | { k: 'focus'; areas: Area[] }
  | { k: 'hunts'; ids: string[]; why: string; state: 'open' | 'running' | 'done' }
  | { k: 'query'; t: string; why: string; src: Finding['src']; kql: string; stop?: string; notes: string[]; state: 'open' | 'running' | 'done' | 'failed'; ref?: string; error?: string }
  | { k: 'iocs'; items: Ioc[]; notes: string[]; from?: string; to?: string; state: 'open' | 'done' }
  | { k: 'judge'; items: Judge[] }
  | { k: 'cuts'; steps: Step[]; switches: { id: string; why: string }[]; wait: string[]; first: string[] }
);
export type CardOf<K extends Card['k']> = Extract<Card, { k: K }>;
/** What the console found when it compared an answer with the case */
export interface Review { refs: number; badRefs: string[]; strange: string[]; numbers: string[]; /** it says that it changed something, which it can't */ claims?: string }
export interface Msg { id: string; who: 'you' | 'ai'; at: string; text: string; /** what the AI was told, when that is more than what is shown */ tell?: string; pasted?: string; task?: TaskId; steps: string[]; cards: Card[]; busy?: boolean; again?: boolean; /** Claude's safeguards stopped it */ safeguard?: boolean; error?: string; review?: Review }
export type TaskId = 'first' | 'focus' | 'identities' | 'judge' | 'one' | 'iocs' | 'cuts' | 'missed' | 'after' | 'free';
export type { Clue, Table };
