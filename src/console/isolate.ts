import type { Call } from './types';

/**
 * The two ways to isolate a device in Microsoft Defender for Endpoint.
 * The first is Defender's own interface, which can also release a device and say how far an order got.
 * Microsoft doesn't say whether that one answers a page in a browser. So there is a second one, through Microsoft Graph, which does:
 * a detection rule that finds this one device and isolates it. Microsoft runs a new rule as soon as it is saved.
 * This file holds the exact requests, so that the gate can compare what is sent with what this console writes.
 */
const FORTY = '[0-9a-f]{40}';
export const isDeviceId = (s: string) => new RegExp(`^${FORTY}$`, 'i').test(s);
export const NOTE = { on: 'Hunt ARTEX Console: isolated as part of an incident response', off: 'Hunt ARTEX Console: released from isolation' } as const;
const api = (id: string, what: string, b: unknown): Call => ({ plane: 'mde', m: 'POST', u: `/api/machines/${id.toLowerCase()}/${what}`, b });
export const isolate = (id: string) => api(id, 'isolate', { Comment: NOTE.on, IsolationType: 'Full' });
export const release = (id: string) => api(id, 'unisolate', { Comment: NOTE.off });

export const RULES = '/v1.0/security/rules/detectionRules';
/** A rule like this runs once a day. It stops finding the device before its second run, so it can't isolate a device again that somebody has released. */
export const LASTS = 20 * 3600_000;
/** `until` is when the rule stops finding anything */
export function isolationRule(id: string, until: string) {
  const device = id.toLowerCase(), name = `Hunt ARTEX Console: isolate device ${device.slice(0, 12)}`;
  return {
    '@odata.type': '#microsoft.graph.security.detectionRule',
    id: `hunt-artex-isolate-${device.slice(0, 12)}-${Date.parse(until).toString(36)}`,
    displayName: `${name}, until ${until.slice(0, 16).replace('T', ' ')} UTC`,
    description: 'Made by the Hunt ARTEX Console to isolate one device during an incident. It finds nothing after the time in its name, and can be deleted then.',
    status: 'enabled',
    queryCondition: { queryText: `DeviceInfo\n| where now() < datetime(${until}) and DeviceId == "${device}"\n| summarize arg_max(Timestamp, ReportId, DeviceName) by DeviceId\n| project Timestamp, DeviceId, DeviceName, ReportId` },
    schedule: { frequency: 'P1D' },
    detectionAction: {
      alertTemplate: {
        title: name, severity: 'informational', description: 'The incident responders isolated this device from the Hunt ARTEX Console.', recommendedActions: 'None. To release the device, open its page in the Defender portal.',
        entityMappings: { hosts: [{ deviceIdColumn: 'DeviceId', nameColumn: 'DeviceName' }] }, tactics: [{ tactic: 'Execution' }],
      },
      automatedActions: { isolateDevices: [{ deviceIdColumn: 'DeviceId', isolationType: 'full' }] },
    },
  };
}
export const byRule = (id: string, at = Date.now()): Call => ({ plane: 'graph', m: 'POST', u: RULES, b: isolationRule(id, new Date(at + LASTS).toISOString()) });
/** When the rule in this request stops finding the device, if it is letter by letter one that this console writes */
export function ruleEnds(b: unknown): number | undefined {
  const q = (b as { queryCondition?: { queryText?: unknown } } | undefined)?.queryCondition?.queryText, m = typeof q === 'string' ? new RegExp(`datetime\\((\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{3}Z)\\) and DeviceId == "(${FORTY})"`).exec(q) : null;
  return m && !Number.isNaN(Date.parse(m[1])) && JSON.stringify(b) === JSON.stringify(isolationRule(m[2], m[1])) ? Date.parse(m[1]) : undefined;
}
