// Says for every script and query where to run it. The names and the steps are in data/places.yaml.
const lineOf = (code) => code.split('\n').find((l) => l.trim() && !/^\s*(\/\/|#|--)/.test(l)) ?? '';

/** By its language and its environment. Where that isn't enough, by what it calls */
function guess({ env, lang, title, code }) {
  const here = title.match(/^(?:On|At) (?:the|a|each|every|one|any) [^,:]+|^On that controller/)?.[0];
  if (lang === 'kql') return /^\w*resources\b/i.test(lineOf(code)) ? 'kql-graph' : /\b(CloudAuditEvents|CloudAppEvents|CloudKeyVaultEvents|Device\w+)\b/.test(code) ? 'kql-defender' : 'kql-sentinel';
  if (lang === 'sql') return env === 'aws' ? 'aws-athena' : env === 'gcp' ? 'gcp-sql' : env === 'azure' ? 'azure-sql' : 'db-here';
  if (lang === 'powershell') return here ? `${/controller/.test(here) ? 'win-dc' : 'win-here'} | ${here[0].toLowerCase()}${here.slice(1)}` : env === 'azure' || /\b\w+-Mg[A-Z]/.test(code) ? 'azure-graph' : env === 'onprem' ? 'win-any' : '';
  if (lang === 'azurecli') return 'azure-bash';
  if (lang === 'bash') {
    if (here) return `linux-here | ${here[0].toLowerCase()}${here.slice(1)}`;
    if (/^\s*gh /m.test(code) || /\bgh api\b/.test(code)) return 'github';
    if (env === 'aws') return 'aws-shell';
    if (env === 'gcp') return 'gcp-shell';
    return /\bkubectl\b/.test(code) ? 'azure-kube' : env === 'azure' ? 'azure-bash' : '';
  }
  return lang === 'text' && env === 'gcp' ? 'gcp-logs' : '';
}
/** How it starts: with a practice run, or right away */
const start = (code, risk) => (/^RUN=no\b/m.test(code) ? 'RUN' : /^\$Run\s*= \$false/m.test(code) ? '$Run' : /^\$Action\s*= 'look'/m.test(code) ? '$Action' : ['reversible', 'disruptive', 'irreversible'].includes(risk) ? 'now' : undefined);

/** list: data/places.yaml. Returns a function that gives a script its place, and one that names what is left over in the list */
export function places({ places: all, at }, warn) {
  const used = new Set();
  const place = ({ page, env, lang, title, risk, file, code }) => {
    const own = at[page];
    let w = own === 'none' ? 'none' : undefined;
    if (own && own !== 'none') for (const k of [file, title]) if (k && own[k]) { w ??= own[k]; used.add(`${page}: ${k}`); }
    // one title for two languages: Windows first, then Linux
    if (w?.includes('||')) w = w.split('||')[lang === 'powershell' ? 0 : 1].trim();
    // a page for Azure and for your own network: what runs in Azure's own tools is found by its language
    w ??= guess({ env: env.length === 1 ? env[0] : env.includes('onprem') && !['kql', 'azurecli'].includes(lang) ? 'both' : 'azure', lang, title, code });
    if (w === 'none') return {};
    const [id, where] = w.split('|').map((x) => x.trim());
    if (!all[id]) return warn('no place to run', page, `"${title}"`, w), {};
    if (all[id].t.includes('{where}') !== !!where) warn('which machine?', page, `"${title}"`, w);
    return { w: id, ...(where && { on: where }), ...(start(code, risk) && { go: start(code, risk) }) };
  };
  const left = () => Object.entries(at).flatMap(([p, own]) => (own === 'none' ? [] : Object.keys(own).map((k) => `${p}: ${k}`))).filter((k) => !used.has(k));
  return { place, left };
}
