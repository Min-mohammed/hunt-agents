// The reader's own indicators: reads a .csv file or any pasted text, says what each value is, and puts the values into the searches. Nothing leaves the browser.
import { DEFENDER, KINDS, S, SENTINEL, X, dynamic, type Ask, type KindId } from './iocs';
import { table } from './lists/table';

const EXTRA = {
  email: { one: 'Email sender', t: 'Email senders', v: 'Senders' }, computer: { one: 'Computer name', t: 'Computer names', v: 'Computers' }, person: { one: 'User object ID', t: 'User object IDs', v: 'UserIds' },
  sp: { one: 'Service principal object ID', t: 'Service principal object IDs', v: 'ServicePrincipalIds' }, mi: { one: 'Managed identity object ID', t: 'Managed identity object IDs', v: 'ManagedIdentityIds' }, key: { one: 'AWS access key ID', t: 'AWS access key IDs', v: 'AwsKeys' },
} as const;
export type OwnKind = KindId | keyof typeof EXTRA;
export const OWN: Record<OwnKind, { one: string; t: string; v: string }> = { ...KINDS, app: { one: 'Application (client) ID', t: 'Application (client) IDs', v: 'AppIds' }, ...EXTRA };
export const ORDER: OwnKind[] = ['ip', 'range', 'domain', 'url', 'path', 'email', 'account', 'person', 'app', 'sp', 'mi', 'key', 'computer', 'sha256', 'sha1', 'md5', 'file', 'task', 'image', 'ua', 'word'];
/** o: as it was written, without the brackets that keep a link from opening. k: what it is, empty while nobody knows or when it is left out. w: why somebody should look at it */
export interface Own { o: string; k: OwnKind | ''; w?: Why }
export const WHY = {
  unknown: 'We couldn’t tell what this is. Choose a type to use it',
  common: 'Everybody uses this, so a search would find ordinary things. Choose a type to use it anyway',
  nobody: 'This address belongs to no single machine. Choose a type to use it anyway',
  inside: 'An address inside a network, perhaps your own',
  id: 'An ID doesn’t say what it belongs to. Check the type',
  both: 'This could be a file or a domain. Check the type',
} as const;
export type Why = keyof typeof WHY;

// ---------- one value ----------
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, MAIL = /^[\w.+'-]+@(?:[\w-]+\.)+[\w-]{2,}$/, HOST = /^(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+(?:xn--[a-z0-9-]+|[a-z]{2,24})$/;
/** The many ways in which reports make a link harmless */
export const refang = (s: string) => s.replace(/\bh(?:xx|\*\*|tt)p(s?)(?=\W)/gi, 'http$1').replace(/\bfxp(?=:)/gi, 'ftp').replace(/\[(?:\.|dot)\]|\((?:\.|dot)\)|\{(?:\.|dot)\}/gi, '.').replace(/\[(:|:\/\/)\]/g, '$1').replace(/\[(?:@|at)\]|\((?:@|at)\)/gi, '@');
const v4 = (s: string) => { const p = s.split('.'); return p.length === 4 && p.every((x) => /^\d{1,3}$/.test(x) && +x < 256) ? p.map(Number).join('.') : ''; };
const v6 = (s: string) => { if (!/^[0-9a-f:.]{2,45}$/i.test(s) || !s.includes(':')) return ''; try { const h = new URL(`http://[${s}]`).hostname.slice(1, -1), m = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(h); return m ? [m[1], m[2]].flatMap((x) => { const n = parseInt(x, 16); return [n >> 8, n & 255]; }).join('.') : h; } catch { return ''; } };
const ip = (s: string) => v4(s.replace(/:\d{1,5}$/, '')) || v6(s.replace(/^\[(.*)\](:\d+)?$/, '$1'));
const hostOf = (s: string) => s.replace(/^[a-z][\w+.-]*:\/\//i, '').split(/[/?#]/)[0].replace(/^.*@/, '').replace(/:\d+$/, '').replace(/^\*\./, '').replace(/\.$/, '');
const domain = (s: string) => { let h = hostOf(s).toLowerCase(); if (/[^\x00-\x7f]/.test(h)) try { h = new URL('http://' + h).hostname; } catch {} return HOST.test(h) ? h : ''; };
const text = (s: string) => (s.length >= 4 && s.length <= 300 ? s : ''), sized = (n: number) => (s: string) => (s.length === n && /^[0-9a-f]+$/i.test(s) ? s.toLowerCase() : ''), guid = (s: string) => (GUID.test(s) ? s.toLowerCase() : '');
/** What a search needs for a value of this type. Empty if the value can't be one */
const AS: Record<OwnKind, (s: string) => string> = {
  ip: (s) => ip(s.replace(/^[a-z][\w+.-]*:\/\/([^/]+).*$/i, '$1').replace(/\/(32|128)$/, '').replace(/^([\d.]+)\/\d+$/, '$1')),
  range: (s) => { const m = /^([\d.]+)\/(\d{1,2})$/.exec(s), a = m && v4(m[1]); return a && +m[2] > 7 && +m[2] < 32 ? `${a}/${+m[2]}` : ''; },
  domain, url: (s) => { const v = s.replace(/^[a-z][\w+.-]*:\/\//i, ''); return /^[^\s/]+\.[^\s/]+[/?:]\S*$|^\[[^\s]+\S*$/.test(v) || (v !== s && /^[^\s/]+$/.test(v)) ? v.slice(0, 2000) : ''; },
  sha256: sized(64), sha1: sized(40), md5: sized(32), app: guid, sp: guid, mi: guid, person: guid, key: (s) => (/^A[KS]IA[A-Z0-9]{16}$/.test(s) ? s : ''),
  email: (s) => (MAIL.test(s) ? s.toLowerCase() : ''), account: (s) => (s.length > 1 && !/\s{2}|^https?:/.test(s) ? text(s) || s : ''), computer: (s) => (/^\w[\w.-]{1,252}$/.test(s) ? s : ''),
  path: (s) => { const v = s.replace(/^[a-z][\w+.-]*:\/\/[^/?#]*/i, ''); return v && !/\s/.test(v) ? text(v) : ''; },
  file: (s) => text(s.replace(/^%\w+%\\/, '')), ua: text, word: text, task: text, image: text,
};
export const as = (o: string, k: OwnKind | '') => (k && Object.hasOwn(AS, k) ? AS[k](o) : '');
export const fits = (o: string) => ORDER.filter((k) => as(o, k));
const PROGRAM = /\.(exe|dll|sys|scr|msi|ps1|psm1|bat|cmd|vbs|vbe|js|jse|jsp|jspx|asp|aspx|ashx|php|phtml|sh|py|pyc|pl|rb|elf|ko|so|bin|dat|tmp|log|jar|war|class|hta|lnk|iso|img|vhdx?|zip|rar|7z|t?gz|tar|cab|docx?|docm|xlsx?|xlsm|xll|pptx?|pdf|rtf|one|txt|csv|json|ya?ml|xml|conf|config|ini|cfg|db|sqlite|pem|pfx|kdbx|md|rs|go|service|timer|plist|apk|html?)$/i, BOTH = /\.(sh|py|pl|rs|so|zip|md|pub|app|mov|cab)$/i;
const COMMON = /(^|\.)(microsoft|windows|windowsupdate|office|office365|live|outlook|microsoftonline|azure|google|googleapis|gstatic|github|githubusercontent|amazonaws|amazon|cloudflare|apple|facebook|linkedin|youtube|twitter|x|openai|anthropic|virustotal|mitre|wikipedia|w3|example|abuseipdb|shodan)\.(com|net|org)$/;
const RESOLVERS = new Set(['8.8.8.8', '8.8.4.4', '1.1.1.1', '1.0.0.1', '9.9.9.9', '208.67.222.222', '208.67.220.220', '168.63.129.16', '169.254.169.254']);
const AGENT = /^(Mozilla|Opera|curl|Wget|python-requests|Python-urllib|python-httpx|aiohttp|Go-http-client|okhttp|PostmanRuntime|axios|node-fetch|Java|libwww-perl|azure-[\w-]+|AADInternals|Microsoft-CryptoAPI|WindowsPowerShell)\/|^[A-Za-z][\w.-]*\/\d+(\.\d+)+( |$)/;
/** What a whole value looks like */
function form(s: string): OwnKind | '' {
  if (s.length > 2000) return '';
  if (GUID.test(s)) return 'app';
  if (AS.key(s)) return 'key';
  for (const k of ['sha256', 'sha1', 'md5', 'range'] as const) if (AS[k](s)) return k;
  if (/^[\d.]+\/32$|^[0-9a-f:]+\/128$/i.test(s) || ip(s)) return AS.ip(s) ? 'ip' : '';
  if (/^[a-z][\w+.-]*:\/\/\S+$/i.test(s)) return AS.url(s) ? 'url' : '';
  if (MAIL.test(s)) return 'account';
  if (AGENT.test(s)) return 'ua';
  if (/^[a-z]:\\|^\\\\|^%\w+%|^~?\/(tmp|var|etc|usr|opt|home|root|dev|bin|sbin|lib|proc|srv|mnt|Users|Library)\//i.test(s)) return 'file';
  if (/^(HKLM|HKCU|HKEY_|HKU)/i.test(s)) return 'word';
  if (/^\/[\w.~%-]+\S*$/.test(s)) return 'path';
  if (/^(docker\.io|ghcr\.io|quay\.io|gcr\.io|[\w.-]+\.azurecr\.io|[\w.-]+\.pkg\.dev)\/\S+$/i.test(s)) return 'image';
  if (/^[\w.-]+(:\d+)?\/\S+$/.test(s) && (domain(s) || ip(hostOf(s)))) return 'url';
  if (/^[\w.-]+$/.test(s) && PROGRAM.test(s) && (s.split('.').length < 4 || !BOTH.test(s))) return 'file';
  return !/\s/.test(s) && domain(s) ? 'domain' : '';
}
const HASH = new Set<string>(['sha256', 'sha1', 'md5']), ID = new Set<string>(['app', 'sp', 'mi', 'person']), CERTAIN = new Set<string>(['ip', 'range', 'url', 'key', ...HASH]);
/** hint: what the file says it is. It counts as long as the value can be that */
function judge(o: string, hint: OwnKind | '' | 'hash' = ''): Own {
  const f = form(o);
  let k: OwnKind | '' = f, w: Why | undefined;
  // a column called File with an address in it stays an address, and an ID stays an ID
  if (hint && hint !== 'hash' && as(o, hint) && (hint === 'word' || (hint === 'image' && f === 'url') || (!CERTAIN.has(f) && (!ID.has(f) || ID.has(hint))))) k = hint;
  const v = as(o, k);
  if (!k) return { o, k: '', w: 'unknown' };
  if (ID.has(k) && k !== hint) w = 'id';
  if (k === 'file' && hint !== 'file' && BOTH.test(o) && domain(o)) w = 'both';
  if (k === 'ip') {
    if (/^(0|127|22[4-9]|2[345]\d)\.|^169\.254\.(?!169\.254$)|^::1?$|^(fe80|ff)/i.test(v)) return { o, k: '', w: 'nobody' };
    if (RESOLVERS.has(v)) return { o, k: '', w: 'common' };
    if (/^(10|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.|^f[cd]/i.test(v)) w = 'inside';
  }
  if (k === 'domain' && COMMON.test(v) && v.split('.').length < 4) return { o, k: '', w: 'common' };
  return w ? { o, k, w } : { o, k };
}

// ---------- a whole text ----------
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** "ipv4-addr", "FileHashSha256" or "Email sender" */
function hintOf(t: string): OwnKind | '' | 'hash' {
  const s = plain(t), has = (r: RegExp) => r.test(s);
  if (Object.hasOwn(OWN, s)) return s as OwnKind; // the .csv of the page with the indicators writes them like this
  return has(/sha256/) ? 'sha256' : has(/sha1/) ? 'sha1' : has(/md5/) ? 'md5' : has(/hash|checksum/) ? 'hash' : has(/useragent|^ua$/) ? 'ua' : has(/cidr|subnet|iprange/) ? 'range' : has(/^(.*ip(v?[46])?(src|dst|port|addr(ess)?(es)?)?|ips|ipv[46]s?)$|ipaddress/) ? 'ip'
    : has(/urlpath|uripath|uristem/) ? 'path' : has(/ur[li]s?$|^ur[li]|^link$/) ? 'url' : has(/domain|fqdn|^hostnames?$|dnsname|dnsquery/) ? 'domain' : has(/sender|emailsrc|mailfrom|fromaddress/) ? 'email' : has(/serviceprincipal|^spn?(object)?id$/) ? 'sp' : has(/managedidentity/) ? 'mi'
    : has(/^user(object)?id$|aaduserid|accountobjectid/) ? 'person' : has(/^(app|application|client|oauthapp|oauthapplication)(client)?(id)?s?$/) ? 'app' : has(/accesskey|awskey/) ? 'key' : has(/^e?mail|upn|userprincipalname|^accounts?(name)?$|^users?(name)?$/) ? 'account'
    : has(/containerimage|^images?(name)?$/) ? 'image' : has(/task|^services?(name)?$/) ? 'task' : has(/file|folder|^path$/) ? 'file' : has(/computer|device|machine|workstation|^hosts?$/) ? 'computer' : has(/registry|mutex|process|command|string|keyword/) ? 'word' : '';
}
const VALUE = /^(iocs?|iocvalue|indicators?|indicatorvalue|values?|observables?|observablevalue|artifacts?|pattern|entity|entityvalue|data)$/, TYPE = /^(type|ioctype|indicatortype|kind|entitytype|observabletype|valuetype|datatype|artifacttype)$/, ASIDE = /ref|report|comment|note|desc|date|time|seen|author|tag|threat|confidence|severity|campaign|title|info|source$|provider/;
const FOUND: RegExp[] = [
  /\b(?:https?|ftps?|wss?|tcp|udp):\/\/[^\s"'<>,;|\\)\]}]+(?:\][^\s"'<>,;|\\)\]}]*)?/gi, /[\w.+'-]+@(?:[\w-]+\.)+[a-z][\w-]+/gi, /(?<![\w-])[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![\w-])/gi, /(?<![\w])(?:[0-9a-f]{64}|[0-9a-f]{40}|[0-9a-f]{32})(?!\w)/gi, /(?<!\w)A[KS]IA[A-Z0-9]{16}(?!\w)/g,
  /(?<![\w.\/-])\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2}(?!\d)|:\d{1,5}(?!\d))?(?![\w-]|\.\d)/g, /(?<![\w:.])(?:[0-9a-f]{0,4}:){2,7}(?:[0-9a-f]{1,4}|(?:\d{1,3}\.){3}\d{1,3})?(?:\/\d{1,3})?(?![\w:])/gi,
  /(?<!\w)(?:[a-z]:|%\w+%)\\[^\s"'<>|,;]+/gi, /(?<![\w.\/~-])~?\/(?:[\w.@%+-]+\/)*[\w.@%+-]+\/?/g, /(?<![\w.@/\\-])[a-z0-9_*](?:[\w-]*\w)?(?:\.[a-z0-9_](?:[\w-]*\w)?)*\.(?:xn--[a-z0-9-]+|[a-z][a-z0-9]{1,23})(?::\d{1,5})?(?:\/[^\s"'<>,;|)\]}]*)?(?![\w-])/gi,
];
/** Every value inside a longer text */
function inside(s: string, hint: OwnKind | '' | 'hash' = ''): Own[] {
  const out: [number, Own][] = [];
  s = s.replace(/[^\s,;|"'<>]{2001,}/g, ' '); // no value is that long, and the patterns below would take minutes for it
  for (const r of FOUND) s = s.replace(r, (m, ...a) => {
    const at = a.find((x) => typeof x === 'number') as number, o = m.replace(/[.,:!?*]+$/, ''), x = judge(o, hint);
    if (x.w === 'unknown') return m;
    out.push([at, x]);
    return ' '.repeat(m.length);
  });
  return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
export const MOST = 5000;
export interface Read { items: Own[]; /** names of the columns that were read, and of those that weren't */ cols?: [string[], string[]]; /** lines without anything in them */ empty: number; twice: number; /** more than the page keeps */ over: number; bad?: string }
export const keyOf = (i: Own) => (i.k ? `${i.k}|${as(i.o, i.k).toLowerCase()}` : `|${i.o.toLowerCase()}`);
/** Adds what was read to a list. A value that is in it already stays as somebody set it */
export function merge(list: Own[], more: Own[]): Pick<Read, 'items' | 'twice' | 'over'> {
  const items = [...list], seen = new Set(list.flatMap((i) => [keyOf(i), i.o.toLowerCase()]));
  let twice = 0, over = 0;
  for (const i of more) {
    if (seen.has(keyOf(i)) || seen.has(i.o.toLowerCase())) { twice++; continue; }
    if (items.length >= MOST) { over++; continue; }
    seen.add(keyOf(i)).add(i.o.toLowerCase());
    items.push(i);
  }
  return { items, twice, over };
}
export function read(source: string): Read {
  const none = { items: [], empty: 0, twice: 0, over: 0 };
  if (source.startsWith('PK\u0003\u0004')) return { ...none, bad: 'This is an Excel workbook. Save it as CSV in Excel first: File, Save As, CSV UTF-8.' };
  if (/\u0000/.test(source.slice(0, 2000))) return { ...none, bad: 'This isn’t a text file. Save the list as CSV or as plain text first.' };
  const clean = (s: string) => refang(s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")).trim();
  const found: Own[] = [];
  let empty = 0;
  // a comment line on top, as in the lists of abuse.ch, hides the names of the columns behind a #
  const lines = source.replace(/^\ufeff/, '').split(/\r\n?|\n/), last = lines.findIndex((l) => l.trim() && !l.trim().startsWith('#')), top = last > 0 && /,/.test(lines[last - 1]) ? lines[last - 1].replace(/^\s*#\s*/, '') : '';
  const body = last > 0 ? [...(top ? [top] : []), ...lines.slice(last)].join('\n') : source;
  const head = table(body.replace(/^\ufeff/, '').trimStart().split(/\r\n?|\n/, 1)[0])[0]?.cells ?? [], names = head.map(plain), sort = head.map((h) => (h.length <= 40 && !form(clean(h)) ? (TYPE.test(plain(h)) ? 'type' : VALUE.test(plain(h)) ? 'value' : ASIDE.test(plain(h)) ? '' : hintOf(h)) : ''));
  const named = sort.some((x) => x && x !== 'type') && (head.length > 1 || names[0].length < 30);
  if (named) {
    const type = sort.indexOf('type');
    for (const { cells } of table(body).slice(1)) {
      const before = found.length, given = type >= 0 ? hintOf(cells[type] ?? '') : '';
      cells.forEach((c, i) => {
        if (!sort[i] || sort[i] === 'type' || !c || /^(n\/?a|none|null|unknown|-+)$/i.test(c)) return;
        // a file with a type and a value for each line: the type says what the value is. Other columns say it in their name
        const hint = sort[i] === 'value' ? given : (sort[i] as OwnKind | 'hash');
        for (const v of (/^[^\s|]+\|[^\s|]+$/.test(c) ? c.split('|') : [c]).map(clean)) {
          const one = judge(v, v === clean(c) ? hint : ''), many = one.w === 'unknown' || (/\s|[,;]/.test(v) && !(hint && as(v, hint as OwnKind))) ? inside(v) : [];
          if (many.length) found.push(...many); else if (v.length <= 300) found.push(one);
        }
      });
      if (found.length === before) empty++;
    }
    const { items, twice, over } = merge([], found);
    return { items, twice, over, empty, cols: [head.filter((_, i) => sort[i]), head.filter((h, i) => h && !sort[i])] };
  }
  for (const l of body.split(/\r\n?|\n/)) {
    const s = clean(l).replace(/^[-*•]\s+/, '').replace(/^"(.*)"$/, '$1').replace(/,$/, '');
    if (!s) continue;
    const whole = AGENT.test(s) || (!/\s{2}|[,;|]/.test(s) && /^([a-z]:\\|%\w+%\\)/i.test(s)) || !/[\s,;|]/.test(s) ? form(s) : '', many = whole ? [judge(s)] : inside(s);
    if (many.length) found.push(...many);
    else if (s.length <= 120 && s.split(/\s+/).length < 5 && !/:$/.test(s)) found.push({ o: s, k: '', w: 'unknown' });
    else empty++;
  }
  return { ...merge([], found), empty };
}
/** Excel saves "Unicode text" as UTF-16, and older tools in the alphabet of Windows */
export function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

// ---------- into the searches ----------
const PARAM: Partial<Record<OwnKind, string>> = { ip: 'ATTACKER_IP', app: 'APP_ID', sp: 'SP_ID', mi: 'MI_ID', person: 'USER_ID' };
/** The lists for the searches of this site, by the name of the detail. Every value is an address or an ID, so none can change a search */
export function byParam(list: Own[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const i of list) { const p = i.k && PARAM[i.k], v = p && as(i.o, i.k); if (v && !out[p]?.includes(v)) (out[p] ??= []).push(v); }
  return out;
}
/** Whether a value that comes after this text stands in a list, where it can have company: dynamic(["…"]) or in~ ("…") */
export const inList = (before: string) => !/^\s*\/\//.test(before) && /(?:\bdynamic\(\[|\bin~? ?\()[^\])]*["']$/.test(before);
/** All values for one place in a list. The quotes around the first and the last one are already there */
export const spread = (first: string | undefined, more: string[], quote: string) => [...new Set([...(first ? [first] : []), ...more])].reduce((t, v, i) => t + (i ? `${quote}, ${i % 6 ? '' : '\n    '}${quote}` : '') + v, '');

const id = (c: string) => (n: string) => `${c} in~ (${n})`;
const apps: Ask = (n) => [X('EntraIdSpnSignInEvents', `where ${id('ServicePrincipalId')(n)}`, 'ServicePrincipalId', 'ServicePrincipalName', 'IPAddress'), X('GraphAPIAuditEvents', `where ${id('ServicePrincipalId')(n)}`, 'ServicePrincipalId', 'IpAddress', 'RequestUri'), X('CloudAppEvents', `where ${id('AccountObjectId')(n)}`, 'AccountObjectId', 'IPAddress', 'ActionType')];
const claims = (n: string) => S('AzureActivity', `where Claims has_any (${n})`, 'Claims', 'CallerIpAddress', 'OperationNameValue'), by = (n: string) => S('AuditLogs', `where tostring(InitiatedBy) has_any (${n}) or tostring(TargetResources) has_any (${n})`, 'strcat(InitiatedBy, " ", TargetResources)', 'Identity', 'OperationName');
const MY_DEFENDER: Record<OwnKind, Ask> = {
  ...DEFENDER, sp: apps, mi: apps,
  person: (n) => [X('EntraIdSignInEvents', `where ${id('AccountObjectId')(n)}`, 'AccountObjectId', 'IPAddress', 'Application'), X('CloudAppEvents', `where ${id('AccountObjectId')(n)}`, 'AccountObjectId', 'IPAddress', 'ActionType')],
  key: (n) => [X('CloudAppEvents', `where tostring(RawEventData) has_any (${n})`, 'RawEventData', 'IPAddress', 'ActionType')],
  email: (n) => [X('EmailEvents', `where SenderFromAddress in~ (${n}) or SenderMailFromAddress in~ (${n})`, 'strcat(SenderFromAddress, " ", SenderMailFromAddress)', 'RecipientEmailAddress', 'Subject')],
  computer: (n) => [X('DeviceLogonEvents', `where RemoteDeviceName in~ (${n})`, 'RemoteDeviceName', 'DeviceName', 'AccountName'), X('IdentityLogonEvents', `where DeviceName in~ (${n})`, 'DeviceName', 'AccountUpn', 'Application')],
};
const MY_SENTINEL: Record<OwnKind, Ask> = {
  ...SENTINEL,
  sp: (n) => [S('AADServicePrincipalSignInLogs', `where ${id('ServicePrincipalId')(n)}`, 'ServicePrincipalId', 'ServicePrincipalName', 'IPAddress'), claims(n), by(n)],
  mi: (n) => [S('AADManagedIdentitySignInLogs', `where ${id('ServicePrincipalId')(n)}`, 'ServicePrincipalId', 'ServicePrincipalName', 'ResourceDisplayName'), claims(n), by(n)],
  person: (n) => [S('SigninLogs', `where ${id('UserId')(n)}`, 'UserId', 'IPAddress', 'AppDisplayName'), S('AADNonInteractiveUserSignInLogs', `where ${id('UserId')(n)}`, 'UserId', 'IPAddress', 'AppDisplayName'), claims(n), by(n)],
  key: (n) => [S('AWSCloudTrail', `where UserIdentityAccessKeyId in (${n})`, 'UserIdentityAccessKeyId', 'SourceIpAddress', 'EventName')],
  email: (n) => [S('EmailEvents', `where SenderFromAddress in~ (${n}) or SenderMailFromAddress in~ (${n})`, 'strcat(SenderFromAddress, " ", SenderMailFromAddress)', 'RecipientEmailAddress', 'Subject')],
  computer: (n) => [S('SecurityEvent', `where WorkstationName in~ (${n})`, 'WorkstationName', 'Computer', 'Account')],
};
export const grouped = (list: Own[]) => ORDER.map((k) => ({ k, values: [...new Map(list.filter((i) => i.k === k).map((i) => as(i.o, k)).filter(Boolean).map((v) => [v.toLowerCase(), v])).values()] })).filter((g) => g.values.length);
/** One search for everything in the list, in all tables that can hold it */
export function search(list: Own[], way: 'defender' | 'sentinel', from: string, to: string): string {
  const g = grouped(list), name = (k: OwnKind) => 'My_' + OWN[k].v;
  if (!g.length) return '';
  return [
    `// Searches ${way === 'defender' ? 'Defender XDR' : 'Microsoft Sentinel'} for your own indicators. Tables that you don't have are skipped.`,
    '// Look into a hit before you block anything: addresses and domains change hands.',
    ...(g.some((x) => x.k === 'url') ? ['// Many logs keep only the name of a site, not the whole link. To search for the site too, add it as a domain.'] : []),
    `let since = datetime(${from});`, `let until = datetime(${to});`,
    ...g.map((x) => dynamic(name(x.k), x.values)),
    `union isfuzzy=true\n  ${g.flatMap((x) => (way === 'defender' ? MY_DEFENDER : MY_SENTINEL)[x.k](name(x.k))).join(',\n  ')}\n| where Time <= until\n| sort by Time desc`,
  ].join('\n') + '\n';
}
