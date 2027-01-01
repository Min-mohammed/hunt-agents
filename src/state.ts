import { useSyncExternalStore } from 'react';
import { byParam, type Own } from './own';

/** A small value kept in this browser only. Works without storage too, for private windows and file:// pages. */
function persisted<T>(key: string, initial: T) {
  let value = initial, loaded = false;
  const subs = new Set<() => void>();
  const get = () => {
    if (!loaded) {
      loaded = true;
      try {
        const raw = localStorage.getItem('huntagents:' + key);
        if (raw) value = JSON.parse(raw);
      } catch {}
    }
    return value;
  };
  const set = (next: T) => {
    value = next;
    loaded = true;
    try {
      localStorage.setItem('huntagents:' + key, JSON.stringify(next));
    } catch {}
    subs.forEach((f) => f());
  };
  const subscribe = (f: () => void) => {
    subs.add(f);
    return () => void subs.delete(f);
  };
  const use = () => useSyncExternalStore(subscribe, get, () => initial);
  return { get, set, use };
}

// ---------- incident parameters ----------
export interface Param { k: string; label: string; hint: string; /** where somebody new finds it */ find?: string; type?: 'guid' | 'time' }
const ID = '1a2b3c4d-5e6f-…, 36 characters';
/** env: where these values are used. Without it, everywhere */
export const PARAM_GROUPS: { title: string; env?: string[]; items: Param[] }[] = [
  { title: 'Which cloud account', env: ['azure', 'onprem'], items: [
    { k: 'TENANT_ID', label: 'Tenant ID', hint: ID, find: 'Entra admin center, page Overview', type: 'guid' },
    { k: 'SUB_ID', label: 'Subscription ID', hint: ID, find: 'Azure portal, search for Subscriptions', type: 'guid' },
    { k: 'RG', label: 'Resource group', hint: 'rg-app-prod', find: 'Azure portal, on the page of the resource, at the top' },
  ] },
  { title: 'Accounts and apps that look wrong', env: ['azure', 'onprem'], items: [
    { k: 'USER_UPN', label: 'User sign-in name', hint: 'name@contoso.com', find: 'Entra admin center, Users, then the person' },
    { k: 'USER_ID', label: 'User object ID', hint: ID, find: 'Entra admin center, Users, then the person: Object ID', type: 'guid' },
    { k: 'APP_ID', label: 'Application (client) ID', hint: ID, find: 'Entra admin center, Enterprise apps, then the app: Application ID', type: 'guid' },
    { k: 'SP_ID', label: 'Service principal object ID', hint: ID, find: 'Entra admin center, Enterprise apps, then the app: Object ID. The one under App registrations is another number', type: 'guid' },
    { k: 'MI_ID', label: 'Managed identity object ID', hint: ID, find: 'Azure portal, the resource, Identity: Object (principal) ID', type: 'guid' },
    { k: 'UAMI_ID', label: 'User-assigned identity resource ID', hint: '/subscriptions/…/userAssignedIdentities/…', find: 'Azure portal, Managed Identities, then the identity, Properties: the long ID that starts with /subscriptions' },
    { k: 'ATTACKER_IP', label: 'Attacker address', hint: '198.51.100.24', find: 'In the alert, or in the sign-in log beside the bad sign-in' },
  ] },
  { title: 'Machines, vaults and other resources', env: ['azure'], items: [
    { k: 'VM', label: 'Virtual machine', hint: 'vm-web01', find: 'Azure portal, search for Virtual machines' },
    { k: 'KV', label: 'Key vault', hint: 'kv-app-prod', find: 'Azure portal, search for Key vaults' },
    { k: 'SA', label: 'Storage account', hint: 'stappprod', find: 'Azure portal, search for Storage accounts' },
    { k: 'WEBAPP', label: 'Web app', hint: 'app-portal', find: 'Azure portal, search for App Services' },
    { k: 'AKS', label: 'AKS cluster', hint: 'aks-prod', find: 'Azure portal, search for Kubernetes services' },
  ] },
  { title: 'Your own team', env: ['azure', 'onprem'], items: [
    { k: 'RESPONDER_ID', label: 'Your object ID', hint: ID, find: 'Entra admin center, Users, then yourself: Object ID', type: 'guid' },
    { k: 'BREAKGLASS_1', label: 'Emergency account 1', hint: ID, find: 'Entra admin center, Users, then the account: Object ID', type: 'guid' },
    { k: 'BREAKGLASS_2', label: 'Emergency account 2', hint: ID, find: 'Entra admin center, Users, then the account: Object ID', type: 'guid' },
    { k: 'IR_EGRESS', label: 'Your outbound address', hint: '203.0.113.10/32', find: 'The address that your office or VPN has on the internet. Ask your network team' },
    { k: 'KNOWN_EGRESS_IP', label: 'Known good address', hint: '203.0.113.20', find: 'An address of yours that has to stay in. Ask your network team' },
    { k: 'QUARANTINE_MG', label: 'Quarantine management group', hint: 'ir-quarantine' },
  ] },
  { title: 'On-premises', env: ['onprem'], items: [
    { k: 'AD_ADMIN', label: 'Your domain account', hint: 'The one you work with, such as ir-admin', find: 'You choose it. D1 makes it for you' },
    { k: 'AD_BREAKGLASS', label: 'Emergency domain administrator', hint: 'Its account name', find: 'You choose it. D1 makes it for you' },
    { k: 'RESPONDER_IP', label: 'Address you work from', hint: '10.0.0.5', find: 'Type ipconfig in a command window of your computer: IPv4 Address' },
  ] },
  { title: 'AWS', env: ['aws'], items: [
    { k: 'AWS_ACCOUNT', label: 'Account number', hint: '12 digits', find: 'AWS console, the menu with your name, top right' },
    { k: 'AWS_REGION', label: 'Region', hint: 'us-east-1', find: 'AWS console, beside your name, top right. It has to be the region where the machine or secret is' },
    { k: 'AWS_RESPONDER_ROLE', label: 'Your role in that account', hint: 'arn:aws:iam::…:role/…', find: 'AWS console, IAM, Roles, then the role you work with: ARN' },
    { k: 'AWS_KEY', label: 'Stolen access key ID', hint: 'AKIA… or ASIA…. Never the secret', find: 'In the alert, or in CloudTrail’s Event history: AWS access key' },
    { k: 'AWS_ROLE', label: 'Suspect role', hint: 'Its name, without the path', find: 'AWS console, IAM, Roles. In a log it stands behind assumed-role/' },
    { k: 'AWS_INSTANCE', label: 'Machine', hint: 'i-…', find: 'AWS console, EC2, Instances: Instance ID' },
    { k: 'AWS_BUCKET', label: 'Bucket', hint: 'Its name', find: 'AWS console, S3' },
    { k: 'AWS_USER_POOL', label: 'Cognito user pool', hint: 'us-east-1_…', find: 'AWS console, Cognito, User pools: User pool ID' },
  ] },
  { title: 'Google Cloud', env: ['gcp'], items: [
    { k: 'GCP_PROJECT', label: 'Project ID', hint: 'shop-prod', find: 'Google Cloud console, the project list at the top left: ID, not the name' },
    { k: 'GCP_ACCOUNT', label: 'Suspect account', hint: 'name@project.iam.gserviceaccount.com', find: 'Google Cloud console, IAM & Admin, Service Accounts: Email' },
    { k: 'GCP_ZONE', label: 'Zone', hint: 'us-central1-a', find: 'Google Cloud console, Compute Engine, VM instances: Zone' },
    { k: 'GCP_VM', label: 'Virtual machine', hint: 'Its name', find: 'Google Cloud console, Compute Engine, VM instances: Name' },
  ] },
  { title: 'Time, in UTC', items: [
    { k: 'HUNT_START', label: 'Hunt from', hint: 'yyyy-mm-dd hh:mm:ss', type: 'time' },
    { k: 'HUNT_END', label: 'Hunt until', hint: 'yyyy-mm-dd hh:mm:ss', type: 'time' },
    { k: 'CUT_TIME', label: 'Time of the cut', hint: 'yyyy-mm-dd hh:mm:ss', type: 'time' },
  ] },
];
export const PARAMS = PARAM_GROUPS.flatMap((g) => g.items);
export const kqlTime = (d: Date) => d.toISOString().slice(0, 19).replace('T', ' ');
let auto: Record<string, string> | undefined;
/** Values that are safe to assume. The hunt window defaults to the last 30 days. */
export const autoValues = () =>
  (auto ??= { QUARANTINE_MG: 'ir-quarantine', HUNT_START: kqlTime(new Date(Date.now() - 30 * 864e5)), HUNT_END: kqlTime(new Date(Date.now() + 864e5)) });
const params = persisted<Record<string, string>>('params', {});
const EMPTY = {};
let merged: { from?: Record<string, string>; value: Record<string, string> } = { value: {} };
/** What to print for each parameter. Empty on the server and during the first render. */
export function useParamValues() {
  const set = params.use();
  const ready = useHydrated();
  if (!ready) return EMPTY as Record<string, string>;
  if (merged.from !== set) merged = { from: set, value: { ...autoValues(), ...Object.fromEntries(Object.entries(set).flatMap(([k, v]) => { const x = typeof v === 'string' ? harmless(v) : ''; return x ? [[k, x]] : []; })) } };
  return merged.value;
}
export const useParamInput = params.use;
/**
 * Quotes and shell characters never belong in these values, and would change the command around them.
 * PowerShell takes the curly quotes of a word processor for real ones, so those go too, and so do signs that nobody sees.
 */
export const harmless = (v: string) => v.replace(/["'`$\\;|&<>\u0000-\u001f\u007f-\u009f\u2018-\u201f\u2028-\u202e\u2066-\u2069]/g, '').trimStart().slice(0, 300);
export const setParam = (k: string, v: string) => params.set({ ...params.get(), [k]: harmless(v) });
export const clearParams = () => params.set({});
export const useParamCount = () => Object.values(params.use()).filter(Boolean).length;

// ---------- the reader's own indicators ----------
const own = persisted<Own[]>('iocs', []);
const isOwn = (i: Own) => typeof i?.o === 'string' && typeof i.k === 'string';
/** What was pasted or read from a file, with the type of each value. Only searches use it: a script that changes something takes the one value from its own box */
export const getOwn = () => { const v = own.get(); return Array.isArray(v) ? v.filter(isOwn) : []; };
export const setOwn = own.set;
let ownNow: { from?: Own[]; list: Own[]; by: Record<string, string[]> } = { list: [], by: {} };
function useOwnNow() {
  const from = own.use();
  if (ownNow.from !== from) { const list = getOwn(); ownNow = { from, list, by: byParam(list) }; }
  return ownNow;
}
/** Another case begins, so nothing of the last one may stay */
export const clearDetails = () => (clearParams(), setOwn([]));
export const useOwn = () => useOwnNow().list;
const NO_LISTS: Record<string, string[]> = {};
/** The addresses and IDs among them, by the name of the detail. Empty on the server and during the first render */
export function useParamLists() {
  const { by } = useOwnNow();
  return useHydrated() ? by : NO_LISTS;
}

// ---------- containment log ----------
export interface LogEntry { id: string; path: string; page: string; step: string; t: string }
const log = persisted<LogEntry[]>('log', []);
export const useLog = log.use;
export const toggleLog = (e: Omit<LogEntry, 't'>) => {
  const cur = log.get();
  log.set(cur.some((x) => x.id === e.id) ? cur.filter((x) => x.id !== e.id) : [...cur, { ...e, t: new Date().toISOString() }]);
};
export const clearLog = () => log.set([]);

const checks = persisted<Record<string, boolean>>('checks', {});
export const useChecks = checks.use;
export const toggleCheck = (id: string) => checks.set({ ...checks.get(), [id]: !checks.get()[id] });
export const clearChecks = () => (checks.set({}), stolen.set(STOLEN));

// ---------- what was stolen, for the cut list ----------
/** Nothing is ticked at first: a list for an attack that isn't the reader's own would send them the wrong way. */
const STOLEN: string[] = [];
const stolen = persisted<string[]>('stolen', STOLEN);
export const useStolen = stolen.use;
export const setStolen = stolen.set;

// ---------- remembered tab choices ----------
const tabs = persisted<Record<string, string>>('tabs', {});
export const useTabChoice = tabs.use;
export const setTabChoice = (group: string, v: string) => tabs.set({ ...tabs.get(), [group]: v });

// ---------- the environment last read about ----------
const env = persisted<string>('env', 'azure');
export const useEnvChoice = env.use;
export const setEnvChoice = (e: string): void => { if (env.get() !== e) env.set(e); };

// ---------- side panel ----------
let panel: { open: string | null; focus?: string } = { open: null };
const panelSubs = new Set<() => void>();
const CLOSED = panel;
export const openPanel = (name: string | null, focus?: string) => {
  panel = { open: name, focus };
  panelSubs.forEach((f) => f());
};
export const usePanel = () => useSyncExternalStore((f) => (panelSubs.add(f), () => void panelSubs.delete(f)), () => panel, () => CLOSED);

// ---------- hydration ----------
const never = () => () => {};
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);
