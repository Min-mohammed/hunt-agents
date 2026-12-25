/**
 * The ways to reach an AI. Each one answers a question and may call the tools it was given, and nothing else.
 * There is no agent framework in here on purpose: those bring a terminal, files and the web, and none of that
 * belongs next to logs that an attacker can write into.
 */
export interface Tool {
  name: string;
  description: string;
  /** JSON Schema of the one object it takes */
  input: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
  run(input: Record<string, unknown>): Promise<string>;
}
export interface Turn { role: 'user' | 'assistant'; text: string }
export interface Ask { system: string; turns: Turn[]; tools: Tool[]; /** which question this is. Only the written examples look at it */ task: string; onText(all: string): void; /** something worth showing while it works */ note?(t: string): void; signal: AbortSignal; /** told what leaves this page, word for word */ sent(body: string): void }
/** here: on this computer. own: in the customer's own Azure. out: a company outside. claude: the account of whoever looks at this page inside Claude. example: no AI at all. */
export type Where = 'here' | 'own' | 'out' | 'claude' | 'example';
export interface Brain { label: string; model: string; where: Where; /** how many characters of the case it gets to read at once */ room: number; ask(a: Ask): Promise<string> }
export class AiError extends Error {
  override name = 'AiError';
  /** what the service answered with, and its own words */
  status?: number;
  why?: string;
  /** Claude's safeguards stopped it. That is something else than an error, and there is a way around it for people who do this work */
  safeguard?: boolean;
  constructor(text: string, more: Pick<AiError, 'status' | 'why' | 'safeguard'> = {}) { super(text); Object.assign(this, more); }
}
const TOO_BIG = /context.{0,20}(?:length|window|size)|too (?:long|large|many tokens)|maximum (?:context|prompt|input)|must be reduced|exceeds? the (?:limit|maximum|model)/i;
/** The case was more than this model can read at once, or more than the account may send in a minute */
export const tooBig = (e: unknown): boolean => e instanceof AiError && (TOO_BIG.test(e.why ?? '') || (e.status === 429 && /tokens per min/i.test(e.why ?? '')));

/** Rounds of tool calls for one question. After that it has to answer with what it has. */
const ROUNDS = 8;
const CUT = '\n\n(The answer was cut short. Ask for less at a time.)';

async function post(url: string, headers: Record<string, string>, body: unknown, a: Ask, name: string): Promise<Response> {
  const text = JSON.stringify(body);
  a.sent(text);
  let r: Response;
  for (let n = 0; ; n++) {
    try {
      r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: text, signal: a.signal, cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' });
    } catch (e) {
      if (a.signal.aborted) throw e;
      throw new AiError(`The browser couldn’t reach ${name}. ${/localhost|127\.0\.0\.1/.test(url) ? 'Is it running, and does it allow this page? Ollama: set OLLAMA_ORIGINS to this page’s address. LM Studio: turn on CORS.' : 'Check the address and your connection. This page can reach only the services it was built for.'}`);
    }
    if (![429, 500, 502, 503, 529].includes(r.status) || n >= 2 || (r.status === 429 && TOO_BIG.test(await r.clone().text().catch(() => '')))) break;
    await new Promise((ok) => setTimeout(ok, Math.min(20, Number(r.headers.get('retry-after')) || 2 * (n + 1)) * 1000));
    if (a.signal.aborted) throw new DOMException('Stopped', 'AbortError');
  }
  if (r.ok) return r;
  const raw = await r.text().catch(() => '');
  let why = raw;
  try { const j = JSON.parse(raw); why = j.error?.message ?? j.message ?? j.error ?? raw; } catch {}
  why = String(why).slice(0, 300);
  const say = /content[_ ]filter|content management policy|ResponsibleAI/i.test(raw) ? FILTER(name)
    : r.status === 401 || r.status === 403 ? `${name} refused the key. ${why}`
    : r.status === 404 ? `${name} doesn’t know this model or address. ${why}`
    : r.status === 429 ? `${name} asks you to slow down, or your limit there is used up. ${why}`
    : `${name} answered with an error (${r.status}). ${why}`;
  throw new AiError(say, { status: r.status, why });
}
const FILTER = (name: string) => `The content filter of ${name} stopped this. The logs of an attack set it off easily. Change the filter for this model there, or use another model.`;
/** Server-sent events, one data line at a time. A server that doesn't stream sends one JSON body instead. */
async function* events(r: Response): AsyncGenerator<string> {
  if (!/event-stream/.test(r.headers.get('content-type') ?? '')) { yield await r.text(); return; }
  const read = r.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await read.read();
    rest += value ?? '';
    const lines = rest.split(/\r?\n/);
    rest = done ? '' : lines.pop()!;
    for (const l of lines) if (l.startsWith('data:')) yield l.slice(5).trim();
    if (done) return;
  }
}
const parse = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
/** A tool that fails tells the AI why. It never ends the answer, and an unknown name runs nothing. */
async function call(tools: Tool[], name: string, input: Record<string, unknown>): Promise<{ text: string; bad: boolean }> {
  const t = tools.find((x) => x.name === name);
  if (!t) return { text: `There is no tool called ${name}. You have: ${tools.map((x) => x.name).join(', ')}.`, bad: true };
  try { return { text: await t.run(input), bad: false }; } catch (e) { return { text: `Error: ${e instanceof Error ? e.message : String(e)}`, bad: true }; }
}

// ---------- Anthropic ----------
const NOW = '2026-10-21'; // the version of the API that this was written for
export const anthropicHeaders = (key: string): Record<string, string> => ({ 'x-api-key': key, 'anthropic-version': NOW, 'anthropic-dangerous-direct-browser-access': 'true' });
/** Claude's safeguards can take defence for attack. Anthropic's advice is to ask another model then, and this is its list of which may follow which. */
const AFTER: [RegExp, string[]][] = [
  [/^claude-fable-5-2/, ['claude-fable-5-1', 'claude-opus-5', 'claude-opus-4-8']],
  [/^claude-fable-5/, ['claude-opus-5', 'claude-opus-4-8']],
  [/^claude-opus-5-6/, ['claude-opus-5-5', 'claude-opus-5', 'claude-opus-4-8']],
  [/^claude-opus-5-5/, ['claude-opus-5', 'claude-opus-4-8']],
  [/^claude-opus-5/, ['claude-opus-4-8']],
  [/^claude-sonnet-5-6/, ['claude-sonnet-5-5', 'claude-sonnet-5']],
  [/^claude-sonnet-5-5/, ['claude-sonnet-5']],
];
/** The ones that share the safeguards that just said no are left out */
const after = (model: string, about?: string) => (AFTER.find(([m]) => m.test(model))?.[1] ?? []).filter((m) => about !== 'cyber' || !/-5-[15]$/.test(m));
type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown; thinking?: string; signature?: string } & Record<string, unknown>;
export function anthropic(key: string, model: string): Brain {
  let stay: { model: string; until: number } | undefined; // the one that took over gets the next questions too
  return {
    label: 'Anthropic', model, where: 'out', room: 120_000,
    async ask(a) {
      const messages: { role: string; content: unknown }[] = a.turns.map((t) => ({ role: t.role, content: t.text }));
      let before = '', use = stay && Date.now() < stay.until ? stay.model : model, next: string[] | undefined, no: AiError | undefined;
      const move = () => { a.onText(before.trim()); const to = next!.shift(); if (!to) throw no!; a.note?.(`${use} declined, so ${to} gets the question`); use = to; };
      for (let n = 0; ; n++) {
        let r: Response;
        try {
          r = await post('https://api.anthropic.com/v1/messages', anthropicHeaders(key),
            { model: use, max_tokens: 32_000, stream: true, /* the same text goes along with every round of one answer, so it is kept there for a few minutes and costs a tenth */ system: [{ type: 'text', text: a.system, ...(a.tools.length > 1 ? { cache_control: { type: 'ephemeral' } } : {}) }], messages, ...(a.tools.length ? { tools: a.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input })), ...(n >= ROUNDS ? { tool_choice: { type: 'none' } } : {}) } : {}) }, a, 'Anthropic');
        } catch (e) {
          if (!no || !(e instanceof AiError) || ![400, 403, 404].includes(e.status ?? 0)) throw e;
          move(); n--; continue; // this key can't use that one
        }
        const blocks: Block[] = [], json: string[] = [];
        let stop = '', about: { category?: string | null; explanation?: string | null } | undefined;
        const text = () => blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
        for await (const line of events(r)) {
          const e = parse(line) as { type?: string; index: number; content_block: Block; delta: Record<string, string> & { stop_details?: typeof about }; error?: { message: string } };
          if (e.type === 'content_block_start') { blocks[e.index] = { ...e.content_block }; json[e.index] = ''; }
          else if (e.type === 'content_block_delta') {
            const b = blocks[e.index], d = e.delta;
            if (d.type === 'text_delta') { b.text = (b.text ?? '') + d.text; a.onText(before + text()); }
            else if (d.type === 'input_json_delta') json[e.index] += d.partial_json;
            else if (d.type === 'thinking_delta') b.thinking = (b.thinking ?? '') + d.thinking;
            else if (d.type === 'signature_delta') b.signature = (b.signature ?? '') + d.signature;
          } else if (e.type === 'content_block_stop' && blocks[e.index]?.type === 'tool_use') blocks[e.index].input = parse(json[e.index]);
          else if (e.type === 'message_delta') { stop = e.delta.stop_reason ?? stop; about = e.delta.stop_details ?? about; }
          else if (e.type === 'error') throw new AiError(`Anthropic stopped answering. ${e.error?.message ?? ''}`);
        }
        if (stop === 'refusal') { // what it had written so far doesn't count, and neither do its calls
          no = new AiError(`Claude declined to answer this. Its safeguards can take defence for attack.${about?.explanation ? ` It says: ${about.explanation}` : ''}`, { safeguard: true });
          next ??= after(use, about?.category ?? undefined);
          move(); n--; continue;
        }
        const said = blocks.filter(Boolean), uses = said.filter((b) => b.type === 'tool_use');
        // the limit holds even if the service pays no attention to it
        if (stop !== 'tool_use' || !uses.length || n >= ROUNDS) {
          if (use !== model) stay = { model: use, until: Date.now() + 36e5 };
          return (before + text()).trim() + (/^(max_tokens|model_context_window_exceeded)$/.test(stop) ? CUT : '');
        }
        before += text() ? text() + '\n\n' : '';
        // its own message goes back word for word, thinking included, or the service refuses the next round
        messages.push({ role: 'assistant', content: said });
        messages.push({ role: 'user', content: await Promise.all(uses.map(async (b) => { const x = await call(a.tools, b.name!, b.input as Record<string, unknown>); return { type: 'tool_result', tool_use_id: b.id, content: x.text, ...(x.bad ? { is_error: true } : {}) }; })) });
      }
    },
  };
}

// ---------- everything that speaks the OpenAI format ----------
interface Part { id: string; name: string; args: string }
export function openai(o: { base: string; key: string; model: string; label: string; where: Where; room: number; azure?: boolean }): Brain {
  const base = o.base.replace(/\/+$/, ''), headers: Record<string, string> = o.key ? (o.azure ? { 'api-key': o.key } : { authorization: `Bearer ${o.key}` }) : {};
  let native = true, stream = true;
  return {
    label: o.label, model: o.model, where: o.where, room: o.room,
    async ask(a) {
      if (!native && a.tools.length) return byText(a, (b) => run({ ...a, ...b, tools: [] }));
      try { return await run(a); } catch (e) {
        // some models can't call tools. They can still ask for one in writing
        if (!a.tools.length || !(e instanceof AiError) || tooBig(e) || !/tool|function/i.test(e.why ?? '')) throw e;
        native = false;
        return byText(a, (b) => run({ ...a, ...b, tools: [] }));
      }
    },
  };
  async function run(a: Ask): Promise<string> {
    const messages: Record<string, unknown>[] = [{ role: 'system', content: a.system }, ...a.turns.map((t) => ({ role: t.role, content: t.text }))];
    let before = '';
    for (let n = 0; ; n++) {
      const send = () => post(`${base}/chat/completions`, headers, { model: o.model, stream, messages, ...(a.tools.length ? { tools: a.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input } })), ...(n >= ROUNDS ? { tool_choice: 'none' } : {}) } : {}) }, a, o.label);
      // an account that isn't verified may use some models, but not have their answer in pieces
      const r = await send().catch((e) => { if (!stream || !/\bstream/i.test((e as AiError).why ?? '')) throw e; stream = false; return send(); });
      const parts: Part[] = [];
      let text = '', stop = '', no = '';
      for await (const line of events(r)) {
        if (line === '[DONE]') break;
        const j = parse(line) as { error?: { message?: string }; choices?: { finish_reason?: string; delta?: Msg; message?: Msg }[] }, ch = j.choices?.[0], d = ch?.delta ?? ch?.message;
        if (j.error) throw new AiError(`${o.label} stopped answering. ${j.error.message ?? ''}`);
        if (typeof d?.content === 'string' && d.content) { text += d.content; a.onText(before + text); }
        if (typeof d?.refusal === 'string') no += d.refusal;
        (d?.tool_calls ?? []).forEach((t, i) => { const p = (parts[t.index ?? i] ??= { id: '', name: '', args: '' }); p.id ||= t.id ?? ''; if (t.function?.name && p.name !== t.function.name) p.name += t.function.name; p.args += typeof t.function?.arguments === 'string' ? t.function.arguments : t.function?.arguments ? JSON.stringify(t.function.arguments) : ''; });
        stop = ch?.finish_reason ?? stop;
      }
      const uses = parts.filter((p) => p?.name).map((p, i) => ({ ...p, id: p.id || `call_${n}_${i}` }));
      if (!text && !uses.length && stop === 'content_filter') throw new AiError(FILTER(o.label));
      if (!text && !uses.length && no) throw new AiError(`${o.label} declined to answer this. ${no}`);
      if (!uses.length || n >= ROUNDS) return (before + text).trim() + (stop === 'length' ? CUT : stop === 'content_filter' ? '\n\n(Its content filter cut the answer off.)' : '');
      before += text ? text + '\n\n' : '';
      messages.push({ role: 'assistant', content: text || null, tool_calls: uses.map((p) => ({ id: p.id, type: 'function', function: { name: p.name, arguments: p.args || '{}' } })) });
      for (const x of await Promise.all(uses.map(async (p) => ({ role: 'tool', tool_call_id: p.id, content: (await call(a.tools, p.name, parse(p.args))).text })))) messages.push(x);
    }
  }
}
interface Msg { content?: string | null; refusal?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: unknown } }[] }

/** For an AI without tools: it writes a block, the page runs it, and the result comes back as the next message. */
async function byText(a: Ask, once: (b: { system: string; turns: Turn[]; onText: Ask['onText'] }) => Promise<string>): Promise<string> {
  const system = `${a.system}\n\nTOOLS\nYou can use the tools below. To use one, write only a block like this and stop:\n\`\`\`tool\n{"name": "run_hunts", "input": {"hunts": ["kv-bulk"]}}\n\`\`\`\nYou get the result in the next message. When you need nothing more, answer without a block.\n${a.tools.map((t) => `- ${t.name}: ${t.description} Input: ${JSON.stringify(t.input.properties)}`).join('\n')}`;
  const turns = [...a.turns], strip = (s: string) => s.replace(/```tool[\s\S]*?(```|$)/g, '').trim();
  let before = '';
  for (let n = 0; ; n++) {
    const text = await once({ system, turns, onText: (t) => a.onText(before + strip(t)) }), uses = [...text.matchAll(/```tool\s*([\s\S]*?)```/g)].map((m) => parse(m[1]) as { name?: string; input?: Record<string, unknown> }).filter((x) => x.name);
    if (!uses.length || n >= ROUNDS) return before + strip(text);
    before += strip(text) ? strip(text) + '\n\n' : '';
    turns.push({ role: 'assistant', text }, { role: 'user', text: (await Promise.all(uses.map(async (u) => `Result of ${u.name}:\n${(await call(a.tools, u.name!, u.input ?? {})).text}`))).join('\n\n') });
  }
}

// ---------- Claude, when this page is open inside Claude ----------
type Sample = ((input: { role: string; content: string }[], o: Record<string, unknown>) => Promise<{ text: string; truncated: boolean }>) & { limits(): Promise<{ tools?: { maxCount: number }; modelTiers?: string[] }> };
const SAID: Record<string, string> = { not_granted: 'You haven’t allowed this page to use Claude.', rate_limited: 'Claude asks this page to slow down. Wait a minute and try again.', session_expired: 'Sign in to Claude again.', sampling_disabled: 'Claude isn’t available to this page for your account.', prompt_too_large: 'That was too much to read at once. Ask about less.', empty_completion: 'Claude gave an empty answer. Ask for less at a time.', upstream_error: 'Claude couldn’t answer just now. Try again.' };
/** Picking values out of a text, or a second pair of eyes. The rest goes to the most capable model, because being right matters more than being quick. */
const EVERYDAY = new Set(['iocs', 'first', 'second', 'test']);
/** What a function of a page hands back may take 32 KB, counted as JSON */
const fit = (s: string) => { const size = () => new TextEncoder().encode(JSON.stringify(s)).length; while (size() > 31_000) s = s.slice(0, Math.floor(s.length * Math.min(0.95, 31_000 / size()))); return s; };
export async function claudeHere(): Promise<Brain | null> {
  const c = (window as { claude?: { use?: (n: string) => Promise<unknown> } }).claude, sample = c?.use ? ((await c.use('sample').catch(() => null)) as Sample | null) : null;
  if (!sample) return null;
  const lim = await sample.limits().catch(() => null), max = lim?.tools?.maxCount ?? 0;
  let easy = lim?.modelTiers && !lim.modelTiers.includes('complex') ? Infinity : 0; // until then, the everyday model gets every question
  const once = async (a: Ask, tools: Tool[]) => {
    const input = [{ role: 'user', content: a.system }, ...a.turns.map((t) => ({ role: t.role, content: t.text }))], modelTier = EVERYDAY.has(a.task) || Date.now() < easy ? 'default' : 'complex';
    a.sent(JSON.stringify(input));
    try {
      const r = await sample(input, { cache: false, modelTier, signal: a.signal, onText: (x: { text: string }) => a.onText(x.text), ...(tools.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input, execute: async (i: Record<string, unknown>) => fit(await t.run(i)) })) } : {}) });
      return r.text + (r.truncated ? CUT : '');
    } catch (e) {
      const x = e as { code?: string; message?: string; text?: string; reason?: string }, top = modelTier === 'complex';
      if (x.code === 'cancelled') throw new DOMException('Stopped', 'AbortError');
      if (x.code === 'upstream_error' && x.text) return x.text + CUT;
      if (x.code === 'refused') {
        a.onText(''); // what it had written so far was taken back
        if (top) easy = Date.now() + 36e5;
        throw new AiError(`Claude declined to answer this. Its safeguards can take defence for attack.${top ? ' Try again, and another Claude model gets the question.' : ''}`, { safeguard: true });
      }
      if (x.code === 'rate_limited' && x.reason === 'usage_limit') throw new AiError('You’ve reached the usage limit of your Claude account. It works again once that resets.');
      if (x.code === 'rate_limited' && top) easy = Date.now() + 6e5;
      throw new AiError(SAID[x.code ?? ''] ?? `Claude couldn’t answer. ${x.message ?? ''}`);
    }
  };
  return { label: 'Claude', model: 'your own account', where: 'claude', room: 90_000, ask: (a) => (a.tools.length && a.tools.length > max ? byText(a, (b) => once({ ...a, ...b }, [])) : once(a, a.tools)) };
}

/** Asks a service which models it has. An empty list means it didn't say. */
export async function models(url: string, headers: Record<string, string>): Promise<string[]> {
  const r = await fetch(url, { headers, cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit', signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new AiError(r.status === 401 || r.status === 403 ? 'It refused the key.' : `It answered with an error (${r.status}).`);
  const j = (await r.json()) as { data?: { id: string }[]; models?: { name: string }[] };
  return (j.data?.map((m) => m.id) ?? j.models?.map((m) => m.name) ?? []).filter((x) => !/embed|whisper|tts|dall-e|image|moderation|audio|realtime|transcribe|rerank/i.test(x)).sort();
}
