---
id: aws-tokens
path: /aws/credentials
title: "AWS: revoke stolen keys, sessions and tokens"
nav: Revoke stolen tokens and keys
also: What ends a stolen key or token
group: Stop the attacker
env: aws
slot: tokens
desc: How long each AWS key, session and token works, what stops a copy that they already have, and what doesn't.
---

Find the thing that was stolen. The third column is the cut that works on the copy the attacker has.

The first letters of a key ID tell you which kind it is. `AKIA` belongs to a user, or to the root user, and never expires. `ASIA` is temporary and comes with a session token.

## Keys and sessions

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Access key of a user (`AKIA`) | Until someone switches it off | [A1](#/a1): deny the user, then switch the key off | Changing the console password |
| Access key of the root user (`AKIA`) | Until someone switches it off or deletes it | [A3](#/a3) at once, if the account is a member of an organization. Then delete the key, as root or from the management account with centralized root access[^aws-root-task] | [A1](#/a1). It works on IAM users only |
| Role session (`ASIA`) | 15 minutes up to the role's longest session, 1 hour by default[^aws-sts-life] | [A2](#/a2): refuse every session from before the cut[^aws-revoke] | Switching off the key that took the role. Changing the trust policy |
| Session from a machine's metadata service | About 6 hours.[^aws-presign] The machine gets the next one at least 5 minutes before[^aws-imds-role] | [A2](#/a2) for the role, and [A4](#/a4) for the machine so that it can't fetch the next one | Taking the role off the machine |
| Session made with `GetSessionToken` or `GetFederationToken` | 15 minutes to 36 hours, 12 hours by default[^aws-sts-life] | [A1](#/a1). A deny on the user covers these sessions too[^aws-temp-off] | Switching the key off, and nothing else. Exaforce reports that the session goes on[^aws-exaforce] |
| Sign-in made with `aws login` | Up to 12 hours if nobody changed the setting, up to 90 days if somebody did[^aws-signin] | [A1](#/a1) for a user, [A2](#/a2) for a role. Then end the sign-in with `aws signin batch-revoke-sessions`, as [A2](#/a2/signins) says | Ending the sign-in, and nothing else. Credentials that it gave out already can work until they expire[^aws-signin] |
| Session of the root user | 1 hour, if it was made with `GetSessionToken`[^aws-sts-life]. A console session can be longer | [A3](#/a3) from the organization. In the management account, wait it out | A policy inside the account. Root's sessions can't be changed there[^aws-temp-off] |
| Session that came through Cognito | As any role session | [A2](#/a2) for the role that the pool hands out, then [A6](#/a6) | Disabling the account in the user pool |
| Session of a service-linked role | Only that AWS service can use it | You can't revoke it[^aws-revoke] | [A2](#/a2) refuses to try |

## People from IAM Identity Center

A person who signs in through IAM Identity Center holds two things: a session in the portal, and one session in each account they opened.

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Portal session | Up to 90 days, depending on your setting[^aws-idc-sessions] | Disable the user in Identity Center, and end their sessions there | Changing the password only |
| Session in an AWS account | Up to 12 hours, depending on the permission set[^aws-idc-sessions] | A deny for that person in a service control policy | Disabling or deleting the user. AWS says that these sessions go on[^aws-idc-sessions] |

AWS describes that policy, and wants it to stay in place for at least 12 hours.[^aws-idc-revoke] It names the person by their user ID in Identity Center. Make it before you need it, because attaching a policy to the organization isn't something to try for the first time during an attack.

## Links, API keys and secrets

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Presigned link to an object in S3 | Up to 7 days if a user's key signed it. Otherwise until the session that signed it ends[^aws-presign] | Cut the identity that signed it, with [A1](#/a1) or [A2](#/a2)[^aws-presign] | Closing the bucket to the public. The link isn't public access |
| Bedrock key, long-term | Until its end date, or until someone switches it off | [A1](#/a1). It belongs to a user[^aws-bedrock] | [A2](#/a2) |
| Bedrock key, short-term | 12 hours, or as long as the session it was made from if that is shorter[^aws-bedrock-keys] | [A2](#/a2) for a role, [A1](#/a1) for a user. Cut the one that made the key[^aws-bedrock] | Looking for the key. You can't switch off a single one |
| Secret read from Secrets Manager or Parameter Store | Until it's changed where it is used | Change it at the system that issued it | A new version in Secrets Manager alone |
| Key pair of a machine | As long as the machine accepts it | Take it out of `authorized_keys`, or [isolate the machine](#/a4) | Deleting the key pair in EC2 |
| Copy of a disk, shared with their account | Forever, once they copied it | Change every secret that was on the disk | Taking the sharing away |

A download that has begun goes on when the link expires.[^aws-presign] AWS doesn't say whether cutting the identity stops one, so don't count on it.

## Work out your hold

Don't undo a cut while a stolen session can still be alive.

| You cut | Wait at least |
| --- | --- |
| One role | The role's longest session. The undo in [A2](#/a2) keeps the old sessions refused, and tells you when they've run out |
| A user | 36 hours. Whoever has the key can make a session with `GetSessionToken`, and that needs no permission,[^aws-gst] so an empty search in the user's policies proves nothing. The undo in [A1](#/a1/undo) keeps sessions from before it refused. A new user is still better than bringing the old one back |
| A person in Identity Center | 12 hours[^aws-idc-revoke] |
| An account, with [A3](#/a3) | Until every identity behind the freeze has a cut of its own |

For a user or a role, end the sign-ins that were made with `aws login` first, as [A2](#/a2/signins) says. They can go on getting new credentials for up to 90 days.[^aws-signin]

## Who is stopped by what

| Control | IAM users | Roles | Root user | People from outside | Service-linked roles |
| --- | --- | --- | --- | --- | --- |
| Deny on the user | Stopped | Not affected | Not possible | Not affected | Not affected |
| Deny on the role | Not affected | Stopped | Not affected | Stopped, if they took the role | Not affected |
| Service control policy, from the organization ([A3](#/a3)) | Stopped | Stopped | Stopped | Not affected | Not affected |
| Resource control policy, from the organization | Stopped | Stopped | Stopped | Stopped | Not affected |
| Policy on the bucket or the secret | Stopped, if it says so | Stopped, if it says so | Stopped, if it says so | Stopped | Depends on the policy |
| Isolated machine | Not affected | The machine gets no new session | Not affected | Not affected | Not affected |

A resource control policy guards the resources of an account, whoever asks for them. It works only for the services that support it, S3, Secrets Manager and KMS among them, and not for resources in the management account.[^aws-rcp] No script on this site makes one.
