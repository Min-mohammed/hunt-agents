import { AREAS, ENVS, envsOf, pageById, site, type PageData } from './data';
import { placeAt, split } from './menu';
import { addressOf } from './paths';

/** What a page is called in a list of search results. The plain name first, then the expert's name or what kind of page it is, because that's what people search for. */
export function titleOf(page: PageData): string {
  const { t } = split(page.title), kind = page.group.match(/^(.+) kill switches$/)?.[1], hub = Object.values(AREAS).some((a) => a.page === page.id);
  const more = page.id.startsWith('hunt-') ? ' | KQL hunt' : page.meta.tech ? `: ${page.meta.tech}` : kind && !hub ? ` | ${kind === 'Cloud' ? 'Azure' : kind === 'Other' ? 'Containment' : kind} kill switch` : '';
  return `${t}${more} | ${site.name}`;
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
const { name, link } = site.author, maker = name ? { '@type': 'Person', name, url: link } : { '@type': 'Organization', name: site.name, url: absolute('/') };
/** The same facts for machines (schema.org) */
export function factsOf(page?: PageData): object {
  const web = { '@type': 'WebSite', '@id': absolute('/') + '#site', name: site.name, url: absolute('/'), description: site.description, inLanguage: 'en', author: maker };
  if (!page) return { '@context': 'https://schema.org', ...web };
  const at = placeAt(envsOf(page.path)[0], page.path), hub = at?.part?.hub && at.part.hub !== page.id ? pageById[at.part.hub] : undefined;
  const crumbs = [{ name: site.name, path: '/' }, ...(hub ? [{ name: split(hub.title).t, path: hub.path }] : []), { name: split(page.title).t, path: page.path }];
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'TechArticle', headline: split(page.title).t, ...(page.meta.tech && { alternativeHeadline: page.meta.tech }), description: descriptionOf(page), url: absolute(page.path), mainEntityOfPage: absolute(page.path), inLanguage: 'en', isAccessibleForFree: true, author: maker, isPartOf: { '@id': web['@id'] } },
    { '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: absolute(c.path) })) },
  ] };
}
