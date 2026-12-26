import { LogIn } from 'lucide-react';

/** Stands in for the console on the pages that search engines read. The console itself lives at the site's root, so these are plain links to it. */
export const consoleTitle = (_path: string): string | undefined => undefined;
export const Door = () => <a href="/#/console/connect" className="inline-flex h-12 items-center gap-2 rounded-xl bg-signal px-5 font-semibold text-on-signal transition-transform active:scale-98"><LogIn aria-hidden className="size-4.5" />Sign in to the console</a>;
export const DoorNote = (_: { lead?: string }) => <a href="/#/console" className="font-medium underline decoration-fd-border underline-offset-4 hover:decoration-current">Practice on a made-up company first</a>;
export const HeaderDoor = () => <a href="/#/console/connect" className="inline-flex h-9 items-center rounded-lg bg-signal px-3 text-sm font-semibold whitespace-nowrap text-on-signal">Sign in</a>;
export const Console = (_: { path: string }): null => null;
