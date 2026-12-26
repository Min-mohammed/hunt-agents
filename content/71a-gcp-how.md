---
id: gcp-how
path: /google-cloud/run-a-script
title: "Google Cloud: how to run a script, step by step"
nav: How to run a script
group: Stop the attacker
env: gcp
slot: how
desc: For somebody who has never used Google Cloud. Which page to open, where to paste, what a good answer looks like, and how to undo it.
---

You need a web browser and an administrator's sign-in to Google Cloud. There is nothing to install. The scripts for Google Cloud run in **Cloud Shell**, a command window inside Google's website.

If you're in the middle of an attack and nobody here has that sign-in, call the person who set up your project first. Without it, no script on this site can help.

## The whole thing in seven steps

1. **Sign in** to the Google Cloud console and pick the project.
2. **Open Cloud Shell**, the square with `>_` at the top right.
3. **Fill in** your [incident details](#params) on this site, once. The project and the stolen account then stand in every script.
4. **Copy** the script with the button in its top right corner, and **paste** it into Cloud Shell. Press Enter, and select **Authorize** when Google asks.
5. **Read** what the practice run says. It changes nothing.
6. **Do it for real**: change `RUN=no` to `RUN=yes`, and paste the whole script again.
7. **Read the last lines.** They say whether it worked, and which file you need for the way back.

The rest of this page explains each step.

## Open the command window

Work on a clean computer, with an account that the attacker never touched. Cloud Shell keeps the files of whoever uses it, so don't open the one of a stolen account.

1. **Go to** [console.cloud.google.com](https://console.cloud.google.com/) and sign in with your work account. If the picture at the top right shows another account, switch there.
2. **Pick the project** in the list at the top left. The list shows a name and an **ID**. The scripts need the ID, such as `shop-prod-4711`.
3. **Select Activate Cloud Shell** at the top right. A window opens in the lower part of the page.[^run-gcp-start]
4. **Wait** until a line ends with `$`. That can take a minute the first time.

To be sure who you are, type this and press Enter:

```bash risk=readonly title="Who am I, and in which project?"
gcloud config get-value account
gcloud config get-value project
```

The first time, a window asks whether Cloud Shell may use your account. Select **Authorize**. That holds until the session ends.[^run-gcp-auth]

**It doesn't open?** Your organization may have switched Cloud Shell off. Then use a computer that has bash, `jq` and the gcloud tool, and sign in with `gcloud auth login`.

## Fill in, copy and paste

1. **Fill in** your [incident details](#params). Below each field stands where to find the value. A script shows what is missing with a dashed line around it.
2. **Look at the first lines of the script.** They hold its settings, and each one says what it means. If you have to change one, paste the script into Notepad first, or into TextEdit on a Mac with **Format**, **Make Plain Text**. Never use Word, because it changes the quotation marks.
3. **Copy all of it**, from the first bracket to the last. The button in the script's top right corner does that, also when only part of it is shown.
4. **Click into Cloud Shell and paste** with Ctrl+V, or Cmd+V on a Mac. Then press Enter.

## What you'll see

This is the practice run of [G1](#/g1/cut), for an account called `build`:

```text title="A practice run. Nothing was changed"
build@shop-prod-4711.iam.gserviceaccount.com, on
  key 0123456789abcdef0123456789abcdef01234567  since 2026-03-02T09:14:00Z  on
  role roles/editor
  runs web-1 in us-central1-a, which loses its access
Practice run. RUN=yes would switch off the account and its keys. Everything that runs as it stops working.
```

Is that the right account? Then change `RUN=no` to `RUN=yes` in Notepad, copy all of it, and paste it again.

| It says | That means | Do this |
| --- | --- | --- |
| `Practice run` | Nothing was changed | Read it, then run it with `RUN=yes` |
| `STOPPED, nothing was changed` | Something isn't right yet. The rest of the line says what | Correct it, and paste all of it again |
| `isn't one of the service accounts of` | The project or the account is wrong | Check both in your incident details |
| `PERMISSION_DENIED` | Your account may not do this | Use a stronger account, or [call somebody who has one](#/gcp-prepare/roles-you-need) |
| `API … is not enabled` | Nobody uses this service in the project | That's usually fine. Answer `N` if it asks whether to switch it on |
| `FAILED`, `STILL ON` or `Not finished` | It worked only in part | Read which one failed, and run it again |
| `command not found` | Only part of the script was copied, or you aren't in Cloud Shell | Copy all of it with the button |

## Keep the files, and undo

Most cuts write a file or a folder that holds how things were, and the undo reads it. Its name usually begins with `before-`, and the script's last lines say it.

- **See your files:** type `ls` and press Enter.
- **Take a copy:** open the menu with the three dots in the window's bar, choose **Download**, and type the file's name.[^run-gcp-files]
- **Undo:** open Cloud Shell again, change `RUN=no` to `RUN=undo`, and paste the script again. Read the page's part about undo first. It says what has to be safe before you do.

> [!IMPORTANT]
> Cloud Shell closes after 40 minutes in which nobody uses it, and after 12 hours in any case. You have 50 hours a week.[^gcp-r-shell] Your files stay, but a script that was still running stops.

## Search the logs

**Logs Explorer** takes the short filters:

1. Type `Logs Explorer` in the search box at the top of the console, and open the result from **Logging**.
2. Choose a longer time at the top.
3. If you see no field for a query, switch on **Show query**. Paste the filter, and select **Run query**.[^run-gcp-logs]

To read who opened data, you need the role **Private Logs Viewer**.

**Observability Analytics** takes the searches in SQL:

1. Type `Observability Analytics` in the search box, and open the result from **Logging**.
2. Pick the logs under **Views**, then choose **SQL**. Paste the search and select **Run Query**.
3. You can't pick them? Open **Logs Storage**. If the bucket shows **Upgrade**, somebody has to upgrade it once.[^run-gcp-sql]

## Open a window on a machine

A few lines have to run on the machine itself. Open **Compute Engine**, **VM instances**, and select **SSH** in the row of the machine. A window opens in your browser.[^run-gcp-ssh] If it doesn't, the firewall or your rights are in the way. Ask the machine's owner how they get in.
