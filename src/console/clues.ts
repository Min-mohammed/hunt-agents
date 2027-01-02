import { ApiError, explain, get, list, type Api } from './api';
import { findDevices, type Device } from './devices';
import type { Entity, Kind, Row } from './types';

/** What a pasted value turned out to be. Secrets are recognized, explained and dropped. They are never stored. */
export type Clue =
  | { k: 'token'; claims: Record<string, unknown> }
  | { k: 'sas'; account: string; perms: string; until?: string; signer: 'user' | 'key' | 'policy' }
  | { k: 'secret'; what: string; account?: string }
  | { k: 'ip'; v: string }
  | { k: 'guid'; v: string }
  | { k: 'upn'; v: string }
  | { k: 'resource'; v: string }
  | { k: 'named'; kind: Kind; v: string }
  /** something that looks like the name of a person, an app or a resource */
  | { k: 'word'; v: string }
  /** an ordinary word between other things. A resource can still be called that */
  | { k: 'maybe'; v: string }
  | { k: 'text'; v: string };

const GUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isGuid = (s: string) => GUID.test(s);
const V4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.|$)){4}$/;
const isV6 = (s: string) => { const g = s.split(':'); return /^[0-9a-f:]+$/i.test(s) && !s.includes(':::') && s.split('::').length <= 2 && (s.includes('::') ? g.length <= 9 : g.length === 8) && g.every((x) => x.length <= 4); };
export const isIp = (s: string) => V4.test(s) || isV6(s);
const refang = (s: string) => s.replace(/\[\.\]|\(\.\)|\{\.\}/g, '.').replace(/\[@\]|\(at\)/gi, '@').replace(/^hxxp/i, 'http');

export function readToken(t: string): Record<string, unknown> | null {
  try {
    const p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p.padEnd(Math.ceil(p.length / 4) * 4, '=')), (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}
/** Splits whatever was pasted into things we can look up. */
export function readClues(input: string): Clue[] {
  const out: Clue[] = [], seen = new Set<string>();
  const add = (c: Clue) => {
    const key = JSON.stringify(c).toLowerCase();
    if (!seen.has(key)) seen.add(key), out.push(c);
  };
  let text = input;
  text = text.replace(/eyJ[\w-]+\.eyJ[\w-]+\.?[\w-]*/g, (t) => { const claims = readToken(t); if (claims) add({ k: 'token', claims }); return ' '; });
  text = text.replace(/AccountName=([a-z0-9]+)[^\s"']*AccountKey=[^\s;"']+[^\s"']*/gi, (_, a: string) => (add({ k: 'secret', what: 'A storage account key', account: a.toLowerCase() }), ' '));
  text = text.replace(/https?:\/\/([a-z0-9-]+)\.(blob|file|queue|table|dfs)\.core\.windows\.net\S*/gi, (u, a: string) => {
    const q = new URLSearchParams(u.split('?')[1]?.replace(/["'>)\]]+$/, '') ?? '');
    if (q.has('sig')) add({ k: 'sas', account: a.toLowerCase(), perms: q.get('sp') ?? '', until: q.get('se') ?? undefined, signer: q.has('skoid') ? 'user' : q.has('si') ? 'policy' : 'key' });
    else add({ k: 'named', kind: 'storage', v: a.toLowerCase() });
    return ' ';
  });
  text = text.replace(/https?:\/\/([a-z0-9-]+)\.vault\.azure\.net\S*/gi, (_, v: string) => (add({ k: 'named', kind: 'vault', v }), ' '));
  text = text.replace(/(?:https?:\/\/)?([a-z0-9-]+)(?:\.scm)?(?:\.[a-z0-9-]+-\d\d)?\.azurewebsites\.net\S*/gi, (_, v: string) => (add({ k: 'named', kind: 'webapp', v }), ' '));
  text = text.replace(/\/subscriptions\/[0-9a-f-]{36}(?:\/[^\s"',;]+)?/gi, (r) => (add({ k: 'resource', v: r.replace(/[.)\]]+$/, '') }), ' '));
  text = text.replace(/[\w.~-]{3}\dQ~[\w.~-]{31,34}/g, () => (add({ k: 'secret', what: 'An app’s client secret' }), ' '));
  const rest: string[] = [];
  for (const part of text.split(/[\s,;|"'<>()]+/)) {
    const w = refang(part).replace(/^[[{]+|[\]}.:]+$/g, '');
    if (!w) continue;
    const ip = w.match(/^(\d+\.\d+\.\d+\.\d+)(?::\d+|\/32)?$/)?.[1] ?? w;
    if (isIp(ip)) add({ k: 'ip', v: ip });
    else if (isGuid(w)) add({ k: 'guid', v: w.toLowerCase() });
    else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(w)) add({ k: 'upn', v: w });
    else rest.push(w);
  }
  // what is left may be names, such as vm-web01 or contoso-deploy. In a long text only words with a digit, a dash or a dot count, and those that stand alone between commas or on a line
  const word = (w: string) => /[\p{L}\p{N}]{3}/u.test(w) && w.length < 80 && !/^[\d.:/-]+$/.test(w) && !/^(and|the|from|with|also|user|app|host|address|this|that|was|are|has|for)$/i.test(w);
  const alone = new Set(text.split(/[\n,;|]+/).map((x) => x.trim()).filter((x) => !/\s/.test(x)).map((x) => refang(x).replace(/^["'<([{]+|["'>)\]}.:]+$/g, '')));
  const names = rest.filter((w) => word(w) && /^\w[\w.-]{2,79}$/.test(w)), marked = names.filter((w) => /[\d_-]|\w\.\w/.test(w)), list = alone.size > 1 && names.every((w) => alone.has(w));
  if (!out.length && input.trim() && input.trim().length <= 120 && rest.length <= 5 && !list && (!marked.length || rest.length === 1)) add({ k: 'text', v: input.trim() });
  else if (out.length || marked.length || list) {
    const sure = (rest.length <= 4 ? names : names.filter((w) => marked.includes(w) || alone.has(w))).slice(0, 150);
    sure.forEach((v) => add({ k: 'word', v }));
    rest.filter((w) => word(w) && !sure.includes(w)).forEach((v) => add({ k: 'maybe', v }));
  }
  return out;
}

type Found = Omit<Entity, 'id' | 'added' | 'why' | 'verdict' | 'facts'> & { facts?: [string, string][] };
interface DirObj { '@odata.type': string; id: string; displayName: string; userPrincipalName?: string; appId?: string; servicePrincipalType?: string; alternativeNames?: string[]; accountEnabled?: boolean; appOwnerOrganizationId?: string }
/** Looked up by ID, a person comes back without this. Then it is left out, because nobody knows it */
const state = (t: string, on?: boolean): [string, string][] => (typeof on === 'boolean' ? [[t, on ? 'Enabled' : 'Disabled']] : []);
export function fromDirectory(o: DirObj, home?: string): Found | null {
  if (o['@odata.type'] === '#microsoft.graph.user' || o.userPrincipalName) return { kind: 'user', ref: o.id, name: o.userPrincipalName ?? o.displayName, facts: [['Name', o.displayName], ...state('Account', o.accountEnabled)] };
  if (o['@odata.type'] === '#microsoft.graph.servicePrincipal' || o.servicePrincipalType) {
    const mi = o.servicePrincipalType === 'ManagedIdentity', rid = o.alternativeNames?.find((x) => x.startsWith('/subscriptions/'));
    return { kind: mi ? 'mi' : 'app', ref: o.id, name: o.displayName, appId: o.appId, facts: [['Kind', mi ? (rid && /userAssignedIdentities/i.test(rid) ? 'Managed identity, shared' : 'Managed identity of one resource') : o.appOwnerOrganizationId && home && o.appOwnerOrganizationId !== home ? 'App from another tenant' : 'App'], ...(rid ? [['Resource', rid] as [string, string]] : []), ...state('Sign-in', o.accountEnabled)] };
  }
  return null;
}
const KIND: Record<string, Kind> = { 'microsoft.compute/virtualmachines': 'vm', 'microsoft.keyvault/vaults': 'vault', 'microsoft.storage/storageaccounts': 'storage', 'microsoft.web/sites': 'webapp' };
export const kindOf = (type: string): Kind => KIND[type.toLowerCase()] ?? 'resource';
interface Res extends Row { id: string; name: string; type: string; location: string; pid?: string }
const COLS = 'id, name, type, location, pid = tostring(properties.principalId)', isMi = (r: Res) => /userAssignedIdentities$/i.test(r.type) && isGuid(r.pid ?? '');
export const fromResource = (r: Res): Found => ({ kind: kindOf(r.type), ref: r.id, name: r.name, facts: [['Type', r.type.split('/').pop()!], ['Resource group', r.id.split('/')[4] ?? ''], ['Region', r.location]] });
export const fromDevice = (d: Device): Found => ({ kind: 'device', ref: d.id, name: d.name, facts: [['Type', d.type || 'Device'], ['System', d.os || 'Not known'], ['Defender for Endpoint', d.on ? (d.awake ? 'Runs on it' : 'Runs on it, but is silent') : 'Doesn’t run on it']] });
/** Devices that Defender for Endpoint knows by these names or IDs. A tenant without Defender simply has none. */
const devices = (api: Api, names: string[]) => (names.length ? findDevices(api, names.slice(0, 300)).catch((e) => { if (e instanceof ApiError) return []; throw e; }) : Promise.resolve([]));
const safe = (s: string) => s.replace(/['"\\\n]/g, '');
const SP = '$select=id,appId,displayName,servicePrincipalType,alternativeNames,accountEnabled,appOwnerOrganizationId';

/** Turns clues into things on the board. Anything it can't place is returned as a sentence. */
export async function resolveClues(api: Api, clues: Clue[]): Promise<{ found: { e: Found; why: string }[]; notes: string[] }> {
  const found: { e: Found; why: string }[] = [], notes: string[] = [], home = api.me.tenant;
  const guids = clues.flatMap((c) => (c.k === 'guid' ? [c.v] : c.k === 'token' ? [String(c.claims.oid ?? '')].filter(isGuid) : []));
  const byApp = async (id: string) => (await list<DirObj>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`appId eq '${id}'`)}&${SP}`))[0];
  const named = (kind: Kind, name: string) => api.rg<Res>(`resources | where name =~ '${safe(name)}' and type =~ '${Object.entries(KIND).find(([, v]) => v === kind)?.[0]}' | project ${COLS}`);
  const byId = async (ids: string[]) => (ids.length ? (await api.send<{ value: DirObj[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: [...new Set(ids)].slice(0, 1000), types: ['user', 'servicePrincipal'] } })).body.value : []);
  // the resource of a shared identity is only its label. What gets cut is the identity behind it
  const place = async (r: Res): Promise<Found> => { const o = isMi(r) ? (await byId([r.pid!]))[0] : undefined; return (o && fromDirectory(o, home)) ?? fromResource(r); };
  const ids = clues.flatMap((c) => (c.k === 'resource' ? [`'${safe(c.v)}'`] : []));
  const [objs, res] = await Promise.all([byId(guids), ids.length ? api.rg<Res>(`resources | where id in~ (${ids.join(', ')}) | project ${COLS}`) : []]), lost: string[] = [];
  for (const c of clues) {
    if (c.k === 'ip') found.push({ e: { kind: 'ip', ref: c.v, name: c.v }, why: 'You pasted it' });
    else if (c.k === 'guid') {
      const o = objs.find((x) => x.id === c.v) ?? (await byApp(c.v)), e = o && fromDirectory(o, home);
      if (e) found.push({ e, why: 'You pasted its ID' });
      else notes.push(`${c.v} isn’t a user, app or managed identity in this tenant.`);
    } else if (c.k === 'token') {
      const { oid, tid, exp, aud, ipaddr } = c.claims as { oid?: string; tid?: string; exp?: number; aud?: string; ipaddr?: string };
      const left = exp ? Math.round((exp * 1000 - Date.now()) / 60_000) : 0;
      const life = !exp ? '' : left > 0 ? `It works for another ${left > 90 ? Math.round(left / 60) + ' hours' : left + ' minutes'}.` : 'It has already expired.', what = String(aud ?? 'an API').replace(/^https?:\/\//, '');
      if (tid && tid !== home) { notes.push(`A token for ${what} from another tenant, ${tid}. ${life} It can still open something here if that tenant manages your Azure through Azure Lighthouse. To check, search for “Service providers” in the Azure portal. It was read on this device and not kept.`); continue; }
      const o = objs.find((x) => x.id === oid), e = o && fromDirectory(o, home);
      notes.push(`A token for ${what}${e ? ` that belongs to ${e.name}` : ''}. ${life} It was read on this device and not kept.`);
      if (e) found.push({ e, why: 'Someone holds its token' });
      if (ipaddr && isIp(ipaddr)) notes.push(`The token was issued to the address ${ipaddr}.`);
    } else if (c.k === 'upn') {
      const PERSON = '$select=id,displayName,userPrincipalName,accountEnabled', v = c.v.replace(/'/g, "''"), at = v.lastIndexOf('@');
      try {
        const u = await get<DirObj>(api, 'graph', `/v1.0/users/${encodeURIComponent(c.v)}?${PERSON}`).then((x) => [x], (e) => {
          if (!(e instanceof ApiError && [400, 404].includes(e.status))) throw e;
          // a guest signs in with an address, but is stored here as name_theirdomain#EXT#@yourtenant. And a mail address can differ from the sign-in name
          return list<DirObj>(api, 'graph', `/v1.0/users?$filter=${encodeURIComponent(`mail eq '${v}' or otherMails/any(x:x eq '${v}') or startswith(userPrincipalName,'${v.slice(0, at)}_${v.slice(at + 1)}#EXT#')`)}&${PERSON}`);
        });
        for (const x of u) { const e = fromDirectory(x); if (e) found.push({ e, why: 'You pasted the name' }); }
        if (!u.length) notes.push(`No account in this tenant has ${c.v} as its sign-in name or e-mail address.`);
      } catch (e) { if (!(e instanceof ApiError)) throw e; notes.push(`${c.v} couldn’t be looked up, so it may still be an account here. ${explain(e)}`); }
    } else if (c.k === 'resource') {
      const r = res.find((x) => x.id.toLowerCase() === c.v.toLowerCase());
      if (r) found.push({ e: await place(r), why: 'You pasted its ID' });
      else lost.push(c.v.split('/').pop()!);
    } else if (c.k === 'named') {
      const r = (await named(c.kind, c.v))[0];
      if (r) found.push({ e: fromResource(r), why: 'You pasted its address' });
      else notes.push(`${c.v} isn’t in a subscription you can see.`);
    } else if (c.k === 'sas' || c.k === 'secret') {
      if (c.k === 'sas') notes.push(`A SAS link to ${c.account}. ${c.until ? (Date.parse(c.until) > Date.now() ? `It works until ${c.until.slice(0, 16).replace('T', ' ')} UTC.` : 'It has already expired.') : ''} ${c.signer === 'user' ? 'Revoking the user delegation keys ends it.' : c.signer === 'policy' ? 'Deleting its stored access policy ends it.' : 'New account keys end it, and so does switching off shared-key access.'} The link was not kept.`);
      else notes.push(`${c.what}. It was not kept.${c.account ? '' : ' Paste the app’s ID as well, so I know which app to stop.'}`);
      if (c.account) {
        const r = (await named('storage', c.account))[0];
        if (r) found.push({ e: fromResource(r), why: c.k === 'sas' ? 'Someone holds a SAS link to it' : 'Someone holds its key' });
        else notes.push(`${c.account} isn’t in a subscription you can see.`);
      }
    } else if (c.k === 'text') {
      const s = safe(c.v), f = encodeURIComponent(`startswith(displayName,'${s}')`);
      const [u, sp, r] = await Promise.all([list<DirObj>(api, 'graph', `/v1.0/users?$filter=${f}&$select=id,displayName,userPrincipalName,accountEnabled&$top=5`, 5), list<DirObj>(api, 'graph', `/v1.0/servicePrincipals?$filter=${f}&${SP}&$top=5`, 5), api.rg<Res>(`resources | where name =~ '${s}' | project ${COLS} | take 5`)]);
      const all = [...u, ...sp].map((x) => fromDirectory(x, home)).filter((x) => x !== null);
      [...all, ...r.filter((x) => !(isMi(x) && sp.some((y) => y.id === x.pid))).map(fromResource)].forEach((e) => found.push({ e, why: `You searched for “${c.v}”` }));
      const d = !all.length && !r.length && /^[\w.-]+$/.test(c.v) ? await devices(api, [c.v]) : [];
      d.forEach((x) => found.push({ e: fromDevice(x), why: `You searched for “${c.v}”` }));
      if (!all.length && !r.length && !d.length) notes.push(`Nothing here is called “${c.v}”.`);
    }
  }
  const words = clues.flatMap((c) => (c.k === 'word' ? [c.v] : [])), maybe = clues.flatMap((c) => (c.k === 'maybe' ? [c.v] : [])), asked = maybe.slice(0, 300);
  if (words.length || maybe.length) {
    // Microsoft Graph takes 15 values in one filter
    const by15 = <T,>(f: (l: string[]) => Promise<T[]>) => Promise.all(Array.from({ length: Math.ceil(words.length / 15) }, (_, i) => f(words.slice(i * 15, i * 15 + 15)))).then((l) => l.flat());
    const [r, sp, u] = await Promise.all([
      api.rg<Res>(`resources | where name in~ (${[...words, ...asked].map((w) => `'${safe(w)}'`).join(', ')}) | project ${COLS} | take 300`),
      by15((l) => list<DirObj>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`displayName in (${l.map((w) => `'${safe(w)}'`).join(',')})`)}&${SP}`)),
      by15((l) => list<DirObj>(api, 'graph', `/v1.0/users?$filter=${encodeURIComponent(l.map((w) => `startswith(userPrincipalName,'${safe(w)}@')`).join(' or '))}&$select=id,displayName,userPrincipalName,accountEnabled`)),
    ]);
    const dir = [...sp, ...u].map((x) => fromDirectory(x, home)).filter((x) => x !== null), own = r.filter((x) => !(isMi(x) && sp.some((y) => y.id === x.pid)));
    [...dir, ...(await Promise.all(own.map(place)))].forEach((e) => found.push({ e, why: 'You pasted the name' }));
    const hit = new Set([...r.map((x) => x.name), ...sp.map((x) => x.displayName), ...u.map((x) => x.userPrincipalName!.split('@')[0])].map((x) => x.toLowerCase())), miss = (l: string[]) => l.filter((w) => !hit.has(w.toLowerCase()));
    const d = await devices(api, miss(words));
    d.forEach((x) => { found.push({ e: fromDevice(x), why: 'You pasted the name' }); [x.id, x.name.toLowerCase(), x.name.split('.')[0].toLowerCase()].forEach((k) => hit.add(k)); });
    const none = miss(words), odd = miss(asked), some = (l: string[]) => (l.length > 12 ? `${l.slice(0, 12).join(', ')} and ${l.length - 12} more` : l.join(', '));
    if (none.length) notes.push(`Nothing here is called ${some(none)}.`);
    if (odd.length) notes.push(`These look like ordinary words, so they were only looked up as the exact names of Azure resources, and none matched: ${some(odd)}. If one of them is a person or an app, paste it on its own.`);
    if (maybe.length > asked.length) notes.push(`${maybe.length - asked.length} more words weren’t looked up. Paste a shorter text to have them checked.`);
  }
  if (lost.length) notes.push(`Couldn’t find ${lost.length > 4 ? `${lost.slice(0, 3).join(', ')} and ${lost.length - 3} more` : lost.join(', ')}. ${lost.length > 1 ? 'They' : 'It'} may be gone, or your account can’t see ${lost.length > 1 ? 'them' : 'it'}.`);
  return { found, notes };
}

interface Holder extends Row { identity: { principalId?: string; userAssignedIdentities?: Record<string, { principalId?: string }> } | null }
/** Whatever a taken-over machine, app or person hands to the attacker next. These come back as suspects, for a person to decide about. */
export async function follow(api: Api, e: Entity): Promise<{ e: Found; why: string }[]> {
  const out: { e: Found; why: string }[] = [], home = api.me.tenant;
  if (e.ref.startsWith('/')) {
    const h = (await api.rg<Holder>(`resources | where id =~ '${safe(e.ref)}' | project identity`))[0]?.identity;
    const ids = [h?.principalId, ...Object.values(h?.userAssignedIdentities ?? {}).map((x) => x?.principalId)].filter((x): x is string => !!x && isGuid(x));
    if (ids.length) for (const o of (await api.send<{ value: DirObj[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: [...new Set(ids)], types: ['servicePrincipal'] } })).body.value) {
      const f = fromDirectory(o, home);
      if (f) out.push({ e: f, why: `Anyone on ${e.name} can ask for its tokens` });
    }
  }
  if (e.kind === 'user') {
    const own = await list<DirObj>(api, 'graph', `/v1.0/users/${e.ref}/ownedObjects?$top=100`, 100), apps = own.filter((o) => o['@odata.type'] === '#microsoft.graph.application').slice(0, 20);
    const sps = [...own.filter((o) => o['@odata.type'] === '#microsoft.graph.servicePrincipal'), ...(await Promise.all(apps.map((a) => list<DirObj>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`appId eq '${a.appId}'`)}&${SP}`).then((l) => l[0]))))].filter(Boolean);
    for (const o of new Map(sps.map((x) => [x.id, x])).values()) { const f = fromDirectory(o, home); if (f) out.push({ e: f, why: `${e.name} owns it, and an owner can often add a secret to it` }); }
  }
  return out;
}
export interface Who { kind: Kind; ref: string; name: string; /** an app that Microsoft runs in every tenant, such as Microsoft Graph */ ms?: boolean }
/** The two tenants in which Microsoft keeps the apps that it runs in every tenant */
export const MS = new Set(['f8cdef31-a31e-4b4a-93e4-5f571e91255a', '72f988bf-86f1-41af-91ab-2d7cd011db47']);
/** Who or what is behind bare IDs, by ID. An app can stand in the logs under its object ID or its client ID, and both lead to the same one. */
export async function whoIs(api: Api, ids: string[]): Promise<Map<string, Who>> {
  const l = [...new Set(ids.filter(isGuid).map((x) => x.toLowerCase()))].slice(0, 1000), out = new Map<string, Who>();
  if (!l.length) return out;
  const put = (id: string, o: DirObj) => { const e = fromDirectory(o); if (e) out.set(id.toLowerCase(), { kind: e.kind, ref: e.ref, name: e.name, ...(MS.has(o.appOwnerOrganizationId ?? '') ? { ms: true } : {}) }); };
  const r = await api.send<{ value: DirObj[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: l, types: ['user', 'servicePrincipal'] } }).catch(() => null);
  for (const o of r?.body.value ?? []) put(o.id, o);
  const left = l.filter((x) => !out.has(x)).slice(0, 60);
  await Promise.all(Array.from({ length: Math.ceil(left.length / 15) }, async (_, i) => {
    const some = left.slice(i * 15, i * 15 + 15);
    for (const o of await list<DirObj>(api, 'graph', `/v1.0/servicePrincipals?$filter=${encodeURIComponent(`appId in (${some.map((x) => `'${x}'`).join(',')})`)}&${SP}`).catch(() => [])) if (o.appId && some.includes(o.appId.toLowerCase())) put(o.appId, o);
  }));
  return out;
}
/** Names for bare IDs, so nobody has to decide about a number. */
export async function nameIds(api: Api, ids: string[]): Promise<Map<string, string>> {
  const l = ids.filter(isGuid).slice(0, 1000);
  if (!l.length) return new Map();
  const r = await api.send<{ value: DirObj[] }>({ plane: 'graph', m: 'POST', u: '/v1.0/directoryObjects/getByIds', b: { ids: l, types: ['user', 'servicePrincipal'] } }).catch(() => null);
  return new Map(r?.body.value.map((o) => [o.id.toLowerCase(), o.userPrincipalName ?? o.displayName]));
}
