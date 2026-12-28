import { clearParams, setParam } from '../state';
import { getCase } from './case';
import { getSession } from './session';
import type { Entity, Kind } from './types';

/** Puts the case into the playbook, so its scripts and queries carry the right names when somebody opens them from here. `other` is for a step about a person or an app that isn't on the board. */
export function fillIn(target?: string, other?: Pick<Entity, 'kind' | 'ref' | 'name' | 'appId'>) {
  const c = getCase(), me = getSession().api?.me;
  if (!c || !me) return;
  clearParams(); // nothing from an earlier case may stay in a script
  const e = c.entities.find((x) => x.id === target), set = (k: string, v?: string) => void (v && setParam(k, v));
  const one = (k: Kind): Entity | undefined => (e?.kind === k ? e : (c.entities.find((x) => x.kind === k && x.verdict === 'confirmed') ?? c.entities.find((x) => x.kind === k && x.verdict === 'suspected')));
  const fact = (x: Entity | undefined, name: string) => x?.facts.find(([k]) => k === name)?.[1], place = [e, one('vm'), one('vault'), one('storage'), one('webapp')].map((x) => x?.ref).find((r) => r?.startsWith('/subscriptions/'));
  set('TENANT_ID', me.tenant); set('RESPONDER_ID', me.id); set('BREAKGLASS_1', c.emergency[0]?.id); set('BREAKGLASS_2', c.emergency[1]?.id);
  set('SUB_ID', place?.split('/')[2]); set('RG', place?.split('/')[4]);
  const user = other?.kind === 'user' ? other : one('user'), app = other?.kind === 'app' ? other : one('app');
  set('USER_ID', user?.ref); set('USER_UPN', user?.name); set('SP_ID', app?.ref); set('APP_ID', app?.appId); set('MI_ID', one('mi')?.ref); set('UAMI_ID', fact(one('mi'), 'Resource')); set('ATTACKER_IP', one('ip')?.ref);
  set('VM', one('vm')?.name); set('KV', one('vault')?.name); set('SA', one('storage')?.name); set('WEBAPP', one('webapp')?.name);
  const t = (iso?: string) => iso?.slice(0, 19).replace('T', ' ');
  set('HUNT_START', t(c.from)); set('HUNT_END', t(c.to)); set('CUT_TIME', t(c.cutAt));
}
