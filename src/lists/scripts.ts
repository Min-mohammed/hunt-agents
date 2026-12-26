import type { CodeData, PageData, Tokens } from '../data';
import { forWindows } from './lists';
import { zip } from './zip';

type Values = Record<string, string>;
export interface ScriptFile { name: string; title: string; page: string; text: string; missing: string[]; newer?: string }
/** The text of a block, with the reader's own values in it. */
export const plain = (c: Tokens, v: Values) => c.map((line) => line.filter((_, i) => i % 2).join('')).join('\n').replace(/\u0001([A-Z_0-9]+)\u0002/g, (_, k: string) => v[k] || `<${k}>`);
/** Every script that is a file of its own, once. Some also stand in a scenario, but belong to the switch. */
export function scripts(pages: PageData[], v: Values): ScriptFile[] {
  const out = new Map<string, ScriptFile>();
  const walk = (x: unknown, page: PageData) => {
    if (!x || typeof x !== 'object') return;
    const b = x as CodeData;
    if (b.k !== 'code') return Object.values(x).forEach((y) => walk(y, page));
    if (!b.f?.endsWith('.ps1') || out.has(b.f)) return;      // the ones for AWS and Google Cloud run in a cloud shell
    const missing = [...new Set([...JSON.stringify(b.c).matchAll(/\\u0001([A-Z_0-9]+)\\u0002/g)].map((m) => m[1]))].filter((k) => !v[k]);
    out.set(b.f, { name: b.f, title: b.t, page: page.title, text: `${plain(b.c, v)}\n`, missing, newer: b.n });
  };
  const scenario = (p: PageData) => Number(/^s\d/.test(p.id));
  [...pages].sort((a, b) => scenario(a) - scenario(b)).forEach((p) => walk(p.blocks, p));
  return [...out.values()];
}
const readme = (files: ScriptFile[]) => {
  const missing = [...new Set(files.flatMap((f) => f.missing))], wide = Math.max(...files.map((f) => f.name.length)) + 2, seen = new Set<string>(), newer = files.filter((f) => f.newer);
  return `Hunt ARTEX: the scripts for your own servers

Before you run one
- Read its page in the playbook. It says who will notice, and how to get back.
- Windows marks files that come from the internet. In this folder, run:  Get-ChildItem *.ps1 | Unblock-File
- The settings are in the first lines of each file. As they are, the scripts only look or make a practice run.
  One exception: ad-own-accounts.ps1 makes the two accounts that it names.
- Open Windows PowerShell as administrator and run:  .\\onprem-ready.ps1
  It changes nothing, and says whether the others will work from this machine and with your account.
  Are scripts refused? Then run:  powershell.exe -ExecutionPolicy Bypass -File .\\onprem-ready.ps1
- Stay in this folder. The scripts save their lists where your window is, and look for them there. Without the lists there is no undo.
  To change a list, use Notepad. Excel can save it in a form that the scripts can't read.
- Do a practice run now and then, while nothing is wrong.
${missing.length ? `\nNot filled in yet: ${missing.map((k) => `<${k}>`).join(', ')}. Put your values in the files, or set them on the page under Incident details and download again.\n` : ''}
${files.map((f) => `${seen.has(f.page) ? '' : (seen.add(f.page), `\n${f.page}\n`)}  ${f.name.padEnd(wide)}${f.title}`).join('\n')}
${newer.length ? `\nNewer than the last run on Windows\nOne thing in each of these has only run against a simulation so far:\n${newer.map((f) => `  ${f.name.padEnd(wide)}${f.newer}`).join('\n')}\n` : ''}`;
};
/** All of them in one file, with a list of what each one is for. */
export const scriptKit = (files: ScriptFile[]) => zip({ 'README.txt': forWindows(readme(files)), ...Object.fromEntries(files.map((f) => [f.name, forWindows(f.text)])) });
