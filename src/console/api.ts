import { RULES } from './isolate';
import { guard, isRead } from './safety';
import type { Call, Me, Method, Mode, Row, Table, Workspace } from './types';

export class ApiError extends Error {
  override name = 'ApiError';
  /** `again` means that the request was sent more than once, because the first answer was a server error. So an earlier one may have gone through */
  constructor(public status: number, public code: string, message: string, public rid = '', public again = false) {
    super(message);
  }
}
/** The browser never got an answer. For a change, that means we don't know whether it happened. */
export class NoAnswer extends Error {
  override name = 'NoAnswer';
}
/** The session ended, or Microsoft wants one more step such as MFA. `claims` is what it asks for. */
export class SignInNeeded extends Error {
  override name = 'SignInNeeded';
  constructor(message: string, public claims?: string) {
    super(message);
  }
}
/** Reads the claims challenge out of a 401, if the browser lets us see it. */
export function challenge(header: string | null): string | undefined {
  const raw = /claims="([^"]+)"/.exec(header ?? '')?.[1];
  if (!raw) return undefined;
  try { const t = raw.trim().startsWith('{') ? raw : atob(raw.replace(/-/g, '+').replace(/_/g, '/')); JSON.parse(t); return t; } catch { return undefined; }
}
export interface Answer<T> { body: T; status: number; rid: string }
export interface Api {
  kind: 'live' | 'demo';
  me: Me;
  mode: Mode;
  send<T>(c: Call, who?: string): Promise<Answer<T>>;
  /** Azure Resource Graph, over every subscription this person can see, with roles from above included */
  rg<T extends Row>(kql: string): Promise<T[]>;
  /** `span` is needed for a query that reads further back than 30 days, which Microsoft Graph would cut short, and for one that somebody wrote here (`hunt` is 'custom'), which has no window of its own. The tested hunts have one, and some read what came before it, so the workspace doesn't get a second window for them. `via` says that Graph answered instead of the workspace itself */
  logs(ws: Workspace, kql: string, hunt: string, span?: string): Promise<Table & { via?: 'graph' }>;
  xdr(kql: string, hunt: string, span?: string): Promise<Table>;
  /** How devices can be isolated here. `fresh` asks again instead of remembering */
  door(fresh?: boolean): Promise<Door>;
}
/** api: Defender's own interface. rule: a detection rule through Microsoft Graph, because the browser doesn't get to the first one. none: neither works, and `why` says what is missing */
export interface Door { way: 'api' | 'rule' | 'none'; why?: string }

export const get = async <T>(api: Api, plane: Call['plane'], u: string) => (await api.send<T>({ plane, m: 'GET', u })).body;
/** Follows every page of a list. */
export async function list<T>(api: Api, plane: Call['plane'], u: string, max = 5000): Promise<T[]> {
  const out: T[] = [];
  for (let next: string | undefined = u; next && out.length < max; ) {
    const r: { value?: T[]; '@odata.nextLink'?: string; nextLink?: string } = await get(api, plane, next);
    out.push(...(r.value ?? []));
    next = (r['@odata.nextLink'] ?? r.nextLink)?.replace(/^https:\/\/[^/]+/, '');
  }
  return out;
}

/** Subscription IDs and what people call them */
export const subNames = new Map<string, string>();
const HOST = { graph: 'https://graph.microsoft.com', arm: 'https://management.azure.com', mde: 'https://api.security.microsoft.com' } as const;
export const SCOPE = {
  graph: 'https://graph.microsoft.com/.default',
  arm: 'https://management.azure.com/user_impersonation',
  logs: 'https://api.loganalytics.io/Data.Read',
  /** The address is the new one, and tokens still have to be made out to the old one */
  mde: 'https://api.securitycenter.microsoft.com/.default',
} as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BUSY = new Set([429, 500, 502, 503, 504]);
/** Sending this twice makes two sign-in blocks, because Microsoft gives each new policy an ID of its own. After a server error, somebody has to look first whether it is there. */
const makesPolicy = (c: Call) => c.m === 'POST' && c.u === '/v1.0/identity/conditionalAccess/policies';
const RETRY_409 = /AnotherOperationInProgress|OperationNotAllowed.*in progress|RetryableError|ConcurrentUpdate|OperationPreempted|Conflict.*try again/i;

export type Token = (scope: string) => Promise<string>;
export class LiveApi implements Api {
  kind = 'live' as const;
  private subs?: Promise<string[]>;
  private logsDown = false;
  private way?: Door;
  /** told when the person has to sign in again */
  lost?: (claims?: string) => void;
  constructor(public me: Me, public mode: Mode, private token: Token) {}
  /** Without a sign-in for Log Analytics, Microsoft Graph reads the workspace. So nobody is asked to sign in again for that. If the whole session has ended, the request to Graph notices. Signing in again doesn't help with Defender either, unless Microsoft asks for one more step: what is missing there is an approval. */
  private ended(scope: string, claims?: string) { if (scope !== SCOPE.logs && (scope !== SCOPE.mde || claims)) this.lost?.(claims); }

  private async raw(url: string, scope: string, m: Method, b: unknown, h: Record<string, string> = {}, retries = 5, twice = true): Promise<{ r: Response; text: string; again: boolean }> {
    for (let n = 0, again = false; ; n++) {
      let r: Response;
      try {
        r = await fetch(url, { method: m, headers: { Authorization: `Bearer ${await this.token(scope)}`, ...(b !== undefined ? { 'Content-Type': 'application/json' } : {}), ...h }, body: b !== undefined ? JSON.stringify(b) : undefined, cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(180_000) });
      } catch (e) {
        if (e instanceof SignInNeeded) { this.ended(scope, e.claims); throw e; }
        // a read can simply be tried again. A change can't, because it may have gone through
        if (m === 'GET' && n < 2) { await wait(800 * (n + 1)); continue; }
        throw new NoAnswer(`No answer from ${new URL(url).host}`);
      }
      const text = await r.text();
      if (r.status === 401) {
        const claims = challenge(r.headers.get('www-authenticate'));
        this.ended(scope, claims);
        throw new SignInNeeded('Microsoft wants you to sign in again. Nothing was changed.', claims);
      }
      if (((r.status === 429 || (twice && BUSY.has(r.status))) || (r.status === 409 && RETRY_409.test(text))) && n < retries) {
        again ||= m !== 'GET' && r.status >= 500;
        const after = Number(r.headers.get('retry-after'));
        await wait(after > 0 ? Math.min(after, 60) * 1000 : Math.min(30_000, 1000 * 2 ** n) + Math.random() * 400);
        continue;
      }
      return { r, text, again };
    }
  }
  private fail(r: Response, text: string, again = false): never {
    let code = String(r.status), msg = r.statusText || 'The request failed';
    try {
      const e = JSON.parse(text).error ?? JSON.parse(text);
      code = e.innererror?.code && e.code === 'BadArgumentError' ? e.innererror.code : (e.code ?? code);
      msg = e.message?.value ?? e.message ?? msg;
      // Resource Graph says “asking for support” and keeps the reason in the details
      if (Array.isArray(e.details) && e.details.length && /asking for support|multiple|details/i.test(msg)) { code = e.details[0].code ?? code; msg = e.details.map((d: { message?: string }) => d.message).filter(Boolean).join(' ').replace(/\s+/g, ' ') || msg; }
    } catch {}
    throw new ApiError(r.status, code, String(msg).split('\r\n')[0].slice(0, 600), r.headers.get('request-id') ?? r.headers.get('x-ms-request-id') ?? '', again);
  }

  async send<T>(c: Call, who?: string): Promise<Answer<T>> {
    guard(c, who);
    if (!isRead(c) && this.mode !== 'contain') throw new ApiError(403, 'HuntOnly', 'You signed in for hunting only.');
    if (c.u === '/v1.0/$batch') return this.batch(c) as Promise<Answer<T>>;
    const { r, text, again } = await this.raw(HOST[c.plane] + c.u, SCOPE[c.plane], c.m, c.b, c.h, 5, !makesPolicy(c)).catch((e) => {
      if (c.plane !== 'mde') throw e;
      // the browser let the question through and not the order, so the next plan takes the other way
      if (e instanceof NoAnswer && !isRead(c)) this.way = undefined, this.shut = true;
      if (e instanceof SignInNeeded && !e.claims) throw new ApiError(403, 'NoDefenderAccess', `This app has no approval for Defender for Endpoint. Run the setup script again. It adds what is missing and keeps the rest.${/AADSTS\d+/.exec(e.message) ? ` (${/AADSTS\d+/.exec(e.message)![0]})` : ''}`);
      throw e;
    });
    if (!r.ok) this.fail(r, text, again);
    return { body: (text ? JSON.parse(text) : {}) as T, status: r.status, rid: r.headers.get('request-id') ?? r.headers.get('x-ms-request-id') ?? '' };
  }

  private shut = false;
  /** Asks Defender's own interface for something harmless. An answer, whatever it says, means that the browser may talk to it. */
  async door(fresh = false): Promise<Door> {
    if (fresh) this.way = undefined;
    if (this.way) return this.way;
    let why = '';
    if (!this.shut || fresh) try {
      await this.send({ plane: 'mde', m: 'GET', u: '/api/machineactions?$top=1' });
      this.shut = false;
      return (this.way = { way: 'api' });
    } catch (e) {
      if (!(e instanceof NoAnswer) && !(e instanceof ApiError)) throw e;
      if (e instanceof NoAnswer) this.shut = true; else why = explain(e);
    }
    try {
      await this.send({ plane: 'graph', m: 'GET', u: `${RULES}?$top=1` });
      // an answer that says no can be put right, so it isn't remembered
      return why ? { way: 'rule', why } : (this.way = { way: 'rule' });
    } catch (e) {
      if (!(e instanceof NoAnswer) && !(e instanceof ApiError)) throw e;
      return { way: 'none', why: why || `Defender’s own interface doesn’t answer a browser here, and the way through Microsoft Graph was refused. ${explain(e)}` };
    }
  }

  /** In a batch, Microsoft slows down single requests while the batch itself succeeds. Only those are sent again. */
  private async batch(c: Call): Promise<Answer<unknown>> {
    type One = { id: string; status: number; headers?: Record<string, string> };
    let left = (c.b as { requests: { id: string }[] }).requests, rid = '';
    const done: One[] = [];
    for (let n = 0; ; n++) {
      const { r, text } = await this.raw(HOST.graph + c.u, SCOPE.graph, 'POST', { requests: left });
      if (!r.ok) this.fail(r, text);
      rid = r.headers.get('request-id') ?? rid;
      const all = (JSON.parse(text) as { responses: One[] }).responses, busy = n < 10 ? all.filter((x) => BUSY.has(x.status)) : [];
      done.push(...all.filter((x) => !busy.includes(x)));
      if (!busy.length) return { body: { responses: done }, status: 200, rid };
      const after = Math.max(...busy.map((x) => Number(Object.entries(x.headers ?? {}).find(([k]) => k.toLowerCase() === 'retry-after')?.[1] ?? 0)));
      await wait(after > 0 ? Math.min(after, 60) * 1000 : Math.min(30_000, 1000 * 2 ** n)); // the quota for changes fills up again within two and a half minutes
      left = left.filter((q) => busy.some((x) => x.id === q.id));
    }
  }

  private subscriptions() {
    return (this.subs ??= list<{ subscriptionId: string; displayName: string; state: string }>(this, 'arm', '/subscriptions?api-version=2022-12-01').then((l) => (l.forEach((s) => subNames.set(s.subscriptionId.toLowerCase(), s.displayName)), l).filter((s) => s.state !== 'Deleted').map((s) => s.subscriptionId)));
  }
  async rg<T extends Row>(kql: string): Promise<T[]> {
    // without a fixed order, a row can fall between two pages
    if (/\|\s*project\s+id\s*,[^|]*$/i.test(kql)) kql += '\n| order by id asc';
    const subscriptions = await this.subscriptions(), out: T[] = [];
    if (!subscriptions.length) return out;
    for (let skip: string | undefined, first = true; first || skip; first = false) {
      const r: { data: T[]; $skipToken?: string } = (await this.send<{ data: T[]; $skipToken?: string }>({ plane: 'arm', m: 'POST', u: '/providers/Microsoft.ResourceGraph/resources?api-version=2022-10-01', b: { subscriptions, query: kql, options: { resultFormat: 'objectArray', authorizationScopeFilter: 'AtScopeAboveAndBelow', $top: 1000, ...(skip ? { $skipToken: skip } : {}) } } })).body;
      out.push(...r.data);
      skip = r.$skipToken;
    }
    return out;
  }

  /** Sentinel has two doors. The first is the Log Analytics API. If the browser can't use it, Microsoft Graph can query the same workspace. */
  async logs(ws: Workspace, kql: string, hunt = '', span?: string): Promise<Table & { via?: 'graph' }> {
    if (!this.logsDown) {
      try {
        const { r, text } = await this.raw(`https://api.loganalytics.azure.com/v1/workspaces/${ws.guid}/query`, SCOPE.logs, 'POST', { query: kql, ...(span && hunt === 'custom' ? { timespan: span } : {}) }, { Prefer: 'wait=170' }, 3);
        if (!r.ok) this.fail(r, text);
        const j = JSON.parse(text) as { tables: { name: string; columns: { name: string }[]; rows: unknown[][] }[]; error?: { message: string } }, t = j.tables[0], cols = t.columns.map((c) => c.name);
        return { cols, rows: t.rows.map((row) => Object.fromEntries(row.map((v, i) => [cols[i], v]))), cut: !!j.error };
      } catch (e) {
        if (!(e instanceof NoAnswer) && !(e instanceof SignInNeeded)) throw e;
        this.logsDown = true;
      }
    }
    return { ...(await this.hunting(kql, ws.guid, span)), via: 'graph' };
  }
  xdr = (kql: string, _hunt = '', span?: string) => this.hunting(kql, undefined, span);
  private async hunting(kql: string, workspaceId?: string, timespan?: string): Promise<Table> {
    const { body } = await this.send<{ schema: { name: string }[]; results: Row[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/security/runHuntingQuery', b: { query: kql, ...(timespan ? { timespan } : {}), ...(workspaceId ? { workspaceId } : {}) } });
    const cols = body.schema.map((c) => c.name);
    // the rows don't always spell a column the way the schema does
    return { cols, rows: body.results.map((r) => { const by = new Map(Object.entries(r).map(([k, v]) => [k.toLowerCase(), v])); return Object.fromEntries(cols.map((c) => [c, by.get(c.toLowerCase())])); }) };
  }
}
/** What to tell a person when a call fails. Plain words first, the code after. */
const SIGN_IN: [RegExp, string][] = [
  [/AADSTS65001|consent_required/, 'Nobody has approved this app’s permissions yet. Run the setup script again, or ask an administrator to approve them.'],
  [/AADSTS9002326/, 'The sign-in address is registered as a web app. It has to be registered as a single-page application, which the setup script does.'],
  [/AADSTS53003|AADSTS53000/, 'A Conditional Access policy blocked your sign-in. Use a device or a network that your policies allow.'],
  [/AADSTS50(076|079|072)/, 'Microsoft wants multifactor authentication. Sign in again and finish that step.'],
  [/user_cancelled|access_denied/, 'The sign-in was cancelled.'],
];
export function explain(e: unknown): string {
  const known = e instanceof Error && !(e instanceof ApiError) ? SIGN_IN.find(([r]) => r.test(e.message)) : undefined;
  if (known) return `${known[1]} (${/AADSTS\d+/.exec((e as Error).message)?.[0] ?? (e as Error).name})`;
  if (e instanceof NoAnswer) return `${e.message}. Check whether the change happened before you try again.`;
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : String(e);
  const c = `${e.code}: ${e.message}`;
  if (e.status === 403 && e.code !== 'HuntOnly') return `Your account isn't allowed to do this. ${c}`;
  if (e.status === 404) return `It no longer exists. ${c}`;
  if (e.status === 429) return `Microsoft asked us to slow down, and it didn't clear. Try again in a minute. ${c}`;
  if (e.status === 409 && /lock/i.test(c)) return `A lock on the resource stops this change. ${c}`;
  return c;
}
