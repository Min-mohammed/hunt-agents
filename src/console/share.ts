import { actionById, switchById } from './actions';
import { entityId, fullIds, getCase, halted, log, mergeCase, setCase } from './case';
import { isGuid, isIp } from './clues';
import { isDeviceId } from './isolate';
import { isKnown } from './safety';
import { STAGES } from './attacker';
import type { Call, Case, Cut, Entity, Finding, Kind, LogEvent, Mark, Step } from './types';

/** The case as a file. It holds names, results, changes and the timeline. It never holds the console's own tokens, or a secret that was pasted. The script of a deleted run command is in it, and that can hold a password. */
export const caseFile = (c: Case) => JSON.stringify(c, null, 1);

const arr = (x: unknown) => Array.isArray(x);
/** An undo can name something that Microsoft made during the cut, such as the policy of K1. Its ID goes in before the check, so the gate and the screen both see the request that undo sends. */
const named = (made: unknown) => (u: Call): Call => (typeof made === 'string' && typeof u?.u === 'string' ? { ...u, u: u.u.replaceAll('{id}', () => made) } : u);
/** A file can come from anywhere. Cuts that were only planned are dropped, and requests that this console would never make are taken out. The checks read a change back at its address, so one whose address isn't a path at Microsoft is dropped as well. */
const clean = (k: Cut): Cut => halted({ ...k, file: true, changes: k.changes.filter((x) => typeof x.call?.u === 'string' && x.call.u.startsWith('/')).map((x) => { const undo = x.undo?.map(named(k.results?.[x.id]?.made)); return { ...x, undo: undo?.every(isKnown) ? undo : undefined }; }) }, true);
const text = (o: unknown, ...keys: string[]) => !!o && typeof o === 'object' && keys.every((k) => typeof (o as Record<string, unknown>)[k] === 'string');
/** Every one of these is either missing or a text. The screen can't show anything else in their place. */
const maybe = (o: unknown, ...keys: string[]) => !!o && typeof o === 'object' && keys.every((k) => ['undefined', 'string'].includes(typeof (o as Record<string, unknown>)[k]));
const isTime = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(x) && !Number.isNaN(Date.parse(x));
const RESOURCE = /^\/subscriptions\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:\/(?!\.+(?:\/|$))[^/'"\\?#%<>\u0000-\u001f\u007f-\u009f]+)+$/i;
const isId = (x: string) => isGuid(x), isResource = (x: string) => RESOURCE.test(x);
/** What each kind of name is known by. This goes into queries and addresses, so it has to be exactly that. */
const REF: Record<Kind, (x: string) => boolean> = { user: isId, app: isId, mi: isId, ip: isIp, device: isDeviceId, vm: isResource, vault: isResource, storage: isResource, webapp: isResource, resource: isResource };
const isKind = (k: unknown): k is Kind => typeof k === 'string' && Object.hasOwn(REF, k);
const goodEntity = (e: Entity) => text(e, 'id', 'name', 'ref', 'added') && maybe(e, 'appId', 'checked') && isKind(e.kind) && REF[e.kind](e.ref) && e.id === entityId(e.kind, e.ref) && (!e.appId || isGuid(e.appId)) && ['confirmed', 'suspected', 'cleared'].includes(e.verdict)
  && arr(e.why) && e.why.every((x) => typeof x === 'string') && arr(e.facts) && e.facts.every((x) => arr(x) && x.length === 2 && x.every((y) => typeof y === 'string') && (x[0] !== 'Resource' || isResource(x[1])));
const goodLog = (e: LogEvent) => text(e, 'id', 'at', 'k', 't', 'who') && maybe(e, 'd', 'call', 'rid') && ['case', 'hunt', 'finding', 'board', 'cut', 'change', 'check', 'undo', 'watch', 'note'].includes(e.k);
const HASH = /^[0-9a-z]{1,16}$/, isMark = (x: unknown): x is Mark => x === 'mal' || x === 'sus';
const goodStep = (s: Step) => text(s, 'id', 'from', 'to', 'stage', 'text', 'who', 'ip', 'by') && maybe(s, 'hunt', 'src', 'mark') && isTime(s.from) && isTime(s.to) && typeof s.n === 'number' && typeof s.bad === 'number' && (s.mark === undefined || isMark(s.mark)) && arr(s.rows) && s.rows.every((x) => typeof x === 'string' && HASH.test(x)) && (STAGES as readonly string[]).includes(s.stage);
const goodFinding = (f: Finding) => text(f, 'hunt', 'at') && maybe(f, 'note', 'verdict') && ['sentinel', 'defender'].includes(f.src) && ['hit', 'none', 'blind', 'error'].includes(f.state) && typeof f.n === 'number' && arr(f.names) && f.names.every((x) => text(x, 'ref', 'name') && isKind(x.kind))
  && (f.table === undefined || (arr(f.table?.cols) && f.table.cols.every((x) => typeof x === 'string') && arr(f.table.rows) && f.table.rows.every((r) => !!r && typeof r === 'object')));
const isAction = (a: unknown) => typeof a === 'string' && (a.startsWith('switch:') ? Object.hasOwn(switchById, a.slice(7)) : Object.hasOwn(actionById, a));
/** A cut that isn't whole makes the file damaged, because a part of one could be taken for all of it. */
const goodCut = (k: Cut) => text(k, 'id', 'action', 'target', 't', 'ran') && maybe(k, 'feels', 'lands', 'leaves', 'planned', 'owner', 'state') && (k.warn === undefined || (arr(k.warn) && k.warn.every((x) => typeof x === 'string'))) && (k.checks === undefined || (arr(k.checks) && k.checks.every((x) => text(x, 't') && maybe(x, 'd'))))
  && arr(k.changes) && k.changes.every((x) => text(x, 'id', 't') && maybe(x, 'was', 'now', 'who')) && Object.values(k.results ?? {}).every((r) => maybe(r, 's', 'e', 'at', 'rid'));
/** A containment check from a file, or none if it isn't one. */
const ofProof = (c: Case): Pick<Case, 'proof' | 'answers'> => {
  const p = c.proof, good = text(p, 'at', 'who', 'since', 'of') && [p!.subs, p!.logs].every((l) => arr(l) && l.every((x) => typeof x === 'string')) && arr(p!.lines) && p!.lines.every((l) => text(l, 'id', 'at', 's', 't') && ['names', 'logs', 'time', 'people'].includes(l.at) && ['shut', 'open', 'look', 'blind', 'ask', 'wait'].includes(l.s) && [l.d, l.target, l.until].every((x) => x === undefined || typeof x === 'string'));
  return { proof: good ? p : undefined, answers: Object.fromEntries(Object.entries(c.answers ?? {}).filter(([, a]) => text(a, 'sig', 'why', 'who', 'at'))) };
};
export function openFile(raw: string, name: string): string {
  const mine = getCase();
  let c: Case;
  try { c = JSON.parse(raw); } catch { return `${name} isn’t a case file.`; }
  if (c?.v !== 1 || ![c.entities, c.findings, c.cuts, c.log, c.tasks, c.emergency].every(arr)) return `${name} isn’t a case file from this console.`;
  if (!mine) return 'Connect to the tenant first.';
  if (c.tenant !== mine.tenant) return `This case belongs to another tenant (${String(c.tenantName).slice(0, 80)}), so it wasn’t merged.`;
  // names, results and events that aren't what they should be are left out, and the reader is told how many
  const entities = c.entities.filter(goodEntity), findings = c.findings.filter(goodFinding), events = c.log.filter(goodLog), cuts = c.cuts.filter((k) => k?.ran && isAction(k.action)), tasks = c.tasks.filter((x) => text(x, 'id', 't', 'who')).map((x) => ({ ...x, done: x.done === true }));
  const steps = arr(c.steps) ? c.steps!.filter(goodStep) : undefined, iocs = arr(c.iocs) ? c.iocs!.filter((x) => typeof x === 'string' && x.length < 400).slice(0, 2000) : undefined, marks = c.marks && typeof c.marks === 'object' ? Object.fromEntries(Object.entries(c.marks).filter(([k, m]) => HASH.test(k) && isMark(m))) : undefined;
  const odd = (arr(c.steps) ? c.steps!.length - steps!.length : 0) + c.entities.length - entities.length + c.findings.length - findings.length + c.log.length - events.length + c.tasks.length - tasks.length + c.cuts.filter((k) => k?.ran).length - cuts.length;
  const known = new Set(mine.log.map((e) => e.id)), more = events.filter((e) => !known.has(e.id)).length;
  // emergency accounts protect people, so only the person at the keyboard names them
  const left = odd ? `${odd} ${odd === 1 ? 'entry wasn’t' : 'entries weren’t'} in order and ${odd === 1 ? 'was' : 'were'} left out.` : '';
  let all: Case;
  try {
    if (!cuts.every(goodCut)) throw new Error('A cut in it is damaged');
    all = mergeCase(mine, fullIds({ ...c, ...ofProof(c), opened: isTime(c.opened) ? c.opened : mine.opened, cutAt: isTime(c.cutAt) ? c.cutAt : undefined, emergency: [], entities, findings, steps, iocs, marks, log: events, tasks, cuts: cuts.map(clean) }));
  } catch { return `${name} is damaged, so nothing was merged.`; }
  setCase(all);
  log('case', `Merged the case file ${name}`, { d: `${more} new event${more === 1 ? '' : 's'}${odd ? `. ${left}` : ''}` });
  return [more ? `Merged. ${more} new event${more === 1 ? '' : 's'}.` : 'Merged. There was nothing new in it.', left].filter(Boolean).join(' ');
}
