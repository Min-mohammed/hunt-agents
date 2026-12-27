// What the inbox takes, and what it writes down. No name, no address and no browser details: only what is in "row" below.
export const BYTES = 12_000;
const MAX = 2000, PER_MINUTE = 60;
const ITEM = /^[a-z0-9][a-z0-9-]{0,79}\/[a-z0-9][a-z0-9-]{0,79}$/;
/** Characters that can't be seen, or that turn text around, have no place in a message that somebody reads in a terminal */
export const clean = (s) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').trim();

let token = { value: '', until: 0 }, minute = 0, count = 0;
/** Azure gives the function a key for its own table, for about a day. There is no password or key in the settings. */
export async function key(env, now) {
  if (token.until > now + 300_000) return token.value;
  const r = await fetch(`${env.IDENTITY_ENDPOINT}?resource=${encodeURIComponent('https://storage.azure.com/')}&api-version=2019-08-01`, { headers: { 'X-IDENTITY-HEADER': env.IDENTITY_HEADER }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`No key for the table: ${r.status}`);
  const a = await r.json();
  token = { value: a.access_token, until: Number(a.expires_on) * 1000 };
  return token.value;
}

/** Answers with the number of an HTTP status. Everything but 204 means that nothing was kept. */
export async function save({ origin, type, body }, env, now = Date.now()) {
  if (!(env.ALLOWED_ORIGINS ?? '').split(',').includes(origin)) return 403;
  if (!/^application\/json\b/i.test(type ?? '')) return 415;
  if (Buffer.byteLength(body) > BYTES) return 413;
  let x;
  try { x = JSON.parse(body); } catch { return 400; }
  if (!x || typeof x !== 'object' || typeof x.item !== 'string' || !ITEM.test(x.item)) return 400;
  if (x.vote !== undefined && x.vote !== 'up' && x.vote !== 'down') return 400;
  if (x.text !== undefined && (typeof x.text !== 'string' || x.text.length > MAX)) return 400;
  const text = clean(x.text ?? '');
  if (!text && !x.vote) return 400;
  // only one copy of this function ever runs, so this limit holds for everybody together
  const m = Math.floor(now / 60_000);
  if (m !== minute) (minute = m), (count = 0);
  if (++count > PER_MINUTE) return 429;

  const at = new Date(now).toISOString();
  const row = { PartitionKey: at.slice(0, 7), RowKey: `${at}-${crypto.randomUUID().slice(0, 8)}`, Item: x.item, Kind: text ? 'text' : 'vote', ...(x.vote && { Vote: x.vote }), ...(text && { Text: text }) };
  const r = await fetch(`${env.TABLE_URL}/feedback`, {
    method: 'POST', body: JSON.stringify(row), signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${await key(env, now)}`, 'Content-Type': 'application/json', Accept: 'application/json;odata=nometadata', Prefer: 'return-no-content', 'x-ms-version': '2020-12-06', 'x-ms-date': new Date(now).toUTCString() },
  });
  if (!r.ok) throw new Error(`The table said ${r.status}`);
  return 204;
}
