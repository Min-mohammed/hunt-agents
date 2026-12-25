import { getCase, log, mergeCase, setCase } from './case';
import { isKnown } from './safety';
import type { Case, Cut } from './types';

/** The case as a file. It holds names, results, changes and the timeline. It never holds a token or a secret, because the case doesn't. */
export const caseFile = (c: Case) => JSON.stringify(c, null, 1);

const arr = (x: unknown) => Array.isArray(x);
/** A file can come from anywhere. Cuts that were only planned are dropped, and requests that this console would never make are taken out. */
const clean = (k: Cut): Cut => ({ ...k, file: true, changes: k.changes.map((x) => ({ ...x, undo: x.undo?.every(isKnown) ? x.undo : undefined })) });
export function openFile(text: string, name: string): string {
  const mine = getCase();
  let c: Case;
  try { c = JSON.parse(text); } catch { return `${name} isn’t a case file.`; }
  if (c?.v !== 1 || ![c.entities, c.findings, c.cuts, c.log, c.tasks, c.emergency].every(arr)) return `${name} isn’t a case file from this console.`;
  if (!mine) return 'Connect to the tenant first.';
  if (c.tenant !== mine.tenant) return `This case belongs to another tenant (${String(c.tenantName).slice(0, 80)}), so it wasn’t merged.`;
  const known = new Set(mine.log.map((e) => e.id)), more = c.log.filter((e) => !known.has(e.id)).length;
  // emergency accounts protect people, so only the person at the keyboard names them
  setCase({ ...mergeCase(mine, { ...c, emergency: [], cuts: c.cuts.filter((k) => k.ran).map(clean) }) });
  log('case', `Merged the case file ${name}`, { d: `${more} new event${more === 1 ? '' : 's'}` });
  return more ? `Merged. ${more} new event${more === 1 ? '' : 's'}.` : 'Merged. There was nothing new in it.';
}
