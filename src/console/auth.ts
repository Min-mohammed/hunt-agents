import { BrowserAuthError, CacheLookupPolicy, InteractionRequiredAuthError, PublicClientApplication, type AccountInfo } from '@azure/msal-browser';
import { SCOPE, SignInNeeded } from './api';
import { READ_SCOPES, WRITE_SCOPES } from './scopes';
import { isSignInAnswer } from '../paths';
import { currentLoc } from '../router';
import type { Mode } from './types';

export interface Setup { tenant: string; client: string; mode: Mode }
const KEY = 'huntagents:setup', BACK = 'huntagents:back';
export const loadSetup = (): Setup | null => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
};
export const saveSetup = (s: Setup) => {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
};
/** Microsoft needs a web address to send people back to. A page inside a frame doesn't get to sign in at all, so nobody can put this console into theirs. */
export const canSignIn = () => window.top === window.self && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname));
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

let app: PublicClientApplication | undefined, made = '';
const make = async (s: Setup, cacheLocation: 'sessionStorage' | 'memoryStorage') => {
  const a = new PublicClientApplication({
    auth: { clientId: s.client, authority: `https://login.microsoftonline.com/${s.tenant}`, redirectUri: redirectUri(), postLogoutRedirectUri: redirectUri() },
    cache: { cacheLocation },
    system: { loggerOptions: { piiLoggingEnabled: false, loggerCallback: () => {} } },
  });
  await a.initialize();
  return a;
};
/** Tokens stay in memory. Close or reload the tab and they are gone. */
async function client(s: Setup) {
  if (app && made === s.tenant + s.client) return app;
  app = await make(s, 'memoryStorage');
  made = s.tenant + s.client;
  return app;
}
export async function signIn(s: Setup, claims?: string) {
  saveSetup(s);
  // The library refuses to leave the page from a memory-only instance, because the one-time proof for the way back has to survive the trip.
  // This instance keeps that proof in the tab's session storage and never sees a token. The one that receives the tokens is memory-only.
  const a = await make(s, 'sessionStorage');
  try { sessionStorage.setItem(BACK, currentLoc().path); } catch {}
  await a.loginRedirect({ redirectStartPage: redirectUri(), scopes: [...READ_SCOPES, ...(s.mode === 'contain' ? WRITE_SCOPES : [])].map((x) => `https://graph.microsoft.com/${x}`), extraScopesToConsent: [SCOPE.arm, SCOPE.logs], ...(claims ? { claims } : { prompt: 'select_account' }) });
}
/** Where the person was when they left to sign in. Somebody who had to sign in again goes on where they stopped. */
export const cameFrom = () => {
  let p = '/console';
  try { p = sessionStorage.getItem(BACK) ?? p; sessionStorage.removeItem(BACK); } catch {}
  return p === '/' || p === '/console/connect' ? '/console' : p;
};
/** True when Microsoft has just sent the person back here with an answer. */
export const returning = () => isSignInAnswer(location.hash);
export async function finishSignIn(): Promise<{ setup: Setup; account: AccountInfo } | null> {
  const s = loadSetup();
  if (!s) return null;
  const a = await client(s), r = await a.handleRedirectPromise();
  const account = r?.account ?? a.getAllAccounts()[0];
  if (!account) return null;
  a.setActiveAccount(account);
  return { setup: s, account };
}
export async function token(scope: string): Promise<string> {
  const account = app?.getActiveAccount();
  if (!app || !account) throw new SignInNeeded('Sign in again to continue.');
  const scopes = [scope];
  try {
    // never a hidden frame: if the session needs the person, say so instead
    return (await app.acquireTokenSilent({ scopes, account, cacheLookupPolicy: CacheLookupPolicy.AccessTokenAndRefreshToken })).accessToken;
  } catch (e) {
    if (e instanceof InteractionRequiredAuthError || e instanceof BrowserAuthError) throw new SignInNeeded(`Microsoft wants you to sign in again${/AADSTS\d+/.exec(e.message)?.[0] ? ` (${/AADSTS\d+/.exec(e.message)![0]})` : ''}. Nothing was changed.`, e instanceof InteractionRequiredAuthError ? e.claims || undefined : undefined);
    throw e;
  }
}
export async function signOut() {
  await app?.logoutRedirect({ account: app.getActiveAccount() ?? undefined }).catch(() => {});
}
