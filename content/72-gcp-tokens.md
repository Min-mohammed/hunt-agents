---
id: gcp-tokens
path: /google-cloud/credentials
title: "Google Cloud: revoke stolen keys and tokens"
nav: Revoke stolen tokens and keys
also: What ends a stolen key or token
group: Stop the attacker
env: gcp
slot: tokens
desc: How long each Google Cloud key, sign-in and token works, what stops a copy that they already have, and what doesn't.
---

Find the thing that was stolen. The third column is the cut that works on the copy the attacker has.

## Service accounts

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Key file | Until someone switches it off, unless it was made with an end date | [G1](#/g1): switch off the account, then its keys | A new key next to it |
| Access token | 1 hour. Up to 12 for accounts that your organization allows it for[^gcp-longer] | [G1](#/g1). It is refused while the account is off[^gcp-creds] | Switching off the key.[^gcp-keys] Stopping the machine it came from |
| Token made for another account | The same | [G1](#/g1) for that other account | Cutting only the account that made it |
| Token from outside, such as GitHub or another cloud | Up to 1 hour[^gcp-creds] | Disable the pool that lets it in, [as shown below](#/gcp-tokens/service-accounts)[^gcp-creds] | Disabling only the provider inside the pool. That stops new tokens, and not the ones already issued[^gcp-creds]. Switching off keys. There are none |
| HMAC key for storage | Until someone switches it off | Switch it off by itself, [below](#/gcp-tokens/keys-that-are-easy-to-forget) | Looking only at the list of ordinary keys. It isn't there |

A **pool** is the list of outside systems that may sign in without a key. To disable one, run `gcloud iam workload-identity-pools update POOL --location global --disabled --project PROJECT`. Google then refuses new tokens and those already issued. It stops everything that signs in through that pool. Leave it off for at least an hour, because tokens that haven't run out work again when you turn it on. The way back is the same line with `--no-disabled`. If the outsider acted as a service account, run [G1](#/g1) for that account too.

## People

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Access token | 1 hour | Take the roles away with [G2](#/g2) | Suspending the person, a new password, or signing them out[^gcp-creds] |
| Refresh token of the gcloud tool | Until it's revoked, unless your organization limits sessions | Remove **Google Cloud CLI** from the person's connected apps. That ends the access tokens made with it too[^gcp-creds] | A new password alone |
| Saved sign-in for programs, from `gcloud auth application-default login` | The same | Remove **Google Auth Library** from the person's connected apps[^gcp-creds] | Removing only Google Cloud CLI |
| Browser cookie | As long as your session setting allows | Sign the person out **and** force a password change, in the Google Admin console[^gcp-creds] | [G2](#/g2) alone. They still see everything outside the project |

## Links, API keys and secrets

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Signed link to an object | Up to 7 days with today's way of signing, V4[^gcp-r-signed]. For the older V2, Google only advises a week at most[^gcp-r-signedv2] | It works until it ends, or until the key that signed it is replaced[^gcp-r-signed] | Closing the bucket to the public |
| Standard API key (`AIza...`) | Until it's deleted | [G5](#/g5). One test found deleted keys working for up to 23 minutes[^gcp-apikey] | Taking roles away. It needs none |
| API key bound to a service account. New keys from Google AI Studio are of this kind since 28 May 2026[^gcp-r-geminikey] | Until it's deleted | [G5](#/g5). Calls with it run as that account,[^gcp-r-apikeys] so [trace the account](#/g1/trace) as well | Counting on [G1](#/g1) alone. Google's page on keys doesn't say that it stops them |
| Secret read from Secret Manager | Until it's changed where it is used | Change it at the system that issued it | Switching off the version. That only stops the next reader |
| SSH key in the metadata | As long as it stands there | Take it out of the machine **and** out of the project's metadata, or [isolate the machine](#/g3) | Taking it out of one of the two |

Google's page on signed links doesn't say what happens to one when the account behind it is switched off. Assume that it goes on working. If the data matters, move the object.

A link can also be signed without a key file, with a key that Google keeps and changes itself. The gcloud tool lets such a link live for 12 hours at most.[^gcp-r-signurl] You have no key to replace then, so move the object if you can't wait.

To see which API keys are bound to an account, run `gcloud services api-keys list --format json` and look for the field `serviceAccountEmail`.

## Keys that are easy to forget

HMAC keys open Cloud Storage the way AWS keys open S3. They have a list of their own. Look at it for every account you cut. It shows the keys of service accounts:

```bash risk=readonly title="HMAC keys of service accounts, and whose they are"
gcloud storage hmac list --project {{GCP_PROJECT}}
```

```bash risk=disruptive title="Switch one off"
gcloud storage hmac update ACCESS_ID --deactivate --project {{GCP_PROJECT}}
```

It can take up to 3 minutes before the key is refused.[^gcp-r-consistency] The way back is the same line with `--activate`.

People can have HMAC keys too. Those aren't in this list. Each person sees their own in the console, under **Cloud Storage**, **Settings**, **Interoperability**.

## Work out your hold

Don't undo a cut while a stolen token can still be alive.

| You cut | Wait at least |
| --- | --- |
| A service account | 1 hour, or up to 12 if your organization allows longer tokens[^gcp-creds] |
| A person | 1 hour after the roles went, and until both apps are removed and the person has a clean computer |
| A project, with [G2](#/g2) | Until every account you give a role back to has been checked |

Longer tokens are only possible for accounts that are named in the organization policy `iam.allowServiceAccountCredentialLifetimeExtension`.[^gcp-longer] Someone who can read the organization's policies can tell you in a minute whether yours is one of them.

## Who is stopped by what

| Control | Service accounts | People | From outside, through a pool | API keys | Public |
| --- | --- | --- | --- | --- | --- |
| Switch off the account | Stopped | Not possible | Stopped, if they act as that account | Not affected, if the key is a standard one | Not affected |
| Take the roles away on the project | Stopped in that project | Stopped in that project | Stopped in that project | Not affected, if the key is a standard one | Not affected |
| Disable the pool | Not affected | Not affected | Stopped. If they took a token of a service account, that needs G1 | Not affected | Not affected |
| Suspend the person in Workspace | Not affected | No new sign-in | Not affected | Not affected | Not affected |
| Delete the API key | Not affected | Not affected | Not affected | Stopped | Not affected |
| Close the buckets to the public | Not affected | Not affected | Not affected | Not affected | Stopped |
