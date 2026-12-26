/** Addresses that belong to the console. Empty in the build that is only the playbook. */
declare const __CONSOLE__: boolean;
export const CONSOLE = __CONSOLE__;
export const consolePaths: string[] = CONSOLE ? ['/console', '/console/hunt', '/console/board', '/console/contain', '/console/identities', '/console/report', '/console/connect'] : [];
/** True when Microsoft has just sent somebody back here with an answer to a sign-in. The answer sits where the name of a page would be. */
export const isSignInAnswer = (hash: string) => CONSOLE && /[#&](code|error)=/.test(hash) && /[#&]state=/.test(hash);
