// The published indicators: what the page shows, and the lists and searches that it hands out. data/iocs.json comes from scripts/iocs/collect.py.

export interface IocSource { p: string; t: string; d: string; u: string }
/** Values that share everything else. k: kind, f: tools, c: how sure (-1 is only a screen), s: sources, m: how many more sources, d: reported, l: last seen, n: note, g: warnings, h: compared with the original (2 yes, 1 a sample of its source) */
export interface IocGroup { k: KindId; f: ToolId[]; c: -1 | 0 | 1 | 2; s: number[]; v: string[]; m?: number; d?: string; l?: string; n?: string; g?: Flag[]; h?: 1 | 2 }
export interface IocData { date: string; kinds: Record<string, number>; sources: IocSource[]; stems: Record<string, string>; groups: IocGroup[] }
export type Flag = 'shared' | 'real' | 'pattern' | 'noisy' | 'code' | 'public';
export type Row = Omit<IocGroup, 'v'> & { v: string };

export const TOOLS = { artex: 'ARTEX and its copies', cairn: 'Cairn', cyberstrikeai: 'CyberStrikeAI', hermes: 'Hermes', strix: 'Strix', pentagi: 'PentAGI', hexstrike: 'HexStrike', clpz: 'CLPZ', villager: 'Villager', pentestgpt: 'PentestGPT', unnamed: 'AI agent, not named' } as const;
export type ToolId = keyof typeof TOOLS;
const VAR: Record<ToolId, string> = { artex: 'ARTEX', cairn: 'Cairn', cyberstrikeai: 'CyberStrikeAI', hermes: 'Hermes', strix: 'Strix', pentagi: 'PentAGI', hexstrike: 'HexStrike', clpz: 'CLPZ', villager: 'Villager', pentestgpt: 'PentestGPT', unnamed: 'AIAgent' };
/** t: name on the page, one: of a single one, v: end of the name in KQL */
export const KINDS = {
  ip: { one: 'IP address', t: 'IP addresses', v: 'IPs' }, range: { one: 'IP range', t: 'IP ranges', v: 'IPRanges' }, domain: { one: 'Domain', t: 'Domains', v: 'Domains' }, url: { one: 'Link', t: 'Links', v: 'Urls' },
  sha256: { one: 'SHA256', t: 'File hashes, SHA256', v: 'SHA256' }, sha1: { one: 'SHA1', t: 'File hashes, SHA1', v: 'SHA1' }, md5: { one: 'MD5', t: 'File hashes, MD5', v: 'MD5' },
  ua: { one: 'User agent', t: 'User agents', v: 'UserAgents' }, file: { one: 'File or folder', t: 'Files and folders', v: 'Files' }, path: { one: 'Web address', t: 'Web addresses, the part after the site', v: 'WebPaths' }, word: { one: 'Word', t: 'Words in commands and logs', v: 'Words' },
  account: { one: 'Account', t: 'Accounts', v: 'Accounts' }, task: { one: 'Task or service', t: 'Scheduled tasks and services', v: 'Tasks' }, image: { one: 'Container image', t: 'Container images', v: 'Images' }, app: { one: 'App ID', t: 'App IDs', v: 'AppIds' },
} as const;
export type KindId = keyof typeof KINDS;
export const SURE = { 2: 'High', 1: 'Medium', 0: 'Low', [-1]: 'Screen only' } as const;

export const rowsOf = (d: IocData): Row[] => d.groups.flatMap(({ v, ...g }) => v.map((x) => ({ ...g, v: x })));
/** The page carries links and domains in a form that nothing can open. This is the real value */
export const raw = (v: string) => v.replace(/^hxxp/i, 'http').replaceAll('[.]', '.');
export const defang = (v: string) => v.replace(/^http/i, 'hxxp').replaceAll('.', '[.]');

// ---------- age ----------
const DAY = 86_400_000, LIFE: Partial<Record<KindId, [number, number]>> = { ip: [30, 90], range: [30, 90], domain: [60, 180], url: [60, 180] };
/** A month without a day counts as its last day */
const time = (d: string) => (d.length === 7 ? Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0) : Date.parse(d));
export type Age = 'new' | 'aging' | 'old' | 'unknown' | 'lasting';
/** Our own rule of thumb: an address changes hands within weeks, a domain within months, and a file keeps its hash for good */
export function ageOf(r: Pick<Row, 'k' | 'l' | 'd'>, now: number): { age: Age; days?: number } {
  const life = LIFE[r.k], on = r.l ?? r.d;
  if (!life) return { age: 'lasting' };
  if (!on) return { age: 'unknown' };
  const days = Math.max(0, Math.floor((now - time(on)) / DAY));
  return { age: days <= life[0] ? 'new' : days <= life[1] ? 'aging' : 'old', days };
}

// ---------- choosing ----------
export interface Filter { tool: ToolId | ''; kind: KindId | ''; sure: number[]; screens: boolean; recent: boolean; q: string }
export const FIRST: Filter = { tool: '', kind: '', sure: [2, 1], screens: false, recent: false, q: '' };
export function choose(rows: Row[], f: Filter, d: IocData, now: number): Row[] {
  const q = raw(f.q.trim().toLowerCase().replace(/^hxxp/, 'http'));
  return rows.filter((r) =>
    (!f.tool || r.f.includes(f.tool)) && (!f.kind || r.k === f.kind) && (r.c === -1 ? f.screens : f.sure.includes(r.c)) && (!f.recent || ageOf(r, now).age !== 'old')
    && (!q || raw(r.v).toLowerCase().includes(q) || (r.n ?? '').toLowerCase().includes(q) || r.s.some((i) => d.sources[i].p.toLowerCase().includes(q))));
}
/** What a search can use. Empty for a value that would find ordinary things, or that is only a description */
export function usable(r: Row, d: IocData, shared: boolean): string {
  if (r.g?.includes('noisy') || (r.g?.includes('shared') && !shared)) return '';
  let v = r.g?.includes('pattern') ? (d.stems[r.v] ?? '') : raw(r.v);
  if (r.k === 'url') v = v.replace(/^\w+:\/\//, '');
  if (r.k === 'file') v = v.replace(/^%\w+%\\/, '');
  return r.k === 'account' && v.includes(':') ? '' : v;
}
export interface Picked { kind: KindId; values: string[] }
export function lists(rows: Row[], d: IocData, shared: boolean): { lists: Picked[]; left: Row[] } {
  const by = new Map<KindId, Map<string, string>>(), left: Row[] = [];
  for (const r of rows) {
    const v = usable(r, d, shared);
    if (!v) { left.push(r); continue; }
    if (!by.has(r.k)) by.set(r.k, new Map());
    by.get(r.k)!.set(v.toLowerCase(), v);
  }
  return { lists: (Object.keys(KINDS) as KindId[]).filter((k) => by.has(k)).map((kind) => ({ kind, values: [...by.get(kind)!.values()] })), left };
}

// ---------- KQL ----------
export type Way = 'lists' | 'defender' | 'sentinel';
export const RULE_LIMIT = 10_000;
const nameOf = (tool: ToolId | '', k: KindId) => `${tool ? VAR[tool] : 'AIAgent'}_${KINDS[k].v}`;
export function dynamic(name: string, values: string[]) {
  const lines: string[] = [''];
  for (const v of values.map((x) => JSON.stringify(x))) {
    const last = lines[lines.length - 1];
    if (last && last.length + v.length > 118) lines.push(v + ','); else lines[lines.length - 1] = last ? `${last} ${v},` : v + ',';
  }
  return `let ${name} = dynamic([\n${lines.map((l) => '  ' + l).join('\n').replace(/,$/, '')}\n]);`;
}
/** One search for each kind and table. Every one ends in the same columns, so that they fit together */
export type Ask = (n: string) => string[];
const out = (table: string, hit: string, who: string, what: string, time: string) => `project Time = ${time}, Table = "${table}", Hit = tostring(${hit}), Who = tostring(${who}), What = tostring(${what})`;
export const X = (table: string, where: string, hit: string, who: string, what: string) => `(${table} | where Timestamp > since | ${where} | ${out(table, hit, who, what, 'Timestamp')})`;
export const S = (table: string, where: string, hit: string, who: string, what: string) => `(${table} | where TimeGenerated > since | ${where} | ${out(table, hit, who, what, 'TimeGenerated')})`;
const plainIp = (c: string) => `extend Ip = replace_string(${c}, "::ffff:", "")`;
export const DEFENDER: Record<KindId, Ask> = {
  ip: (n) => [X('DeviceNetworkEvents', `${plainIp('RemoteIP')} | where Ip in (${n})`, 'Ip', 'DeviceName', 'InitiatingProcessCommandLine'), X('CloudAppEvents', `where IPAddress in (${n})`, 'IPAddress', 'AccountDisplayName', 'ActionType'), X('EntraIdSignInEvents', `where IPAddress in (${n})`, 'IPAddress', 'AccountUpn', 'Application'), X('EntraIdSpnSignInEvents', `where IPAddress in (${n})`, 'IPAddress', 'ServicePrincipalName', 'ResourceDisplayName')],
  range: (n) => [X('DeviceNetworkEvents', `${plainIp('RemoteIP')} | where ipv4_is_in_any_range(Ip, ${n})`, 'Ip', 'DeviceName', 'InitiatingProcessCommandLine'), X('CloudAppEvents', `where ipv4_is_in_any_range(IPAddress, ${n})`, 'IPAddress', 'AccountDisplayName', 'ActionType'), X('EntraIdSignInEvents', `where ipv4_is_in_any_range(IPAddress, ${n})`, 'IPAddress', 'AccountUpn', 'Application')],
  domain: (n) => [X('DeviceNetworkEvents', `where RemoteUrl has_any (${n})`, 'RemoteUrl', 'DeviceName', 'InitiatingProcessCommandLine'), X('DeviceEvents', `where ActionType == "DnsQueryResponse" and tostring(AdditionalFields) has_any (${n})`, 'AdditionalFields', 'DeviceName', 'InitiatingProcessCommandLine')],
  url: (n) => [X('DeviceNetworkEvents', `where RemoteUrl has_any (${n})`, 'RemoteUrl', 'DeviceName', 'InitiatingProcessCommandLine'), X('DeviceProcessEvents', `where ProcessCommandLine has_any (${n})`, 'ProcessCommandLine', 'DeviceName', 'InitiatingProcessFileName')],
  sha256: (n) => ['DeviceFileEvents', 'DeviceProcessEvents'].map((t) => X(t, `where SHA256 in~ (${n})`, 'SHA256', 'DeviceName', 'FolderPath')),
  sha1: (n) => ['DeviceFileEvents', 'DeviceProcessEvents'].map((t) => X(t, `where SHA1 in~ (${n})`, 'SHA1', 'DeviceName', 'FolderPath')),
  md5: (n) => ['DeviceFileEvents', 'DeviceProcessEvents'].map((t) => X(t, `where MD5 in~ (${n})`, 'MD5', 'DeviceName', 'FolderPath')),
  ua: (n) => [X('CloudAppEvents', `where UserAgent has_any (${n})`, 'UserAgent', 'AccountDisplayName', 'ActionType'), X('EntraIdSignInEvents', `where UserAgent has_any (${n})`, 'UserAgent', 'AccountUpn', 'Application')],
  file: (n) => [X('DeviceFileEvents', `where FolderPath has_any (${n})`, 'FolderPath', 'DeviceName', 'InitiatingProcessCommandLine'), X('DeviceProcessEvents', `where ProcessCommandLine has_any (${n})`, 'ProcessCommandLine', 'DeviceName', 'InitiatingProcessFileName')],
  path: (n) => [X('DeviceNetworkEvents', `where RemoteUrl has_any (${n})`, 'RemoteUrl', 'DeviceName', 'InitiatingProcessCommandLine')],
  word: (n) => [X('DeviceProcessEvents', `where ProcessCommandLine has_any (${n})`, 'ProcessCommandLine', 'DeviceName', 'InitiatingProcessFileName'), X('CloudAppEvents', `where ObjectName has_any (${n})`, 'ObjectName', 'AccountDisplayName', 'ActionType')],
  account: (n) => [X('EntraIdSignInEvents', `where AccountUpn in~ (${n})`, 'AccountUpn', 'IPAddress', 'Application'), X('CloudAppEvents', `where ObjectName has_any (${n})`, 'ObjectName', 'AccountDisplayName', 'ActionType')],
  task: (n) => [X('DeviceEvents', `where ActionType startswith "ScheduledTask" and tostring(AdditionalFields) has_any (${n})`, 'AdditionalFields', 'DeviceName', 'InitiatingProcessCommandLine'), X('DeviceProcessEvents', `where ProcessCommandLine has_any (${n})`, 'ProcessCommandLine', 'DeviceName', 'InitiatingProcessFileName')],
  image: (n) => [X('DeviceProcessEvents', `where ProcessCommandLine has_any (${n})`, 'ProcessCommandLine', 'DeviceName', 'InitiatingProcessFileName')],
  app: (n) => [X('EntraIdSpnSignInEvents', `where ApplicationId in~ (${n})`, 'ApplicationId', 'ServicePrincipalName', 'IPAddress'), X('EntraIdSignInEvents', `where ApplicationId in~ (${n})`, 'ApplicationId', 'AccountUpn', 'IPAddress')],
};
export const SENTINEL: Record<KindId, Ask> = {
  ip: (n) => [S('SigninLogs', `where IPAddress in (${n})`, 'IPAddress', 'UserPrincipalName', 'AppDisplayName'), S('AADNonInteractiveUserSignInLogs', `where IPAddress in (${n})`, 'IPAddress', 'UserPrincipalName', 'AppDisplayName'), S('AADServicePrincipalSignInLogs', `where IPAddress in (${n})`, 'IPAddress', 'ServicePrincipalName', 'ResourceDisplayName'), S('AzureActivity', `where CallerIpAddress in (${n})`, 'CallerIpAddress', 'Caller', 'OperationNameValue'), S('AWSCloudTrail', `where SourceIpAddress in (${n})`, 'SourceIpAddress', 'UserIdentityArn', 'EventName'), S('CommonSecurityLog', `where SourceIP in (${n}) or DestinationIP in (${n})`, 'iff(SourceIP in (' + n + '), SourceIP, DestinationIP)', 'DeviceName', 'DeviceAction'), S('W3CIISLog', `where cIP in (${n})`, 'cIP', 'Computer', 'csUriStem')],
  range: (n) => [S('SigninLogs', `where ipv4_is_in_any_range(IPAddress, ${n})`, 'IPAddress', 'UserPrincipalName', 'AppDisplayName'), S('AADServicePrincipalSignInLogs', `where ipv4_is_in_any_range(IPAddress, ${n})`, 'IPAddress', 'ServicePrincipalName', 'ResourceDisplayName'), S('AzureActivity', `where ipv4_is_in_any_range(CallerIpAddress, ${n})`, 'CallerIpAddress', 'Caller', 'OperationNameValue'), S('AWSCloudTrail', `where ipv4_is_in_any_range(SourceIpAddress, ${n})`, 'SourceIpAddress', 'UserIdentityArn', 'EventName')],
  domain: (n) => [S('DnsEvents', `where Name has_any (${n})`, 'Name', 'Computer', 'ClientIP'), S('CommonSecurityLog', `where RequestURL has_any (${n}) or DestinationHostName has_any (${n})`, 'strcat(DestinationHostName, " ", RequestURL)', 'SourceIP', 'DeviceAction')],
  url: (n) => [S('CommonSecurityLog', `where RequestURL has_any (${n})`, 'RequestURL', 'SourceIP', 'DeviceAction'), S('SecurityEvent', `where CommandLine has_any (${n})`, 'CommandLine', 'Computer', 'Account')],
  sha256: (n) => [S('CommonSecurityLog', `where FileHash in~ (${n})`, 'FileHash', 'DeviceName', 'FileName')],
  sha1: (n) => [S('CommonSecurityLog', `where FileHash in~ (${n})`, 'FileHash', 'DeviceName', 'FileName')],
  md5: (n) => [S('CommonSecurityLog', `where FileHash in~ (${n})`, 'FileHash', 'DeviceName', 'FileName')],
  ua: (n) => [S('SigninLogs', `where UserAgent has_any (${n})`, 'UserAgent', 'UserPrincipalName', 'IPAddress'), S('AWSCloudTrail', `where UserAgent has_any (${n})`, 'UserAgent', 'UserIdentityArn', 'SourceIpAddress'), S('W3CIISLog', `extend Agent = replace_string(csUserAgent, "+", " ") | where Agent has_any (${n})`, 'Agent', 'Computer', 'cIP'), S('AppServiceHTTPLogs', `extend Agent = replace_string(UserAgent, "+", " ") | where Agent has_any (${n})`, 'Agent', 'CsHost', 'CIp')],
  file: (n) => [S('SecurityEvent', `where CommandLine has_any (${n}) or ObjectName has_any (${n})`, 'strcat(CommandLine, " ", ObjectName)', 'Computer', 'Account'), S('Syslog', `where SyslogMessage has_any (${n})`, 'SyslogMessage', 'Computer', 'ProcessName')],
  path: (n) => [S('W3CIISLog', `where strcat(csUriStem, "?", csUriQuery) has_any (${n})`, 'csUriStem', 'Computer', 'cIP'), S('AppServiceHTTPLogs', `where strcat(CsUriStem, "?", CsUriQuery) has_any (${n})`, 'CsUriStem', 'CsHost', 'CIp'), S('CommonSecurityLog', `where RequestURL has_any (${n})`, 'RequestURL', 'DestinationHostName', 'SourceIP')],
  word: (n) => [S('SecurityEvent', `where CommandLine has_any (${n})`, 'CommandLine', 'Computer', 'Account'), S('Syslog', `where SyslogMessage has_any (${n})`, 'SyslogMessage', 'Computer', 'ProcessName'), S('AuditLogs', `where tostring(TargetResources) has_any (${n})`, 'TargetResources', 'Identity', 'OperationName'), S('AzureActivity', `where _ResourceId has_any (${n})`, '_ResourceId', 'Caller', 'OperationNameValue')],
  account: (n) => [S('SigninLogs', `where UserPrincipalName in~ (${n})`, 'UserPrincipalName', 'IPAddress', 'AppDisplayName'), S('AuditLogs', `where tostring(TargetResources) has_any (${n})`, 'TargetResources', 'Identity', 'OperationName')],
  task: (n) => [S('SecurityEvent', `where EventID in (4698, 4697) and EventData has_any (${n})`, 'EventData', 'Computer', 'Account'), S('Syslog', `where SyslogMessage has_any (${n})`, 'SyslogMessage', 'Computer', 'ProcessName')],
  image: (n) => [S('Syslog', `where SyslogMessage has_any (${n})`, 'SyslogMessage', 'Computer', 'ProcessName')],
  app: (n) => [S('AADServicePrincipalSignInLogs', `where AppId in~ (${n})`, 'AppId', 'ServicePrincipalName', 'IPAddress'), S('SigninLogs', `where AppId in~ (${n})`, 'AppId', 'UserPrincipalName', 'IPAddress')],
};
export interface Made { code: string; values: number; lists: Picked[]; left: Row[]; old: number }
export function kql(rows: Row[], d: IocData, o: { tool: ToolId | ''; way: Way; shared: boolean; now: number; page: string }): Made {
  const { lists: l, left } = lists(rows, d, o.shared), values = l.reduce((n, x) => n + x.values.length, 0), gone = new Set(left);
  const old = rows.filter((r) => !gone.has(r) && ageOf(r, o.now).age === 'old').length, nets = l.some((x) => x.kind in LIFE), screens = rows.some((r) => r.c === -1);
  const head = [
    `Published indicators of ${o.tool && o.tool !== 'unnamed' ? TOOLS[o.tool] : 'AI agent attacks'}, collected on ${d.date}. Sources: ${o.page}`,
    ...(nets ? [`IP addresses and domains change hands. ${old ? `${old} of these ${old === 1 ? 'is' : 'are'} old and may belong to somebody else by now. ` : ''}Look into a hit before you block anything.`] : []),
    ...(screens ? ['Some addresses are only servers where the tool\'s screen was seen. That is no proof of an attack.'] : []),
    ...(o.way === 'lists' ? ['Paste this above your own query, and use the lists as in: | where RemoteIP in (Name_IPs)'] : ['Goes back 30 days. Tables that you don\'t have are skipped.']),
  ].map((x) => '// ' + x);
  const lets = l.map((x) => dynamic(nameOf(o.tool, x.kind), x.values));
  const asks = o.way === 'lists' ? [] : l.flatMap((x) => (o.way === 'defender' ? DEFENDER : SENTINEL)[x.kind](nameOf(o.tool, x.kind)));
  return { code: [...head, ...(asks.length ? ['let since = ago(30d);'] : []), ...lets, ...(asks.length ? [`union isfuzzy=true\n  ${asks.join(',\n  ')}\n| sort by Time desc`] : [])].join('\n') + '\n', values, lists: l, left, old };
}

// ---------- files ----------
const cell = (s: string) => { const t = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
export const WARN: Record<Flag, string> = {
  shared: 'Shared address: Tor, VPN, proxy or Cloudflare. Many innocent people use it too', real: 'Belongs to a real company and was abused', pattern: 'Only a pattern. Parts of it change', noisy: 'Common name. A search for it alone finds ordinary things',
  code: 'From the tool itself. A hit means that the tool runs here, or ran', public: 'A public tool that others use too',
};
export const csv = (rows: Row[], d: IocData, now: number) => ['indicator,type,tool,confidence,reported,last_seen,age,note,warning,compared_with_original,sources', ...rows.map((r) => [
  raw(r.v), r.k, r.f.map((t) => TOOLS[t]).join('; '), SURE[r.c], r.d ?? '', r.l ?? '', { new: 'recent', aging: 'getting old', old: 'old', unknown: 'date unknown', lasting: '' }[ageOf(r, now).age], r.n ?? '', (r.g ?? []).map((g) => WARN[g]).join('; '), r.h === 2 ? 'yes' : r.h === 1 ? 'sample' : 'no', r.s.map((i) => d.sources[i].u).join(' '),
].map((x) => cell(String(x))).join(','))].join('\r\n') + '\r\n';
