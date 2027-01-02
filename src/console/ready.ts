import { azureRoles, groupsOf, myReach } from './actions';
import { ApiError, explain, list, subNames, type Api, type Door } from './api';

/** One thing a responder has to be able to do, and whether this account can. null means we couldn't tell. */
export interface Can { t: string; ok: boolean | null; d: string }

const ENTRA: Record<string, string> = {
  '62e90394-69f5-4237-9190-012177145e10': 'Global Administrator', 'fe930be7-5e62-47db-91af-98c3a49a38b1': 'User Administrator', '7be44c8a-adaf-4e2a-84d6-ab2649e08a13': 'Privileged Authentication Administrator',
  '9b895d92-2cd3-44c7-9d02-a6ac2d5ea5c3': 'Application Administrator', '158c047a-c907-4556-b7ef-446551a6b5f7': 'Cloud Application Administrator', 'e8611ab8-c189-46e8-94e1-60213ab1f814': 'Privileged Role Administrator',
  'b1be1c3e-b65d-4f19-8427-f6fa0d97feb9': 'Conditional Access Administrator', '194ae4cb-b126-40b2-bd5b-6091b380977d': 'Security Administrator',
};
const AZURE: Record<string, string> = { '8e3af657-a8ff-443c-a75c-2fe8c4bcb635': 'Owner', '18d7d88d-d35e-4fb5-a5c3-7773c20a72d9': 'User Access Administrator', 'b24988ac-6180-42a0-ab88-20f7382dd24c': 'Contributor' };
/** The first role in each list is the one to ask for. Global Administrator covers all of them. */
const NEED: [string, string[]][] = [
  ['Lock out people', ['User Administrator', 'Privileged Authentication Administrator']],
  ['Lock out administrators', ['Privileged Authentication Administrator']],
  ['Disable apps and delete their secrets', ['Cloud Application Administrator', 'Application Administrator']],
  ['Remove administrator roles, and freeze new apps and approvals', ['Privileged Role Administrator']],
  ['Block sign-ins for the whole tenant', ['Conditional Access Administrator', 'Security Administrator']],
  ['Shut out other tenants', ['Security Administrator']],
];
const last = (id: string) => id.split('/').pop()!.toLowerCase();
interface Member { '@odata.type'?: string; roleTemplateId?: string }

export async function checkReady(api: Api): Promise<Can[]> {
  const soft = <T,>(p: Promise<T>, other: T) => p.catch((e) => { if (e instanceof ApiError && [400, 403, 404].includes(e.status)) return other; throw e; });
  const [door, mine, eligible, groups, subs] = await Promise.all([
    api.mode === 'hunt' ? undefined : api.door(true).catch((e): Door => ({ way: 'none', why: explain(e) })),
    soft(list<Member>(api, 'graph', '/v1.0/me/transitiveMemberOf?$top=999'), null),
    soft(list<{ roleDefinitionId: string }>(api, 'graph', `/v1.0/roleManagement/directory/roleEligibilityScheduleInstances?$filter=${encodeURIComponent(`principalId eq '${api.me.id}'`)}`), null),
    groupsOf(api, api.me.id),
    list<{ subscriptionId: string; displayName: string; state: string }>(api, 'arm', '/subscriptions?api-version=2022-12-01').then((l) => (l.forEach((x) => subNames.set(x.subscriptionId.toLowerCase(), x.displayName)), l).filter((x) => x.state === 'Enabled')),
  ]);
  const has = new Set((mine ?? []).filter((m) => m['@odata.type'] === '#microsoft.graph.directoryRole').map((m) => ENTRA[m.roleTemplateId ?? ''])), later = new Set((eligible ?? []).map((r) => ENTRA[r.roleDefinitionId])), all = 'Global Administrator';
  const out: Can[] = NEED.map(([t, any]) => {
    const got = [...any, all].find((r) => has.has(r)), can = [...any, all].find((r) => later.has(r));
    return { t, ok: got ? true : mine ? false : null, d: got ? `You are ${got}` : can ? `Switch on your ${can} role first` : `Needs ${any[0]}${eligible ? '' : '. Your account may not read which roles it could switch on, so look in Privileged Identity Management, under My roles'}` };
  });
  // Azure roles, from the subscription itself or anything above it. Smaller scopes don't count, because a cut can be needed anywhere.
  const roles = subs.length ? await azureRoles(api, [api.me.id, ...groups.map((g) => g.id)]) : [];
  const wide = roles.filter((r) => /^(\/|\/providers\/Microsoft\.Management\/managementGroups\/[^/]+|\/subscriptions\/[^/]+)$/i.test(r.scope));
  const where = (names: string[]) => {
    const good = wide.filter((r) => names.includes(AZURE[last(r.role)]));
    return subs.filter((x) => good.some((r) => !/^\/subscriptions\//i.test(r.scope) || last(r.scope) === x.subscriptionId.toLowerCase()));
  };
  for (const [t, names] of [['Remove Azure roles and lock resources', ['Owner', 'User Access Administrator']], ['Close networks, stop machines and apps', ['Owner', 'Contributor']]] as const) {
    const ok = where([...names]), miss = subs.filter((x) => !ok.includes(x));
    out.push({ t, ok: subs.length ? !miss.length : null, d: !subs.length ? 'You can’t see any subscription' : !miss.length ? `In ${subs.length === 1 ? 'your subscription' : `all ${subs.length} subscriptions`}` : `${ok.length ? 'Missing on' : 'You need Owner on'} ${miss.slice(0, 3).map((x) => x.displayName).join(', ')}${miss.length > 3 ? ` and ${miss.length - 3} more` : ''}` });
  }
  const root = await soft(myReach(api, true), []);
  out.push({ t: 'Remove Azure roles set above the subscriptions', ok: root.includes('/'), d: root.includes('/') ? 'You have access at the root' : 'Switch on elevated access as a Global Administrator: Entra ID, Properties, “Access management for Azure resources”' });
  if (door) out.push({
    t: 'Isolate devices in Defender for Endpoint', ok: door.way !== 'none',
    d: door.way === 'api' ? 'The console reaches Defender, and can isolate devices and release them. It also takes the permission “Active remediation actions” there, which can’t be looked up from here'
      : door.way === 'rule' ? `Through a detection rule in Microsoft Graph, because ${door.why ? `Defender’s own interface refused. ${door.why}` : 'Defender’s own interface doesn’t answer a browser.'} Releasing a device is done in the Defender portal`
      : `${door.why} Skip this if you don’t use Defender for Endpoint`,
  });
  return out;
}
