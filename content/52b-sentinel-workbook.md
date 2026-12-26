---
id: sentinel-workbook
path: /sentinel-workbook
title: "A dashboard for Sentinel: import the workbook"
nav: A dashboard for Sentinel
group: Find the attacker
env: [azure, aws, gcp]
desc: One screen in Microsoft Sentinel with the hunts for Azure, AWS, Google Cloud, web servers and identities. Import it in about five minutes.
---

The workbook **Agent-Driven Intrusion Hunting** is the picture, and the [detections](#/detections) are the alarm. It only reads. Nothing runs until you open it, and it raises no alerts.

It's free and public, under the MIT License.[^lib]

## What you get

| Tab | What it shows |
| --- | --- |
| Start | Which logs arrive, and which are missing. **Read this one first** |
| Hunt guide | The method, and what to do with a finding |
| Overview | The source addresses to look at first, with a score and the reasons |
| Web, Hosts, Credentials, Identity, Azure, Data | The hunts along the path of an intrusion |
| AWS, GCP | The same for CloudTrail (`AWSCloudTrail`) and Google's audit logs (`GCPAuditLogs`) |
| Persistence | What was left behind, and what happened after your cut |
| AI agents | Agent tools inside your company, and use of your own AI services |
| Sweep and investigate | One address, account or app, across every log |
| Visibility gaps | The known blind spots, and what to ask for |

You can look at it before you import anything: download [workbook-demo.html](https://github.com/Min-mohammed/agent-driven-intrusion-hunting/blob/main/demo/workbook-demo.html) and open it in a browser. Its data is made up.

## Before you start

- [ ] A Log Analytics workspace with Microsoft Sentinel on it.
- [ ] **Workbook Contributor** on the resource group where the workbook will live.
- [ ] **Reader** on the workspace and its subscription, for everyone who opens it.
- [ ] For the AWS and GCP tabs, the matching connector in Sentinel.[^det-connect-aws][^det-connect-gcp] Without it, those tabs stay empty.

## Import it

#### [Deploy button](#tab/deploy)

The quickest way. You need the right to create deployments in the resource group.

1. [Open the template in the Azure portal](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2FMin-mohammed%2Fagent-driven-intrusion-hunting%2Fmain%2FAgentDrivenIntrusionHunting.arm.json).
2. Choose the subscription and the resource group of your Sentinel workspace.
3. For **Workspace Resource Id**, paste the ID of the workspace. You find it under **Log Analytics workspaces**, your workspace, **Properties**, **Resource ID**.
4. Select **Review + create**, then **Create**.
5. In Microsoft Sentinel, open **Workbooks**, **My workbooks**.

#### [By hand](#tab/hand)

Works without a template, and lets you read the file first. The author recommends this way.

1. Download [AgentDrivenIntrusionHunting.workbook.json](https://raw.githubusercontent.com/Min-mohammed/agent-driven-intrusion-hunting/main/AgentDrivenIntrusionHunting.workbook.json). It has 2.6 MB.
2. In Microsoft Sentinel, open **Workbooks**, then **Add workbook**, then **Edit**.
3. Open the **Advanced Editor**, the button with `</>`. Keep **Gallery Template**.
4. Delete everything in the box and paste the whole file. Select **Apply**, and give it a moment.
5. Select **Done Editing**, then the save button. Give it a name, and save it in the resource group of the workspace.

#### [Azure CLI](#tab/cli)

For several workspaces, or to update a workbook that you already have.

```azurecli title="Import the workbook into one workspace" risk=reversible
RG="<resource-group>"
WORKSPACE="<workspace-name>"

curl -fsSLO https://raw.githubusercontent.com/Min-mohammed/agent-driven-intrusion-hunting/main/AgentDrivenIntrusionHunting.arm.json
ID=$(az monitor log-analytics workspace show --resource-group "$RG" --workspace-name "$WORKSPACE" --query id --output tsv)
az deployment group create --resource-group "$RG" \
  --template-file AgentDrivenIntrusionHunting.arm.json \
  --parameters workspaceResourceId="$ID"
```

Each run makes a **new** workbook. To replace the old one, add `workbookId="<its GUID>"` to the parameters. You find the GUID at the end of the workbook's resource ID.

---

## First run

1. Open **Workbooks**, **My workbooks**, and select the workbook. Choose your **Subscriptions** and **Workspaces** at the top.
2. The **Hunt window** starts at 7 days. Set it to 30 days to look further back. In a big workspace, begin with one day, because web logs over 30 days are a large scan.
3. Read **Start**. Write down every log that is missing. It's a blind spot, and not a clean result.
4. Open **Overview** and begin with the highest score. Select a row to see its timeline.
5. Put addresses, accounts and apps that you confirmed into the **Suspect** boxes. **Sweep and investigate** then shows every trace of them.
6. Take them to [the first 15 minutes](#/first15). After the cut, enter **Containment time** and read **Persistence**.

## In the Defender portal

The workbook also opens under **Microsoft Sentinel**, **Threat management**, **Workbooks** in the Defender portal, once the workspace is connected. Some charts there ask you to open them in Azure.[^det-workbooks]

After 31 March 2027, Sentinel is only in the Defender portal.

## Alerts too

A workbook waits until somebody looks. To be called, import the rules as well.

| Cloud | Rules | Import file |
| --- | --- | --- |
| Azure | [Nine rules](#/detections) | [sentinel-azure.json](https://raw.githubusercontent.com/Min-mohammed/hunt-agents/main/detections/sentinel-azure.json) |
| AWS | [Thirteen rules](#/aws-detections) | [sentinel-aws.json](https://raw.githubusercontent.com/Min-mohammed/hunt-agents/main/detections/sentinel-aws.json) |
| Google Cloud | [Twelve rules](#/gcp-detections) | [sentinel-gcp.json](https://raw.githubusercontent.com/Min-mohammed/hunt-agents/main/detections/sentinel-gcp.json) |

## If it doesn't work

| What you see | What to do |
| --- | --- |
| A tab says that a log is missing | Connect that log, or note the gap |
| The deployment is refused for its size | Import it by hand |
| **Apply** gives an error | The paste is probably incomplete. Copy the whole file again from an editor |
| "Authorization failed" | You need Workbook Contributor on the resource group, not only on the workspace |
| A query times out | Choose a shorter hunt window or fewer workspaces |

## How it was tested

Its author, who also runs this site, tested the first import and the queries of that time in a real Sentinel workspace. The queries of the current version ran on Microsoft's Kusto emulator and were checked against the documented tables. Not every optional log will be in your workspace. AWS CloudTrail is one that may be missing.[^lib]

For this page, the steps and parameters were compared with the files and Microsoft's documentation. The import wasn't repeated.
