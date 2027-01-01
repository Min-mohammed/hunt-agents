// Turns content/*.md and data/* into the JSON, CSS and Markdown files that the site renders.
// Every unknown reference, broken link, duplicate id or missing hunt stops the build.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import MarkdownIt from 'markdown-it';
import { createHighlighter } from 'shiki';
import { places } from './places.mjs';
import { dater } from './dates.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const yaml = (s) => YAML.parse(s, { uniqueKeys: true });
const site = JSON.parse(read('site.config.json'));
// "public" in site.config.json: can visitors open the repository? If not, no page leads there, and the page about the code (needs: public) stays away.
// The console always speaks of its code, so its builds keep those parts
const open = site.public || process.env.CONSOLE === '1';
const problems = [];
const warn = (...a) => problems.push(a.join(' '));

// ---------- references ----------
/** data/refs.yaml and data/refs_*.yaml: each part of the site can bring a file of its own. A key that two of them use stops the build. */
const dataFiles = (name, ext) => fs.readdirSync(path.join(ROOT, 'data')).filter((f) => f === `${name}.${ext}` || (f.startsWith(name + '_') && f.endsWith('.' + ext))).sort();
const merged = (name) => {
  const all = {};
  for (const f of dataFiles(name, 'yaml')) for (const [k, v] of Object.entries(yaml(read('data/' + f)) ?? {})) k in all ? warn('duplicate key', k, 'in', f) : (all[k] = v);
  return all;
};
const refs = merged('refs');
const BASE = {
  entra: 'https://learn.microsoft.com/en-us/entra/',
  azure: 'https://learn.microsoft.com/en-us/azure/',
  graph: 'https://learn.microsoft.com/en-us/graph/api/',
};
for (const r of Object.values(refs)) {
  if (!r.u) {
    const [a, b] = r.p.split(/:(.*)/s);
    r.u = BASE[a] + b.replace(/\.md$/, '').replace(/\/index$/, '');
  }
  r.u = r.u.replace(/ /g, '%20');
}

// ---------- code highlighting ----------
const LANG = { kql: 'kusto', azurecli: 'bash', powershell: 'powershell', bash: 'bash', json: 'json', yaml: 'yaml', sql: 'sql', xml: 'xml', text: 'text' };
const THEMES = { light: 'vitesse-light', dark: 'vesper' };
const CODE_BG = { light: '#e8e8e4', dark: '#1a1a18' };
const hl = await createHighlighter({ themes: Object.values(THEMES), langs: [...new Set(Object.values(LANG))].filter((l) => l !== 'text') });

const hex = (c) => {
  c = c.replace('#', '');
  if (c.length === 3 || c.length === 4) c = [...c].map((x) => x + x).join('');
  return [0, 2, 4, 6].map((i) => (c.slice(i, i + 2) ? parseInt(c.slice(i, i + 2), 16) : 255));
};
const lum = ([r, g, b]) => {
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** Move a token colour towards the ink until it reads at 4.6:1 on the code background. */
function readable(color, mode) {
  const bg = hex(CODE_BG[mode]);
  let [r, g, b, a] = hex(color);
  let c = [r, g, b].map((v, i) => Math.round(v * (a / 255) + bg[i] * (1 - a / 255)));
  const to = mode === 'dark' ? 255 : 0;
  for (let i = 0; i < 40 && ratio(c, bg) < 4.6; i++) c = c.map((v) => Math.round(v + (to - v) * 0.08));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}
// The Kusto grammar that ships with shiki loses its place in long string lists, so KQL gets its own small scanner in the same colours.
const KQL_WORDS = new Set(`let union where extend project project-away project-rename project-reorder project-keep summarize join kind on by sort order asc desc take top limit distinct count mv-expand mv-apply
  parse parse-where evaluate render lookup invoke as datatable externaldata print search find range and or not in between has has_any has_all contains startswith endswith matches regex hasprefix hassuffix has_cs contains_cs
  startswith_cs endswith_cs isfuzzy withsource inner leftouter leftanti leftsemi rightouter rightanti rightsemi fullouter innerunique nulls first last with to typeof make-series serialize partition scan sample sample-distinct
  string long int real bool guid step from default of`.split(/\s+/));
const KQL_COLORS = { c: ['#a0ada0', '#8b8b8b'], s: ['#b56959', '#99ffe4'], k: ['#1e754f', '#a0a0a0'], f: ['#59873a', '#ffc799'], n: ['#2f798a', '#ffc799'], o: ['#8a8a86', '#a0a0a0'], p: ['#393a34', '#ffffff'] };
function kqlTokens(code) {
  const re = /(\/\/.*)|(@"(?:[^"]|"")*"|@'(?:[^']|'')*'|h?"(?:[^"\\]|\\.)*"|h?'(?:[^'\\]|\\.)*')|(\d[\w.]*)|([A-Za-z_]\w*(?:-[a-z]+)*)|([|=!~<>+*/%-]+)|(\s+|[^\s\w])/g;
  return code.split('\n').map((line) => {
    const out = [], put = (content, k) => out.push({ content, htmlStyle: { '--shiki-light': KQL_COLORS[k][0], '--shiki-dark': KQL_COLORS[k][1] } });
    for (let m, at = 0; at < line.length; at = re.lastIndex) {
      re.lastIndex = at;
      m = re.exec(line);
      if (!m || m.index !== at) throw new Error('KQL scanner stopped at: ' + line.slice(at, at + 40));
      const [t, com, str, num, word, op] = m;
      if (com) put(t, 'c');
      else if (str) put(t, 's');
      else if (num) put(t, 'n');
      else if (word) {
        // a hyphen belongs to the word only in names such as project-away
        const w = word.includes('-') && !KQL_WORDS.has(word) ? word.split('-')[0] : word;
        re.lastIndex = at + w.length;
        const next = line.slice(at + w.length);
        put(w, /^(true|false|null)$/.test(w) ? 'n' : /^\s*\(/.test(next) && !/^(in|has_any|has_all|by|and|or|not|on|join|union|between|with|where|kind|datatable|let|project|extend|summarize|distinct)$/.test(w) ? 'f' : KQL_WORDS.has(w) ? 'k' : 'p');
      } else put(t, op ? 'o' : 'p');
    }
    return out;
  });
}
const styles = [];
const sidx = new Map();
function tok(code, lang, where) {
  code = code.replace(/\s+$/, '');
  const names = [...code.matchAll(/\{\{([A-Z_0-9]+)\}\}/g)].map((m) => m[1]);
  const marked = code.replace(/\{\{([A-Z_0-9]+)\}\}/g, (m, k) => 'zzq' + k.replace(/_/g, 'qz') + 'qzz');
  const lined = lang === 'kql' ? kqlTokens(marked) : hl.codeToTokens(marked, { lang: LANG[lang] || 'text', themes: THEMES, defaultColor: false }).tokens;
  let seen = 0;
  const lines = lined.map((line) => {
    const o = [];
    for (const t of line) {
      const st = t.htmlStyle || {};
      const k = readable(st['--shiki-light'] || '#1b1b18', 'light') + '|' + readable(st['--shiki-dark'] || '#e8e6e0', 'dark');
      if (!sidx.has(k)) {
        sidx.set(k, styles.length);
        styles.push(k);
      }
      const i = sidx.get(k);
      if (o.length && o[o.length - 2] === i) o[o.length - 1] += t.content;
      else o.push(i, t.content);
    }
    return o.map((x) => (typeof x === 'string' ? x.replace(/zzq([A-Z0-9qz]+?)qzz/g, (m, p) => (seen++, '\u0001' + p.replace(/qz/g, '_') + '\u0002')) : x));
  });
  if (seen !== names.length) warn(where, 'parameter lost while highlighting', lang, code.slice(0, 80));
  return lines;
}

// ---------- queries ----------
const Q = {};
for (const f of dataFiles('queries', 'txt'))
  for (const b of read('data/' + f).split(/^### /m).slice(1)) {
    const nl = b.indexOf('\n');
    const [id, title, plat, mitre] = b.slice(0, nl).split('|').map((x) => x.trim());
    if (Q[id]) warn('duplicate query', id);
    Q[id] = { id, title, plat, mitre, body: b.slice(nl + 1).trim() };
  }
const lib = JSON.parse(read('data/library.json'));
const bar = '// ============================================================\n';
const WINDOW = 'let hunt_window_start = datetime({{HUNT_START}});\nlet hunt_window_end = datetime({{HUNT_END}});\n';
function queryText(id) {
  if (id.startsWith('lib:')) {
    const k = id.slice(4), l = lib[k];
    if (!l?.body) return warn('no library query', k), null;
    const plat = `Defender XDR (${l.tables})`;
    if (k === 'AH-T0-01') return { title: l.title, plat, src: k, code: l.body };
    return { title: l.title, plat, src: k, code: bar + `// HUNT: ${l.title}\n// PLATFORM: ${plat}\n// MITRE ATT&CK: ${l.mitre || '-'}\n// SOURCE: agent-driven-intrusion-hunting, ${k} (MIT License)${l.adapted ? ', ' + l.adapted : ''}\n` + bar + WINDOW + l.body };
  }
  const q = Q[id];
  if (!q) return warn('no query', id), null;
  if (/^Azure Resource Graph/.test(q.plat)) return { title: q.title, plat: q.plat, code: q.body };
  return { title: q.title, plat: q.plat, code: bar + `// HUNT: ${q.title}\n// PLATFORM: ${q.plat}\n// MITRE ATT&CK: ${q.mitre}\n` + bar + (/hunt_window_/.test(q.body) ? WINDOW : '') + q.body };
}

// ---------- words ----------
/** data/words.yaml: the page "Glossary", and the words offered under the title of every page that uses them */
const wordGroups = yaml(read('data/words.yaml'));
const words = wordGroups.flatMap((g) => g.words);
for (const [i, w] of words.entries()) {
  if (words.findIndex((x) => x.id === w.id) !== i) warn('word twice', w.id);
  // a plural or a longer name counts for that name only: "refresh token" isn't also "token"
  w.re = new RegExp(`(?<![\\w-])(?:${w.is ?? w.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\w-])`, 'gi');
}

// ---------- pages: front matter first, so links can be resolved ----------
const files = fs.readdirSync(path.join(ROOT, 'content')).filter((f) => f.endsWith('.md') && (open || !/^needs: public$/m.test(read('content/' + f)))).sort();
const shown = new Set();
// scripts with a small correction that hasn't run on Windows itself yet. The page says so beside each one
const { later } = JSON.parse(read('tests/onprem-tested.json'));
const newer = (name) => later[name] ? `\n\n> [!NOTE]\n> One thing in this script is newer than its last run on Windows: ${later[name]}. So far, that has only run against a simulation. [What was tested](#/limits)` : '';
// who built the site: the role, and a name with a link to a profile as soon as site.config.json has them (name, link)
const { name: who, link: profile, role } = site.author, maker = who ? `**${who}**${profile ? ` ([LinkedIn profile](${profile}))` : ''}, a ${role}` : `a ${role}`;
// what the page about feedback says, which depends on where it goes
if (site.feedback && !/^https:\/\/[a-z0-9.-]+\/[\w/-]+$/.test(site.feedback)) warn('feedback in site.config.json is not an address such as https://example.com/api/feedback', site.feedback);
const SENT = site.feedback ? `## What is sent

Only when you press a button, and only this:

- which query, script or page it is about,
- the thumb,
- the words that you wrote.

The time is added when it arrives. No name, no cookie, and nothing that you filled in on this site, such as a tenant ID, goes with it. It goes to a small service in the author's own Azure subscription. As with every website, that service sees the internet address that a message comes from, but it doesn't write it down. A mail service, Resend, brings new feedback to the author, and keeps a copy for 30 days. Nobody else gets it.${open ? ` [The code that receives it](${site.repo}/tree/main/inbox) is short.` : ''}

Your words are kept as you wrote them. So leave out names, addresses, IDs and keys from your own systems. The form warns you when something looks like one, but it can't recognize everything.

${process.env.CONSOLE === '1' ? '## Why the console opens a new tab\n\nThe console, and the playbook in one file, send no feedback themselves. Their' : '## Why the playbook in one file opens a new tab\n\nThe [playbook in one file](' + site.url + '/playbook/) sends no feedback itself. Its'} buttons open this page in a new tab instead, and the address of that tab says which query or script it is about, and which thumb you chose. Nothing is stored until you press the button here.${process.env.CONSOLE === '1' ? " That way the console's own list of addresses stays as short as it was, and nobody has to wonder what leaves a window that is signed in to a tenant." : ''}

## If you want an answer

There is none to what you send here, because nobody knows who wrote it.${open ? ` For an answer, [open an issue on GitHub](${site.repo}/issues). That needs an account, and everybody can read it.` : ''}` : `## What is sent

This site sends nothing itself. The button opens GitHub, which needs an account. You see the whole text there before you send it, and everybody can read it afterwards. So leave out names, addresses, IDs and keys from your own systems.`;
const sources = files.map((f) => {
  // parts between <!-- only: console --> and <!-- /only --> belong to one of the builds. The AI build is a console too
  const m = read('content/' + f).replaceAll('@feedback@', SENT).replaceAll('@maker@', maker).replaceAll('@repo@', site.repo).replaceAll('@site@', site.url).replaceAll('@slug@', new URL(site.repo).pathname.slice(1)).replace(/<!-- only: (\w+) -->\n([\s\S]*?)<!-- \/only -->\n/g, (_, who, t) => ((who === 'public' ? open : who === 'private' ? !open : who === 'ai' ? process.env.AI === '1' : who === (process.env.CONSOLE === '1' ? 'console' : 'docs')) ? t : '')).match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('No front matter in ' + f);
  // a script with file=name.ps1 comes from powershell/, where the tests run the very same file
  const body = m[2].replace(/^(```(powershell|bash) .*file=([\w-]+\.(?:ps1|sh)).*)\n```$/gm, (_, head, lang, name) => {
    shown.add(name);
    let code = read((lang === 'bash' ? 'shell/' : 'powershell/') + name).trimEnd();
    // set=WHAT:models shows the same script with another choice at the top
    const [, k, v] = head.match(/ set=(\w+):(\w+)/) || [];
    if (k) { const line = new RegExp(`^${k}=\\w+`, 'm'); if (!line.test(code)) warn('no such setting', name, k); code = code.replace(line, `${k}=${v}`); }
    return `${head}\n${code}\n\`\`\`${newer(name)}`;
  });
  return { file: f, fm: yaml(m[1]), body };
});
for (const f of ['powershell', 'shell'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)))) if (!shown.has(f)) warn('script on no page', f);
const urlOf = Object.fromEntries(sources.map((s) => [s.fm.id, s.fm.path]));

const md = new MarkdownIt({ html: false, linkify: false });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (h) => h.replace(/<sup class="cite">.*?<\/sup>/g, '').replace(/<\/(p|li|td|th|tr|h\d)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\u0001|\u0002/g, '').replace(/\s+/g, ' ').trim();
/** Headings that many pages share, in plain words. The address of the section keeps the short name, so every old link still works. */
const HEAD = {
  Hunt: 'Find it in your logs', Contain: 'Stop it, step by step', 'Prove it': 'Check that it worked', Prevent: 'Prevent the next one',
  Undo: 'How to undo it', "What it doesn't touch": "What it doesn't stop", 'Coming back': 'How to go back to normal', 'Before you pull one': 'Before you use one',
  'Before minute 0': 'Before you begin', 'How the engine works, and why partial containment fails': "How it works, and why closing one door isn't enough", 'The sequence': 'Every step, in order', 'Exit criteria': "How to know you're done", 'Work out your hold': 'How long to wait', 'Work out your hold time': 'How long to wait',
  'Build your cut list': 'Tick what was stolen', 'When to stop scoping and use a kill switch': 'When to use a kill switch instead',
  "Things that look like containment but aren't": "Things that look like they help, but don't", '1. Replay a token you took before the cut': '1. Try a token from before the cut',
  '4. Match your cut list to the log': '4. Compare your cuts with the log', 'Rotate in this order': 'Change passwords and keys in this order', 'Bring people back in rings': 'Bring people back in small groups',
  'All hunts': 'All hunting queries, by topic', 'Run a hunt': 'How to run a query',
  'Scope with Resource Graph': 'See what exists right now (Resource Graph)', 'If they hold both sides': "If they're in the cloud and in your own network", Independent: 'Not from Microsoft', 'Who can still get a token after each control': 'Who is stopped by what',
};
const slug = (s) => s.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
let cur = null;
const links = [];
const usedRefs = new Set();
const refPages = {};

function cite(h) {
  return h.replace(/\s?\[\^([\w-]+)\]/g, (m, k) => {
    if (!refs[k]) return warn(cur.id, 'unknown reference', k), '';
    usedRefs.add(k);
    (refPages[k] ||= new Set()).add(cur.id);
    let i = cur.refs.indexOf(k);
    if (i < 0) i = cur.refs.push(k) - 1;
    return `<sup class="cite"><a href="#ref-${i + 1}" title="${esc(refs[k].o)}: ${esc(refs[k].t)}">${i + 1}</a></sup>`;
  });
}
function target(u) {
  if (u === '#params' || u === '#log' || u === '#own') return u;
  const m = u.match(/^#\/([\w-]+)(?:\/([\w-]+))?$/);
  if (!m) return warn(cur.id, 'odd link', u), u;
  links.push([cur.id, m[1], m[2]]);
  return (urlOf[m[1]] || '/') + (m[2] ? '#' + m[2] : '');
}
const linkfix = (h) => h.replace(/<a href="([^"]+)"/g, (m, u) => (/^https?:/.test(u) ? `<a href="${u}" target="_blank" rel="noreferrer noopener"` : /^#ref-/.test(u) ? m : u === '#own' ? `<a href="${u}" data-panel="params" data-focus="iocs"` : u === '#params' || u === '#log' ? `<a href="${u}" data-panel="${u.slice(1)}"` : `<a href="${target(u)}"`));
const params = (h) => h.replace(/\{\{([A-Z_0-9]+)\}\}/g, '\u0001$1\u0002');
const tables = (h) => h.replace(/<table>/g, '<div class="tablewrap"><table>').replace(/<\/table>/g, '</table></div>');
/** "K5. Block every workload identity" and "2. Leaked client secret", without the code and ready for the middle of a sentence */
const nameOf = Object.fromEntries(sources.filter(({ fm }) => /^[KADGX]?\d+\. /.test(fm.nav || '')).map(({ fm }) => {
  const t = (/^\d/.test(fm.nav) ? fm.title : fm.nav).replace(/^[KADGX]\d+\. /, '');
  return [fm.id, /^(?:App Service|Azure|GitHub|Global Administrator|Google|Kerberoasting|Kubernetes|Okta|PassRole|S3|[A-Z]{2,})\b/.test(t) ? t : t[0].toLowerCase() + t.slice(1)];
}));
/** A link that only gives a code or a number, such as "K5" or "scenario 12", says the name too. Once in every section is enough. */
const named = (h) => h.replace(/(<td>)?(<a href="#\/(\w+)(?:\/[\w-]+)?">)([KADGX]\d+|(?:[Ss]cenario|[Aa]ttack) \d+)<\/a>(?=(<\/td>)?)/g, (m, td = '', a, id, code, end, at) => {
  const n = nameOf[id], before = plain(h.slice(Math.max(0, at - 90), at)).toLowerCase();
  if (!n || id === cur.id || cur.named.has(id)) return m;
  cur.named.add(id);
  if (n.toLowerCase().match(/\w{4,}/g)?.every((w) => before.includes(w))) return m; // the sentence says it already
  return td && end ? `${td}${a}${esc(n[0].toUpperCase() + n.slice(1))} (${code})</a>` : `${td}${a}${code} (${esc(n)})</a>`;
});
const block = (s) => tables(params(linkfix(cite(named(md.render(s))))));
const inline = (s) => params(linkfix(cite(md.renderInline(String(s ?? '')))));
const task = (s) => params(linkfix(cite(named(md.renderInline(s)))));

// ---------- hunts ----------
const huntDefs = merged('hunts');
const huntUse = {};
const huntTech = (id) => (Q[huntDefs[id].s] || Q[huntDefs[id].x] || { title: id }).title; // the name in the query itself, for people who know the terms
const huntTitle = (id) => huntDefs[id].title || huntTech(id);
/** Its other names: the one in the query, and the one that the page had before (also) */
const huntAlso = (id) => [...new Set([huntTech(id), ...[huntDefs[id].also ?? []].flat()])].filter((x) => x !== huntTitle(id)).join('\n');
const libId = (k) => k;
function huntData(id) {
  const h = huntDefs[id];
  const side = (v) => {
    if (/\s/.test(v) && !v.startsWith('lib:')) return { none: inline(v) };
    const q = queryText(v);
    return q ? { plat: q.plat, src: q.src, c: tok(q.code, 'kql', 'hunt ' + id), raw: q.code } : { none: '' };
  };
  const m = (Q[h.s] || Q[h.x] || {}).mitre || lib[String(h.x).replace('lib:', '')]?.mitre || '';
  return {
    id, t: huntTitle(id), cat: h.cat, m, s: side(h.s), x: side(h.x),
    lib: (h.lib || []).map((k) => (lib[libId(k)] ? { id: k, u: lib[k].url, t: lib[k].title } : (warn('library id', k), null))).filter(Boolean),
    look: inline(h.look), noise: inline(h.noise), next: inline(h.next),
  };
}

// ---------- page body ----------
const globals = { boards: {} };
function addId(id) {
  if (cur.ids.has(id)) warn(cur.id, 'duplicate id', id);
  cur.ids.add(id);
}
function section(id, title) {
  cur.sec = { a: id, t: title, x: '' };
  cur.sections.push(cur.sec);
}
// where each script runs: data/places.yaml has the names and steps, scripts/places.mjs the rules
const runs = yaml(read('data/places.yaml')), where = places(runs, warn);
const RISKS = ['readonly', 'reversible', 'disruptive', 'irreversible'];
function codeBlock(lang, title, risk, body, file) {
  if (!LANG[lang]) warn(cur.id, 'language', lang);
  if (risk && !RISKS.includes(risk)) warn(cur.id, 'risk', risk);
  return { k: 'code', l: lang, t: title, r: risk, ...where.place({ page: cur.id, env: cur.env, lang, title, risk, file, code: body }), c: tok(body, lang, cur.id), ...(file && { f: file }), ...(later[file] && { n: later[file] }) };
}
function parse(src) {
  const L = src.split('\n'), out = [];
  let buf = [];
  const flush = () => {
    const t = buf.join('\n').trim();
    buf = [];
    if (!t) return;
    const h = block(t);
    out.push({ k: 'h', h });
    if (cur.sec) cur.sec.x += ' ' + plain(h);
  };
  const until = (i, end) => {
    const b = [];
    let fence = false;
    while (i < L.length) {
      if (/^```/.test(L[i])) fence = !fence;
      if (!fence && end.test(L[i])) break;
      b.push(L[i++]);
    }
    return [b.join('\n'), i];
  };
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    let m;
    if ((m = l.match(/^```(\w+)\s*(.*)$/))) {
      flush();
      const b = [];
      i++;
      while (i < L.length && !/^```\s*$/.test(L[i])) b.push(L[i++]);
      const lang = m[1], info = m[2], body = b.join('\n');
      if (lang === 'scene') out.push({ k: 'scene', d: sceneFix(yaml(body)) });
      else if (lang === 'run') out.push({ k: 'run', d: runFix(yaml(body)) });
      else if (lang === 'targets') out.push({ k: 'targets', d: targetFix(yaml(body)) });
      else if (lang === 'matrix') {
        const a = (info.match(/for=(\w+)/) || [])[1];
        globals.boards[a] = matrixFix(yaml(body), a);
        out.push({ k: 'comp', n: 'matrix', a });
      } else if (lang === 'services') out.push({ k: 'services', d: servicesFix(yaml(body)) });
      else if (lang === 'products') out.push({ k: 'products', d: productsFix(yaml(body)) });
      else out.push(codeBlock(lang, (info.match(/title="([^"]*)"/) || [])[1] || '', (info.match(/risk=(\w+)/) || [])[1] || '', body, (info.match(/file=([\w-]+\.(?:ps1|sh))/) || [])[1]));
      continue;
    }
    if ((m = l.match(/^:::(\w+)\s*(.*)$/))) {
      flush();
      const [body, j] = until(i + 1, /^:::\s*$/);
      i = j;
      if (m[1] === 'step') {
        const p = m[2].split('|').map((x) => x.trim());
        if (p.length !== 5) warn(cur.id, 'step fields', m[2]);
        const n = (cur.nstep = (cur.nstep || 0) + 1);
        cur.toc.push({ title: plain(inline(p[1])), url: '#' + p[0], depth: 3, _step: n });
        addId(p[0]);
        const was = cur.sec;
        section(p[0], plain(inline(p[1])));
        cur.steps.push({ id: p[0], n, t: plain(inline(p[1])) });
        if (!RISKS.includes(p[4])) warn(cur.id, 'risk?', p[4]);
        out.push({ k: 'step', id: p[0], n, t: inline(p[1]), pt: plain(inline(p[1])), time: p[2], stops: inline(p[3]), risk: p[4], b: parse(body) });
        cur.sec = was;
      } else if (m[1] === 'services') continue; // the data block that follows renders it
      else if (m[1] === 'words') out.push(wordList());
      else if (m[1] === 'iocs') out.push({ k: 'iocs', d: iocList() });
      else out.push({ k: 'comp', n: m[1], ...(m[2].trim() && { a: m[2].trim() }) });
      continue;
    }
    if ((m = l.match(/^> \[!(\w+)\]\s*$/))) {
      flush();
      const b = [];
      i++;
      while (i < L.length && /^>/.test(L[i])) b.push(L[i++].replace(/^> ?/, ''));
      i--;
      out.push({ k: 'call', t: m[1].toLowerCase(), b: parse(b.join('\n')) });
      continue;
    }
    if ((m = l.match(/^#### \[([^\]]+)\]\(#tab\/([\w-]+)\)\s*$/))) {
      flush();
      const items = [];
      let c = { t: m[1], v: m[2], b: [] }, fence = false;
      for (i++; i < L.length; i++) {
        if (/^```/.test(L[i])) fence = !fence;
        if (!fence) {
          if (/^---\s*$/.test(L[i])) break;
          const n = L[i].match(/^#### \[([^\]]+)\]\(#tab\/([\w-]+)\)\s*$/);
          if (n) {
            items.push(c);
            c = { t: n[1], v: n[2], b: [] };
            continue;
          }
        }
        c.b.push(L[i]);
      }
      items.push(c);
      out.push({ k: 'tabs', i: items.map((x) => ({ t: x.t, v: x.v, b: parse(x.b.join('\n')) })) });
      continue;
    }
    if ((m = l.match(/^\{\{query:([\w-]+)\}\}\s*$/))) {
      flush();
      const id = m[1];
      if (!huntDefs[id]) warn(cur.id, 'no hunt', id);
      else {
        (huntUse[id] ||= new Set()).add(cur.id);
        cur.hunts.add(id);
        addId('hunt-' + id);
        cur.toc.push({ title: huntTitle(id), url: '#hunt-' + id, depth: 3 });
        out.push({ k: 'hunt', id });
      }
      continue;
    }
    if ((m = l.match(/^\{\{code:([\w-]+)\}\}\s*$/))) {
      flush();
      const q = queryText(m[1]);
      if (q) out.push(codeBlock('kql', q.title, 'readonly', q.code));
      continue;
    }
    if ((m = l.match(/^(##|###) (.+)$/))) {
      flush();
      const h = inline(HEAD[m[2]] ?? m[2]), id = slug(plain(inline(m[2])));
      if (m[1] === '##') cur.named.clear();
      addId(id);
      section(id, plain(h));
      cur.toc.push({ title: plain(h), url: '#' + id, depth: m[1].length });
      out.push({ k: 'H', d: m[1].length, id, h });
      continue;
    }
    if (/^- \[ \] /.test(l)) {
      flush();
      const items = [];
      while (i < L.length && /^- \[ \] /.test(L[i])) items.push(L[i++].slice(6));
      i--;
      out.push({ k: 'tasks', i: items.map((t) => ({ id: cur.id + '-t' + ++cur.ntask, h: task(t) })) });
      continue;
    }
    buf.push(l);
  }
  flush();
  return out;
}
function wordList() {
  for (const g of wordGroups) {
    const id = slug(g.group);
    addId(id);
    cur.toc.push({ title: g.group, url: '#' + id, depth: 2 });
    for (const w of g.words) {
      addId(w.id);
      section(w.id, w.t);
      cur.sec.x = w.d;
    }
  }
  return { k: 'words', d: wordGroups.map((g) => ({ id: slug(g.group), t: g.group, w: g.words.map((w) => w.id) })) };
}
function sceneFix(d) {
  for (const s of d.steps) {
    for (const p of s.path) if (!d.nodes[p]) warn(cur.id, 'scene node', p);
    for (const g of [...(s.gain || []), ...(s.lose || [])]) if (!d.loot?.[g]) warn(cur.id, 'loot', g);
  }
  for (const k of d.start || []) if (!d.loot[k]) warn(cur.id, 'start loot', k);
  for (const c of d.cuts || []) {
    for (const p of typeof c.at === 'string' ? [c.at.replace('node:', '')] : c.at) if (!d.nodes[p]) warn(cur.id, 'cut at', p);
    for (const k of c.kill || []) if (!d.loot[k]) warn(cur.id, 'cut loot', k);
    if (c.step) links.push([cur.id, cur.id, c.step]);
  }
  return d;
}
function runFix(d) {
  const ids = new Set(d.events.map((e) => e.id)), gives = new Set(d.events.flatMap((e) => e.gives || []));
  for (const e of d.events) {
    e.d = inline(e.d);
    for (const n of e.needs || []) if (!gives.has(n)) warn('run needs', n);
    if (e.link) e.link = target(e.link);
  }
  for (const c of d.cuts) for (const b of c.blocks) if (!ids.has(b)) warn('run blocks', b);
  return d;
}
function targetFix(d) {
  for (const g of d.groups)
    for (const it of g.items) {
      it.who = inline(it.who);
      it.s = it.s.map((s) => ({ u: target('#/' + s), t: sources.find((x) => x.fm.id === s)?.fm.nav || s }));
    }
  return d;
}
const ICON_OK = new Set(['actor', 'gear', 'vm', 'tag', 'vault', 'db', 'branch', 'id', 'graph', 'file', 'building', 'crown', 'app', 'brain', 'worker', 'cloud', 'web', 'shield', 'k8s', 'box', 'server', 'user', 'laptop', 'mail', 'key', 'bill', 'terminal', 'clock', 'tunnel', 'finger', 'net', 'ban']);
const scenTitle = (id) => (sources.find((x) => x.fm.id === id)?.fm.nav || id).replace(/^\d+\.\s*/, '');
function productsFix(d) {
  for (const g of d.groups)
    for (const it of g.items) {
      it.want = inline(it.want);
      if (!ICON_OK.has(it.icon)) warn('product icon', it.prod, it.icon);
      for (const p of it.paths) {
        p.how = inline(p.how);
        p.see = inline(p.see);
        p.mitre = (p.mitre || []).map(String);
        if (p.scenario) {
          if (!urlOf[p.scenario]) warn('product scenario', it.prod, p.scenario);
          else links.push([`product:${it.prod}`, p.scenario, '']);
          p.scenario = { u: urlOf[p.scenario] || '/', t: scenTitle(p.scenario) };
        }
        p.hunts = (p.hunts || []).map((h) => {
          if (!huntDefs[h]) warn('product hunt', it.prod, h);
          return { u: '/hunts/' + h, t: huntTitle(h) };
        });
      }
      const c = it.contain || 'services';
      if (!urlOf[c]) warn('product contain', it.prod, c);
      else links.push([`product:${it.prod}`, c, '']);
      it.contain = { u: urlOf[c] || '/', t: scenTitle(c) };
    }
  return d;
}
/** data/why.yaml: why no switch ends it in full, and what does. For exactly those rows where that is so */
const WHY = yaml(read('data/why.yaml'));
function matrixFix(d, a) {
  for (const r of d.rows) {
    for (const c of d.cols) if (!r.v[c] || !['stop', 'part', 'new', 'no'].includes(r.v[c][0])) warn('matrix', r.id, c, JSON.stringify(r.v[c]));
    // these texts are shown as they are, so a link in one would be shown as code
    for (const c of d.cols) if (/\]\(/.test(r.v[c]?.[1])) warn('matrix, a link in a text without links', a, r.id, c);
    const w = WHY[a]?.[r.id], ends = d.cols.some((c) => r.v[c][0] === 'stop');
    if (!w !== ends) warn(ends ? 'data/why.yaml explains a row that a switch stops' : 'no reason in data/why.yaml for', a, r.id);
    if (w) {
      const [id, anchor = ''] = w.to[0].split('/');
      links.push([`why:${a}/${r.id}`, id, anchor]);
      r.w = { why: w.why, do: w.do, u: target('#/' + w.to[0]), t: w.to[1] };
    }
  }
  for (const id of Object.keys(WHY[a] ?? {})) if (!d.rows.some((r) => r.id === id)) warn('data/why.yaml has a row that is gone', a, id);
  return d;
}
/** data/iocs.json, which scripts/iocs/collect.py makes. Links and domains go into the page in a form that nothing can open, and that no virus scanner takes for the real thing */
function iocList() {
  const d = JSON.parse(read('data/iocs.json'));
  for (const g of d.groups) if (['domain', 'url'].includes(g.k)) g.v = g.v.map((v) => v.replace(/^http/, 'hxxp').replaceAll('.', '[.]'));
  return d;
}
function servicesFix(list) {
  return list.map((s) => ({
    n: s.n, icon: s.icon, cat: s.cat, page: s.page ? { u: target('#/' + s.page), t: sources.find((x) => x.fm.id === s.page).fm.nav } : undefined,
    left: inline(s.left),
    code: [['net', 'Close the network'], ['keys', 'Kill the keys'], ['stop', 'Stop it']].filter(([k]) => s[k]).map(([k, t]) => ({ k, t, c: tok(s[k], 'azurecli', 'service ' + s.n), raw: s[k] })),
  }));
}

// ---------- build ----------
// The step of the menu that each group of pages belongs to. src/menu.ts puts the pages in their order.
const TAB = {
  'Start here': 'start', 'Learn how they attack': 'learn', 'Get ready': 'ready', 'Find the attacker': 'find', 'Stop the attacker': 'stop', 'Check and recover': 'recover', 'About this site': 'about',
  'Azure attack scenarios': 'learn', 'Entra ID attack scenarios': 'learn', 'Web shells and footholds': 'learn', 'AWS attack scenarios': 'learn', 'Google Cloud attack scenarios': 'learn', 'On-premises attack scenarios': 'learn', 'Other attack scenarios': 'learn',
  'Cloud kill switches': 'stop', 'On-premises kill switches': 'stop', 'Other kill switches': 'stop', 'AWS kill switches': 'stop', 'Google Cloud kill switches': 'stop',
};
// The environments: the tabs above every page. A page belongs to one, to several, or to all of them.
const ENVS = ['azure', 'aws', 'gcp', 'onprem', 'other'];
const GROUP_ENV = {
  'Web shells and footholds': ['azure', 'onprem'], 'AWS kill switches': ['aws'], 'Google Cloud kill switches': ['gcp'], 'On-premises kill switches': ['onprem'], 'Other kill switches': ['other'],
  'AWS attack scenarios': ['aws'], 'Google Cloud attack scenarios': ['gcp'], 'On-premises attack scenarios': ['onprem'], 'Other attack scenarios': ['other'],
};
const PAGE_ENV = { s15: ['azure', 'onprem'], lists: ['azure', 'onprem'], ...Object.fromEntries(['start', 'words', 'scenarios', 'before', 'artex', 'kill', 'hunts', 'recover', 'author', 'limits', 'references', 'disclaimer', 'notices', 'source', 'changes', 'feedback'].map((id) => [id, ENVS])) };
const CAT_ENV = { 'GitHub, Okta and hypervisors': ['other'], 'IAM, roles and access keys': ['aws'], 'EC2, EKS, Lambda and AI': ['aws'], 'S3, secrets and logs': ['aws'], 'IAM and service accounts': ['gcp'], 'Compute Engine, GKE, Cloud Run and AI': ['gcp'], 'Storage, secrets, databases and logs': ['gcp'], 'Active Directory and Entra Connect': ['onprem', 'azure'], 'Web shells and servers': ['azure', 'onprem', 'other'], 'Scope and containment checks': ENVS };
// The same place in every environment. Changing the tab on one of these pages opens its counterpart.
const SLOT = { overview: 'works', first15: 'first15', tokens: 'tokens', prepare: 'prepare', prove: 'prove', surface: 'surface', products: 'products', kill: 'switches', cloud: 'switches', aws: 'switches', gcp: 'switches', onprem: 'switches', other: 'switches', k10: 'lockdown', a8: 'lockdown', g6: 'lockdown', d10: 'lockdown' };
const pages = [];
for (const s of sources) {
  const fm = s.fm;
  const env = fm.env ? [fm.env].flat() : (PAGE_ENV[fm.id] ?? GROUP_ENV[fm.group] ?? ['azure']);
  for (const e of env) if (!ENVS.includes(e)) warn(fm.id, 'environment', e);
  if (!TAB[fm.group]) warn(fm.id, 'group', fm.group);
  cur = { id: fm.id, env, refs: [], toc: [], ids: new Set(), ntask: 0, sections: [], steps: [], hunts: new Set(), named: new Set() };
  cur.sec = { a: '', t: '', x: '' };
  cur.sections.push(cur.sec);
  const desc = inline(fm.desc || '');
  const blocks = parse(s.body);
  if (cur.refs.length) {
    cur.toc.push({ title: 'References', url: '#references', depth: 2 });
    addId('references');
  }
  // a page that opens with "Not available yet" isn't offered to search engines until it is
  pages.push({ ...fm, held: /^\s*> \[!\w+\]\n> \*\*Not available yet/.test(s.body), env, slot: fm.slot ?? SLOT[fm.id], tab: TAB[fm.group], desc, descText: plain(desc), blocks, toc: cur.toc, refs: cur.refs, ids: cur.ids, steps: cur.steps, sections: cur.sections, hunts: [...cur.hunts], body: s.body });
}
for (const k of where.left()) warn('data/places.yaml names a script that is gone:', k);
cur = { id: 'places' };
const placeOut = Object.fromEntries(Object.entries(runs.places).map(([id, p]) => [id, { t: p.t, d: p.d, g: target('#/' + p.g), open: p.open.map(inline), paste: inline(p.paste), bad: inline(p.bad) }]));
for (const e of ENVS) for (const slot of new Set(pages.map((p) => p.slot).filter(Boolean))) {
  const same = pages.filter((p) => p.slot === slot && p.env.length === 1 && p.env[0] === e);
  if (same.length > 1) warn('two pages for one place', e, slot, same.map((p) => p.id).join(' '));
}
const byId = Object.fromEntries(pages.map((p) => [p.id, p]));

/** The words that somebody new needs for this text, the most telling ones first. Longer names are taken out before shorter ones are counted. */
const longest = [...words].sort((a, b) => !!b.first - !!a.first || b.t.length - a.t.length);
function countWords(top, rest) {
  const n = {};
  for (const [text, weight] of [[top, 5], [rest, 1]]) {
    let t = text;
    for (const w of longest) t = t.replace(w.re, () => ((n[w.id] = (n[w.id] ?? 0) + weight), ' '));
  }
  return n;
}
const FACT = ['stolen', 'cut', 'blast', 'time', 'undo', 'who', 'survives'];
for (const p of pages) p.count = countWords([p.title, p.descText, ...FACT.map((k) => p[k])].filter(Boolean).join('. '), p.sections.map((x) => `${x.t}. ${x.x}`).join(' '));
const spread = Object.fromEntries(words.map((w) => [w.id, pages.filter((p) => p.count[w.id]).length]));
const wordsFor = (n, max) => words.filter((w) => w.chip !== false && n[w.id]).map((w) => ({ id: w.id, v: Math.min(n[w.id], 12) * Math.log(1 + pages.length / spread[w.id]) })).sort((a, b) => b.v - a.v).slice(0, max).map((x) => x.id);
for (const p of pages) p.words = p.id === 'words' || p.tab === 'about' ? [] : wordsFor(p.count, 6);

// ---------- feedback ----------
// Every query and script gets a name of its own, page/title, so that feedback can say which one it is about. inbox/src/save.js has the same rule for these names
const ID = /^[a-z0-9][a-z0-9-]{0,79}\/[a-z0-9][a-z0-9-]{0,79}$/, feedback = [];
const rated = (id, t, u) => { if (!ID.test(id) || feedback.some((x) => x.id === id)) warn('feedback name', id); feedback.push({ id, t, u }); return id; };
for (const p of pages) {
  const taken = { page: 1 };
  rated(`${p.id}/page`, p.title, p.path);
  const name = (t) => { const s = slug(plain(t)).replace(/_/g, '-').slice(0, 60).replace(/^-+|-+$/g, '') || 'code', n = (taken[s] = (taken[s] ?? 0) + 1); return n > 1 ? `${s}-${n}` : s; };
  const walk = (blocks) => {
    for (const b of blocks) {
      // plain text is a letter or a licence, unless it's a filter for Google's Logs Explorer
      if (b.k === 'code' && (b.l !== 'text' || b.r || /^Logs Explorer/.test(b.t))) b.i = rated(`${p.id}/${name(b.f ?? (b.t || b.l))}`, `${p.title}: ${b.t || b.f || b.l}`, p.path);
      else if (b.k === 'services') for (const s of b.d) for (const c of s.code) c.i = rated(`${p.id}/${name(`${s.n} ${c.k}`)}`, `${s.n}: ${c.t}`, p.path);
      else if (b.k === 'comp' && b.n === 'fromlist') for (const [k, t] of [['paste', 'the script to paste'], ['file', 'the .csv script'], ['undo', 'the undo']]) rated(`${p.id}/from-list-${k}`, `${p.title}: ${t}`, p.path);
      else if (b.k === 'iocs') rated(`${p.id}/kql`, `${p.title}: the KQL`, p.path);
      else if (b.k === 'tabs') b.i.forEach((x) => walk(x.b));
      else if (b.b) walk(b.b);
    }
  };
  walk(p.blocks);
}
for (const [id, h] of Object.entries(huntDefs)) for (const [k, t] of [['page', ''], ['s', ' (Microsoft Sentinel)'], ['x', ' (Defender XDR)']]) if (k === 'page' || !/\s/.test(h[k]) || h[k].startsWith('lib:')) rated(`hunt-${id}/${k}`, huntTitle(id) + t, '/hunts/' + id);

// hunts that belong to no page still get their own page
const hunts = {};
for (const id of Object.keys(huntDefs)) {
  cur = { id: 'hunt-' + id, refs: [], ids: new Set() };
  hunts[id] = huntData(id);
  if (cur.refs.length) warn('hunt with a citation', id);
  hunts[id].pages = [...(huntUse[id] || [])];
  if (!hunts[id].pages.length) warn('hunt used nowhere', id);
}
for (const [from, id, anchor] of links) {
  const p = byId[id];
  if (!p) warn('broken link', from, id);
  else if (anchor && !p.ids.has(anchor)) warn('broken anchor', from, id, anchor);
}

// ---------- Markdown copies ----------
/** The page's own address on the live site. src/paths.ts has the same rule */
const absolute = (u) => `${site.url}${u === '/' ? '' : u === '/playbook' ? '/azure' : u}/`;
function huntMd(id, level) {
  const h = hunts[id], H = '#'.repeat(level);
  const side = (n, v) => (v.none ? `**${n}**: ${plain(v.none)}\n` : `**${n}** (${v.plat})\n\n\`\`\`kql\n${v.raw}\n\`\`\`\n`);
  return `${H} ${h.t}\n\nMITRE ATT&CK: ${h.m}\n\n- A real hit: ${plain(h.look)}\n- Often harmless: ${plain(h.noise)}\n- Next step: ${plain(h.next)}\n\n${side('Microsoft Sentinel', h.s)}\n${side('Defender XDR', h.x)}`;
}
function pageMd(p) {
  let n = 0;
  const used = [];
  let s = p.body
    .replace(/^```scene\n([\s\S]*?)^```$/gm, (m, b) => {
      const d = yaml(b);
      return d.steps.map((x, i) => `${i + 1}. **${x.t}.** ${x.d}${x.log ? ` Log: ${x.log.s}: \`${x.log.v}\`` : ''}`).join('\n') + (d.cuts?.length ? '\n\nWhere to cut:\n\n' + d.cuts.map((x) => `- **${x.t}** (${x.time}). ${x.d}`).join('\n') : '');
    })
    .replace(/^```run\n([\s\S]*?)^```$/gm, (m, b) => yaml(b).events.map((e) => `- ${e.t} **${e.h}.** ${e.d}`).join('\n'))
    .replace(/^```targets\n([\s\S]*?)^```$/gm, (m, b) => yaml(b).groups.map((g) => `### ${g.name}\n\n` + g.items.map((i) => `- **${i.t}**: ${i.take}. ${i.who} Lives: ${i.life}.`).join('\n')).join('\n\n'))
    .replace(/^```matrix.*\n([\s\S]*?)^```$/gm, (m, b) => {
      const d = yaml(b), w = { stop: 'Stops it', part: 'Partly', new: 'New ones only', no: 'No' };
      return `| Attacker holds | ${d.cols.map((c) => c.toUpperCase()).join(' | ')} |\n| --- |${' --- |'.repeat(d.cols.length)}\n` + d.rows.map((r) => `| ${r.t} | ${d.cols.map((c) => w[r.v[c][0]]).join(' | ')} |`).join('\n');
    })
    .replace(/^```services\n([\s\S]*?)^```$/gm, (m, b) => yaml(b).map((x) => `### ${x.n}\n\n` + [['net', 'Close the network'], ['keys', 'Kill the keys'], ['stop', 'Stop it']].filter(([k]) => x[k]).map(([k, t]) => `${t}:\n\n\`\`\`azurecli\n${x[k]}\n\`\`\``).join('\n\n') + `\n\nWhat survives: ${x.left}`).join('\n\n'))
    .replace(/^```products\n([\s\S]*?)^```$/gm, (m, b) => yaml(b).groups.map((g) => `### ${g.name}\n\n` + g.items.map((i) => `#### ${i.prod}\n\nWhat they want: ${i.want}\n\n` + i.paths.map((p) => `- **${p.t}.** ${p.how} What you would see: ${p.see} (${(p.mitre || []).join(', ')})`).join('\n')).join('\n\n')).join('\n\n'))
    .replace(/^:::step (.*)$/gm, (m, a) => {
      const f = a.split('|').map((x) => x.trim());
      return `### Step ${++n}. ${f[1]}\n\nTime: ${f[2]}. Stops: ${f[3]}. Impact: ${f[4]}.`;
    })
    .replace(/^:::words\n:::\s*$/gm, () => wordGroups.map((g) => `## ${g.group}\n\n` + g.words.map((w) => `- **${w.t}**: ${w.d}`).join('\n')).join('\n\n'))
    .replace(/^:::\w+.*\n:::\s*$/gm, '')
    .replace(/^:::\s*$/gm, '')
    .replace(/^\{\{query:([\w-]+)\}\}\s*$/gm, (m, id) => huntMd(id, 3))
    .replace(/^\{\{code:([\w-]+)\}\}\s*$/gm, (m, id) => '```kql\n' + queryText(id).code + '\n```')
    .replace(/^#### \[([^\]]+)\]\(#tab\/[\w-]+\)\s*$/gm, '#### $1')
    .replace(/^## (.+)$/gm, (m, t) => `## ${HEAD[t] ?? t}`)
    .replace(/^```(\w+) .*$/gm, '```$1')
    .replace(/\{\{([A-Z_0-9]+)\}\}/g, '<$1>')
    .replace(/\(#\/([\w-]+)(?:\/([\w-]+))?\)/g, (m, id, a) => `(${absolute(urlOf[id] || '/')}${a ? '#' + a : ''})`)
    .replace(/\(#(params|log)\)/g, `(${absolute(p.path)})`)
    .replace(/\s?\[\^([\w-]+)\]/g, (m, k) => {
      if (!refs[k]) return m; // [^a-z] in a search pattern isn't a source
      let i = used.indexOf(k);
      if (i < 0) i = used.push(k) - 1;
      return ` [${i + 1}]`;
    });
  if (used.length) s += '\n\n## References\n\n' + used.map((k, i) => `${i + 1}. ${refs[k].o}: [${refs[k].t}](${refs[k].u})`).join('\n');
  return `# ${p.title}\n\n${p.descText}\n\nSource: ${absolute(p.path)}\n\n${s.trim()}\n`.replace(/\n{3,}/g, '\n\n');
}

// ---------- write ----------
const GEN = path.join(ROOT, 'src/gen');
fs.mkdirSync(path.join(GEN, 'pages'), { recursive: true });
fs.mkdirSync(path.join(GEN, 'md'), { recursive: true });
const keep = new Set();
const write = (p, d) => {
  const f = path.join(GEN, p);
  keep.add(f);
  fs.writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d));
};
const light = ({ raw, ...v }) => v;
const huntOut = (h) => ({ ...h, s: light(h.s), x: light(h.x), pages: h.pages.map((id) => ({ u: urlOf[id], t: byId[id].nav })) });
const refOut = (k) => ({ k, g: refs[k].g, o: refs[k].o, t: refs[k].t, u: refs[k].u });
const huntUrl = (id) => '/hunts/' + id;
/** 2026-12-26 becomes 26 December 2026 */
const day = (d) => { const t = new Date(d); return isNaN(t) ? warn('not a date', d) : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };

// The day on which each page came and the day of its last change, for search engines. A build for the console has other texts, so it leaves them alone
const dated = dater(path.join(ROOT, 'data/dates.json'), { keep: process.env.CONSOLE === '1', warn });
for (const p of pages) {
  const md = pageMd(p);
  const blocks = JSON.parse(JSON.stringify(p.blocks), (k, v) => (k === 'raw' ? undefined : v));
  write(`pages/${p.id}.json`, {
    id: p.id, path: p.path, title: p.title, desc: p.desc, descText: p.descText, tab: p.tab, group: p.group, toc: p.toc, blocks,
    refs: p.refs.map(refOut), hunts: Object.fromEntries(p.hunts.map((id) => [id, huntOut(hunts[id])])),
    words: p.words, checked: day(p.checked ?? site.checked), dates: dated.of(p.id, md), meta: { tech: p.tech, stolen: p.stolen, cut: p.cut, seen: p.seen, mitre: p.mitre, blast: p.blast, time: p.time, undo: p.undo, who: p.who, survives: p.survives },
  });
  write(`md/${p.id}.md`, md);
}
// the console runs the same queries, so it gets them as plain text
write('kql.json', Object.fromEntries(Object.values(hunts).map((h) => [h.id, { t: h.t, cat: h.cat, m: h.m, look: plain(h.look), noise: plain(h.noise), next: plain(h.next), s: h.s.raw ?? null, x: h.x.raw ?? null, pages: h.pages }])));
const cats = [...new Set(Object.values(huntDefs).map((h) => h.cat))];
const ORDER = ['Azure control plane', 'Key Vault, storage, databases and AI', 'Managed identities', 'Applications and service principals', 'Users and administrators', 'Web shells and servers', 'Kubernetes (AKS)', 'GitHub, Okta and hypervisors', 'Active Directory and Entra Connect', 'IAM, roles and access keys', 'EC2, EKS, Lambda and AI', 'S3, secrets and logs', 'IAM and service accounts', 'Compute Engine, GKE, Cloud Run and AI', 'Storage, secrets, databases and logs', 'Scope and containment checks'];
for (const c of cats) if (!ORDER.includes(c)) warn('hunt category', c);
for (const [id, h] of Object.entries(hunts)) {
  const related = Object.values(hunts).filter((x) => x.cat === h.cat && x.id !== id).slice(0, 6).map((x) => ({ u: huntUrl(x.id), t: x.t }));
  write(`pages/hunt-${id}.json`, {
    id: 'hunt-' + id, path: huntUrl(id), title: h.t, desc: h.look, descText: plain(h.look), tab: 'find', group: h.cat,
    toc: [{ title: 'The query', url: '#hunt-' + id, depth: 2 }, ...(h.pages.length ? [{ title: 'Where it fits', url: '#where-it-fits', depth: 2 }] : []), { title: 'Related hunts', url: '#related', depth: 2 }],
    blocks: [{ k: 'hunt', id, solo: true }, { k: 'huntmeta', pages: h.pages.map((p) => ({ u: urlOf[p], t: byId[p].title, d: byId[p].descText })), related }],
    refs: [], hunts: { [id]: huntOut(h) }, checked: day(huntDefs[id].checked ?? site.checked), dates: dated.of('hunt-' + id, huntMd(id, 1)), words: wordsFor(countWords(h.t, [h.look, h.noise, h.next].map(plain).join(' ')), 4), meta: { mitre: h.m },
  });
  write(`md/hunt-${id}.md`, huntMd(id, 1) + `\nSource: ${absolute(huntUrl(id))}\n`);
}
dated.save();
const usedList = Object.keys(refs).filter((k) => usedRefs.has(k));
write('site.json', {
  ...site,
  repo: open ? site.repo : '',
  built: site.updated, // a fixed date, so that the same source always gives the same file
  pages: pages.map((p) => ({ id: p.id, path: p.path, title: p.title, nav: p.nav, desc: p.descText, tab: p.tab, group: p.group, env: p.env, slot: p.slot, short: p.short, stolen: p.stolen, cut: p.cut, seen: p.seen, mitre: p.mitre, blast: p.blast, time: p.time, undo: p.undo, who: p.who, survives: p.survives, steps: p.steps.length, hunts: p.hunts.length, ...(p.waiting && { waiting: p.waiting }), ...(p.held && { held: true }) })),
  hunts: ORDER.flatMap((c) => Object.values(hunts).filter((h) => h.cat === c)).map((h) => ({ id: h.id, path: huntUrl(h.id), t: h.t, ...(huntAlso(h.id) && { k: huntAlso(h.id) }), cat: h.cat, env: CAT_ENV[h.cat] ?? ['azure'], m: h.m, s: !h.s.none, x: !h.x.none, look: plain(h.look), tables: [h.s.plat, h.x.plat].filter(Boolean).map((x) => (x.match(/\((.*)\)/) || [])[1]).filter(Boolean).join(', '), pages: h.pages.map((id) => byId[id].id) })),
  boards: globals.boards,
  places: placeOut,
  words: Object.fromEntries(words.map((w) => [w.id, { t: w.t, d: w.d }])),
  chart: Object.fromEntries(['gtig', 'mizan2', 'ms-secrets', 'storm3168', 'lab', 'rbac-ts', 'cae', 'access-tokens', 'mi-faq', 'refresh-tokens', 'real-sp'].map((k) => (refs[k] || warn('chart source', k), [k, { o: refs[k].o, t: refs[k].t, u: refs[k].u }]))),
});
write('feedback.json', feedback);
write('refs.json', usedList.map((k) => ({ ...refOut(k), pages: [...refPages[k]].map((id) => ({ u: urlOf[id], t: byId[id].nav })) })));
write('kv.json', JSON.parse(read('data/kv-sample.json')));
const search = [];
// k: other names for the page, so that somebody who types the expert's word or the name it had before (also) finds it too
for (const p of pages) search.push({ u: p.path, t: p.title, k: [p.tech, p.nav, p.short, ...[p.also ?? []].flat()].filter(Boolean).join('\n'), b: p.group, d: p.descText, s: p.sections.filter((s) => s.a || s.x).map((s) => [s.a, s.t, s.x.trim().slice(0, 700)]) });
for (const h of Object.values(hunts)) search.push({ u: huntUrl(h.id), t: h.t, k: huntAlso(h.id), b: 'Hunt', d: plain(h.look), s: [['', '', [h.m, h.s.plat, h.x.plat].filter(Boolean).join(' ')]] });
write('search.json', search);
write('tokens.css', styles.map((k, i) => { const [a, b] = k.split('|'); return `.t${i}{--shiki-light:${a};--shiki-dark:${b}}`; }).join('\n') + '\n');
for (const d of ['pages', 'md']) for (const f of fs.readdirSync(path.join(GEN, d))) if (!keep.has(path.join(GEN, d, f))) fs.unlinkSync(path.join(GEN, d, f));

console.log(`${pages.length} pages, ${Object.keys(hunts).length} hunts, ${usedList.length}/${Object.keys(refs).length} references used, ${links.length} internal links, ${styles.length} code colours`);
if (problems.length) {
  console.error([...new Set(problems)].join('\n'));
  process.exitCode = 1;
}
