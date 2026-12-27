import { useRef, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { LifeBuoy, X } from 'lucide-react';
import { toHref } from '../../router';
import { explain } from '../api';
import { log, useCase } from '../case';
import { readClues, resolveClues } from '../clues';
import { arm } from '../safety';
import { setEmergency, useSession } from '../session';
import { Button, Entry } from './bits';

/** The accounts that get you back in. The gate in safety.ts refuses cuts that name them. */
export function Emergency() {
  const c = useCase(), { api } = useSession(), [v, setV] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState('');
  if (!c || !api) return null;
  const add = async () => {
    setBusy(true); setErr('');
    try {
      const { found } = await resolveClues(api, readClues(v)), users = found.filter((f) => f.e.kind === 'user');
      if (!users.length) setErr('That isn’t an account in this tenant.');
      else { setEmergency([...c.emergency, ...users.filter((u) => !c.emergency.some((x) => x.id === u.e.ref)).map((u) => ({ id: u.e.ref, name: u.e.name }))]); setV(''); }
    } catch (e) { setErr(explain(e)); }
    setBusy(false);
  };
  return (
    <div>
      <p className="flex items-center gap-2 font-semibold"><LifeBuoy aria-hidden className="size-4.5 text-signal-ink" />Your emergency accounts</p>
      <p className="mt-1 text-sm leading-relaxed text-fd-muted-foreground">They get you back in if a cut goes too far. A cut that names one is refused, and so is a sign-in block that doesn’t leave all of them out. A cut of a group or an app they depend on can still reach them. Name two if you have them.</p>
      <ul className="mt-3 space-y-1.5">
        {c.emergency.map((x) => <li key={x.id} className="flex min-h-11 flex-wrap items-center gap-x-2 rounded-xl border bg-fd-background ps-3 text-sm"><span className={`min-w-0 font-medium ${ask === x.id ? 'basis-full pt-2.5 [overflow-wrap:anywhere]' : 'flex-1 truncate'}`}>{x.name}</span>{ask === x.id
          ? <span role="group" aria-label={`Remove ${x.name}?`} className="flex flex-wrap items-center gap-x-1 pe-1"><span className="text-amber">Cuts can reach it then.</span><button type="button" autoFocus onClick={() => setAsk('')} className="min-h-11 cursor-pointer rounded-lg px-2 font-semibold hover:underline">Keep it</button><button type="button" onClick={() => (setAsk(''), setEmergency(c.emergency.filter((y) => y.id !== x.id)))} className="min-h-11 cursor-pointer rounded-lg px-2 text-attack hover:underline">Remove</button></span>
          : <button type="button" onClick={() => setAsk(x.id)} aria-label={`Remove ${x.name}`} className="grid size-11 cursor-pointer place-items-center text-fd-muted-foreground hover:text-fd-foreground"><X aria-hidden className="size-4" /></button>}</li>)}
      </ul>
      <Entry className="mt-2 flex gap-2" onGo={() => v.trim() && !busy && void add()}>
        <input value={v} onChange={(e) => setV(e.target.value)} aria-label="Sign-in name of an emergency account" placeholder="name@contoso.com" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="h-11 min-w-0 flex-1 rounded-xl border bg-fd-background px-3 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring sm:text-sm" />
        <Button disabled={!v.trim() || busy} onClick={() => void add()}>{busy ? 'Looking' : 'Add'}</Button>
      </Entry>
      {err && <p role="alert" className="mt-2 text-sm text-attack">{err}</p>}
    </div>
  );
}
/** The focus starts where the person has to type, or on the dialog itself. Never on a button, because one stray Enter would press it. */
export function UnlockDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone?: () => void }) {
  const c = useCase(), { api } = useSession(), [v, setV] = useState(''), box = useRef<HTMLDivElement>(null), tenant = useRef<HTMLInputElement>(null);
  if (!c || !api) return null;
  const demo = api.kind === 'demo', right = demo || v.trim().toLowerCase() === api.me.domain.toLowerCase(), ready = c.emergency.length > 0;
  const go = () => { arm(); log('case', 'Changes unlocked for 30 minutes'); setV(''); onClose(); onDone?.(); };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-fd-overlay backdrop-blur-xs transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup ref={box} initialFocus={(how) => (how !== 'touch' && tenant.current) || box.current} className="fixed inset-x-3 top-1/2 z-50 mx-auto max-h-[92dvh] max-w-lg -translate-y-1/2 overflow-y-auto rounded-3xl border bg-fd-card p-5 shadow-2xl outline-hidden transition data-ending-style:scale-97 data-ending-style:opacity-0 data-starting-style:scale-97 data-starting-style:opacity-0 sm:p-7">
          <Dialog.Title className="text-xl font-semibold">Unlock changes</Dialog.Title>
          {api.mode === 'hunt' ? (
            <>
              <Dialog.Description className="mt-2 leading-relaxed text-fd-muted-foreground">You signed in for hunting only, so this console can’t change anything. Connect again and choose “Hunt and contain”.</Dialog.Description>
              <div className="mt-6 flex justify-end gap-2"><Button look="quiet" onClick={onClose}>Stay here</Button><a href={toHref('/console/connect')} onClick={onClose} className="inline-flex min-h-10 items-center rounded-xl bg-signal px-4 text-sm font-semibold text-on-signal">Connect again</a></div>
            </>
          ) : (
            <>
              <Dialog.Description className="mt-2 leading-relaxed text-fd-muted-foreground">For the next 30 minutes, cuts you approve are carried out. Nothing happens until you approve one. It locks by itself afterwards, and when you close the page.</Dialog.Description>
              <div className="mt-5 rounded-2xl border bg-fd-background p-4"><Emergency /></div>
              {!demo && (
                <label className="mt-5 block"><span className="text-sm font-medium">Type <strong className="font-mono">{api.me.domain}</strong> to confirm the tenant</span>
                  <input ref={tenant} value={v} onChange={(e) => setV(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="mt-1.5 h-12 w-full rounded-xl border bg-fd-background px-3 font-mono text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring" />
                </label>
              )}
              <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
                {!ready && <p className="me-auto text-sm text-amber">Name at least one emergency account first.</p>}
                <Button look="quiet" onClick={onClose}>Not now</Button>
                <Button look="main" disabled={!right || !ready} onClick={go}>Unlock for 30 minutes</Button>
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
