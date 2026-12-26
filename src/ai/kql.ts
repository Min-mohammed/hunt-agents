import { tablesOf, type Sources } from '../console/hunts';

/**
 * A query that an AI wrote is read here before anybody can run it. Reading this tenant's logs is all it may do.
 * The words are looked for in the query as written and with its comments taken out, so neither hides the other.
 * A name can also stand in brackets and quotes, where it can be spelled in many ways. No tested hunt calls a function like that, so it is refused.
 */
const NEVER: [RegExp, string][] = [
  [/\bexternal_?data\b|\bexternal_table\b/i, 'It would fetch something from the internet'],
  [/\bhttp_request(_post)?\b|\b(sql|mysql|postgresql|cosmosdb_sql|azure_digital_twins_query)_request\b/i, 'It would call another service'],
  [/(?:\b|\[\s*["'])(cluster|database|workspace|app|adx|arg|resource|macro-expand)(?:["']\s*\])?\s*\(/i, 'It would read outside this workspace'],
  [/\bevaluate\s+(?:hint\.\S+\s+)?(python|r)\b/i, 'It would run code'],
  [/\bentity_group\b/i, 'It would read outside this workspace'],
  [/(?:^|[;\n])\s*\.\s*[a-z]/i, 'It is a command and not a query'],
];
/** Looked for only where every quoted text is emptied, because there every spelling looks the same */
const HIDDEN: [RegExp, string][] = [
  [/\[\s*(?:[a-z]*@?""\s*)+\]\s*\(/i, 'It hides the name of a function'],
  // these work on the rows they are given. Every other one is refused, because some call other services
  [/\bevaluate\b(?!\s+(?:hint\.[\w.]+\s*=\s*\w+\s+)*(?:bag_unpack|pivot|narrow|autocluster|basket|diffpatterns|ipv4_lookup|ipv6_lookup|sequence_detect)\s*\()/i, 'It uses a plugin that isn’t on the list of safe ones'],
];
/** Kusto ends a line, and a comment, at more characters than a newline, and skips some that nobody can see. What is checked here is also what is sent. */
const plain = (q: string) => q.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[^\S\n\t ]|[\p{Cf}\x00-\x08\x0e-\x1f\x7f-\x9f]/gu, ' ');
/** The query with comments gone and every quoted text emptied */
export const bare = (q: string): string => read(q).text;
function read(q: string): { text: string; /** a quote that isn't closed on its line, so nobody can say where the text in it ends */ open: boolean } {
  let out = '', open = false;
  for (let i = 0; i < q.length; ) {
    if (q.startsWith('//', i)) { while (i < q.length && q[i] !== '\n') i++; continue; }
    const long = ['```', '~~~'].find((x) => q.startsWith(x, i));
    if (long) { const e = q.indexOf(long, i + 3); open ||= e < 0; out += '""'; i = e < 0 ? q.length : e + 3; continue; }
    const ch = q[i];
    if (ch !== '"' && ch !== "'") { out += ch; i++; continue; }
    const raw = q[i - 1] === '@';
    let j = i + 1;
    while (j < q.length && q[j] !== '\n' && (q[j] !== ch || (raw && q[j + 1] === ch))) j += (!raw && q[j] === '\\') || (raw && q[j] === ch) ? 2 : 1;
    if (q[j] !== ch) open = true;
    out += '""'; i = j + 1;
  }
  return { text: out, open };
}
const uncommented = (q: string) => { let out = ''; for (const line of q.split('\n')) { const b = bare(line), cut = line.indexOf('//'); out += (cut >= 0 && !/["']/.test(line.slice(0, cut)) ? line.slice(0, cut) : b.length < line.length && cut >= 0 ? b : line) + '\n'; } return out; };
const LIMIT = 200;
/** The query ends at the limit, and that many rows came back. So there may be more. */
export const atLimit = (kql: string, rows: number) => rows === LIMIT && new RegExp(`\\|\\s*take\\s+${LIMIT}\\s*$`, 'i').test(kql);
export interface Checked { kql: string; /** why it can't run */ stop?: string; notes: string[] }
export function checkKql(raw: string, side: 'sentinel' | 'defender', src: Sources | null): Checked {
  const kql = plain(raw).replace(/^\s*```\w*\n?|\n?```\s*$/g, '').trim(), { text: b, open } = read(kql), notes: string[] = [];
  if (!b.trim()) return { kql, stop: 'There is no query in it', notes };
  if (kql.length > 20_000) return { kql, stop: 'It is too long', notes };
  for (const text of [kql, uncommented(kql), b]) for (const [r, why] of NEVER) if (r.test(text)) return { kql, stop: why, notes };
  if (open) return { kql, stop: 'It has a quote that is never closed', notes };
  for (const [r, why] of HIDDEN) if (r.test(b)) return { kql, stop: why, notes };
  if (side === 'sentinel' && !src?.use) return { kql, stop: 'There is no Sentinel workspace to run it in', notes };
  if (side === 'defender' && src && !src.defender) return { kql, stop: 'Defender XDR doesn’t answer here', notes };
  if (side === 'sentinel' && src && !src.unread) {
    const own = new Set([...b.matchAll(/\blet\s+(\w+)\s*=/gi)].map((m) => m[1])), first = b.split(';').map((s) => s.trim()).filter((s) => s && !/^(let|set|declare)\b/i.test(s)).map((s) => /^([A-Z]\w+)\s*(?:$|\||\n)/.exec(s)?.[1]).filter((x): x is string => !!x && !own.has(x));
    const gone = [...new Set([...tablesOf(kql), ...first])].filter((t) => !src.tables.has(t));
    if (gone.length) notes.push(`${gone.join(' and ')} ${gone.length > 1 ? 'hold' : 'holds'} no data in this workspace.`);
  }
  if (/\b(search|find)\b/i.test(b.split('|')[0]) || /\bunion\s+(?:\w+\s*=\s*\w+\s+)*\*/i.test(b)) notes.push('It searches every table, so it can take minutes.');
  const steps = b.split('|'), chart = /^\s*render\b/i.test(steps.at(-1) ?? '');
  // render has to be the last step, so nothing may follow it. The rows are shown as a table here, so the chart is left out
  if (chart) { steps.pop(); const cut = kql.replace(/\s*\|\s*render\s+\w+(?:\s+with\s*\([^|]*\)|\s+kind\s*=\s*\w+)?\s*;?\s*$/i, ''); if (cut !== kql) return checkKql(cut, side, src); }
  const capped = /^\s*(take|limit|top|count|summarize)\b/i.test(steps.at(-1) ?? '') || /\|\s*(take|limit|top)\s+\d+/i.test(b);
  if (capped) return { kql, notes };
  if (chart) return { kql, notes: [...notes, 'It has no limit on rows.'] };
  return { kql: `${kql.replace(/;\s*$/, '')}\n| take ${LIMIT}`, notes: [...notes, `Shows at most ${LIMIT} rows.`] };
}
