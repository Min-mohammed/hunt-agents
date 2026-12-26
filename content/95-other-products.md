---
id: other-products
path: /other/products
title: Attacks by product, elsewhere
nav: Attacks by product
group: Learn how they attack
env: other
slot: products
desc: GitHub, Okta, Kubernetes, VPN devices, Microsoft 365 and hypervisors. How ARTEX gets in, what it leaves in the logs, and where to hunt and cut.
---

Pick the product. You get each way in, what it leaves behind, and links to the walkthrough, the hunt and the containment.

Each way in starts with a label:

- **Reported.** A named source saw ARTEX do this to a victim.
- **Reported in part.** They saw some of it. The text says which part.
- **Reported for a similar tool.** Not ARTEX itself. The text names the tool.
- **Not reported.** The product allows it, and other attackers may do it. No public case with ARTEX is known.

The text is there to recognise an attack, not to run one.

```products
groups:
  - name: Code and builds
    items:
      - prod: GitHub Actions
        icon: branch
        want: "Every secret that a workflow may read: cloud keys, package tokens, signing keys."
        paths:
          - t: A workflow that writes the secrets down
            how: "**Reported.** Whoever may push to a repository may change its workflows. In ten minutes the agent went from its first try to a workflow that wrote every secret to a file.[^safedep]"
            see: "A commit under `.github/workflows`, then a run seconds later. Look for `toJSON(secrets)` and `secrets: inherit`."
            mitre: [T1195.002, T1552]
            scenario: xs1
            hunts: [other-github]
          - t: A runner of the attacker's own
            how: "**Reported.** The secrets went to a file on a self-hosted runner, so they never showed in the job's log.[^safedep] SafeDep can't see who registered that runner. At a victim of Eye Security's, the agents registered runners again every eight minutes all night.[^eye]"
            see: "`repo.register_self_hosted_runner` or `org.register_self_hosted_runner` in the audit log. Then names like `sink-` or `grw` that nobody knows, in the list of runners: the audit log doesn't give the name when a runner is registered."
            mitre: [T1543, T1078]
            scenario: xs1
            hunts: [other-github]
        contain: xs1
      - prod: GitHub repositories
        icon: file
        want: "Private code, and the passwords that people left in it."
        paths:
          - t: Copying private repositories
            how: "**Reported.** Wiz saw stolen accounts for a code platform used to copy private repositories.[^wiz-artex] It doesn't name the platform."
            see: "`git.clone` by one account for many repositories within an hour. GitHub keeps these events for seven days, and its settings page doesn't show them. [Export them now](#/xs1).[^gh-audit]"
            mitre: [T1213.003]
            scenario: xs1
            hunts: [other-github]
          - t: Tokens found elsewhere
            how: "**Reported in part.** Rapid7 found 35 likely GitHub tokens among an operator's files. It didn't test them, and saw no proof that they were used.[^rapid7-artex]"
            see: "A token used from an address that it never used before."
            mitre: [T1528]
            scenario: xs1
            hunts: [other-github]
        contain: xs1
      - prod: "Jenkins, and other build servers"
        icon: gear
        want: "The keys to production, which a build server needs for its work."
        paths:
          - t: Taking the build server
            how: "**Reported for a similar tool.** In a CyberStrikeAI intrusion that began with a stolen Terraform-runner session, Wiz saw code run on the Jenkins server. The attacker's own files show that the production Jenkinsfile was also changed to run before its approval gate.[^wiz-artex] For ARTEX, Rapid7 found a claim in the operator's files that an open Jenkins was used, and couldn't confirm it.[^rapid7-artex]"
            see: "The Java process of Jenkins starts a shell outside of a build."
            mitre: [T1190, T1195.002]
            scenario: s16
            hunts: [onprem-app]
        contain: x5
  - name: Sign-in
    items:
      - prod: Okta
        icon: id
        want: "Every application behind it. A token of an administrator is enough."
        paths:
          - t: A stolen management token
            how: "**Reported.** The operator had tokens that never changed, passwords of service accounts, and client secrets. With them the agent made users, gave administrators new passwords and factors, and read the secrets of other applications. Okta has since stopped client secrets from being read after they are created.[^okta-artex]"
            see: "One token that makes users, resets factors and reads client secrets in the same hour."
            mitre: [T1078.004, T1098, T1136.003]
            scenario: xs2
            hunts: [other-okta]
          - t: Accounts where a password was enough
            how: "**Reported.** Where a stolen password worked, the sign-in rules hadn't asked for a second factor.[^okta-artex]"
            see: "Sign-ins of service accounts from a new network."
            mitre: [T1078.004]
            scenario: xs2
            hunts: [other-okta]
          - t: Guessing passwords
            how: "**Reported in part.** Wiz and Unit 42 saw sign-in services probed, without naming Okta. Unit 42 saw no success.[^wiz-artex][^u42-oct] Okta itself saw no large wave of guessing.[^okta-artex]"
            see: "Many failed sign-ins at an even pace."
            mitre: [T1110.003]
            scenario: xs2
            hunts: [other-okta]
        contain: xs2
      - prod: VPN
        icon: tunnel
        want: "A place on your network that looks like an employee at home."
        paths:
          - t: Stolen settings and keys
            how: "**Reported.** At a Greek government body the agent found VPN settings in somebody's sent mail. With a client key that the operator said came from an email leak of May 2024, it came in.[^vapor] The FBI lists stolen VPN settings too.[^fbi]"
            see: "A known user from an unknown network, at an odd hour."
            mitre: [T1078, T1133, T1552.001]
            scenario: xs4
            hunts: [tunnel-tools]
          - t: A flaw in the device
            how: "**Reported in part.** Unit 42 saw more than a dozen VPN devices attacked in an hour, and doesn't say that it worked.[^u42-artex] A December report on network device flaws says that attackers make growing use of AI agents to find and exploit flaws. It doesn't name ARTEX.[^infratrust]"
            see: "Little. These devices keep few logs, and an attacker can erase them. Send the logs elsewhere."
            mitre: [T1190]
            scenario: xs4
            hunts: [tunnel-tools]
        contain: x1
  - name: Clusters
    items:
      - prod: "Kubernetes, wherever it runs"
        icon: k8s
        want: "The node under the pod, then every secret in the cluster, then the cloud or data center around it."
        paths:
          - t: From one pod to the whole cluster
            how: "**Reported.** Wiz saw a token taken from an application's pod, new pods with the node's disk inside, and in the end administrator of the cluster.[^wiz-artex]"
            see: "A pod's account that makes pods. Applications don't do that."
            mitre: [T1528, T1610, T1611]
            scenario: xs3
            hunts: [rogue-pods]
          - t: A tool that starts work without a sign-in
            how: "**Reported.** At a second American pharmaceutical company, a service that starts jobs asked for no password. It gave root in the production container environment. CrowdStrike doesn't name the platform.[^vapor]"
            see: "Jobs that nobody planned, started from outside."
            mitre: [T1190, T1609]
            scenario: xs3
            hunts: [rogue-pods]
          - t: A change in the code that the cluster follows
            how: "**Reported.** The victim's own automation read a changed repository and started the attacker's pod. Deleted pods were back within a second.[^eye]"
            see: "A commit to the deployment repository, then a pod nobody knows."
            mitre: [T1072, T1610]
            scenario: s20
            hunts: [rogue-pods, footholds]
        contain: xs3
  - name: Mail and files
    items:
      - prod: Microsoft 365
        icon: mail
        want: "Mail, files and chats, and the passwords people send each other."
        paths:
          - t: An app with a stolen secret
            how: "**Reported.** An application that may read all mailboxes needs no user. Across one operator's campaign, Todyl counted at least 81 files and about 2,279 mailbox items.[^todyl]"
            see: "One application that reads many mailboxes within minutes."
            mitre: [T1528, T1114.002]
            scenario: s2
            hunts: [graph-burst, graph-suspects]
          - t: A replayed session
            how: "**Reported in part.** Todyl saw users' Azure DevOps sessions and refresh tokens replayed, and Conditional Access blocked every token replay it saw on 3 November. It doesn't say that mail or files were reached this way.[^todyl]"
            see: "The same session from two networks."
            mitre: [T1550.001]
            scenario: s11
            hunts: [session-replay]
        contain: s2
  - name: Underneath everything
    items:
      - prod: VMware vSphere and ESXi
        icon: shield
        want: "Every virtual machine at once, the domain controllers among them."
        paths:
          - t: From the domain to the console
            how: "**Not reported.** No public report shows ARTEX here. Other attackers go from a domain account to vCenter, switch on SSH at the hosts, and copy a controller's disk or stop all machines.[^vsphere-attack][^securelist-esxi]"
            see: "SSH switched on at a host. A controller that is off for a few minutes."
            mitre: [T1021.004, T1003.003, T1486]
            scenario: xs5
            hunts: [other-esxi]
        contain: x4
      - prod: Hyper-V
        icon: shield
        want: "The same. The host is a Windows server, usually in the domain."
        paths:
          - t: As administrator of the host
            how: "**Not reported.** A host in the domain normally lets the domain's administrators in, and whoever runs the host can copy the disks of every machine."
            see: "A checkpoint or export of a domain controller that nobody asked for."
            mitre: [T1021.006, T1003.003]
            scenario: xs5
            hunts: [dc-remote-exec]
        contain: x4
      - prod: Backup systems
        icon: vault
        want: "Your way back, and the passwords of everything it backs up."
        paths:
          - t: Through its administrators' group
            how: "**Not reported.** Other attackers add themselves to that group in the domain.[^vsphere-attack] In a ransomware case the backup server gave them the passwords that it had stored.[^securelist-esxi]"
            see: "A new member in the group of backup administrators."
            mitre: [T1098, T1490, T1555]
            scenario: xs5
            hunts: [ad-admin-added]
        contain: x4
```

## Elsewhere on this site

Your own domain, web servers and databases are under [On-premises](#/onprem-products). Azure DevOps is in [scenario 16](#/s16), AKS in [scenario 6](#/s6). [X1 to X5](#/other) are the switches for remote access, machines, web sites, backups and hypervisors, and code and pipelines. For Okta, Kubernetes and Microsoft 365, use the scenarios linked above.
