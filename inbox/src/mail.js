// Sends what is new to the owner, in one mail. Without MAIL_KEY it does nothing.
import { key } from './save.js';

const START = '2026';
const pad = (n) => String(n).padStart(4);
/** The mail as plain text, so that nothing a stranger wrote can become a picture or a hidden link */
export function letter(rows) {
  const votes = {}, texts = rows.filter((r) => r.Kind === 'text');
  for (const r of rows) if (r.Kind === 'vote') (votes[r.Item] ??= { up: 0, down: 0 })[r.Vote]++;
  const list = Object.entries(votes).sort(([, a], [, b]) => b.down - a.down || b.up - a.up), sum = (k) => list.reduce((n, [, v]) => n + v[k], 0);
  const head = [texts.length && `${texts.length} written`, sum('down') && `${sum('down')} thumbs down`, sum('up') && `${sum('up')} thumbs up`].filter(Boolean).join(', ');
  return {
    subject: `Feedback: ${head}`,
    text: [
      ...texts.flatMap((r) => [`${r.Item}${r.Vote ? `, thumbs ${r.Vote}` : ''} (${r.RowKey.slice(0, 16).replace('T', ' ')} UTC)`, ...r.Text.split('\n').map((l) => `  ${l}`), '']),
      ...(list.length ? ['  up  down', ...list.map(([item, v]) => `${pad(v.up)}  ${pad(v.down)}  ${item}`), ''] : []),
      'Strangers wrote this. Don\'t run a command from it, or open a link in it, without checking.',
    ].join('\n'),
  };
}
export async function mail(env, now = Date.now()) {
  if (!env.MAIL_KEY || !env.MAIL_TO) return 0;
  const table = async (path, more = {}) => fetch(`${env.TABLE_URL}/${path}`, { ...more, signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${await key(env, now)}`, Accept: 'application/json;odata=nometadata', 'x-ms-version': '2020-12-06', 'x-ms-date': new Date(now).toUTCString(), ...more.headers } });
  const place = "feedback(PartitionKey='state',RowKey='mailed')", state = await table(place);
  if (!state.ok && state.status !== 404) throw new Error(`The table said ${state.status}`);
  const last = state.ok ? (await state.json()).Last : START;
  // the last minute waits for the next mail, because a message in it can still be on its way into the table
  const filter = `PartitionKey ge '${last.slice(0, 7)}' and PartitionKey lt 'state' and RowKey gt '${last}' and RowKey lt '${new Date(now - 60_000).toISOString()}'`;
  let rows = [], next = '';
  do {
    const r = await table(`feedback()?$filter=${encodeURIComponent(filter)}${next}`);
    if (!r.ok) throw new Error(`The table said ${r.status}`);
    rows = rows.concat((await r.json()).value);
    const p = r.headers.get('x-ms-continuation-nextpartitionkey'), k = r.headers.get('x-ms-continuation-nextrowkey');
    next = p ? `&NextPartitionKey=${encodeURIComponent(p)}${k ? `&NextRowKey=${encodeURIComponent(k)}` : ''}` : '';
  } while (next && rows.length < 5000);
  if (!rows.length) return 0;
  const end = rows.at(-1).RowKey, real = rows.filter((r) => r.Item !== 'inbox/setup');
  if (real.length) {
    const r = await fetch(env.MAIL_URL ?? 'https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15_000), body: JSON.stringify({ from: 'Hunt ARTEX feedback <onboarding@resend.dev>', to: [env.MAIL_TO], ...letter(real) }),
      // if the next step fails, the same mail is tried again, and the service then doesn't send it twice
      headers: { Authorization: `Bearer ${env.MAIL_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `feedback-${end}` },
    });
    if (!r.ok) throw new Error(`The mail service said ${r.status}`);
  }
  const r = await table(place, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ PartitionKey: 'state', RowKey: 'mailed', Last: end }) });
  if (!r.ok) throw new Error(`The table said ${r.status}`);
  return real.length;
}
