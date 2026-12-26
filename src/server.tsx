import { renderToString } from 'react-dom/server';
import { App } from './app';
import { allPaths, getPage, loadPage, site } from './data';
import { addressOf } from './paths';
import { setServerPath } from './router';
import { absolute, descriptionOf, factsOf, titleOf } from './seo';

export { allPaths, addressOf, site };
export interface Made { html: string; title: string; description: string; url: string; facts: object }
/** One page as text, for scripts/web.mjs. An address that doesn't exist gives the page that says so. */
export async function render(path: string): Promise<Made> {
  await loadPage(path);
  setServerPath(path);
  const page = getPage(path);
  return { html: renderToString(<App />), title: page ? titleOf(page) : path === '/' ? site.title : `This page doesn’t exist | ${site.name}`, description: page ? descriptionOf(page) : site.description, url: absolute(path), facts: factsOf(page) };
}
