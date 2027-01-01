import { ENVS, ENV_IDS, envsOf, pathOf, placeOf, scenariosOf, type Env } from './data';
import { split } from './menu';

// The search. It runs in the browser, over an index that scripts/compile.mjs makes. People type a question in their own words,
// so it leaves out the small words, knows everyday words for what the pages call by another name, and shows the pages that fit
// most of the words when none has them all. tests/menu.mjs asks it the questions of somebody who's new here.

/** One page as compile.mjs writes it. k: other names of the page, one on each line, b: its group, d: its description, s: its sections (address, title, text) */
export interface Entry { u: string; t: string; k: string; b: string; d: string; s: string[][] }
interface Section { a: string; t: string; x: string; low: string; lowx: string }
export interface Row { u: string; env: Env[]; title: string; names: string[]; low: string; crumb: string[]; secs: Section[] }
export interface Hit { r: Row; secs: { s: Section; n: number }[] }

/** The name first, then the code of a kill switch. The number of an attack says nothing in a list of results. */
const nameOf = (title: string) => { const { t, code } = split(title); return code && /^[A-Z]/.test(code) ? `${t} (${code})` : t; };
const placeName = (u: string) => (envsOf(u).length === 1 ? [ENVS[envsOf(u)[0]].t] : []);
export const rowsOf = (list: Entry[]): Row[] => list.map((e) => ({
  // several places have a page of the same name, so the place goes in front
  u: e.u, env: envsOf(e.u), title: nameOf(e.t), names: [e.t, ...e.k.split('\n')].flatMap((x) => [x, split(x).t]).map((x) => x.toLowerCase()), low: [e.t, e.k, ...placeName(e.u)].join(' ').toLowerCase(), crumb: [...placeName(e.u), e.b],
  secs: [{ a: '', t: '', x: e.d, low: '', lowx: e.d.toLowerCase() }, ...e.s.map(([a, t, x]) => ({ a, t, x, low: t.toLowerCase(), lowx: x.toLowerCase() }))],
}));

/** Words that say nothing about the answer. The attacker is one of them: every page here is about the attacker. */
const SMALL = new Set("a about all an attacker attackers hacker hackers and any anybody anyone are as at be been being but by can come could did do does doing for from get gets got had has have he her here him his how i if in into is it it's its just know like make makes may me mean means might my need of off on one or our out over own please right say see she should so some somebody somebody's someone someone's something tell than that the their them then there these they thing things this those to too us want was way we went were what what's when where which while who who's whose why will with would you your".split(' '));
/** Things people say in two words, and the single word that stands for them below. */
const SAY: [RegExp, string][] = [
  // “am I hacked” asks for the first check. “We are hacked” doesn't ask, and gets the first 15 minutes
  [/\b(?:(?:check|see|find out|tell|know) )?(am i|are we|was i|were we|have (i|we) been|(if|whether|think) (i|we)(['’]ve| have)?( am| are| was| were| been)?|if (my|our) [\w ]+ (is|are|was|were|got)) (being |already )?(hacked|infected|compromised|breached|attacked)\b/g, 'first-check'],
  [/\b(do|does|did) (i|we|my \w+|our \w+) have (artex|artx)\b|\b(is|was) (artex|artx) (here|in|on|inside)\b.*$|\b(detect|detecting|find|finding|spot|look for|check for|scan for|scan|hunt|hunt for|hunting|hunting for) (artex|artx)\b|^how (do|can|would) (i|we) (know|tell|check)\W*$/g, 'first-check'],
  [/\b(get|getting) rid of\b|\b(clean|cleaning) ?-?(up|out)\b|\b(delete|erase|kick out|clean) (artex|artx|the malware|malware|the virus|virus)\b/g, 'remove'],
  [/\b(remove|uninstall|eradicate)( it| them| artex| artx)? (from|on|in|off) (my|our|the|a|all) (computers?|pcs?|laptops?|systems?|servers?|network|company|environment|tenant)\b/g, '$1$2'],
  [/\bindicators? of compromise\b/g, 'iocs'], [/\bblock(ing)? (the |an |its |their |all )?(ips?|ip address(es)?|address(es)?)\b/g, 'block-ip'], [/\breport (it |this )?to (the )?(authorities|police|fbi|cisa|government)\b/g, 'police'], [/\b(logged|signed|broke|got) into (my|our)\b/g, 'hacked'],
  [/\b(who (do|can|should) (i|we) (call|contact|ask)|phone number|get help|need help)\b/g, 'call'], [/\bsmall (business|company|shop|office)\b/g, 'small-business'], [/\b(is (it|this)|for) free\b/g, 'free'],
  [/\bwho (made|makes|built|wrote|created|runs|owns|is behind) (this|it|the site|hunt agents|hunt artex)\b.*$/g, 'author'], [/\bis (this|it) (from|by|made by|built by|owned by) microsoft\b.*$/g, 'author'],
  [/\b(log|logs|logged|logging|sign|signs|signed|signing)[ -]?(in|ins|on|ons)\b/g, 'sign-in'], [/\b(log|logs|logged|logging|sign|signs|signed|signing)[ -]?(out|off)\b/g, 'sign-out'],
  [/\b(?:log|sign|kick|throw|lock) (everyone|everybody|them|him|her|all users|all|users) (?:out|off)\b/g, 'sign-out $1'],
  [/\b(turn|turned|turning|shut|shutting|switch|switched|switching) (it |them |everything |all )?(off|down)\b/g, '$2switch-off'], [/\b(really |all )?(gone|out)\b(?=[ ?]*$)/g, 'gone'],
  [/\b(2fa|(two|2|multi|second)[ -]?(factor|step)( authentication| verification)?)\b/g, 'mfa'], [/\bazure ad\b/g, 'entra'], [/\bon[ -]prem(ises|ise)?\b/g, 'on-premises'], [/\bactive directory\b/g, 'domain'],
];
/** Everyday words, short forms and names of products, and what the pages say. */
const ALSO: Record<string, string[]> = {};
for (const [words, say] of [
  ['sign-in login logins logon', ['sign-in', 'signed in', 'sign in', 'signs in']], ['sign-out logout logoff', ['sign everyone out', 'signed out', 'sign out', 'signs out']], ['switch-off disable disabled deactivate deactivated', ['switch off', 'switched off', 'block', 'shut']], ['gone', ['really out', 'left behind']],
  ['hacker hackers hacked intruder criminal criminals', ['attacker', 'attack']], ['attacked attacking', ['attack']], ['virus malware trojan backdoor', ['hidden page', 'leftover', 'web shell', 'malware']], ['remove removing removal uninstall uninstalling eradicate eradication cleanup', ['remove', 'take out', 'delete']], ['ioc iocs indicator indicators', ['trace', 'names it goes by', 'indicator']], ['police fbi', ['police']], ['evidence forensics forensic', ['proof', 'evidence', 'save']], ['persistence', ['leftover', 'left behind', 'way back']], ['antivirus', ['security product', 'defender']], ['wordpress php joomla drupal', ['php', 'web site', 'web server']], ['ransomware encrypted wiped erased destroyed', ['deleted', 'delete', 'hypervisor']], ['stolen stole theft steal copied', ['stolen', 'leaked', 'copied']], ['leak leaks', ['leaked']],
  ['website websites webpage webserver', ['web site', 'web server', 'web app', 'web page']], ['computer computers pc laptop laptops server servers vm vms', ['machine']], ['employee employees staff colleague colleagues person people', ['user']], ['permission permissions rights access', ['role', 'rights', 'access']], ['vendor vendors partner partners', ['supplier', 'organization']],
  ['cost costs money invoice expensive', ['bill']], ['mail email emails', ['mailbox', 'mail']], ['file files document documents', ['files', 'storage', 'shares']], ['sql postgres mysql cosmos', ['database']], ['restore restored reopen reverse', ['undo', 'back to normal', 'open again']], ['mfa otp authenticator', ['mfa', 'multifactor', 'second factor']],
  ['admin admins', ['administrator']], ['taken', ['takes over', 'taken over', 'takeover', 'stolen']], ['msi mi', ['managed identity']], ['spn sp', ['service principal']], ['ga', ['global administrator']], ['aks k8s', ['kubernetes']], ['amazon', ['aws']], ['gcloud google', ['google cloud']], ['webshell webshells', ['web shell', 'hidden page']], ['shutdown', ['lockdown', 'shut']], ['dcsync', ['domain controller']], ['prt', ['primary refresh']], ['imds', ['metadata']], ['keyvault', ['key vault']], ['runcommand', ['run command']], ['pim', ['eligible']],
  ['ad', ['active directory']], ['dc dcs', ['domain controller']], ['gpo gpos', ['group policy']], ['adcs pki', ['certificate']], ['laps', ['local administrator']], ['onprem premises', ['on-premises']], ['tier0 t0', ['tier 0']], ['rmm', ['remote support']], ['viewstate machinekey machinekeys', ['machine key']],
] as [string, string[]][])
  for (const w of words.split(' ')) ALSO[w] = say;
/** Pages that should come first for a word, whatever their text says. Somebody who types “contain” wants the ways to contain. @ stands for a place that every environment has. */
const START: Record<string, string[]> = {};
for (const [words, ids] of [
  ['first-check infected compromised scan scanner', ['@check', 'recognize', 'hunts']], ['remove removing removal uninstall uninstalling eradicate eradication cleanup disinfect', ['remove', 'sweep', '@prove']], ['artex artx', ['artex', 'questions']], ['splunk elastic elasticsearch sigma crowdstrike siem', ['recognize']], ['ioc iocs indicator indicators trace traces hash hashes feed blocklist', ['iocs', 'recognize', 'remove']],
  ['call phone police fbi authorities authority cert csirt insurance insurer', ['first15']], ['evidence forensics forensic proof', ['remove', '@first15']], ['persistence backdoor leftover leftovers', ['sweep', 's20', 'remove']], ['manager management boss developer developers role roles small-business', ['roles']], ['checklist', ['before', 'roles', '@first15']], ['print printing pdf paper offline', ['start']], ['email mail mailbox inbox', ['s11', 'sweep']], ['block-ip', ['questions', 'iocs', 'recognize']], ['free price', ['start', 'author']], ['malware virus antivirus trojan', ['questions', 'remove']],
  ['start new begin beginner help guide overview home', ['start', 'words']], ['word words glossary meaning dictionary explain explained', ['words']], ['attack attacks scenario scenarios', ['scenarios', '@products']], ['hacked breach breached emergency urgent under now attacked', ['@first15', 'kill']], ['ready prepare preparation before', ['before', '@prepare']], ['about author authors creator maker', ['author']], ['recover restore after undo normal reopen', ['recover', '@prove']], ['gone', ['@prove', 'sweep']],
  ['search searches hunt hunts log logs query queries find look', ['hunts']], ['alert alerts alarm detection detections', ['@detections', 'hunts']],
  ['contain containment containing stop cut block isolate', ['@first15', 'kill', 'lists']], ['list lists csv upload bulk script scripts powershell', ['lists']], ['vault vaults keyvault keyvaults', ['vault']], ['kill switch switches', ['kill']], ['lockdown lock everything', ['@lockdown', 'kill']], ['on-premises premises domain', ['onprem', 'd10']], ['krbtgt golden kerberos', ['d3']], ['tier tier0 t0', ['tier0', 'onprem']], ['agents agentic copilot', ['k4']], ['iis nemesiis nemesis', ['s21']], ['adf factory datafactory', ['s22']], ['prevent prevention harden hardening baseline', ['before']], ['vpn remote', ['x1', 'xs4']], ['firewall', ['x1', 'other']], ['linux', ['onprem-check', 'x3', 'x1']], ['vcenter hypervisor vmware esxi', ['x4', 'xs5']], ['github gitlab pipeline', ['x5', 'xs1']], ['okta', ['xs2', 'other']], ['aws amazon', ['aws', 'aws-first15']], ['gcp gcloud google', ['gcp', 'gcp-first15']], ['azure entra', ['cloud', 'first15']], ['code source repo repository trust open', ['source']],
] as const)
  for (const w of words.split(' ')) START[w] = [...ids];
const startOf = (w: string, e: Env) => (START[w] ?? []).flatMap((id) => (id[0] === '@' ? (placeOf(e, id.slice(1))?.path ?? []) : pathOf(id)));

const wordStart = (text: string, w: string) => {
  for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) if (i === 0 || /[^a-z0-9]/.test(text[i - 1])) return i;
  return -1;
};
const has = (text: string, w: string) => (wordStart(text, w) >= 0 ? 2 : text.includes(w) ? 1 : 0);
/** passwords → password, deleted → delet, which is also in delete and deletes */
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s)$/, '') : w);
/** What to look for, for every word that counts: the word itself, its stem, and what the pages say instead */
function wordsOf(q: string): string[][] {
  let low = q.toLowerCase().replace(/[’]/g, "'");
  for (const [from, to] of SAY) low = low.replace(from, to);
  const all = [...new Set(low.split(/[\s,;?!"()]+/).map((w) => w.replace(/^[.:'-]+|[.:'-]+$/g, '')).filter((w) => w.length > 1 || /\d/.test(w)))];
  const main = all.filter((w) => !SMALL.has(w));
  return (main.length ? main : all).slice(0, 8).map((w) => [...new Set([w, stem(w), ...(ALSO[w] ?? [])])]);
}
/** The words to underline in the answers, so without the small ones */
export const marksOf = (q: string) => wordsOf(q).flat().filter((w) => w.length > 1 && !w.includes(' ')).join(' ');
/** The questions that ask for a meaning */
const ASKS = /^\s*(what(?:'s|’s| is| are| does)|meaning|define|explain)\b/i;
export function find(rows: Row[], q: string, here: Env = 'azure', max = 9): Hit[] {
  const words = wordsOf(q);
  if (!words.length) return [];
  const grade = (get: (w: string) => number) => {
    let sum = 0, met = 0;
    for (const list of words) {
      const s = Math.max(...list.map(get));
      if (s) { met++; sum += s; }
    }
    return { sum, met };
  };
  const plain = words.map((w) => w[0]).join(' '), number = plain.match(/^(?:scenario|attack) (\d+)$/);
  const word = rows.find((r) => r.u === pathOf('words'))?.secs.find((s) => s.low && [plain, stem(plain)].some((x) => s.low === x || s.low.split(', or ').includes(x)));
  const exact = q.trim().toLowerCase();
  const lead = [
    ...rows.filter((r) => r.names.includes(exact)).sort((a, b) => +b.env.includes(here) - +a.env.includes(here)).map((r) => r.u),
    ...(word && ASKS.test(q) ? [pathOf('words')] : []),
    ...(number ? [here, ...ENV_IDS].flatMap((e) => scenariosOf(e).find((p) => split(p.nav).code === number[1])?.path ?? []).slice(0, 1) : []),
    ...(words.every(([w]) => START[w]) ? [...words].sort((a, b) => +/^art/.test(a[0]) - +/^art/.test(b[0])).flatMap(([w]) => startOf(w, here)) : []),
  ];
  const found = rows.map((r) => {
    const title = grade((w) => has(r.low, w) * 12);
    const secs = r.secs.map((s) => ({ s, ...grade((w) => Math.max(has(s.low, w) * 6, has(s.lowx, w), has(r.low, w) * 2)) })).filter((x) => x.met);
    const met = Math.max(title.met, ...secs.map((x) => x.met)), best = secs.filter((x) => x.met === met).sort((a, b) => b.sum - a.sum);
    const first = lead.indexOf(r.u), total = (title.met === met ? title.sum : 0) + (best[0]?.sum ?? 0) + Math.min(best.length, 4) * 0.4 + (r.u.startsWith('/hunts/') ? 0 : 1.5) + (r.env.includes(here) ? 3 : 0);
    return { r, secs: best.map(({ s, sum }) => ({ s, n: sum })), met: first >= 0 ? 99 : met, total: first >= 0 ? -first : total + (word && r.u === pathOf('words') ? 24 : 0) };
  }).filter((x) => x.met).sort((a, b) => b.met - a.met || b.total - a.total);
  // the pages with every word, or else the ones that come closest
  const full = found.filter((x) => x.met >= words.length);
  return (full.length > 2 ? full : found.filter((x) => x.met * 2 >= words.length)).slice(0, max);
}
/** The piece of the text around the first word that was found */
export function snippet(x: string, low: string, q: string) {
  const at = Math.max(0, ...wordsOf(q).flat().map((w) => wordStart(low, w)).filter((i) => i >= 0).slice(0, 1));
  const from = at < 50 ? 0 : x.indexOf(' ', at - 40) + 1;
  return (from ? '… ' : '') + x.slice(from, from + 130).replace(/\s\S*$/, '') + (from + 130 < x.length ? ' …' : '');
}
