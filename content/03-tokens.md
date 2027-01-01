---
id: tokens
path: /playbook/tokens
title: "Azure: revoke stolen tokens, cookies and keys"
nav: Revoke stolen tokens and keys
also: What ends a stolen key or token
group: Stop the attacker
desc: Find the thing that was stolen. See how long it keeps working, what stops it, and what doesn't.
---

Find the thing that was stolen. The third column is the cut that works on a copy the attacker already has.

## User tokens and cookies

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Entra session cookie | 24 hours idle if not persistent, 90 days if persistent, extended with use[^ctl] | Revoke sessions, which resets refresh tokens and cookies. Allow a few minutes[^revoke-api][^refresh-tokens] | Password reset, if the cookie came from a passwordless or other non-password sign-in[^refresh-tokens]. Revoking sessions, if the user is a guest[^revoke-api] |
| Refresh token | Usually 90 days, renewed on use. 24 hours for single-page apps and for guests who sign in with an emailed code, 12 hours for some federated guests[^refresh-tokens] | Revoke sessions, or disable the user | Revoking sessions, if the user is a guest. Disable the guest, and ask the home tenant to revoke[^revoke-api][^refresh-tokens]. Most password resets, if a web app holds the token on its server[^refresh-tokens]. Using a new one: old refresh tokens are not revoked when they are redeemed[^refresh-tokens] |
| Primary Refresh Token | 90 days, renewed while the device is used[^prt] | Disable the user, or disable or delete the device[^prt] | Password change, if the PRT was not obtained with a password[^prt] |
| Access token for Exchange, SharePoint, Teams or Graph with a CAE client | Up to 28 hours[^cae] | Revoke sessions, disable the user, reset the password, or high user risk. Up to 15 minutes to land[^cae] | The same events for guests. CAE does not cover guest accounts[^cae] |
| Access token for everything else, including Azure Resource Manager and Key Vault | A random 60 to 90 minutes by default. Two hours for clients such as Teams and Microsoft 365 if the tenant doesn't use Conditional Access[^access-tokens]. A token lifetime policy can make it up to a day[^ctl] | Remove the user's rights at the resource. Azure roles take up to 10 minutes. Data access from a built-in role at a management group can take several hours, so close the network too[^rbac-ts] | Revoking sessions or disabling the user. That only stops the next token |
| Session cookie from a SaaS app or your own app | Whatever the app decides | Sign the user out inside the app. Entra ID can't revoke it[^revoke-user] | Revoking sessions or disabling the user in Entra ID, unless the app is told, for example by automatic provisioning[^revoke-user] |
| Personal access token for Azure DevOps | Until it expires or is revoked | Revoke it, or disable the user in Entra ID and allow up to an hour[^ado-pat] | Don't count on a password reset. The token is a password of its own, and Microsoft doesn't say that a reset ends it[^ado-pat-use] |

## Application and workload tokens

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Client secret or certificate | Until it expires or is removed | Disable the service principal, or deactivate the app registration to block it in every tenant[^deactivate] | Adding a new secret next to it |
| App-only access token | 60 to 90 minutes, 75 on average, with no refresh token[^saf-app] | Remove Azure roles. On Microsoft Graph, one lab saw a disabled app refused in about one to two minutes[^lab]. Microsoft's guidance is to assume access until 90 minutes after the last token was issued, or longer if a token lifetime policy applies, up to a day[^saf-app] | Deleting the secret |
| App-only CAE token | Up to 24 hours. Microsoft names Graph as the only service that supports it[^cae-wi] | On Microsoft Graph: disable or delete the service principal, or high service principal risk[^cae-wi]. Microsoft also says that other services honor such a token until it runs out[^saf-app], so remove Azure roles as well | Anything, if the app is multitenant. CAE covers single-tenant apps only[^cae-wi] |
| Managed identity token | About 24 hours. Azure caches it per target service and you can't force a refresh[^mi-faq] | Remove the identity's direct Azure roles, and close the target's network | Deleting the identity: some services then refuse the token, but Azure RBAC accepts it until it runs out[^mi-faq]. Revoking sessions, Conditional Access, CAE and ID Protection don't cover it[^saf-app][^ca-wi][^idp-wi] |
| Federated token, such as a GitHub or Kubernetes service account token | Minutes to hours. The Entra token it buys lives as long as the rows above | Delete the federated credential, then treat the Entra token as above. Changes take minutes to spread[^wif] | Rotating client secrets. There isn't one |

## Keys, signatures and passwords

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Storage account key | Until regenerated | Regenerate **both** keys, or disallow Shared Key[^st-keys][^st-shared] | Removing roles |
| Account or service SAS | Until its own expiry | Regenerate the key that signed it, or disallow Shared Key[^st-keys][^st-shared] | Revoking user delegation keys |
| User delegation SAS | Up to 7 days[^st-uds] | Revoke the account's user delegation keys. Storage caches them, so expect a delay[^st-uds] | Regenerating account keys, or disallowing Shared Key[^st-keys][^st-shared] |
| Secret, key or certificate read from Key Vault | Until changed where it is used | Change it at the system that issued it | A new version in Key Vault |
| App Service publishing credentials | Until reset | Turn off SCM and FTP basic authentication, then reset them[^app-basic][^app-creds] | Disabling the user who downloaded them |
| Function host and master keys | Until renewed | Renew the key[^fn-keys] | Deleting and recreating the function. The stored key can come back[^fn-keys] |
| Automation webhook URL | Until it expires or is disabled | Disable the webhook. The URL itself is the credential[^auto-hook] | Removing the caller's roles |
| AKS cluster-admin certificate | Until cluster certificates are rotated | Disable local accounts, then rotate the certificates[^aks-local] | Disabling local accounts alone |
| Token-signing certificate from AD FS | Forged tokens work until you replace the certificate | Rotate it **twice**, because Entra ID remembers the previous one. Update Entra ID, remove the old certificate, then revoke everyone's sessions[^adfs-emerg]. [Scenario 15](#/s15/adfs) has the steps | Resetting user passwords |

## Work out your hold time

Don't give a compromised identity its rights back until every token it could hold has expired. For a managed identity, that means a day. A token lifetime policy can stretch the 90 minutes of other tokens to a day as well.[^saf-app] `Get-MgPolicyTokenLifetimePolicy -All` lists the policies in your tenant.

:::holdcalc
:::

> [!TIP]
> Find the last issue time in the logs. For apps, use the last successful row in `AADServicePrincipalSignInLogs`. For managed identities, run the query in [scenario 1, step 6](#/s1/hold). If you have no logs, count from the moment you cut.

## Who can still get a token after each control

| Control | Users | Your single-tenant apps | Vendor and multitenant apps | Managed identities |
| --- | --- | --- | --- | --- |
| Conditional Access policy for users | Blocked | Not affected | Not affected | Not affected |
| Conditional Access for workload identities[^ca-wi] | Not affected | Blocked | Not covered | Not covered |
| Disable the service principal[^disable-sp] | Blocked for that app | Blocked | Blocked in your tenant | Microsoft says you can't disable one like an app[^saf-app] |
| Deactivate the app registration[^deactivate] | Blocked for that app, in all tenants | Blocked | Only the owner can do it | No app registration exists |
| Continuous access evaluation[^cae][^cae-wi] | Exchange, SharePoint, Teams, Graph | Graph only | Not covered | Not covered |
| Remove Azure roles | Loses Azure | Loses Azure | Loses Azure | Loses Azure |
