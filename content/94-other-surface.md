---
id: other-surface
path: /other/what-they-compromise
title: "Attack surface: what they go after elsewhere"
nav: Attack surface
also: What they go after
group: Learn how they attack
env: other
slot: surface
desc: Code platforms, sign-in services, clusters, VPN devices, mail and hypervisors. What gets taken, who reported it, and what cuts it off.
---

These are the systems outside Azure, AWS, Google Cloud and your own domain that turn up in reports about ARTEX. Each entry says who reported it. The last one is here because people ask about it, and it says that nobody has reported it.

Starting from a product instead? Go to [Attacks by product](#/other-products).

```targets
groups:
  - name: Code and builds
    items:
      - {t: GitHub repositories and Actions, icon: branch, take: "Every secret that a workflow can read, through one changed file", who: "SafeDep, in two public repositories.[^safedep]", s: [xs1], life: "Until each secret is changed at its source"}
      - {t: Self-hosted runners, icon: worker, take: "A build machine of the attacker's own, inside your project", who: "SafeDep and Eye Security.[^safedep][^eye]", s: [xs1, s16], life: "Until it's removed, and nobody can register a new one"}
      - {t: Tokens found on servers, icon: key, take: "Access tokens for GitHub, automation tools and container platforms", who: "Rapid7 found 310 possible secrets in an operator's files, 35 of them GitHub tokens. It saw no proof that they were used.[^rapid7-artex]", s: [xs1], life: "Until revoked"}
  - name: Sign-in
    items:
      - {t: Okta, icon: id, take: "New users, new passwords and factors for administrators, and the secrets of other applications", who: "Okta, about one operator.[^okta-artex][^okta-tokens]", s: [xs2], life: "A token works for 30 days after its last use"}
      - {t: VPN settings and keys, icon: tunnel, take: "The file and the key that let a laptop in", who: "CrowdStrike and the FBI.[^vapor][^fbi]", s: [xs4], life: "Until the certificate or key is revoked"}
      - {t: VPN and network devices, icon: net, take: "The device itself", who: "Unit 42 saw more than a dozen VPN devices attacked within an hour. It doesn't say that any gave way.[^u42-artex]", s: [xs4], life: "Until it's rebuilt"}
  - name: Clusters
    items:
      - {t: Kubernetes outside Azure, icon: k8s, take: "A pod's token, then the node, then the whole cluster", who: "Wiz and Eye Security. CrowdStrike saw root in a production container environment, and doesn't name the platform.[^wiz-artex][^eye][^vapor]", s: [xs3], life: "Until the token's account is gone, and the node is rebuilt"}
      - {t: Deployment tools in the cluster, icon: gear, take: "The secrets that a tool like Argo CD keeps", who: "Wiz.[^wiz-artex]", s: [xs3], life: "Until each secret is changed"}
  - name: Mail and files
    items:
      - {t: Microsoft 365, icon: mail, take: "Mailboxes and files, through an application with a stolen secret", who: "Todyl.[^todyl]", s: [s2, s11], life: "Not recoverable once copied"}
      - {t: Applications that can send mail, icon: mail, take: "The notification feature, used to mass-mail staff", who: "Google saw test emails go to over 1,300 internal users.[^gtig]", s: [os4], life: "Until the application is cut off"}
      - {t: File transfer servers, icon: box, take: "Sign-ins with stolen account passwords", who: "Eye Security saw 13 sign-ins in under three minutes. Each then asked the server to pass a connection on to one of its own services, and the server refused every time.[^eye]", s: [], life: "Until the account passwords are changed"}
  - name: Underneath everything
    items:
      - {t: Hypervisors and backup systems, icon: shield, take: "Every virtual machine at once", who: "Nobody has reported ARTEX here. People with other tools do it often.[^vsphere-attack][^securelist-esxi]", s: [xs5], life: "Until the host is rebuilt"}
```

## How the pieces connect

These systems have one thing in common: they hold keys to other systems. A code platform holds the keys to production. A sign-in service holds the keys to every application. A cluster holds the keys of everything that runs on it.

So look one step further than the system itself. For each, ask **what it can open**, and change that too.

## What isn't in the public record

- How the attacker got into the two GitHub repositories, and who registered the runner.[^safedep]
- Where the Okta tokens and passwords came from. Okta says that they were already stolen, and that it saw no large wave of guessing.[^okta-artex]
- Which VPN product was used at the Greek government body.[^vapor]
- Any use of ARTEX on VMware, Hyper-V or a backup system.
