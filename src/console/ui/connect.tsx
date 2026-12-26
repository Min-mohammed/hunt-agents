import { useState } from 'react';
import { ArrowRight, Code, ShieldCheck } from 'lucide-react';
import { pathOf, site } from '../../data';
import { toHref } from '../../router';
import { canSignIn, loadSetup, redirectUri, signIn } from '../auth';
import { explain } from '../api';
import { isGuid } from '../clues';
import { setupScript } from '../setup';
import type { Mode } from '../types';
import { useSession } from '../session';
import { DoorNote } from './door';
import { Button, Card, Choice, CopyButton, Title } from './bits';

const input = 'mt-1.5 h-12 w-full rounded-xl border bg-fd-background px-3 font-mono text-base outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring aria-invalid:border-attack';
/** Ways to give the file an address on this computer. The one for Windows needs nothing installed. */
const SERVE = {
  win: `$s = [Net.HttpListener]::new()
$s.Prefixes.Add('http://localhost:8400/'); $s.Start()
while ($s.IsListening) {
  $c = $s.GetContext()
  $b = [IO.File]::ReadAllBytes("$pwd/index.html")
  $c.Response.ContentType = 'text/html; charset=utf-8'
  $c.Response.OutputStream.Write($b, 0, $b.Length)
  $c.Response.Close()
}`,
  mac: 'python3 -m http.server 8400 --bind 127.0.0.1',
  node: 'npx serve -l tcp://127.0.0.1:8400',
};
function Serve() {
  const [os, setOs] = useState<keyof typeof SERVE>(/Windows|Android|iPhone/.test(navigator.userAgent) ? 'win' : 'mac'), phone = /Android|iPhone|iPad/.test(navigator.userAgent);
  const host = <p className="mt-3 leading-relaxed text-fd-muted-foreground">{phone ? 'On a phone, put the file on an https address of your own and open it there. On a computer it takes a minute, without one:' : 'For a phone, or a whole team, put the file on an https address of your own instead.'}</p>;
  return (
    <Card className="mb-6 border-signal-ink/50 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">First, open this page through an address</h2>
      <p className="mt-1.5 leading-relaxed text-fd-muted-foreground">Microsoft sends you back to a web address after sign-in, and a file on disk has none.{phone ? '' : ' On your own computer, this takes a minute:'}</p>
      {phone && host}
      <ol className="mt-3 list-decimal space-y-2 ps-5 leading-relaxed">
        <li>Put this file in an empty folder, under the name <code className="font-mono text-[0.9em]">index.html</code>.</li>
        <li>Open {os === 'win' ? 'PowerShell' : 'a terminal'} in that folder and run this. Leave the window open.</li>
        <li>Go to <strong>http://localhost:8400/</strong>.</li>
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-3"><Choice label="Your computer" value={os} onChange={setOs} items={[{ v: 'win', t: 'Windows' }, { v: 'mac', t: 'Mac, Linux' }, { v: 'node', t: 'Node.js' }]} /><CopyButton text={() => SERVE[os]} /></div>
      <pre className="mt-3 overflow-x-auto rounded-xl border bg-fd-background p-3 font-mono text-sm leading-relaxed">{SERVE[os]}</pre>
      {!phone && host}
    </Card>
  );
}
export function Connect() {
  const old = loadSetup(), here = canSignIn(), { error } = useSession();
  const [mode, setMode] = useState<Mode>(old?.mode ?? 'contain'), [tenant, setTenant] = useState(old?.tenant ?? ''), [client, setClient] = useState(old?.client ?? ''), [yes, setYes] = useState(false), [err, setErr] = useState(error ?? ''), [busy, setBusy] = useState(false);
  const url = here ? redirectUri() : 'http://localhost:8400/', okTenant = isGuid(tenant.trim()) || /^[\w-]+(\.[\w-]+)+$/.test(tenant.trim()), okClient = isGuid(client.trim());
  const go = async () => {
    setBusy(true); setErr('');
    try { await signIn({ tenant: tenant.trim(), client: client.trim(), mode }); } catch (e) { setErr(explain(e)); setBusy(false); }
  };
  return (
    <>
      <Title sub="Your tenant is your company’s own space in Microsoft’s cloud. This takes about five minutes, once. You never type a password or a secret into this page. You sign in on Microsoft’s own page, and the console can do only what your account may do.">Connect your tenant</Title>
      <div className="-mt-3 mb-5 leading-relaxed"><DoorNote lead="Only want to look around?" /></div>
      <p className="mb-6 flex items-start gap-3 leading-relaxed text-fd-muted-foreground"><Code aria-hidden className="mt-0.5 size-5 shrink-0 text-signal-ink" /><span>Want to know what it does first? <a href={site.repo} target="_blank" rel="noreferrer noopener" className="font-medium text-fd-foreground underline underline-offset-4">Read the code on GitHub</a>, or <a href={toHref(pathOf('source'))} className="font-medium text-fd-foreground underline underline-offset-4">check this page against it</a>.</span></p>
      {!here && <Serve />}
      <ol className="space-y-4">
        <li><Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold">1. Choose what it may do</h2>
          <div className="mt-3"><Choice label="What the console may do" value={mode} onChange={setMode} items={[{ v: 'contain', t: 'Hunt and contain' }, { v: 'hunt', t: 'Hunt only' }]} /></div>
          <p className="mt-3 leading-relaxed text-fd-muted-foreground">{mode === 'hunt' ? 'It can read logs, accounts, apps and policies. It can’t change anything, even by mistake.' : 'It can also disable accounts and apps, remove roles, close networks and block sign-ins. Every change waits for your approval.'}</p>
        </Card></li>
        <li><Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold">2. Register it in your tenant</h2>
          <p className="mt-1.5 leading-relaxed text-fd-muted-foreground">A Cloud Application Administrator, or somebody with more rights, runs this once in <a className="font-medium text-fd-foreground underline underline-offset-4" href="https://shell.azure.com/bash" target="_blank" rel="noreferrer noopener">Azure Cloud Shell</a>. It creates an app of your own, lets only you sign in to it, and prints the two IDs you need next. It creates no secret.</p>
          <p className="mt-2 leading-relaxed text-fd-muted-foreground"><strong className="font-semibold text-fd-foreground">Paste it into Bash.</strong> Cloud Shell can open in PowerShell instead. If its line starts with <code className="font-mono text-[0.9em]">PS</code>, type <code className="font-mono text-[0.9em]">bash</code> and press Enter first.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3"><CopyButton look="main" label="Copy the setup script" text={() => setupScript(mode, url)} /><span className="text-sm text-fd-muted-foreground">Sign-in address: <code className="font-mono">{url}</code></span></div>
          <details className="mt-4"><summary className="cursor-pointer py-2.5 text-sm font-medium underline underline-offset-4">Read the script first</summary><pre className="mt-3 max-h-96 overflow-auto rounded-xl border bg-fd-background p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{setupScript(mode, url)}</pre></details>
        </Card></li>
        <li><Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold">3. Sign in</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">Tenant ID or domain<input className={input} value={tenant} onChange={(e) => setTenant(e.target.value)} aria-invalid={!!tenant && !okTenant} placeholder="contoso.com" autoCapitalize="off" autoCorrect="off" spellCheck={false} /></label>
            <label className="block text-sm font-medium">App ID<input className={input} value={client} onChange={(e) => setClient(e.target.value)} aria-invalid={!!client && !okClient} placeholder="00000000-0000-…" autoCapitalize="off" autoCorrect="off" spellCheck={false} />{client && !okClient && <span className="mt-1 block text-attack">This isn’t a complete ID. It has 36 characters.</span>}</label>
          </div>
          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border bg-fd-background p-4 leading-relaxed">
            <input type="checkbox" checked={yes} onChange={(e) => setYes(e.target.checked)} className="mt-1 size-5 shrink-0 accent-(--signal-ink)" />
            <span>I’m allowed to act in this tenant. My organization and I are solely responsible for what happens there, and I accept the <a href={toHref(pathOf('disclaimer'))} className="font-medium underline underline-offset-4">disclaimer</a>.</span>
          </label>
          {err && <p role="alert" className="mt-4 rounded-xl border border-attack/50 p-3 leading-relaxed text-attack">{err}</p>}
          <Button look="main" big className="mt-5 w-full sm:w-auto" disabled={!here || !okTenant || !okClient || !yes || busy} onClick={() => void go()}>{busy ? 'Opening Microsoft’s sign-in page' : 'Sign in with Microsoft'}<ArrowRight aria-hidden className="size-4.5" /></Button>
        </Card></li>
      </ol>
      <p className="mt-6 flex items-start gap-3 leading-relaxed text-fd-muted-foreground"><ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-ok" />Your sign-in stays in this tab’s memory and is gone when you close it. The page talks to Microsoft and to nobody else. The case is saved in this browser until you delete it.</p>
    </>
  );
}
