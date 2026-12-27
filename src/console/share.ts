import { fullIds, getCase, halted, log, mergeCase, setCase } from './case';
import { isKnown } from './safety';
import type { Call, Case, Cut } from './types';

/** The case as a file. It holds names, results, changes and the timeline. It never holds the console's own tokens, or a secret that was pasted. The script of a deleted run command is in it, and that can hold a password. */
export const caseFile = (c: Case) => JSON.stringify(c, null, 1);

const arr = (x: unknown) => Array.isArray(x);
/** An undo can name something that Microsoft made during the cut, such as the policy of K1. Its ID goes in before the check, so the gate and the screen both see the request that undo sends. */
const named = (made: unknown) => (u: Call): Call => (typeof made === 'string' && typeof u?.u === 'string' ? { ...u, u: u.u.replaceAll('{id}', () => made) } : u);
/** A file can come from anywhere. Cuts that were only planned are dropped, and requests that this console would never make are taken out. The checks read a change back at its address, so one whose address isn't a path at Microsoft is dropped as well. */
const clean = (k: Cut): Cut => halted({ ...k, file: true, changes: k.changes.filter((x) => typeof x.call?.u === 'string' && x.call.u.startsWith('/')).map((x) => { const undo = x.undo?.map(named(k.results?.[x.id]?.made)); return { ...x, undo: undo?.every(isKnown) ? undo : undefined }; }) }, true);
export function openFile(text: string, name: string): string {
  const mine = getCase();
  let c: Case;
  try { c = JSON.parse(text); } catch { return `${name} isn’t a case file.`; }
  if (c?.v !== 1 || ![c.entities, c.findings, c.cuts, c.log, c.tasks, c.emergency].every(arr)) return `${name} isn’t a case file from this console.`;
  if (!mine) return 'Connect to the tenant first.';
  if (c.tenant !== mine.tenant) return `This case belongs to another tenant (${String(c.tenantName).slice(0, 80)}), so it wasn’t merged.`;
  const known = new Set(mine.log.map((e) => e.id)), more = c.log.filter((e) => !known.has(e.id)).length;
  // emergency accounts protect people, so only the person at the keyboard names them
  let all: Case;
  try { all = mergeCase(mine, fullIds({ ...c, emergency: [], cuts: c.cuts.filter((k) => k.ran).map(clean) })); } catch { return `${name} is damaged, so nothing was merged.`; }
  setCase(all);
  log('case', `Merged the case file ${name}`, { d: `${more} new event${more === 1 ? '' : 's'}` });
  return more ? `Merged. ${more} new event${more === 1 ? '' : 's'}.` : 'Merged. There was nothing new in it.';
}
