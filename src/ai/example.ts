import { getCase } from '../console/case';
import { HUNTS } from '../console/hunts';
import type { Finding } from '../console/types';
import type { Ask, Brain } from './brains';
import { handle } from './facts';

/**
 * Answers written in advance for the practice case, so that every screen can be tried without an AI.
 * No AI runs here and nothing leaves the page. They go through the same tools and the same checks as a real one.
 */
const pause = (ms: number, s: AbortSignal) => new Promise<void>((ok, no) => { const t = setTimeout(ok, ms); s.addEventListener('abort', () => (clearTimeout(t), no(new DOMException('Stopped', 'AbortError'))), { once: true }); });
/** "@kv-bulk.1" becomes "F3.1" if that hunt found something, and is left out if it didn't */
const f = (hunt: string, src?: Finding['src']) => getCase()?.findings.find((x) => x.hunt === hunt && x.state === 'hit' && (!src || x.src === src));
const ref = (at: string) => { const [h, n] = at.split('.'), x = f(h); return x ? `${handle(x)}${n ? `.${n}` : ''}` : ''; };
const refs = (...l: string[]) => l.map(ref).filter(Boolean);
const text = (s: string) => s.replace(/ ?\[@([\w-]+(?:\.\d+)?)\]/g, (_, r: string) => (ref(r) ? ` [${ref(r)}]` : ''));
const waiting = (l: string[]) => l.filter((h) => HUNTS[h] && !getCase()?.findings.some((x) => x.hunt === h));

const AREAS = () => [
  { need: 'token-many-ips', title: 'They read secrets with a stolen machine token', sure: 'high', why: 'One token of id-app was used from its machine and from 198.51.100.24 within two minutes. The same identity then read 30 different secrets from three vaults with curl.', refs: refs('token-many-ips.1', 'kv-bulk.1', 'kv-scripted.1'), wrong_if: '198.51.100.24 turns out to be an address of your own, such as a build agent or a proxy.', hunts: ['kv-reads', 'hold-end', 'kv-denied', 'mi-federated'] },
  { need: 'sp-fail-success', title: 'contoso-deploy works for the attacker', sure: 'high', why: 'Three wrong secrets and then a working one, all from 198.51.100.24. Minutes later the app ran commands on six machines, and later it gave itself a credential and a role.', refs: refs('sp-fail-success.2', 'sp-new-source.1', 'run-fanout.1', 'cred-and-role.1'), wrong_if: 'The team that owns the pipeline moved it to a new network this morning and can prove it.', hunts: ['app-self-change', 'graph-suspects', 'footprint'] },
  { need: 'footholds', title: 'They built ways back in', sure: 'medium', why: 'The web server account on vm-web01 created a scheduled task and a service with names that look like Microsoft’s. A second app, svc-monitor, gave contoso-deploy its role back from the same address.', refs: refs('footholds.1', 'footholds.2', 'rbac-changes.1'), wrong_if: 'The task and the service came with a software rollout on that machine.', hunts: ['webshell-exec', 'webshell-write', 'undo-azure', 'new-methods'] },
  { need: 'session-replay', title: 'Somebody else is using Dana’s mailbox session', sure: 'medium', why: 'The session sess-7f21 of dana.reyes@contoso.com shows up on two networks with two browsers, and one of them is 198.51.100.24.', refs: refs('session-replay.1'), wrong_if: 'Dana was travelling and switched browsers, and 198.51.100.24 is a network she uses.', hunts: ['new-methods', 'client-timeline', 'device-code'] },
].filter((a) => f(a.need)).map(({ need: _, ...a }) => a);

const JUDGE: Record<string, [Finding['verdict'], string, string[], string[]]> = {
  'token-many-ips': ['real', 'One token was used from 10.1.0.4, where the machine is, and from two outside addresses within minutes. A managed identity token has no reason to leave its machine.', ['token-many-ips.1'], ['198.51.100.24', '198.51.100.99']],
  'kv-bulk': ['real', 'Thirty secrets from three vaults in 147 seconds. 203.0.113.20 is in the same row, and that is the address you work from, so this row mixes your own app with the attacker.', ['kv-bulk.1', 'trust-changes.1'], ['198.51.100.24']],
  'kv-scripted': ['real', 'curl asked eight vaults and was refused six times. No app of yours reads secrets with curl.', ['kv-scripted.1'], ['198.51.100.24']],
  'run-fanout': ['real', 'Seven commands on six machines in 26 minutes, by python-requests from 198.51.100.24. Your pipeline uses the same app, and from another network.', ['run-fanout.1', 'sp-new-source.1'], ['198.51.100.24', 'vm-web01']],
  'mint-ops': ['unsure', 'Row 1 is contoso-deploy from the attacker’s address. Row 2 is your own account from 203.0.113.20 on vm-batch01. If you ran that, only row 1 is the attacker.', ['mint-ops.1', 'mint-ops.2'], []],
  'sp-fail-success': ['real', 'Row 2 fails three times and then gets in, from 198.51.100.24. Row 1 never fails and comes from Microsoft’s own network, which fits a build service.', ['sp-fail-success.2', 'sp-fail-success.1'], ['198.51.100.24']],
  'sp-new-source': ['real', 'contoso-deploy asked for five different services in about a minute and a half, from a network it never used.', ['sp-new-source.1'], ['contoso-deploy', '198.51.100.24']],
  'cred-and-role': ['real', 'contoso-deploy added a credential and a role within four minutes. An app that changes its own access is rarely a pipeline.', ['cred-and-role.1'], ['contoso-deploy']],
  'rbac-changes': ['real', 'svc-monitor gave contoso-deploy a role after it had been taken away, and contoso-deploy deleted a lock. Both came from 198.51.100.24.', ['rbac-changes.1', 'rbac-changes.2'], ['198.51.100.24']],
  'list-keys': ['real', 'Keys of five storage accounts were pulled in 20 seconds. Whoever has them needs no sign-in any more.', ['list-keys.1'], ['198.51.100.24', 'stappprod']],
  'session-replay': ['real', 'One session, two networks, two browsers, and one of the networks is the attacker’s.', ['session-replay.1'], ['dana.reyes@contoso.com', '198.51.100.24']],
  'trust-changes': ['harmless', 'This is the emergency block that your own account turned on, from the address you work from.', ['trust-changes.1'], []],
  footholds: ['real', 'The web server account made a scheduled task and a service on vm-web01 in the same second. A web server has no reason to do either.', ['footholds.1', 'footholds.2'], ['vm-web01']],
  'imds-host': ['real', 'curl on vm-web02 asked for a vault token, started by PowerShell as SYSTEM. That is how the token was taken.', ['imds-host.1'], ['vm-web02']],
  'mass-delete': ['unsure', 'Look at who deleted what, and whether a change was planned.', ['mass-delete.1'], []],
};
const CUTS = () => ({
  names: [
    { name: 'contoso-deploy', why: 'It ran commands on six machines and changed its own access. As long as it works, it can undo every other cut.', refs: refs('run-fanout.1', 'cred-and-role.1'), who_notices: 'Deployments stop until the pipeline has a new secret.', need: 'sp-new-source' },
    { name: 'id-app', why: 'Its token is in the attacker’s hands and can’t be called back for about a day. What counts is what it may still open.', refs: refs('token-many-ips.1', 'kv-bulk.1'), who_notices: 'The app on vm-web01, vm-web02 and app-portal loses its secrets.', need: 'token-many-ips' },
    { name: 'svc-monitor', why: 'It gave contoso-deploy its role back. Cut it in the same window, or the first cut won’t last.', refs: refs('rbac-changes.1'), who_notices: 'Monitoring that signs in with it.', need: 'rbac-changes' },
    { name: 'dana.reyes@contoso.com', why: 'Her mailbox session is in use from the attacker’s address.', refs: refs('session-replay.1'), who_notices: 'Dana can’t work until she gets a new sign-in.', need: 'session-replay' },
    { name: 'stappprod', why: 'Its keys were pulled. A copied key works without any sign-in until it is replaced.', refs: refs('list-keys.1'), who_notices: 'Apps that still use the key.', need: 'list-keys' },
  ].filter((x) => f(x.need)).map(({ need: _, ...x }) => x),
  switches: [], not_yet: ['203.0.113.20: that is the address you work from. Blocking it would lock you out.', 'vm-web01: keep it running until its memory is saved. Cut it off the network instead of shutting it down.'],
  first: ['Name your emergency accounts.', 'Tell the owner of the pipeline that deployments will stop.', 'Take a disk snapshot of vm-web01.'],
});
type Call = [string, () => Record<string, unknown>];
const SCRIPT: Record<string, () => { calls: Call[]; say: string }> = {
  first: () => ({ calls: [['run_hunts', () => ({ hunts: ['token-many-ips', 'kv-bulk', 'kv-scripted', 'run-fanout', 'sp-fail-success', 'cred-and-role', 'session-replay', 'footholds'], why: 'They show a stolen token, secrets being read, commands on many machines and new ways back in.' })]], say: 'I would start with these eight. They cover the ways in that ARTEX runs have used most, and the damage that is hardest to undo.\n\nWhat made you look? If it was an alert about one app or one person, tell me the name, and I would start there instead.' }),
  focus: () => ({ calls: [['read_rows', () => ({ result: ref('kv-bulk') || ref('token-many-ips') || 'F1' })], ['suggest_focus', () => ({ areas: AREAS() })]], say: text('This looks like one attacker behind one address, **198.51.100.24**. They got into contoso-deploy with a client secret [@sp-fail-success.2], used it to run commands on your web servers [@run-fanout.1], and took the token of id-app from there [@token-many-ips.1].\n\nStart with the machine token. It can’t be called back, so what it opens has to be closed. Nobody has looked at pod, Kudu or proxy logs, because this workspace doesn’t collect them.') }),
  judge: () => ({ calls: [['suggest_verdicts', () => ({ items: [...new Set((getCase()?.findings ?? []).filter((x) => x.state === 'hit' && !x.verdict).map((x) => x.hunt))].filter((h) => JUDGE[h]).slice(0, 12).map((h) => { const [verdict, why, r, names] = JUDGE[h]; return { result: ref(h), verdict, why, refs: refs(...r), names }; }) })]], say: text('Almost everything here leads back to **198.51.100.24**. The one result I would call harmless is your own emergency block [@trust-changes.1].\n\nLook at the token first [@token-many-ips.1]. If you agree with that one, the vault reads follow from it.') }),
  one: () => ({ calls: [], say: '' }),
  cuts: () => ({ calls: [['search_playbook', () => ({ query: 'managed identity token stolen cut roles vault' })], ['suggest_cuts', CUTS]], say: text('Cut all of these in one window. An agent that loses contoso-deploy goes on with svc-monitor within seconds, and it has done that before [@rbac-changes.1].\n\nThis stops the stolen token, the app and the way back. It doesn’t stop secrets that were already read: every one of the 30 has to be changed where it was issued [@kv-bulk.1]. Right after the cut, check whether anything still signs in.') }),
  identities: () => ({ calls: [['read_rows', () => ({ result: ref('token-many-ips') || ref('kv-bulk') || 'F1' })], ['search_playbook', () => ({ query: 'managed identity token stolen remove roles detach' })], ['suggest_cuts', () => ({
    names: [
      { name: 'id-app', why: 'Its token was used from its machine and from two outside addresses, and then it read 30 secrets. It can change the resource group and read three vaults.', refs: refs('token-many-ips.1', 'kv-bulk.1'), who_notices: 'The app on vm-web01, vm-web02 and app-portal loses its secrets.', need: 'token-many-ips' },
      { name: 'vm-web02', why: 'curl asked for a vault token here, started by PowerShell as SYSTEM. As long as the attacker is on it, they can ask for a new one.', refs: refs('imds-host.1'), who_notices: 'One of the web servers goes offline.', need: 'imds-host' },
      { name: 'vm-web01', why: 'They ran commands on it and left a task and a service behind.', refs: refs('run-fanout.1', 'footholds.1'), who_notices: 'One of the web servers goes offline.', need: 'run-fanout' },
    ].filter((x) => f(x.need)).map(({ need: _, ...x }) => x),
    switches: [], not_yet: ['backup-agent: Azure’s own guest agent asked for its token on vm-batch01, which is normal.', 'id-deploy: it owns the subscription, but nothing ties it to the attacker so far. Hunt for it before you cut it.'], first: ['Save the memory of vm-web01 before it is cut off.'] })]], say: text('One for certain: **id-app** [@token-many-ips.1]. Its token works for about a day, wherever it is, and nobody can call it back. So take away what it opens, and cut off the machines that hand out new ones.\n\nDeleting the identity or revoking sessions wouldn’t stop the copy they have. Switch K5 isn’t worth it yet, because everything else that signs in with a machine identity would stop too.') }),
  missed: () => ({ calls: [['run_hunts', () => ({ hunts: waiting(['graph-burst', 'new-methods', 'kv-denied', 'blob-bulk-read', 'log-gap', 'webshell-exec', 'device-code', 'state-read']).slice(0, 6), why: 'They look at what the attacker would have done next with what they already hold.' })]], say: text('- **Nobody has looked at Kudu, web server or cluster logs.** The workspace doesn’t collect them, so app-portal and aks-prod are open questions and not clean.\n- **ivy.chen@contoso.com** signed in from the attacker’s address with the right password [@ioc-sweep.2], and isn’t on the board.\n- **Storage keys were pulled** [@list-keys.1]. Whether files were taken with them, nobody has asked.\n\nRun these hunts next.') }),
  iocs: () => ({ calls: [], say: '' }),
  after: () => ({ calls: [], say: text('These are in. Open the results and compare them with what you already know: the same address, **198.51.100.24**, ties most of them together.\n\nNext, ask me to go through the results with you.') }),
  free: () => ({ calls: [], say: 'These are examples that were written in advance, so I can’t answer that. Use the questions below, or connect an AI and ask it anything.' }),
};
export const example = (): Brain => ({
  label: 'Examples', model: 'written in advance', where: 'example', room: 100_000,
  async ask(a: Ask) {
    const run = async (name: string, input: Record<string, unknown>) => { await pause(500, a.signal); try { await a.tools.find((t) => t.name === name)?.run(input); } catch {} };
    if (a.task === 'second') {
      const n = (a.turns[0].text.split('\n\n# ')[0].match(/^\d+\. /gm) ?? []).length;
      await run('verdict', { items: Array.from({ length: n }, (_, i) => ({ n: i + 1, holds: /^\d+\. .*(?:They built ways back in|Result F\d+ is unclear)/.test(a.turns[0].text.split('\n').filter((l) => /^\d+\. /.test(l))[i]) ? 'partly' : 'yes', why: 'The rows say what is claimed.' })).map((x) => (x.holds === 'partly' ? { ...x, why: 'The rows show it happened. They don’t show who was behind the account.' } : x)) });
      return '';
    }
    let { calls, say } = (SCRIPT[a.task] ?? SCRIPT.free)();
    const said = a.turns.at(-1)!.text;
    if (a.task === 'one') {
      const h = Object.keys(HUNTS).find((x) => said.includes(`“${HUNTS[x].t}”`)) ?? '', j = JUDGE[h];
      if (j) { calls = [['read_rows', () => ({ result: ref(h) })], ['suggest_verdicts', () => ({ items: [{ result: ref(h), verdict: j[0], why: j[1], refs: refs(...j[2]), names: j[3] }] })]]; say = `${j[1]} [${ref(j[2][0])}]\n\n${j[0] === 'real' ? 'I would say yes, and put the names on the board.' : j[0] === 'harmless' ? 'I would call it harmless.' : 'I wouldn’t decide yet. Ask the person whose account it is.'}`; }
      else say = 'There is no example for this result. A real AI would read its rows here and tell you what speaks for the attacker and what speaks against.';
    }
    if (a.task === 'iocs') {
      const { readClues } = await import('../console/clues'), what = { ip: 'address', upn: 'person', guid: 'object id' } as Record<string, string>, kind = { vault: 'vault', storage: 'storage account', webapp: 'web app' } as Record<string, string>, body = said.split(/<data-\w+>/)[1] ?? '';
      const items = readClues(body).flatMap((c) => (c.k === 'ip' || c.k === 'upn' || c.k === 'guid' ? [{ value: c.v, what: what[c.k], why: 'Written in the text' }] : c.k === 'named' ? [{ value: c.v, what: kind[c.kind] ?? 'other', why: 'Written in the text' }] : c.k === 'word' && /[-\d]/.test(c.v) ? [{ value: c.v, what: 'other', why: 'Looks like a name' }] : []));
      calls = [['suggest_iocs', () => ({ items })]]; say = items.length ? 'This list was made by looking for shapes, not by reading. A real AI also tells the attacker’s values from yours, and finds the time.' : 'There is nothing in it that looks like an address, a name or an ID.';
    }
    for (const [name, input] of calls) { const i = input(); if (!Object.values(i).some((v) => Array.isArray(v) && !v.length) || name === 'suggest_cuts') await run(name, i); }
    for (let n = 0; n < say.length; ) { n = Math.min(say.length, n + 9); a.onText(say.slice(0, n)); await pause(16, a.signal); }
    return say;
  },
});
