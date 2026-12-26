import { useSyncExternalStore } from 'react';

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
export interface Param { k: string; label: string; hint: string; type?: 'guid' | 'time' }
export const PARAM_GROUPS: { title: string; items: Param[] }[] = [
  { title: 'Scope', items: [
    { k: 'TENANT_ID', label: 'Tenant ID', hint: 'GUID', type: 'guid' },
    { k: 'SUB_ID', label: 'Subscription ID', hint: 'GUID', type: 'guid' },
    { k: 'RG', label: 'Resource group', hint: 'rg-app-prod' },
  ] },
  { title: 'Suspect identities', items: [
    { k: 'USER_UPN', label: 'User sign-in name', hint: 'name@contoso.com' },
    { k: 'USER_ID', label: 'User object ID', hint: 'GUID', type: 'guid' },
    { k: 'APP_ID', label: 'Application (client) ID', hint: 'GUID', type: 'guid' },
    { k: 'SP_ID', label: 'Service principal object ID', hint: 'GUID, not the client ID', type: 'guid' },
    { k: 'MI_ID', label: 'Managed identity object ID', hint: 'GUID, also called principal ID', type: 'guid' },
    { k: 'UAMI_ID', label: 'User-assigned identity resource ID', hint: '/subscriptions/…/userAssignedIdentities/…' },
    { k: 'ATTACKER_IP', label: 'Attacker address', hint: '198.51.100.24' },
  ] },
  { title: 'Resources', items: [
    { k: 'VM', label: 'Virtual machine', hint: 'vm-web01' },
    { k: 'KV', label: 'Key vault', hint: 'kv-app-prod' },
    { k: 'SA', label: 'Storage account', hint: 'stappprod' },
    { k: 'WEBAPP', label: 'Web app', hint: 'app-portal' },
    { k: 'AKS', label: 'AKS cluster', hint: 'aks-prod' },
  ] },
  { title: 'Response team', items: [
    { k: 'RESPONDER_ID', label: 'Your object ID', hint: 'GUID of the responder account', type: 'guid' },
    { k: 'BREAKGLASS_1', label: 'Emergency account 1', hint: 'Object ID', type: 'guid' },
    { k: 'BREAKGLASS_2', label: 'Emergency account 2', hint: 'Object ID', type: 'guid' },
    { k: 'IR_EGRESS', label: 'Your outbound address', hint: '203.0.113.10/32' },
    { k: 'KNOWN_EGRESS_IP', label: 'Known good address', hint: '203.0.113.20' },
    { k: 'QUARANTINE_MG', label: 'Quarantine management group', hint: 'ir-quarantine' },
  ] },
  { title: 'On-premises', items: [
    { k: 'AD_ADMIN', label: 'Your domain account', hint: 'The one you work with, such as ir-admin' },
    { k: 'AD_BREAKGLASS', label: 'Emergency domain administrator', hint: 'Its account name' },
    { k: 'RESPONDER_IP', label: 'Address you work from', hint: '10.0.0.5' },
  ] },
  { title: 'AWS', items: [
    { k: 'AWS_ACCOUNT', label: 'Account number', hint: '12 digits' },
    { k: 'AWS_REGION', label: 'Region', hint: 'us-east-1' },
    { k: 'AWS_RESPONDER_ROLE', label: 'Your role in that account', hint: 'arn:aws:iam::…:role/…' },
    { k: 'AWS_KEY', label: 'Stolen access key ID', hint: 'AKIA… or ASIA…. Never the secret' },
    { k: 'AWS_ROLE', label: 'Suspect role', hint: 'Its name, without the path' },
    { k: 'AWS_INSTANCE', label: 'Machine', hint: 'i-…' },
    { k: 'AWS_BUCKET', label: 'Bucket', hint: 'Its name' },
    { k: 'AWS_USER_POOL', label: 'Cognito user pool', hint: 'us-east-1_…' },
  ] },
  { title: 'Google Cloud', items: [
    { k: 'GCP_PROJECT', label: 'Project ID', hint: 'shop-prod' },
    { k: 'GCP_ACCOUNT', label: 'Suspect account', hint: 'name@project.iam.gserviceaccount.com' },
    { k: 'GCP_ZONE', label: 'Zone', hint: 'us-central1-a' },
    { k: 'GCP_VM', label: 'Virtual machine', hint: 'Its name' },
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
  if (merged.from !== set) merged = { from: set, value: { ...autoValues(), ...Object.fromEntries(Object.entries(set).filter(([, v]) => v)) } };
  return merged.value;
}
export const useParamInput = params.use;
/** Quotes and shell characters never belong in these values, and would change the command around them. */
export const setParam = (k: string, v: string) => params.set({ ...params.get(), [k]: v.replace(/["'`$\\;|&<>\u0000-\u001f]/g, '').trimStart().slice(0, 300) });
export const clearParams = () => params.set({});
export const useParamCount = () => Object.values(params.use()).filter(Boolean).length;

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
const STOLEN = ['mi', 'vault'];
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
