Hunt ARTEX: the scripts for your own servers

Before you run one
- Read its page in the playbook. It says who will notice, and how to get back.
- Windows marks files that come from the internet. In this folder, run:  Get-ChildItem *.ps1 | Unblock-File
- The settings are in the first lines of each file. As they are, the scripts only look or make a practice run.
  One exception: ad-own-accounts.ps1 makes the two accounts that it names.
- Open Windows PowerShell as administrator and run:  .\onprem-ready.ps1
  It changes nothing, and says whether the others will work from this machine and with your account.
  Are scripts refused? Then run:  powershell.exe -ExecutionPolicy Bypass -File .\onprem-ready.ps1
- Stay in this folder. The scripts save their lists where your window is, and look for them there. Without the lists there is no undo.
  To change a list, use Notepad. Excel can save it in a form that the scripts can't read.
- Do a practice run now and then, while nothing is wrong.


On-premises kill switches
  onprem-ready.ps1         Check the tools, your rights and every domain controller

D1. Switch off every domain administrator
  ad-own-accounts.ps1      At a domain controller: one account for you and one for an emergency
  ad-list-admins.ps1       Find every account that can take over the domain
  ad-disable-accounts.ps1  Switch off every account on the list, except your two
  ad-enable-accounts.ps1   Switch accounts on again, from the saved list

D2. Switch off every domain account
  ad-list-users.ps1        Save every account that is switched on

D3. End every Kerberos ticket
  ad-reset-krbtgt.ps1      Check, and then reset the krbtgt password once

D4. Close remote control of domain controllers
  dc-list-agents.ps1       Programs on each controller that don't come with Windows
  machine-close.ps1        On each domain controller

D5. Stop Group Policy
  gpo-stop-delivery.ps1    Look at, close or open the policy share on every controller
  gpo-list-code.ps1        Policies that run something, newest first
  gpo-disable.ps1          Keep a copy of one policy, then switch it off
  gpo-list-editors.ps1     Who may change or link a policy, apart from the usual administrators

D6. Stop certificate sign-ins
  ca-list-issued.ps1       On the certificate authority: certificates that carry somebody else's name
  ca-stop-signins.ps1      Look at, empty or restore the list of trusted authorities
  ad-tied-keys.ps1         Find keys and certificates on accounts, take them off, or put them back

D7. Cut the link to the cloud
  cloud-link-accounts.ps1  Look at the accounts that tie the domain to the cloud, or switch them off
  cloud-link-services.ps1  Find and stop the services that link servers to the cloud

D8. Close off other domains
  ad-limit-trusts.ps1      Look at every trust, then close or open one

D9. Stop spread between machines
  gpo-stop-spread.ps1      Block file sharing and remote control between machines

D10. Full on-premises lockdown
  dc-own-password.ps1      On each controller, one after the other: change its own password twice

Cut off a machine that controls the rest
  dc-take-over.ps1         On the clean controller: take over the roles, then forget the lost one

X3. Take web sites offline
  iis-look.ps1             On the web server: worker processes, and everything they started
  iis-stop-sites.ps1       On the web server: stop the sites, and keep them stopped

X4. Protect backups and hypervisors
  host-local-only.ps1      Look at who can run this host, take the domain's accounts out, or put them back

On-premises: set up your access and tools
  ad-save-state.ps1        Copy the settings of the domain to a folder

On-premises: check that they're really out
  ad-replay.ps1            Try one account on every controller, and say when each one refuses it

A Windows web server taken over
  iis-save-evidence.ps1    On the web server: copy the logs, compiled pages, settings and tasks
  iis-check-updates.ps1    On the web server: do the fixes work, or is a restart missing?
  iis-machine-keys.ps1     On the web server: who has fixed keys, and new ones for one site

Newer than the last run on Windows
One thing in each of these has only run against a simulation so far:
  onprem-ready.ps1         it asks for an enterprise administrator only where a script needs one
  gpo-list-editors.ps1     it names a department that is hidden from you, and goes on with the rest
  ca-list-issued.ps1       it names a certificate that it can't read, and goes on with the rest
  ca-stop-signins.ps1      it looks at each controller for up to 30 seconds instead of 20, and doesn't wait until the policy update has ended
  ad-tied-keys.ps1         when one account refuses the change, it goes on with the others
  cloud-link-accounts.ps1  when a controller refuses to change one account, it still checks the others there
  ad-limit-trusts.ps1      it stops when $Action holds a word that it doesn't know
  dc-own-password.ps1      the advice at the end has one more line
