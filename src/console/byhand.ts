import type { Case } from './types';

/** What still has to be done by a person, because a browser can't do it or shouldn't. Each one opens the step in the playbook that shows how. */
export interface Hand { id: string; t: string; why: string; page: [string, string]; target?: string }
export function byHand(c: Case): Hand[] {
  const out: Hand[] = [];
  for (const e of c.entities.filter((x) => x.verdict === 'confirmed')) {
    const add = (id: string, t: string, why: string, page: string, step: string) => out.push({ id: `${id}:${e.id}`, t, why, page: [page, step], target: e.id });
    if (e.kind === 'vault') add('secrets', `Replace every secret in ${e.name}`, 'Copies the attacker took still work. No cut reaches them.', 's1', 'rotate');
    const isolated = c.cuts.some((k) => k.id === `device-isolate:${e.id}` && k.ran && k.state !== 'undone' && k.checks.length > 0 && k.checks.every((x) => x.ok));
    if (e.kind === 'device') add('foot', `Look for what they left on ${e.name}`, 'Tunnels, tasks, keys and services that let them back in, once the device is released.', 's20', 'hosts');
    if (e.kind === 'vm') {
      if (!isolated) add('isolate', `Isolate ${e.name} in Defender for Endpoint`, 'It cuts connections that are already open, which a network rule doesn’t.', 's18', 'isolate');
      add('disk', `Copy the disk of ${e.name}`, 'Do this before anyone rebuilds or cleans it.', 's18', 'evidence');
      add('foot', `Look for what they left on ${e.name}`, 'Tunnels, tasks, keys and services that let them back in.', 's20', 'hosts');
    }
    if (e.kind === 'user') {
      add('methods', `Remove sign-in methods they added to ${e.name}`, 'A new phone or passkey lets them back in after the reset.', 's11', 'methods');
      add('devices', `Disable devices they registered as ${e.name}`, 'A device of their own can sign in again once the account is back on.', 's11', 'devices');
    }
    if (e.kind === 'app') add('leak', `Find where the secret of ${e.name} leaked, and replace it there`, 'Pipelines and servers need the new one. The leak has to be closed first.', 's2', 'rotate');
    if (e.kind === 'storage') add('data', `Check what left ${e.name}`, 'It decides who has to be told.', 's7', 'data');
    if (e.kind === 'webapp') add('settings', `Replace the secrets in the settings of ${e.name}`, 'Anyone who was in Kudu could read all of them.', 's4', 'rotate');
  }
  return out;
}
