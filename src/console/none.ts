/** Stands in for the console in the build that is only the playbook, so not a line of it ends up there. */
export const consoleTitle = (_path: string): string | undefined => undefined;
export const Console = (_: { path: string }): null => null;
