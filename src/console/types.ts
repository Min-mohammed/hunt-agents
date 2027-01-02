/** Everything the console keeps about one incident. It is plain data, so a case can be saved, shared and merged. */
export type Kind = 'user' | 'app' | 'mi' | 'ip' | 'device' | 'vm' | 'vault' | 'storage' | 'webapp' | 'resource';
export type Verdict = 'confirmed' | 'suspected' | 'cleared';
export interface Entity {
  /** kind plus reference, so the same thing found twice is one entry */
  id: string;
  kind: Kind;
  name: string;
  /** object ID for identities, resource ID for Azure resources, the address for an IP, the ID in Defender for Endpoint for a device */
  ref: string;
  /** application (client) ID, for apps and managed identities */
  appId?: string;
  verdict: Verdict;
  why: string[];
  facts: [string, string][];
  added: string;
  checked?: string;
  /** picked to be cut to be safe, without proof that the attacker has it */
  caution?: boolean;
}

export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
/** graph is Microsoft Graph, arm is Azure, mde is Microsoft Defender for Endpoint */
export interface Call { plane: 'graph' | 'arm' | 'mde'; m: Method; u: string; b?: unknown; h?: Record<string, string> }
/** One thing that will change. `was` and `now` are what the reader sees, `call` is what is sent. */
export interface Change {
  id: string;
  t: string;
  was?: string;
  now?: string;
  call: Call;
  /** the identity that loses something, so protected accounts can be refused */
  who?: string;
  /** calls that put it back. Missing means it can't be undone, and an empty list that there is nothing to put back. {id} stands for the ID that Microsoft gave the new object */
  undo?: Call[];
  /** shown but not sent, until the reader switches it on */
  off?: boolean;
  /** planned every time, whatever the state is, such as signing somebody out. Sent again only when something came back */
  always?: boolean;
}
export type ChangeState = 'waiting' | 'running' | 'done' | 'gone' | 'failed' | 'unknown';
export interface Check { t: string; ok: boolean | null; d?: string; /** the order is on its way, so it is worth looking again in a moment */ soon?: boolean }
export interface Cut {
  id: string;
  action: string;
  target: string;
  t: string;
  /** who will notice */
  feels: string;
  /** how long until it works */
  lands: string;
  /** what this doesn't stop */
  leaves?: string;
  warn?: string[];
  changes: Change[];
  on: boolean;
  state: 'ready' | 'nothing' | 'running' | 'done' | 'partly' | 'failed' | 'undone';
  results: Record<string, { s: ChangeState; e?: string; at?: string; rid?: string; made?: string; /** an earlier try got no answer, so it may have gone through */ lost?: boolean }>;
  checks: Check[];
  planned: string;
  ran?: string;
  owner?: string;
  /** the page closed while this was going out. Which changes were sent stands in `results` */
  stopped?: boolean;
  /** came in with a case file, so its requests were not made here */
  file?: boolean;
}
export interface Row { [col: string]: unknown }
export interface Table { cols: string[]; rows: Row[]; cut?: boolean }
export interface Finding {
  hunt: string;
  src: 'sentinel' | 'defender';
  state: 'hit' | 'none' | 'blind' | 'error';
  n: number;
  table?: Table;
  note?: string;
  at: string;
  verdict?: 'real' | 'harmless' | 'unsure';
  names: { kind: Kind; ref: string; name: string }[];
}
export type Mark = 'mal' | 'sus';
/** One thing the attacker did, on the timeline. It stands for one or more rows of the logs, which are known by a hash */
export interface Step { id: string; from: string; to: string; /** rows behind it, and how many of them were refused or failed */ n: number; bad: number; /** nothing in it worked */ no?: boolean; stage: string; text: string; who: string; ip: string; mark?: Mark; hunt?: string; src?: Finding['src']; rows: string[]; by: string }
export type EventKind = 'case' | 'hunt' | 'finding' | 'board' | 'cut' | 'change' | 'check' | 'undo' | 'watch' | 'note';
export interface LogEvent { id: string; at: string; k: EventKind; t: string; d?: string; who: string; bad?: boolean; call?: string; rid?: string }
export interface Task { id: string; t: string; who: string; done: boolean }
/** One line of the containment check. shut: read, and closed. open: a way in that is still there. look: a person has to read the rows. blind: couldn't be read. ask: only a person can know. wait: only time settles it */
export type ProofState = 'shut' | 'open' | 'look' | 'blind' | 'ask' | 'wait';
export interface ProofLine { id: string; at: 'names' | 'logs' | 'time' | 'people'; s: ProofState; t: string; d?: string; /** the name on the board it is about */ target?: string; /** when a wait is over */ until?: string }
/** What a person said about a line. It holds only for the line as it stood then, so something new asks again */
export interface ProofAnswer { sig: string; why: string; who: string; at: string }
export interface Proof { at: string; who: string; since: string; /** the names that were checked, and everything else that would make this check out of date */ of: string; subs: string[]; logs: string[]; lines: ProofLine[] }
export interface Workspace { id: string; guid: string; name: string }
export interface Case {
  v: 1;
  id: string;
  name: string;
  opened: string;
  demo: boolean;
  tenant: string;
  tenantName: string;
  emergency: { id: string; name: string }[];
  entities: Entity[];
  findings: Finding[];
  cuts: Cut[];
  log: LogEvent[];
  tasks: Task[];
  cutAt?: string;
  /** the last containment check, and what people answered to it */
  proof?: Proof;
  answers?: Record<string, ProofAnswer>;
  lastUpdate?: string;
  /** rows that a person marked, by their hash */
  marks?: Record<string, Mark>;
  /** the attacker's timeline */
  steps?: Step[];
  /** IOCs of the attacker that aren't a name on the board */
  iocs?: string[];
  from: string;
  to: string;
  /** the hunt window follows the clock and covers this many days. Missing means from and to were typed in */
  days?: number;
}
export interface Me { id: string; upn: string; name: string; tenant: string; tenantName: string; domain: string; appId: string }
export type Mode = 'hunt' | 'contain';
