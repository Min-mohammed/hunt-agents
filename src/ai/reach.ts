import hosts from './hosts.json';
import { AiError, tooBig, anthropic, anthropicHeaders, models, openai, type Brain } from './brains';

declare const __AI_HOSTS__: string[];
/** Where this page may send a question. The browser enforces the same list. */
export const HOSTS: string[] = [...hosts, ...(typeof __AI_HOSTS__ === 'undefined' ? [] : __AI_HOSTS__)];
export function allowed(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  return HOSTS.some((h) => { const [scheme, host, port] = /^(https?):\/\/([^:/]+)(?::(.+))?$/.exec(h)!.slice(1); return u.protocol === scheme + ':' && (host.startsWith('*.') ? u.hostname.endsWith(host.slice(1)) : u.hostname === host) && (port === '*' || u.port === (port ?? '')); });
}
export type Way = 'here' | 'azure' | 'anthropic' | 'openai' | 'other';
export interface Form { way: Way; base: string; key: string; model: string }
/** The address people copy out of a portal, in the shape the service wants */
export function baseOf(f: Form): string {
  if (f.way === 'openai') return 'https://api.openai.com/v1';
  if (f.way === 'anthropic') return 'https://api.anthropic.com/v1';
  const t = f.base.trim().replace(/\/+$/, ''), full = /^https?:\/\//i.test(t) ? t : `${f.way === 'here' ? 'http' : 'https'}://${t}`;
  if (f.way === 'azure') { try { return `${new URL(full).origin}/openai/v1`; } catch { return full; } }
  return full.replace(/\/chat\/completions$/, '').replace(/^(https?:\/\/[^/]+)$/, '$1/v1');
}
const headers = (f: Form): Record<string, string> => (f.way === 'anthropic' ? anthropicHeaders(f.key.trim()) : f.way === 'azure' ? { 'api-key': f.key.trim() } : f.key.trim() ? { authorization: `Bearer ${f.key.trim()}` } : {});
export const askModels = (f: Form) => models(`${baseOf(f)}/models${f.way === 'anthropic' ? '?limit=100' : ''}`, headers(f));
export function build(f: Form, room?: number): Brain {
  const key = f.key.trim(), model = f.model.trim(), base = baseOf(f), at = (() => { try { return new URL(base).host; } catch { return base; } })();
  if (f.way === 'anthropic') return anthropic(key, model);
  return openai({ base, key, model, azure: f.way === 'azure', where: f.way === 'here' ? 'here' : f.way === 'azure' ? 'own' : 'out', label: f.way === 'openai' ? 'OpenAI' : f.way === 'azure' ? 'Azure OpenAI' : f.way === 'here' ? `Your computer, ${at}` : at, room: room ?? (f.way === 'here' ? 40_000 : 110_000) });
}
/** Looks like a log, because IDs, times and addresses take a model more room than prose of the same length */
function filler(size: number): string {
  let x = 7, t = '';
  const some = (n: number) => (x = (x * 48271) % 2147483647) % n;
  for (let i = 1; t.length < size; i++) t += `Line ${i}, 2026-12-${10 + some(14)} ${10 + some(13)}:${10 + some(49)}: the app ${(some(2147483647) + 268435456).toString(16)} read a secret from a vault and came from 10.${some(200)}.${some(200)}.${some(200)}. Nothing to see here, please read on to the next line.\n`;
  return t.slice(0, size);
}
const WORDS = ['harbor', 'walnut', 'lantern', 'meadow', 'copper', 'violet'];
/**
 * A small test before anybody relies on it: does it answer, does it use a tool, and does it see everything it is sent?
 * A model with too little room drops the start of a long text without a word, which would be the rules and half of the case.
 */
export async function tryOut(f: Form, signal: AbortSignal): Promise<{ brain: Brain; note?: string }> {
  const word = WORDS[Math.floor(Math.random() * WORDS.length)];
  const once = async (brain: Brain, size: number) => {
    let got = '';
    const text = await brain.ask({ system: 'You are being tested. Do exactly what the message says.', task: 'test', signal, sent: () => {}, onText: () => {}, turns: [{ role: 'user', text: `The word is ${word}.\n${filler(size)}\nCall the tool "ready" with the word that stands in the very first line of this message. Then answer with OK.` }], tools: [{ name: 'ready', description: 'Takes the word from the first line.', input: { type: 'object', properties: { word: { type: 'string' } }, required: ['word'] }, run: async (i) => { got = String(i.word ?? ''); return 'Thank you.'; } }] });
    return { tool: got.toLowerCase().includes(word), said: text.toLowerCase().includes(word), got };
  };
  if (f.way !== 'here') {
    const b = build(f), r = await once(b, 0);
    return { brain: b, note: r.tool ? undefined : 'It answers, but it didn’t use the tool it was given. Suggestions may not show up. Try a larger model.' };
  }
  // what is sent is the case, about seven thousand characters that describe the tools, and then what the tools find: up to half as much again
  for (const room of [40_000, 24_000]) {
    const b = build(f, room), r = await once(b, room * 1.5 + 8000).catch((e) => { if (tooBig(e)) return null; throw e; });
    if (r?.tool) return { brain: b, note: room < 40_000 ? 'It can read only a little at a time, so it sees fewer rows at once. Give the model more context, 32,000 tokens or more, and connect again.' : undefined };
    if (r?.said && !r.got) return { brain: b, note: 'It answers, but it didn’t use the tool it was given. Suggestions may not show up. Try a model that was made for tools.' };
  }
  throw new AiError('It answers, but it doesn’t see the start of a longer text. Its context is too small, so it would miss half of your case without telling you. Give the model 32,000 tokens or more and try again.');
}
