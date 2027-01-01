import { useEffect, type ReactNode } from 'react';
import { getGuard } from './engine';
import { boot, getSession } from './session';
import { Timeline } from './ui/attack';
import { Board } from './ui/board';
import { Connect } from './ui/connect';
import { Contain } from './ui/contain';
import { Hunt } from './ui/hunt';
import { Identities } from './ui/identities';
import { Reach } from './ui/reach';
import { ProofPage } from './ui/proof';
import { ReachedPage } from './ui/reached';
import { Report } from './ui/report';
export { Door, DoorNote, HeaderDoor } from './ui/door';
import { Shell } from './ui/shell';
import { Start } from './ui/start';

const SCREENS: Record<string, [string, () => ReactNode]> = { '/console': ['Console', Start], '/console/connect': ['Connect', Connect], '/console/hunt': ['Hunt', Hunt], '/console/timeline': ['Attacker timeline', Timeline], '/console/reached': ['What they reached', ReachedPage], '/console/board': ['Board', Board], '/console/reach': ['Who can reach what', Reach], '/console/contain': ['Contain', Contain], '/console/proof': ['Is it contained?', ProofPage], '/console/identities': ['Managed identities', Identities], '/console/report': ['Report', Report] };
export const consoleTitle = (path: string) => SCREENS[path]?.[0];
void boot();
addEventListener('beforeunload', (e) => { if (getSession().cutting || (getGuard().on && getSession().api?.kind === 'live')) e.preventDefault(); });
export function Console({ path }: { path: string }) {
  const [, Screen] = SCREENS[path];
  useEffect(() => { document.documentElement.dataset.console = ''; }, []);
  return <Shell path={path}><Screen /></Shell>;
}
