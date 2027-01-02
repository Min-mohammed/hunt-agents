import { cell } from './big';
import { HUNTS } from './hunts';
import { MANY } from './actions';
import { live } from './case';
import { GROUPS, answerTo, linesOf, target, verdict, word } from './proof';
import type { Case, Cut } from './types';

const t = (iso: string) => iso.slice(0, 16).replace('T', ' ');
const KIND = { user: 'user account', app: 'app', mi: 'managed identity', ip: 'address', device: 'device', vm: 'virtual machine', vault: 'key vault', storage: 'storage account', webapp: 'web app', resource: 'Azure resource' } as const;
export const kindName = (k: keyof typeof KIND) => KIND[k];
const join = (l: string[]) => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const held = (c: Cut) => c.state === 'done' && c.checks.length > 0 && c.checks.every((x) => x.ok !== false);
/** Nothing was seen to be wrong, but not everything is known to be gone: a right was left open on purpose, or something couldn’t be read back. */
export const unsure = (c: Cut) => held(c) && c.checks.some((x) => x.ok === null);
/** In place, and every check said yes. Only this may be called checked. */
export const sure = (c: Cut) => held(c) && !unsure(c);
const checked = (c: Cut) => (!c.checks.length ? 'Not checked' : !held(c) ? 'Did not hold' : c.checks.every((x) => x.ok === null) ? 'Couldn’t be checked' : unsure(c) ? 'Held, with something left open or unclear' : 'Held');

/** A message for people who don't read logs. It says only what the case can back up. */
export function statusUpdate(c: Case, by: string, nextInMinutes = 60): string {
  const bad = c.entities.filter((e) => e.verdict === 'confirmed' && e.kind !== 'ip'), open = c.entities.filter((e) => e.verdict === 'suspected' && !e.caution && e.kind !== 'ip').length, safe = c.entities.filter((e) => e.caution && e.verdict !== 'confirmed' && c.cuts.some((x) => x.target === e.id && x.ran && x.state !== 'undone'));
  const ran = c.cuts.filter((x) => x.ran && x.state !== 'undone'), good = ran.filter(held), half = good.filter(unsure).length, broke = ran.filter((x) => !held(x)), told = good.filter((x) => x.feels && !/^Nobody/.test(x.feels)), kinds = [...new Set(told.map((x) => x.action))];
  const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  // several cuts of one kind read as one line, with the name of what was cut in front of who notices
  const feels = kinds.flatMap((k) => { const l = told.filter((x) => x.action === k); return l.length > 2 && MANY[k] ? [`${MANY[k](l.length)}: ${low(l[0].feels)}`] : l.map((x) => `${x.t}: ${low(x.feels)}`); });
  const lines = [
    `Update, ${t(new Date().toISOString())} UTC: ${c.name}`, '',
    bad.length ? `The attacker has reached ${join(bad.slice(0, 6).map((e) => `the ${KIND[e.kind]} ${e.name}`))}${bad.length > 6 ? ` and ${bad.length - 6} more` : ''}.` : 'We are still working out what the attacker reached. Nothing is confirmed yet.',
    ran.length ? `At ${t(c.cutAt ?? ran[0].ran!)} UTC we cut their access: ${good.length - half} of ${ran.length} cuts are in place and checked.${half ? ` In ${half} ${good.length > half ? 'more' : half === 1 ? 'cut' : 'cuts'}, something is still open or couldn’t be checked.` : ''}` : 'We haven’t cut their access yet.',
    ...(safe.length ? [`${join(safe.slice(0, 6).map((e) => `The ${KIND[e.kind]} ${e.name}`)).replace(/ The /g, ' the ')}${safe.length > 6 ? ` and ${safe.length - 6} more` : ''} ${safe.length === 1 ? 'was' : 'were'} cut to be safe. We have no proof that the attacker used ${safe.length === 1 ? 'it' : 'them'}.`] : []),
    ...(broke.length ? [`Not in place yet: ${join(broke.slice(0, 5).map((x) => x.t.toLowerCase()))}.`] : []),
    ...(feels.length ? ['', 'What people will notice:', ...feels.slice(0, 10).map((x) => `- ${x}`), ...(feels.length > 10 ? [`- and ${feels.length - 10} more changes`] : [])] : []),
    ...(open ? ['', `${open} more ${open === 1 ? 'name is' : 'names are'} under suspicion and being checked.`] : []),
    '', `Next update by ${t(new Date(Date.now() + nextInMinutes * 60_000).toISOString())} UTC, even if nothing has changed.`, ...(by ? [by] : []),
  ];
  return lines.join('\n');
}
export const timelineCsv = (c: Case) => ['Time (UTC),Who,Kind,What,Detail,Request,Request ID', ...c.log.map((e) => [e.at.slice(0, 19).replace('T', ' '), e.who, e.k, e.t, e.d ?? '', e.call ?? '', e.rid ?? ''].map(cell).join(','))].join('\r\n');
export const indicatorsCsv = (c: Case) => ['Type,Value,Name,Verdict,Why,First seen in the case (UTC)', ...c.entities.map((e) => [KIND[e.kind], e.ref, e.name, e.verdict, e.why.join('; '), t(e.added)].map(cell).join(','))].join('\r\n');
/** Whoever is in the tenant chooses the names in it. In a report they are words, and never a link, a picture or a piece of a web page. */
const md = (s: string) => String(s).replace(/[\\`|[\]]/g, '\\$&').replace(/&(?=#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/[\s\u0085]+/g, ' ');
const proofMd = (c: Case): string[] => {
  const v = verdict(c), p = c.proof;
  if (!v || !p) return [];
  return ['## Is it contained?', '', `**${md(v.t)}.** ${md(v.d)}`, '', `Checked at ${t(p.at)} UTC by ${md(p.who)}. Subscriptions: ${md(p.subs.join(', ')) || 'none'}. Logs: ${md(p.logs.join(', ')) || 'none'}.`, '', '| What | Name | Result | Detail |', '| --- | --- | --- | --- |',
    ...GROUPS.flatMap(([k]) => linesOf(c).filter((l) => l.at === k)).map((l) => { const a = answerTo(c, l); return `| ${md(l.t)} | ${md(target(c, l)?.name ?? '')} | ${word(l)}${a ? ', settled by a person' : ''} | ${md([l.d, a && `${a.who}: ${a.why}`].filter(Boolean).join('. '))} |`; }), ''];
};
export function reportMarkdown(c: Case): string {
  const hits = c.findings.filter((f) => f.verdict === 'real'), blind = c.findings.filter((f) => f.state === 'blind' || f.state === 'error');
  return [
    `# ${md(c.name)}`, '', `Tenant: ${md(c.tenantName)}. Opened ${t(c.opened)} UTC.${c.cutAt ? ` Access cut from ${t(c.cutAt)} UTC.` : ''}${c.demo ? ' **Practice case with made-up data.**' : ''}`, '',
    '## Compromised or suspected', '', '| Kind | Name | Verdict | Why |', '| --- | --- | --- | --- |', ...c.entities.map((e) => `| ${KIND[e.kind]} | ${md(e.name)} | ${e.caution && e.verdict === 'suspected' ? 'cut to be safe' : e.verdict} | ${md(e.why.join('; '))} |`), '',
    '## What the hunts showed', '', ...(hits.length ? hits.map((f) => `- **${HUNTS[f.hunt].t}** (${f.src === 'sentinel' ? 'Sentinel' : 'Defender XDR'}): ${f.n} rows`) : ['Nothing marked as real.']), '',
    ...(blind.length ? ['Not checked, because the data isn’t there or the query failed:', '', ...blind.map((f) => `- ${HUNTS[f.hunt].t} (${f.src === 'sentinel' ? 'Sentinel' : 'Defender XDR'}): ${md(f.note ?? '')}`), ''] : []),
    ...(c.steps?.length ? ['## What the attacker did', '', '| Time (UTC) | Stage | What happened | Identity | Address | Mark | Log rows |', '| --- | --- | --- | --- | --- | --- | --- |', ...c.steps.map((s) => `| ${s.from.slice(0, 19).replace('T', ' ')} | ${s.stage} | ${md(s.text)} | ${md(s.who)} | ${md(s.ip)} | ${s.mark === 'mal' ? 'Malicious' : s.mark === 'sus' ? 'Suspicious' : ''} | ${s.n || 'Added by hand'} |`), ''] : []),
    '## What was changed', '', '| Cut | State | Changes | Checked |', '| --- | --- | --- | --- |', ...c.cuts.filter((x) => x.ran).map((x) => `| ${md(x.t)} | ${x.state} | ${live(x).length} | ${checked(x)} |`), '',
    ...proofMd(c),
    '## Timeline', '', '| Time (UTC) | Who | What | Detail |', '| --- | --- | --- | --- |', ...c.log.map((e) => `| ${e.at.slice(0, 19).replace('T', ' ')} | ${md(e.who)} | ${md(e.t)} | ${md(e.d ?? '')} |`), '',
  ].join('\n');
}
