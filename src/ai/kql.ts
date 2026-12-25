import { tablesOf, type Sources } from '../console/hunts';

/**
 * A query that an AI wrote is read here before anybody can run it. Reading this tenant's logs is all it may do.
 * The words are looked for in the query as written and with its comments taken out, so neither hides the other.
 */
const NEVER: [RegExp, string][] = [
  [/\bexternal_?data\b|\bexternal_table\b/i, 'It would fetch something from the internet'],
  [/\bhttp_request(_post)?\b|\b(sql|mysql|postgresql|cosmosdb_sql|azure_digital_twins_query)_request\b/i, 'It would call another service'],
  [/(?:\b|\[\s*["'])(cluster|database|workspace|app|adx|arg|resource|macro-expand)(?:["']\s*\])?\s*\(/i, 'It would read outside this workspace'],
  [/\bevaluate\s+(?:hint\.\S+\s+)?(python|r)\b/i, 'It would run code'],
  [/(?:^|[;\n])\s*\.\s*[a-z]/i, 'It is a command and not a query'],
];
/** The query with comments gone and every quoted text emptied */
export function bare(q: string): string {
  let out = '';
  for (let i = 0; i < q.length; ) {
    if (q.startsWith('//', i)) { while (i < q.length && q[i] !== '\n') i++; continue; }
    if (q.startsWith('```', i)) { const e = q.indexOf('```', i + 3); out += '""'; i = e < 0 ? q.length : e + 3; continue; }
    const ch = q[i];
    if (ch !== '"' && ch !== "'") { out += ch; i++; continue; }
    const raw = q[i - 1] === '@';
    let j = i + 1;
    while (j < q.length && q[j] !== '\n' && (q[j] !== ch || (raw && q[j + 1] === ch))) j += (!raw && q[j] === '\\') || (raw && q[j] === ch) ? 2 : 1;
    out += '""'; i = j + 1;
  }
  return out;
}
const uncommented = (q: string) => { let out = ''; for (const line of q.split('\n')) { const b = bare(line), cut = line.indexOf('//'); out += (cut >= 0 && !/["']/.test(line.slice(0, cut)) ? line.slice(0, cut) : b.length < line.length && cut >= 0 ? b : line) + '\n'; } return out; };
export interface Checked { kql: string; /** why it can't run */ stop?: string; notes: string[] }
export function checkKql(raw: string, side: 'sentinel' | 'defender', src: Sources | null): Checked {
  const kql = raw.replace(/^\s*```\w*\n?|\n?```\s*$/g, '').trim(), b = bare(kql), notes: string[] = [];
  if (!b.trim()) return { kql, stop: 'There is no query in it', notes };
  if (kql.length > 20_000) return { kql, stop: 'It is too long', notes };
  for (const text of [kql, uncommented(kql), b]) for (const [r, why] of NEVER) if (r.test(text)) return { kql, stop: why, notes };
  if (side === 'sentinel' && !src?.use) return { kql, stop: 'There is no Sentinel workspace to run it in', notes };
  if (side === 'defender' && src && !src.defender) return { kql, stop: 'Defender XDR doesn’t answer here', notes };
  if (side === 'sentinel' && src) {
    const own = new Set([...b.matchAll(/\blet\s+(\w+)\s*=/gi)].map((m) => m[1])), first = b.split(';').map((s) => s.trim()).filter((s) => s && !/^(let|set|declare)\b/i.test(s)).map((s) => /^([A-Z]\w+)\s*(?:$|\||\n)/.exec(s)?.[1]).filter((x): x is string => !!x && !own.has(x));
    const gone = [...new Set([...tablesOf(kql), ...first])].filter((t) => !src.tables.has(t));
    if (gone.length) notes.push(`${gone.join(' and ')} ${gone.length > 1 ? 'hold' : 'holds'} no data in this workspace.`);
  }
  if (/\b(search|find)\b/i.test(b.split('|')[0]) || /\bunion\s+(?:\w+\s*=\s*\w+\s+)*\*/i.test(b)) notes.push('It searches every table, so it can take minutes.');
  const last = b.split('|').at(-1) ?? '';
  const capped = /^\s*(take|limit|top|count|summarize)\b/i.test(last) || /\|\s*(take|limit|top)\s+\d+/i.test(b);
  return { kql: capped ? kql : `${kql.replace(/;\s*$/, '')}\n| take 200`, notes };
}
