/** Addresses that belong to the console. Empty in the build that is only the playbook. */
declare const __CONSOLE__: boolean;
export const CONSOLE = __CONSOLE__;
export const consolePaths: string[] = CONSOLE ? ['/', '/console/hunt', '/console/board', '/console/contain', '/console/identities', '/console/report', '/console/connect'] : [];
