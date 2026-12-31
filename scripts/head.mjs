// What search engines and link previews read in the head of a page
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const site = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../site.config.json'), 'utf8'));
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Hashes of the scripts that a browser runs. The facts for search engines are data, not a script. */
export const hashesOf = (html) => [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/ld\+json/.test(m[1]) && !/ src=/.test(m[1])).map((m) => `'sha256-${createHash('sha256').update(m[2]).digest('base64')}'`);
/** Without an address of its own (url), a page isn't meant to be found */
export function head({ title, description, url, facts, type = 'article' }) {
  return [
    url ? `<link rel="canonical" href="${esc(url)}" />` : '<meta name="robots" content="noindex" />',
    ...(url ? [
      '<link rel="apple-touch-icon" href="/logo.png" />',
      '<meta name="robots" content="max-snippet:-1, max-image-preview:large" />',
      `<meta property="og:type" content="${type}" />`, `<meta property="og:site_name" content="${esc(site.name)}" />`, `<meta property="og:title" content="${esc(title)}" />`, `<meta property="og:description" content="${esc(description)}" />`, `<meta property="og:url" content="${esc(url)}" />`,
      `<meta property="og:image" content="${site.url}/preview.png" />`, '<meta property="og:image:width" content="1200" />', '<meta property="og:image:height" content="630" />', `<meta property="og:image:alt" content="${esc(site.name)}: ${esc(site.tagline)}" />`, '<meta name="twitter:card" content="summary_large_image" />',
      `<script type="application/ld+json">${JSON.stringify(facts).replaceAll('<', '\\u003c')}</script>`,
    ] : []),
  ].join('\n    ');
}
