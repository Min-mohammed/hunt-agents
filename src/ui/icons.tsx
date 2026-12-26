import {
  AppWindow, Ban, Bot, Box, Boxes, BrainCircuit, Building2, Clock, Cloud, CreditCard, Crown, Database, Eye, FileText, Fingerprint, GitBranch, Globe, IdCard, KeyRound,
  Laptop, Mail, Monitor, Network, OctagonX, Route, Server, Settings2, ShieldCheck, SquareTerminal, Tag, Ticket, TriangleAlert, Undo2, UserRound, Vault, VenetianMask, Workflow, type LucideIcon,
} from 'lucide-react';
import type { Risk } from '../data';

export const ICONS: Record<string, LucideIcon> = {
  actor: VenetianMask, gear: Settings2, vm: Monitor, tag: Tag, vault: Vault, db: Database, branch: GitBranch, id: IdCard, graph: Workflow, file: FileText, building: Building2,
  crown: Crown, app: AppWindow, brain: BrainCircuit, worker: Bot, cloud: Cloud, web: Globe, shield: ShieldCheck, k8s: Boxes, box: Box, server: Server, user: UserRound,
  laptop: Laptop, mail: Mail, key: KeyRound, bill: CreditCard, terminal: SquareTerminal, clock: Clock, tunnel: Route, finger: Fingerprint, net: Network, ban: Ban, ticket: Ticket,
};
export function Icon({ name, ...props }: { name: string; className?: string; size?: number; strokeWidth?: number; x?: number; y?: number }) {
  const I = ICONS[name] ?? Box;
  return <I aria-hidden {...props} />;
}
const RISK: Record<Exclude<Risk, ''>, { t: string; tip: string; icon: LucideIcon; c: string }> = {
  readonly: { t: 'Read only', tip: 'Changes nothing', icon: Eye, c: 'text-fd-muted-foreground' },
  reversible: { t: 'Reversible', tip: 'Can be undone with one setting', icon: Undo2, c: 'text-sky' },
  disruptive: { t: 'Disruptive', tip: 'People or services will notice', icon: TriangleAlert, c: 'text-amber' },
  irreversible: { t: 'Irreversible', tip: 'Cannot be undone', icon: OctagonX, c: 'text-attack' },
};
export function RiskBadge({ risk, compact }: { risk: Risk; compact?: boolean }) {
  if (!risk) return null;
  const r = RISK[risk];
  return (
    <span title={r.tip} className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium ${r.c}`}>
      <r.icon aria-hidden className="size-3.5" />
      <span className={compact ? 'max-sm:sr-only' : ''}>{r.t}</span>
    </span>
  );
}
/** The agent, at the centre of the hunter's sight. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      <path d="M25.9 11.2A11 11 0 0 1 20.8 25.9M18.2 26.8A11 11 0 0 1 5.6 19.6M5 17A11 11 0 0 1 11.2 6.1M13.8 5.2A11 11 0 0 1 24.6 9" />
      <path d="M16 1.8v5M16 25.2v5M1.8 16h5M25.2 16h5" />
      <rect x="11.6" y="11.6" width="8.8" height="8.8" rx="2.4" fill="var(--signal)" stroke="none" transform="rotate(45 16 16)" />
    </svg>
  );
}
