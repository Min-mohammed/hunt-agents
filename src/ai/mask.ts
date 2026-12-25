/**
 * Hides who and what this is about before anything leaves the page, and puts the real names back into the answer.
 * Secrets go in any case, also when names stay.
 */
const SECRET: [RegExp, string][] = [
  [/eyJ[\w-]{8,}\.[\w-]{8,}\.?[\w-]*/g, '[token removed]'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[private key removed]'],
  [/(AccountKey|SharedAccessKey|SharedAccessSignature|Password|Pwd)=[^;"'\s&]+/gi, '$1=[removed]'],
  [/([?&;"'\s{,\\](?:sig|access_token|refresh_token|id_token|client_secret|client_assertion|password|passwd|pwd|secret|api[_-]?key|x-api-key|x-functions-key)\\?["']?\s*[=:]\s*\\?["']?)[^&\s;"',}\\]{6,}/gi, '$1[removed]'],
  [/([?&]code=)[^&\s"']{16,}/gi, '$1[removed]'],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{16,}/gi, '$1 [removed]'],
  [/[\w~.-]{3}\dQ~[\w~.-]{31,34}/g, '[app secret removed]'],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|xox[abprs]-[\w-]{10,}|sk-[\w-]{20,}|AKIA[0-9A-Z]{16})\b/g, '[key removed]'],
];
export const scrub = (s: string) => SECRET.reduce((t, [r, w]) => t.replace(r, w), s);

/** The same in every tenant, so they say nothing about this one and mean a lot to whoever reads the logs. */
export const WELL = new Set(['127.0.0.1', '0.0.0.0', '169.254.169.254', '168.63.129.16', '::1', '00000000-0000-0000-0000-000000000000', '00000003-0000-0000-c000-000000000000', '00000002-0000-0000-c000-000000000000', '00000002-0000-0ff1-ce00-000000000000', '00000003-0000-0ff1-ce00-000000000000',
  '04b07795-8ddb-461a-bbee-02f9e1bf7b46', '1950a258-227b-4e31-a9cf-717495945fc2', '1b730954-1685-4b74-9bfd-dac224a7b894', '14d82eec-204b-4c2f-b7e8-296a70dab67e', '797f4846-ba00-4fd7-ba43-dac1f8f63013', 'c44b4083-3bb0-49c1-b47d-974e53cbdf3c', '1fec8e78-bce4-4aaf-ab1b-5451cc387264', 'd3590ed6-52b3-4102-aeff-aad2292ab01c', '29d9ed98-a469-4536-ade2-f981bc1d605e', 'cfa8b339-82a2-471a-a3c9-0fc0be7a4093', 'e406a681-f3d4-42a8-90b6-c2b029497af1',
  '62e90394-69f5-4237-9190-012177145e10', '9b895d92-2cd3-44c7-9d02-a6ac2d5ea5c3', '158c047a-c907-4556-b7ef-446551a6b5f7', 'e8611ab8-c189-46e8-94e1-60213ab1f814', '8e3af657-a8ff-443c-a75c-2fe8c4bcb635', 'b24988ac-6180-42a0-ab88-20f7382dd24c', 'acdd72a7-3385-48ef-bd42-f606fba81ae7', '18d7d88d-d35e-4fb5-a5c3-7773c20a72d9', '4633458b-17de-408a-b874-0445c86b69e6']);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|169\.254\.|::1|f[cd][0-9a-f]{2}:|fe80:)/i;
export const GUID = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, V4 = /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.]*\d)/g, UPN = /[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g;
const V6 = /(?<![\w:.])(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){7}|(?:[0-9a-f]{1,4}:){1,6}(?::[0-9a-f]{1,4}){1,6})(?![\w:])/gi;
export const addressesIn = (t: string) => [...t.matchAll(V4), ...t.matchAll(V6)].map((m) => m[0]);
/** Words that sit in a name's place in a log and name nobody */
const PLAIN = /^(true|false|null|none|n\/a|success|succeeded|failure|failed|started|accepted|denied|allowed|enabled|disabled|system|root|iis|iusr|www-data|local ?service|network ?service|administrator|admin|guest|unknown|users?|apps?|application|serviceprincipal|managedidentity|default|global|public|localhost|azure.*|microsoft.*|windows.*|office.*|nt authority.*|curl.*|python.*|go-http.*|mozilla.*|powershell.*|cmd(\.exe)?|bash|sh|read|write|delete|action|get|list|set|post|put|patch|insert|update|sentinel|defender.*)$/i;
const TYPE: [RegExp, string][] = [[/virtualmachine|hybridcompute|\/machines$/i, 'machine'], [/keyvault|managedhsm/i, 'vault'], [/storage/i, 'storage'], [/\/sites$/i, 'webapp'], [/userassignedidentities/i, 'identity'], [/workspaces/i, 'workspace']];
const COLS: [RegExp, string][] = [[/^(host|hostname|computer|device|devicename|machine|machines|machinelist|hosts|vm|server|clienthost|logondevice)$/i, 'machine'], [/^(vaults?|vaultlist|vaultname)$/i, 'vault'], [/^(storageaccounts?|saname)$/i, 'storage'], [/^(account|accountname|username|user|accountupn|targetuser|accountdisplayname|userdisplayname)$/i, 'person'], [/^(identity|initiatedby|actor|actorname|caller|target|targets|targetname|subject)$/i, 'name'], [/^(serviceprincipalname|appdisplayname|application|apps?|appnames?|identityname|managedidentity|oauthappname)$/i, 'app']];
const KIND: Record<string, string> = { user: 'person', app: 'app', mi: 'identity', vm: 'machine', vault: 'vault', storage: 'storage', webapp: 'webapp', ip: 'address', resource: 'resource' };
export const kindWord = (k: string) => KIND[k] ?? 'name';
const HANDLE = /\b(?:private-)?[a-z]+-\d+(?:-(?:id|appid))?\b/g;

/** 198[.]51[.]100[.]24 and hxxps://, the way reports write what nobody should click */
export const refang = (s: string) => s.replace(/\[\.\]|\(\.\)|\{\.\}|\[dot\]/gi, '.').replace(/\[@\]|\(at\)|\[at\]/gi, '@').replace(/\[:\]/g, ':').replace(/hxxp/gi, 'http');
/** Puts a name between two marks, so that it is replaced even if it is an ordinary word, such as an app called Portal */
export const named = (s: string) => `\u0001${s}\u0002`;
const PARTS = /(\u0001[^\u0002]*\u0002|<data-(\w+)>[\s\S]*?<\/data-\2>)/;

export class Mask {
  private to = new Map<string, string>();
  private back = new Map<string, string>();
  private count: Record<string, number> = {};
  /** names that are also ordinary words. They are replaced in log rows and where a name stands, and left alone in a sentence */
  private soft = new Set<string>();
  private re: { all: RegExp; sure: RegExp | null } | null = null;
  constructor(public on: boolean, private common: (w: string) => boolean = () => false) {}
  private put(real: string, h: string) {
    const k = real.toLowerCase();
    if (!this.back.has(h)) this.back.set(h, real);
    if (this.to.has(k)) return;
    this.to.set(k, h); this.re = null;
    if (/^\p{L}+$/u.test(real) && this.common(k)) this.soft.add(k);
  }
  private build() {
    const of = (l: string[]) => (l.length ? new RegExp(`(?<![\\w-]|microsoft\\.)(?:${l.sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\w-])`, 'gi') : null), keys = [...this.to.keys()];
    return { all: of(keys)!, sure: of(keys.filter((k) => !this.soft.has(k))) };
  }
  /** Remembers a name. Its IDs get the same stand-in with an ending, so the AI knows they belong together and a query still gets the ID and not the name. */
  learn(kind: string, name?: string, id?: string, appId?: string) {
    const ok = (x?: string): x is string => !!x && x.trim().length > 2 && !PLAIN.test(x.trim()) && !WELL.has(x.toLowerCase());
    if (!ok(name) && !ok(id)) return;
    let h = [name, id].map((x) => this.to.get((x ?? '').toLowerCase())).find(Boolean)?.replace(/-(?:id|appid)$/, '');
    const taken = (end: string, real?: string) => { const b = this.back.get(`${h}-${end}`); return ok(real) && !!b && b.toLowerCase() !== real.toLowerCase(); };
    // two apps can share a name. The second one gets a stand-in of its own, so that no query ever goes after the wrong one
    if (!h || (h.startsWith('id-') && ok(name) && name !== id) || taken('id', id) || taken('appid', appId)) h = `${kind}-${(this.count[kind] = (this.count[kind] ?? 0) + 1)}`;
    if (ok(name)) this.put(name, h);
    if (ok(id) && id !== name) this.put(id, `${h}-id`);
    if (ok(appId)) this.put(appId, `${h}-appid`);
  }
  /** Learns from a table: some columns hold names. */
  table(rows: Record<string, unknown>[]) {
    if (!this.on) return;
    const seen = (kind: string, v: unknown): void => {
      if (Array.isArray(v)) return v.slice(0, 60).forEach((x) => seen(kind, x));
      if (typeof v !== 'string') return;
      if (/^\s*\[/.test(v)) try { return seen(kind, JSON.parse(v)); } catch {}
      for (const x of v.split(/\\/).filter(Boolean)) if (x.length < 90 && !/[{}[\]<>|/:]/.test(x) && !/^[\d.\s-]+$/.test(x)) this.learn(kind, x);
    };
    for (const r of rows) for (const [col, v] of Object.entries(r)) { const kind = COLS.find(([c]) => c.test(col))?.[1]; if (kind) seen(kind, v); }
  }
  /** A pasted text names things that the case doesn't know yet. Words like srv-fin-03 or web_frontend are taken for names, ordinary ones like sign-in aren't. */
  words(text: string) {
    if (this.on) for (const m of text.matchAll(/(?<![\w./\\@:-])[a-z][a-z0-9]*(?:[-_][a-z0-9]+)+(?![\w@/\\:-])|(?<![\w./\\@:-])[a-z]{2,}\d+[a-z0-9]*(?![\w@/\\:.-])/gi)) if (!m[0].split(/[-_]/).every((p) => /^\d+$/.test(p) || this.common(p.toLowerCase()))) this.learn('name', m[0]);
  }
  hide(text: string): string {
    const t = scrub(text);
    if (!this.on) return t.replace(/[\u0001\u0002]/g, '');
    // things that are names by their shape
    for (const m of t.matchAll(/\/subscriptions\/([0-9a-f-]{36})(?:\/resourcegroups\/([^/\s"',\]\\]+))?/gi)) { this.learn('subscription', m[1]); this.learn('group', m[2]); }
    for (const m of t.matchAll(/\/providers\/(microsoft\.[\w.]+(?:\/[\w]+)?)\/([^/\s"',\]\\)]+)/gi)) if (!/^[0-9a-f-]{36}$/i.test(m[2])) this.learn(TYPE.find(([r]) => r.test(m[1]))?.[1] ?? 'resource', m[2]);
    for (const m of t.matchAll(/\b([a-z0-9-]{3,63})\.(?:privatelink\.)?(vault\.azure\.net|(?:blob|file|queue|table|dfs)\.core\.windows\.net|(?:scm\.)?azurewebsites\.net|database\.windows\.net|openai\.azure\.com|azurecr\.io)\b/gi)) this.learn(/vault/.test(m[2]) ? 'vault' : /windows\.net$/.test(m[2]) && /core/.test(m[2]) ? 'storage' : /websites/.test(m[2]) ? 'webapp' : 'resource', m[1]);
    for (const m of t.matchAll(/(?:\\Users\\|\/home\/)([^\\/\s"',]+)/gi)) this.learn('person', m[1]);
    for (const m of t.matchAll(UPN)) this.learn('person', m[0]);
    for (const m of t.matchAll(GUID)) this.learn('id', m[0]);
    for (const a of addressesIn(t)) this.learn(PRIVATE.test(a) ? 'private-address' : 'address', a);
    if (!this.to.size) return t.replace(/[\u0001\u0002]/g, '');
    const { all, sure } = (this.re ??= this.build()), swap = (s: string, r: RegExp | null) => (r ? s.replace(r, (x) => this.to.get(x.toLowerCase()) ?? x) : s);
    // split hands back the text around, each part, and the mark inside it
    return t.split(PARTS).map((s, i) => (i % 3 === 0 ? swap(s ?? '', sure) : i % 3 === 1 ? swap(s ?? '', all) : '')).join('').replace(/[\u0001\u0002]/g, '');
  }
  show(text: string): string { return this.on ? text.replace(HANDLE, (h) => this.back.get(h) ?? h) : text; }
  /** Stand-ins the AI made up. They belong to nobody. */
  strays(text: string): string[] { return this.on ? [...new Set([...text.matchAll(HANDLE)].map((m) => m[0]).filter((h) => !this.back.has(h) && /^(private-address|address|person|app|identity|machine|vault|storage|webapp|subscription|group|workspace|resource|name|tenant|domain|id)-\d+/.test(h)))] : []; }
  /** Real names for what the AI put into a tool call */
  deep<T>(v: T): T {
    if (typeof v === 'string') return this.show(v) as T;
    if (Array.isArray(v)) return v.map((x) => this.deep(x)) as T;
    return v && typeof v === 'object' ? (Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.deep(x)])) as T) : v;
  }
  get size() { return this.back.size; }
}
