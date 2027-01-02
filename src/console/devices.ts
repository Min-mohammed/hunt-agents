import { ApiError, list, type Api } from './api';
import { isDeviceId } from './isolate';
import type { Entity, Row } from './types';

/** A device as Defender for Endpoint last saw it */
export interface Device {
  id: string; name: string; os: string; type: string; seen: string;
  /** Defender runs on it, so it can be isolated. Defender also lists devices that it only saw from others */
  on: boolean;
  /** the sensor talks to Defender */
  awake: boolean;
  /** from the same table, which runs behind. Missing when it doesn't say */
  cut?: boolean;
  /** the resource ID of a virtual machine in Azure */
  azure: string;
  dc: boolean;
  /** sign-in names, without the domain */
  users: string[];
}
const first = (n: string) => n.split('.')[0].toLowerCase(), clean = (s: string) => s.replace(/[^\w./() -]/g, '');
/** Names, Defender's IDs and Azure resource IDs, in one question, because Microsoft allows only so many a minute. */
export const deviceQuery = (keys: string[]) => {
  const l = [...new Set(keys.map((k) => clean(k).toLowerCase()).filter(Boolean))], pick = (f: (k: string) => boolean) => `dynamic(${JSON.stringify(l.filter(f))})`;
  return `let names = ${pick((k) => !k.startsWith('/') && !isDeviceId(k))};
let ids = ${pick(isDeviceId)};
let machines = ${pick((k) => k.startsWith('/'))};
DeviceInfo
| where Timestamp > ago(30d)
| extend Azure = tolower(tostring(column_ifexists("AzureResourceId", ""))), Roles = tostring(column_ifexists("DeviceRoles", "")), Full = tolower(DeviceName), Short = tolower(tostring(split(DeviceName, ".")[0]))
| where DeviceId in (ids) or Full in (names) or Short in (names) or Azure in (machines)
| summarize arg_max(Timestamp, DeviceName, OSPlatform, DeviceType, OnboardingStatus, SensorHealthState, MitigationStatus, LoggedOnUsers, Azure, Roles, MergedToDeviceId) by DeviceId
| where isempty(MergedToDeviceId)
| project DeviceId, DeviceName, OSPlatform, DeviceType, OnboardingStatus, SensorHealthState, MitigationStatus, LoggedOnUsers, Azure, Roles, Timestamp`;
};
const users = (v: unknown): string[] => { try { const l = typeof v === 'string' ? JSON.parse(v || '[]') : v; return Array.isArray(l) ? l.map((x) => String((x as { UserName?: unknown })?.UserName ?? '').toLowerCase()).filter(Boolean) : []; } catch { return []; } };
const flat = (v: unknown) => (typeof v === 'string' ? v : v ? JSON.stringify(v) : '');
/** Isolated or released, as far as the text says. Microsoft doesn't describe the values of this column, so anything unclear is left open. */
export const readStatus = (v: unknown): boolean | undefined => { const s = flat(v); return !/isolat/i.test(s) ? undefined : /un-?isolat|not ?isolat|releas|"?isolat\w*"?\s*[:=]\s*"?(false|none|no|0)\b/i.test(s) ? false : true; };
const read = (r: Row): Device => ({
  id: String(r.DeviceId).toLowerCase(), name: String(r.DeviceName || r.DeviceId), os: String(r.OSPlatform ?? ''), type: String(r.DeviceType ?? ''), seen: String(r.Timestamp ?? ''),
  on: /^onboarded$/i.test(String(r.OnboardingStatus ?? '')), awake: /^active$/i.test(String(r.SensorHealthState ?? '')), cut: readStatus(r.MitigationStatus), azure: String(r.Azure ?? '').toLowerCase(), dc: /domain ?controller/i.test(flat(r.Roles)), users: users(r.LoggedOnUsers),
});
export async function findDevices(api: Api, keys: string[]): Promise<Device[]> {
  const out: Device[] = [];
  for (let i = 0; i < keys.length; i += 300) out.push(...(await api.xdr(deviceQuery(keys.slice(i, i + 300)), 'devices')).rows.map(read).filter((d) => isDeviceId(d.id)));
  return out;
}
/** The one device that a name means, or none when several could be meant. A device that was set up again leaves its old entry behind, and that one doesn't count. */
export function oneDevice(l: Device[], name: string): Device | undefined {
  const n = name.toLowerCase(), same = l.filter((d) => d.on && (n.includes('.') ? d.name.toLowerCase() === n || (!d.name.includes('.') && first(d.name) === first(n)) : first(d.name) === n)), awake = same.filter((d) => d.awake), left = awake.length ? awake : same;
  return left.length === 1 ? left[0] : undefined;
}
const keyOf = (e: Entity) => (e.kind === 'device' ? [e.ref] : [e.ref, e.name]);
const isOne = (d: Device, e: Entity) => (e.kind === 'device' ? d.id === e.ref.toLowerCase() : d.azure === e.ref.toLowerCase());
const held = new WeakMap<Api, { at: number; keys: Set<string>; got: Promise<Device[]> }>();
/**
 * The device behind a name on the board, or undefined when Defender doesn't know it.
 * `peers` are the other names that will be asked about next, so that all of them go out as one question.
 */
export async function deviceOf(api: Api, e: Entity, peers: Entity[] = [], most = 45_000): Promise<Device | undefined> {
  const want = keyOf(e).map((k) => k.toLowerCase());
  let h = held.get(api);
  if (!h || Date.now() - h.at > most || !want.every((k) => h!.keys.has(k))) {
    const keys = [...new Set([e, ...peers.filter((x) => x.kind === 'device' || x.kind === 'vm')].flatMap(keyOf).map((k) => k.toLowerCase()))];
    held.set(api, (h = { at: Date.now(), keys: new Set(keys), got: findDevices(api, keys) }));
    h.got.catch(() => held.delete(api));
  }
  const l = await h.got, mine = l.filter((d) => isOne(d, e)).sort((a, b) => Number(b.on) - Number(a.on) || b.seen.localeCompare(a.seen))[0];
  // Defender doesn't always say which Azure machine a device is. Then the name has to do, if nothing speaks against it
  return mine ?? (e.kind === 'vm' ? oneDevice(l.filter((d) => !d.azure), e.name) : undefined);
}
/** The same, for a place where not knowing is fine: a tenant without Defender, or a person who may not search it */
export const deviceIfAny = (api: Api, e: Entity, peers: Entity[] = [], most?: number) => deviceOf(api, e, peers, most).catch((x) => { if (x instanceof ApiError) return undefined; throw x; });

export interface MachineAction { id: string; type: string; status: string; creationDateTimeUtc: string; requestor?: string }
/** The last order to isolate this device or to release it, whoever gave it */
export async function lastOrder(api: Api, id: string): Promise<MachineAction | undefined> {
  const l = await list<MachineAction>(api, 'mde', `/api/machineactions?$filter=${encodeURIComponent(`machineId eq '${id}'`)}`, 2000);
  return l.filter((a) => /^(un)?isolate$/i.test(a.type)).sort((a, b) => b.creationDateTimeUtc.localeCompare(a.creationDateTimeUtc))[0];
}
/** on: isolated. off: not isolated. going: the order is out, and the device hasn't taken it yet. leaving: about to be released */
export type Where = { s: 'on' | 'off' | 'going' | 'leaving' | 'unknown'; d?: string };
const WEEK = 7 * 864e5;
export async function whereIs(api: Api, d: Device): Promise<Where> {
  if ((await api.door()).way !== 'api') return d.cut === undefined ? { s: 'unknown' } : { s: d.cut ? 'on' : 'off' };
  const a = await lastOrder(api, d.id);
  // without an order there, somebody may still have isolated it in another way, and the table knows
  if (!a) return { s: d.cut ? 'on' : 'off' };
  const on = /^isolate$/i.test(a.type), wait = /^(pending|inprogress)$/i.test(a.status), ok = /^succeeded$/i.test(a.status);
  if (wait) return { s: on ? 'going' : 'leaving' };
  if (ok && on && Date.now() - Date.parse(a.creationDateTimeUtc) > WEEK) return d.cut ? { s: 'on' } : { s: 'off', d: 'Defender ended the isolation after seven days' };
  if (ok) return { s: on ? 'on' : 'off', d: on ? undefined : 'Somebody released it' };
  return on ? { s: 'off', d: `Defender says: ${a.status}` } : { s: 'on', d: `Releasing it didn’t work: ${a.status}` };
}
