// Turns detections/*.yaml into the three pages in content/ and the import files for Microsoft Sentinel.
//   node scripts/detections.mjs          write them
//   node scripts/detections.mjs --check  only say what is wrong or out of date
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import YAML from 'yaml';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { url } = JSON.parse(read('site.config.json'));
// the import files stand on the site itself (scripts/site.mjs), so the pages work whether or not people can open the repository
const RAW = url;
const DEPLOY = 'https://portal.azure.com/#create/Microsoft.Template/uri/';
const PAGES = { azure: '52a-detections.md', aws: '67-aws-detections.md', gcp: '77-gcp-detections.md' };
const CLOUD = { azure: 'Azure', aws: 'AWS', gcp: 'Google Cloud' };
// Sentinel refuses a technique that belongs to none of the rule's tactics. Microsoft's own check (KillChainTechniquesHelper.cs in Azure/Azure-Sentinel)
// has no T1685 and no tactic "Stealth" or "DefenseImpairment" yet, so the import files keep T1562 and DefenseEvasion
const TACTICS = {
  T1021: ['LateralMovement'], T1059: ['Execution'], T1078: ['InitialAccess', 'Persistence', 'PrivilegeEscalation', 'DefenseEvasion'], T1098: ['Persistence', 'PrivilegeEscalation'], T1136: ['Persistence'],
  T1485: ['Impact'], T1496: ['Impact'], T1537: ['Exfiltration'], T1548: ['PrivilegeEscalation', 'DefenseEvasion'], T1550: ['DefenseEvasion', 'LateralMovement'], T1552: ['CredentialAccess'], T1555: ['CredentialAccess'],
  T1562: ['DefenseEvasion'], T1595: ['Reconnaissance'], T1580: ['Discovery'], T1651: ['Execution'],
};
// What a page shows for a technique that ATT&CK 19 withdrew (April 2026). The import files keep the old number, see TACTICS
const NOW = { T1562: 'T1685' };
const ENTITY = { Account: ['Account', 'FullName'], IP: ['IP', 'Address'], AzureResource: ['AzureResource', 'ResourceId'] };
const KEYS = ['id', 'title', 'severity', 'tactics', 'techniques', 'data', 'why', 'look', 'noise', 'next', 'xdr', 'sentinel', 'entities', 'from', 'native', 'sql', 'filter'];

const problems = [], seen = new Set();
const need = (good, ...what) => good || problems.push(what.join(' '));
const plain = (s) => s.replace(/\s?\[\^[\w-]+\]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[`*]/g, '');
/** The same rule keeps the same ID, so that a second import updates it and doesn't add a copy. */
const guid = (id) => crypto.createHash('sha256').update('hunt-agents/' + id).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-5$3-8$4-$5');

// A rule with "from" searches for the same as that hunt. Only the time window, the hour and the order differ, because the schedule sets them
const fromHunt = (id) => read('data/queries.txt').split(`### ${id} |`)[1]?.replace(/^.*\n/, '').split('\n### ')[0].trimEnd().split('\n')
  .filter((l) => !/hunt_window_|^\| (sort|take) /.test(l)).join('\n')
  .replace(', Hour = bin(TimeGenerated, 1h)', '').replace('| project Hour, ', '| project TimeGenerated = LastSeen, ').replace('within an hour', 'within the two hours of a run');

function check(cloud, r) {
  need(!seen.has(r.id), r.id, 'is used twice');
  seen.add(r.id);
  for (const k of Object.keys(r)) need(KEYS.includes(k), r.id, 'has an unknown field', k);
  for (const k of ['title', 'why', 'look', 'noise', 'next', 'sentinel', 'entities']) need(r[k], r.id, 'has no', k);
  need(['High', 'Medium', 'Low'].includes(r.severity), r.id, 'severity', r.severity);
  for (const t of r.techniques) need(TACTICS[t]?.some((x) => r.tactics.includes(x)), r.id, t, 'fits none of its tactics');
  for (const [k, column] of Object.entries(r.entities)) {
    need(ENTITY[k], r.id, 'entity', k);
    need(new RegExp(`\\b${column}\\b`).test(r.sentinel), r.id, 'maps a column that the query lacks:', column);
  }
  need(r.sentinel.length < 10000, r.id, 'is too long for Sentinel');
  // the schedule sets the time, in both portals
  for (const q of [r.sentinel, r.xdr ?? '']) need(!/\bago\(|\bnow\(/.test(q), r.id, 'filters on time');
  if (r.from) need(fromHunt(r.from) === r.sentinel.trimEnd(), r.id, 'is no longer the same as the hunt', r.from);
  if (cloud === 'azure' && r.xdr) need(/\bReportId\b/.test(r.xdr) && /\bTimestamp\b/.test(r.xdr), r.id, 'needs Timestamp and ReportId for Defender');
  if (cloud === 'aws') need(r.native, r.id, 'has no Athena version');
  if (cloud === 'gcp') need(!!r.sql !== !!r.filter, r.id, 'needs either sql or filter');
}

const rule = (r) => ({
  id: `[concat(resourceId('Microsoft.OperationalInsights/workspaces/providers', parameters('workspace'), 'Microsoft.SecurityInsights'),'/alertRules/${guid(r.id)}')]`,
  name: `[concat(parameters('workspace'),'/Microsoft.SecurityInsights/${guid(r.id)}')]`,
  type: 'Microsoft.OperationalInsights/workspaces/providers/alertRules',
  apiVersion: '2024-09-01',
  kind: 'Scheduled',
  properties: {
    displayName: 'Hunt ARTEX: ' + r.title,
    description: `${plain(r.why)}\n\nA real hit: ${plain(r.look)}\n\nOften harmless: ${plain(r.noise)}\n\nNext: ${plain(r.next)}`,
    severity: r.severity,
    enabled: false,
    query: r.sentinel.trimEnd(),
    queryFrequency: 'PT1H',
    queryPeriod: 'PT2H',
    triggerOperator: 'GreaterThan',
    triggerThreshold: 0,
    suppressionDuration: 'PT5H',
    suppressionEnabled: false,
    tactics: r.tactics,
    techniques: r.techniques,
    eventGroupingSettings: { aggregationKind: 'AlertPerResult' },
    incidentConfiguration: { createIncident: true, groupingConfiguration: { enabled: true, reopenClosedIncident: false, lookbackDuration: 'PT24H', matchingMethod: 'Selected', groupByEntities: [r.entities.Account ? 'Account' : 'IP'], groupByAlertDetails: [], groupByCustomDetails: [] } },
    entityMappings: Object.entries(r.entities).map(([k, columnName]) => ({ entityType: ENTITY[k][0], fieldMappings: [{ identifier: ENTITY[k][1], columnName }] })),
  },
});
const template = (rules) => JSON.stringify({
  $schema: 'https://schema.management.azure.com/schemas/2019-04-01/deploymentTemplate.json#', contentVersion: '1.0.0.0',
  parameters: { workspace: { type: 'String', metadata: { description: 'The name of the Log Analytics workspace that has Microsoft Sentinel' } } },
  resources: rules.map(rule),
}, null, 2) + '\n';

function section(cloud, r) {
  const code = (lang, body) => `\`\`\`${lang} title="${r.title}" risk=readonly\n${body.trimEnd()}\n\`\`\``;
  const tabs = {
    azure: () => [['Defender XDR', 'xdr', r.xdr ? code('kql', r.xdr) : 'Defender XDR has no log of web requests. Use the Microsoft Sentinel version. In a connected workspace you can run it from advanced hunting too.'], ['Microsoft Sentinel', 'sentinel', code('kql', r.sentinel)]],
    aws: () => [['Sentinel and Defender', 'sentinel', code('kql', r.sentinel)], ['Athena', 'athena', code('sql', r.native)]],
    gcp: () => [['Sentinel and Defender', 'sentinel', code('kql', r.sentinel)], ['Google Cloud', 'google', r.sql ? 'SQL for Observability Analytics.\n\n' + code('sql', r.sql) : 'Filter for the Logs Explorer.\n\n' + code('text', r.filter)]],
  }[cloud]();
  return `### ${r.title}

${r.why}

- **Severity:** ${r.severity}. **MITRE ATT&CK:** ${r.techniques.map((t) => (NOW[t] ? `${NOW[t]} (${t} in the import file: Microsoft's own check for Sentinel rules doesn't know the new number yet)` : t)).join(', ')}.${r.data ? '\n- **Needs data access logs.** Google leaves them off by default.' : ''}
- **A real hit:** ${r.look}
- **Often harmless:** ${r.noise}
- **Next:** ${r.next}

${tabs.map(([t, v, b]) => `#### [${t}](#tab/${v})\n\n${b}`).join('\n\n')}

---`;
}

const out = {};
let count = 0;
for (const cloud of Object.keys(PAGES)) {
  const rules = YAML.parse(read(`detections/${cloud}.yaml`), { uniqueKeys: true });
  rules.forEach((r) => check(cloud, r));
  count += rules.length;
  need(rules.length <= 50, CLOUD[cloud], 'has more rules than Sentinel imports from one file');
  out[`detections/sentinel-${cloud}.json`] = template(rules);
  out['content/' + PAGES[cloud]] = read(`detections/pages/${cloud}.md`)
    .replace('---\n', `---\n# Written by scripts/detections.mjs. Change detections/${cloud}.yaml or detections/pages/${cloud}.md instead\n`)
    .replaceAll('@raw@', RAW)
    .replace(/@deploy@(\/[\w./-]+)/g, (_, file) => DEPLOY + encodeURIComponent(RAW + file))
    .replace('@rules@', () => rules.map((r) => section(cloud, r)).join('\n\n'));
}

const checkOnly = process.argv.includes('--check');
for (const [file, text] of Object.entries(out)) {
  if (!checkOnly) fs.writeFileSync(path.join(ROOT, file), text);
  else need(fs.existsSync(path.join(ROOT, file)) && read(file) === text, file, 'is out of date. Run node scripts/detections.mjs');
}
console.log(`${count} detections${checkOnly ? ' checked' : ' written'}`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
