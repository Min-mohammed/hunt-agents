// When each page was new and when its text last changed: data/dates.json, one line for each page with a fingerprint of its text.
// Search engines read these days in the site map and in the page. A build on your computer writes today's date beside every page that changed.
// GitHub's build writes nothing. It stops if the file is older than the pages, so commit it together with them.
import { createHash } from 'node:crypto';
import fs from 'node:fs';

export const print = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
export function dater(file, { keep = false, warn, today = new Date().toISOString().slice(0, 10), ci = !!process.env.CI }) {
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, now = {};
  return {
    of(id, text) {
      const was = old[id], mark = print(text);
      if (keep) return was ? [was[1], was[2]] : [today, today];
      now[id] = was?.[0] === mark ? was : [mark, was?.[1] ?? today, today];
      if (ci && now[id] !== was) warn('data/dates.json is older than the page', id + '.', 'Run "npm run release" and commit it');
      return now[id].slice(1);
    },
    save() {
      if (keep || ci) return;
      const text = '{\n' + Object.keys(now).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(now[k])}`).join(',\n') + '\n}\n';
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
    },
  };
}
