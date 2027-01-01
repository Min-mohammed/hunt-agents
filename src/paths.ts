/** Addresses that belong to the console. Empty in the build that is only the playbook. */
declare const __CONSOLE__: boolean;
export const CONSOLE = __CONSOLE__;
declare const __OFFLINE__: boolean;
export const consolePaths: string[] = CONSOLE && __OFFLINE__ ? ['/console', '/console/hunt', '/console/timeline', '/console/reached', '/console/board', '/console/reach', '/console/contain', '/console/proof', '/console/identities', '/console/report', '/console/connect'] : [];
/** True when Microsoft has just sent somebody back here with an answer to a sign-in. The answer sits where the name of a page would be. */
export const isSignInAnswer = (hash: string) => CONSOLE && /[#&](code|error)=/.test(hash) && /[#&]state=/.test(hash);
/** Where a page of the playbook stands on the website: "/scenarios#x" is at "/scenarios/#x". One page moves over, because /playbook/ is the whole playbook in one file. */
const MOVED: Record<string, string> = { '/playbook': '/azure' };
export const addressOf = (url: string) => {
  const [p, a] = url.split('#');
  return (p === '/' ? '/' : (MOVED[p] ?? p) + '/') + (a ? '#' + a : '');
};
/** And back: which page stands at this address */
export const pageAt = (p: string) => Object.keys(MOVED).find((k) => MOVED[k] === p) ?? p;
