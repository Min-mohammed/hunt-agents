---
id: gcp-prepare
path: /google-cloud/prepare
title: "Google Cloud: set up your access and tools"
nav: Set up your access and tools
group: Get ready
env: gcp
slot: prepare
desc: The account you respond with, somebody who can act above the project, a copy of the settings, and the logs that are off by default.
---

> [!CAUTION]
> **You are responsible for what you run.** From here on the pages hold scripts that switch off accounts, take roles away and close networks. Read each one, test it outside production, and get approval. See the [disclaimer](#/disclaimer).

Fill in your [incident details](#params) first. Then every command on every page has them.

## Roles you need

| To do this | You need |
| --- | --- |
| Take everyone's roles away | Owner, given to you on the project itself |
| Cut service accounts and their keys | Service Account Admin and Service Account Key Admin |
| Switch off HMAC keys | Storage HMAC Key Admin[^gcp-bucket-roles] |
| Disable a pool that lets outside systems in | IAM Workload Identity Pool Admin[^gcp-r-wif-manage] |
| Isolate machines | Compute Admin, and Service Account User if a machine runs as a service account[^gcp-r-computeiam] |
| Close data | Storage Admin and Secret Manager Admin |
| Delete API keys | API Keys Admin |
| Take away a role that comes from above | Someone who may change roles on the folder or the organization |
| Suspend a person, or remove an app from their account | An administrator of Google Workspace or Cloud Identity |
| Look without changing | Viewer, Security Reviewer and Private Logs Viewer. It's enough for the trace, and for most of the copy below |

The last three are often three different people. Find them now, and write down their phone numbers.

## Check your way back in

[G2](#/g2) takes roles from everyone except the person who runs it. Make sure that this is you, and that nobody can take it from you:

```bash risk=readonly title="Who are you, and which roles do you have on the project itself?"
gcloud config get-value account
gcloud projects get-iam-policy {{GCP_PROJECT}} --flatten "bindings[].members" --filter "bindings.members:user:$(gcloud config get-value account 2> /dev/null)" --format "table(bindings.role, bindings.condition.title)"
```

- [ ] The answer lists `roles/owner`. If it lists nothing, your rights come from above or through a group.
- [ ] Your account has a second factor in the form of a key, and you didn't use it on a machine that may be theirs.
- [ ] A second account can do the same. It's a new one, or one that nobody has used for a while.
- [ ] Somebody can sign in as a super administrator of Google Workspace today.

## Connect

**Never used Google Cloud?** [How to run a script](#/gcp-how) goes through it step by step.

Use Google Cloud Shell, or a computer with bash, `jq` and the gcloud tool. Cloud Shell works with the rights of whoever is signed in, so check who that is before you paste anything.

The undo of a script reads the file that the cut wrote. Run both in the same folder. Cloud Shell keeps your home folder until you haven't used it for 120 days.[^gcp-r-shell] Download the records.

## Save the state before you change it

The copy is your evidence of what the attacker changed, and it helps you to put things back. It holds roles, the roles from above, service accounts and their keys, the project's own roles and what they may do, machines, firewall rules, buckets, log exports, and the names of secrets and API keys. It never holds the values of those.

```bash risk=readonly title="Copy the settings of the project to a folder" file=gcp-save-state.sh
```

It says what it couldn't read, or could read only in part. A service that nobody switched on in the project is named there too, and that's fine. Take the folder out of the project when it's done. It is a map of who may do what, and it holds the start-up scripts of your machines. People sometimes write passwords in those, so guard the folder like a secret.

> [!IMPORTANT]
> Don't let the copy hold up an urgent cut. Start it in one window, and cut in the other.

## Turn on the logs you will need

Logs don't reach back. Whatever is off today is unknown until now.

| Log | Tells you | Is it on? |
| --- | --- | --- |
| Admin Activity | Every change to settings, roles, keys and machines | Always.[^gcp-r-audit] Kept for 400 days[^gcp-r-retention] |
| Data Access | Who read a secret or an object, and who made a token for another account | Off, except for BigQuery.[^gcp-r-audit] Kept for 30 days unless you change it[^gcp-r-retention] |
| Reads of a public object | Who read it, but only in the bucket's usage logs. They are in no audit log[^gcp-r-storage-log] | Off, until you turn on usage logs |
| VPC flow logs | Which machine talked to which address | Off, until you turn them on |
| Google Workspace sign-ins | Where a person signed in from | On, in the Google Admin console |

Turn on the data access logs at least for Secret Manager, Cloud Storage and IAM. They cost money by volume, so ask who pays before you turn them on for everything.

## Do these on a quiet day

These take an hour on a quiet day. During an attack they can't be done at all, or only badly.

- [ ] Data access logs are on for IAM, Secret Manager and Cloud Storage, and go to a project of their own.
- [ ] Roles on the organization and on folders belong to a handful of people. Applications have theirs on one project.
- [ ] An organization policy stops new service account keys. Each key that is left has an owner.
- [ ] Machines don't run as the default service account with the Editor role.
- [ ] Every API key is limited to one service.
- [ ] You know whether any account may have [tokens that live longer than an hour](#/gcp-tokens/work-out-your-hold).
- [ ] You made a test account for [the last check](#/gcp-prove), and did a cut and an undo with it.
