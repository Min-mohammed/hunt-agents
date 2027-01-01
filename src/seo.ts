import { AREAS, ENVS, envsOf, pageById, site, type PageData } from './data';
import { placeAt, split } from './menu';
import { addressOf } from './paths';

/** What people type into a search engine for these pages. On the page itself, the plain name stays the title. */
const SEARCHED: Record<string, string> = {
  artex: 'What is ARTEX? How the AI hacking tool attacks',
  questions: 'ARTEX questions and answers: malware, maker, detection, blocking',
  recognize: 'How to detect ARTEX: user agents, habits, Splunk, Elastic, Sigma',
  iocs: 'ARTEX IOCs: IPs, hashes, domains and user agents, as KQL',
  check: 'Was ARTEX here? How to check Azure and Microsoft 365',
  'aws-check': 'Was ARTEX here? How to check an AWS account',
  'gcp-check': 'Was ARTEX here? How to check Google Cloud',
  'onprem-check': 'Was ARTEX here? How to check Windows and Linux servers',
  remove: 'How to remove ARTEX: what to take out, and in which order',
  roles: 'How to protect against ARTEX and AI agent attacks, by role',
  before: 'How to prepare for ARTEX and other AI agent attacks: checklist',
  run: 'An ARTEX attack on Azure, minute by minute',
  scenarios: 'ARTEX attack scenarios, step by step: Azure, AWS, Google Cloud',
  hunts: 'Hunting ARTEX: KQL queries for Sentinel and Defender XDR',
  detections: 'ARTEX detection rules for Azure: Sentinel and Defender XDR',
  'aws-detections': 'ARTEX detection rules for AWS: Sentinel and Athena',
  'gcp-detections': 'ARTEX detection rules for Google Cloud',
  'sentinel-workbook': 'ARTEX workbook for Microsoft Sentinel: import and use',
  first15: 'ARTEX attack on Azure or Entra ID: the first 15 minutes',
  'aws-first15': 'ARTEX attack on AWS: the first 15 minutes',
  'gcp-first15': 'ARTEX attack on Google Cloud: the first 15 minutes',
  'onprem-first15': 'ARTEX attack on Active Directory: the first 15 minutes',
  kill: 'Kill switches: contain an attack in Azure, AWS, Google Cloud, AD',
  onprem: 'Active Directory kill switches: contain an attack on your domain',
  overview: 'How to contain an attack in Azure and Entra ID',
  'aws-works': 'How to contain an attack in AWS',
  'gcp-works': 'How to contain an attack in Google Cloud',
  'onprem-works': 'How to contain an attack on Active Directory',
  tokens: 'How to revoke stolen tokens, cookies and keys in Azure and Entra ID',
  'aws-tokens': 'How to revoke stolen AWS keys and sessions',
  'gcp-tokens': 'How to revoke stolen Google Cloud keys and tokens',
  prove: 'Is the attacker out? How to check containment in Azure',
  'aws-prove': 'Is the attacker out? How to check containment in AWS',
  'gcp-prove': 'Is the attacker out? How to check containment in Google Cloud',
  'onprem-prove': 'Is the attacker out? How to check Active Directory',
};
const SERIES: Record<string, string> = { Cloud: 'Azure', Other: 'Containment' };
/** What a page is called in a list of search results: what people search for, or else the plain name first, then the expert's name or what kind of page it is.
 * The name of the site stands behind it where there is room. Search engines show about 60 letters, and the name of the site above them. */
export function titleOf(page: PageData): string {
  const { t } = split(page.title), kind = page.group.match(/^(.+) kill switches$/)?.[1], cloud = page.group.match(/^(AWS|Google Cloud) attack scenarios$/)?.[1], hub = Object.values(AREAS).some((a) => a.page === page.id);
  const more = page.id.startsWith('hunt-') ? ' | KQL hunt' : page.meta.tech ? `: ${page.meta.tech}` : kind && !hub ? ` | ${SERIES[kind] ?? kind} kill switch` : cloud ? ` | ${cloud} attack` : '';
  const title = SEARCHED[page.id] ?? t + more, full = `${title} | ${site.name}`;
  return full.length <= 65 ? full : title;
}
const plain = (h: string) => h.replaceAll('\u0001', '').replaceAll('\u0002', '');
/** The lines below that name. A hunt only says what a hit looks like, so it needs a few words on what it is. */
export function descriptionOf(page: PageData): string {
  const h = site.hunts.find((x) => 'hunt-' + x.id === page.id);
  if (!h) return plain(page.descText);
  const where = [h.s && 'Microsoft Sentinel', h.x && 'Defender XDR'].filter(Boolean).join(' and ');
  const cloud = h.env.length === 1 && h.env[0] !== 'other' ? ` in ${ENVS[h.env[0]].t === 'On-premises' ? 'your own network' : ENVS[h.env[0]].t}` : '';
  return `A ready-made KQL query${where && ` for ${where}`}, to find attackers${cloud}. What a hit looks like: ${plain(page.descText)}`;
}
export const absolute = (path: string) => site.url + addressOf(path);
const publisher = { '@type': 'Organization', '@id': absolute('/') + '#publisher', name: site.name, url: absolute('/'), logo: { '@type': 'ImageObject', url: site.url + '/logo.png', width: 512, height: 512 } };
const { name, link } = site.author, maker = name ? { '@type': 'Person', name, url: link } : { '@id': publisher['@id'] };
/** What the whole site is about, so that nobody takes it for the coating of the same name */
const about = { '@type': 'Thing', name: 'ARTEX', description: 'A penetration testing framework run by AI agents, which attackers misuse' };
/** The questions on a page and their answers, as text: every heading, and what stands below it up to the next one */
function answersOf(page: PageData): object[] {
  const out: { q: string; a: string }[] = [];
  for (const b of page.blocks) if (b.k === 'H') out.push({ q: text(b.h), a: '' }); else if (b.k === 'h' && out.length) out[out.length - 1].a += ' ' + text(b.h);
  return out.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.trim() } }));
}
const text = (h: string) => h.replace(/<sup class="cite">.*?<\/sup>/g, '').replace(/<\/(p|li|td|th|h\d)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** The same facts for machines (schema.org) */
export function factsOf(page?: PageData): object {
  const web = { '@type': 'WebSite', '@id': absolute('/') + '#site', name: site.name, url: absolute('/'), description: site.description, inLanguage: 'en', publisher: { '@id': publisher['@id'] } };
  if (!page) return { '@context': 'https://schema.org', '@graph': [{ ...web, about }, publisher] };
  const at = placeAt(envsOf(page.path)[0], page.path), hub = at?.part?.hub && at.part.hub !== page.id ? pageById[at.part.hub] : undefined;
  const crumbs = [{ name: site.name, path: '/' }, ...(hub ? [{ name: split(hub.title).t, path: hub.path }] : []), { name: split(page.title).t, path: page.path }];
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': page.id === 'questions' ? 'FAQPage' : 'TechArticle', headline: split(page.title).t, ...(page.meta.tech && { alternativeHeadline: page.meta.tech }), description: descriptionOf(page), url: absolute(page.path), mainEntityOfPage: absolute(page.path), inLanguage: 'en', datePublished: page.dates[0], dateModified: page.dates[1], image: `${site.url}/preview.png`, isAccessibleForFree: true, author: maker, publisher: { '@id': publisher['@id'] }, ...(page.id === 'questions' ? { mainEntity: answersOf(page) } : { about }), isPartOf: { '@id': web['@id'] } },
    { '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: absolute(c.path) })) },
    web, publisher,
  ] };
}
