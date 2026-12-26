// Asks an independent copy of AWS's policy rules (@cloud-copilot/iam-simulate) whether a request would go through.
// stdin: a list of simulations. stdout: a list of "Allowed", "ExplicitlyDenied", "ImplicitlyDenied" or an error.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.env.IAM_SIMULATE + '/');
const { runSimulation } = await import(pathToFileURL(require.resolve('@cloud-copilot/iam-simulate')));
let text = ''; for await (const c of process.stdin) text += c;
const out = [];
for (const s of JSON.parse(text)) { const r = await runSimulation(s, {}); out.push(r.resultType === 'error' || r.errors ? { error: r.errors } : r.overallResult ?? r.analysis?.result ?? r); }
console.log(JSON.stringify(out));
