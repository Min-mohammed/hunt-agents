import { useSyncExternalStore } from 'react';
import { isPage, loadPage, site } from './data';
import { addressOf, CONSOLE, consolePaths, isSignInAnswer, pageAt } from './paths';

declare const __OFFLINE__: boolean;
export const OFFLINE = __OFFLINE__;
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
// on a website with the console, the home page is another document: the console
const known = (p: string) => ((OFFLINE || !CONSOLE) && p === '/') || isPage(p) || consolePaths.includes(p);
const norm = (p: string) => (p.replace(/index\.html$/, '').replace(/\/+$/, '') || '/');

/** "/hunts/kv-bulk#x" becomes the address that goes in an href, for a website or for the offline file. */
export function toHref(url: string) {
  if (!url.startsWith('/')) return url;
  const [p, a] = url.split('#');
  if (OFFLINE) return '#' + p + (a ? '@' + a : '');
  return BASE + addressOf(url);
}
/** The address to pass on to somebody. On the live site that's the page of its own, which opens faster and which search engines know. */
export const toShare = (url: string) => (OFFLINE && location.origin !== new URL(site.url).origin ? new URL(toHref(url), location.href).href : site.url + addressOf(url));
function fromHref(href: string): string | null {
  if (OFFLINE) {
    if (!href.startsWith('#/')) return null;
    const [p, a] = href.slice(1).split('@');
    return norm(p) + (a ? '#' + a : '');
  }
  if (!href.startsWith('/') || href.startsWith('//')) return null;
  if (BASE && !href.startsWith(BASE + '/')) return null;
  const [p, a] = href.slice(BASE.length).split('#');
  const path = pageAt(norm(p));
  return known(path) ? path + (a ? '#' + a : '') : null;
}

/** Where the reader was when they followed a link in the text: the page, the step, the link itself and how far down the screen it sat. */
export interface From { path: string; anchor: string; label: string; href: string; nth: number; top: number; y: number; prev?: From }
interface Loc { path: string; anchor: string; y?: number; n: number; from?: From; restore?: From }
function parse(prev?: Loc, left?: boolean): Loc {
  const n = (prev?.n ?? 0) + 1;
  const hash = decodeURIComponent(location.hash.slice(1));
  if (OFFLINE) {
    if (hash.startsWith('/')) {
      const [p, a = ''] = hash.split('@');
      return { path: norm(p), anchor: a, n };
    }
    if (isSignInAnswer(location.hash)) return { path: '/console', anchor: '', n };
    // no name at all is the home page, if the reader went back to it. Microsoft's library empties the address too, and then the page stays as it is
    return { path: !hash && left ? '/' : (prev?.path ?? '/'), anchor: hash, n };
  }
  let p = location.pathname;
  if (BASE && p.startsWith(BASE)) p = p.slice(BASE.length);
  return { path: pageAt(norm(p)), anchor: hash, n };
}
let loc: Loc = typeof window === 'undefined' ? { path: '/', anchor: '', n: 0 } : { ...parse(), from: (history.state as { from?: From } | null)?.from };
/** The page of the playbook that was open last. The console leads back to it. */
let read = loc.path.startsWith('/console') ? '/' : loc.path;
export const lastRead = () => read;
const subs = new Set<() => void>();
const set = (l: Loc) => {
  loc = l;
  if (!l.path.startsWith('/console')) read = l.path;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const setServerPath = (path: string) => void (loc = { path, anchor: '', n: 0 });
export const currentLoc = () => loc;
export const useLoc = () => useSyncExternalStore(subscribe, currentLoc, currentLoc);
export const usePathname = () => useLoc().path;

/** Reads the place of a link, if it's one in the text of a page. Links in the menu, the search and the page footer don't count: those are for moving on. */
function placeOf(a: HTMLAnchorElement): From | undefined {
  const body = a.closest('[data-body]');
  if (!body || a.closest('h2, h3')) return;
  const href = a.getAttribute('href')!, step = a.closest('section.step');
  const head = step?.querySelector(':is(h2, h3)[id]') ?? [...body.querySelectorAll('h2[id], h3[id]')].filter((h) => h.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1);
  let prev = loc.from;
  for (let f = prev, i = 0; f; f = f.prev) if (++i === 8) { prev = structuredClone(prev); let last = prev!; for (let k = 0; k < 6; k++) last = last.prev!; last.prev = undefined; break; }
  return { path: loc.path, anchor: head?.id ?? '', label: (step?.getAttribute('aria-label') ?? head?.textContent ?? '').trim(), href, nth: [...body.querySelectorAll('a')].filter((x) => x.getAttribute('href') === href).indexOf(a), top: a.getBoundingClientRect().top, y: scrollY, prev };
}
/** The same for the browser's own back button, when no link in the text was followed: the heading nearest to the top of the screen. */
const placeHere = (): From | undefined => {
  const all = [...document.querySelectorAll('[data-body] :is(h2, h3)[id]')], h = all.filter((x) => x.getBoundingClientRect().top < 120).at(-1);
  return h && { path: loc.path, anchor: h.id, label: '', href: '', nth: 0, top: h.getBoundingClientRect().top, y: scrollY };
};
/** Back to the link that was followed, at the same height on the screen. */
export const goBack = () => { const f = loc.from; if (f) void navigate(f.path + (f.anchor ? '#' + f.anchor : ''), { from: f.prev, restore: f }); };
export const forgetBack = () => { set({ ...loc, from: undefined, restore: undefined, y: scrollY }); try { history.replaceState({ y: scrollY }, ''); } catch {} };

export async function navigate(url: string, go?: { from?: From; restore?: From }) {
  const [p, anchor = ''] = url.split('#');
  const path = norm(p);
  if (!known(path)) return;
  try {
    // the page may still grow while it's drawn, so an element is a better mark than a number of pixels
    history.replaceState({ y: scrollY, from: loc.from, at: go?.from && !go.restore ? { ...go.from, prev: undefined } : placeHere() }, '');
  } catch {}
  // a move through the menu keeps the way back, until it leads to that page itself
  let from = go ? go.from : loc.from;
  if (!go) while (from?.path === path) from = from.prev;
  if (path !== loc.path) await loadPage(path);
  try {
    const to = toHref(path + (anchor ? '#' + anchor : ''));
    history.pushState({ from }, '', OFFLINE ? location.href.split('#')[0] + to : to);
  } catch {} // some previews don't allow address changes: move on without one
  set({ path, anchor, n: loc.n + 1, from, restore: go?.restore });
}
export const router = { push: (u: string) => navigate(fromHref(u) ?? u), refresh: () => {} };

/** Until 27 December 2026 the whole site was one file, with addresses such as "/#/scenarios@list". This gives the page that such a link means now. */
export function oldAddress(): string | undefined {
  if (OFFLINE || !location.hash.startsWith('#/')) return;
  const [p, a] = decodeURIComponent(location.hash.slice(1)).split('@');
  return isPage(norm(p)) ? toHref(norm(p) + (a ? '#' + a : '')) : undefined;
}

let started = false;
/** Turn plain links into in-app navigation. Called once, in the browser. */
export function startRouter(openPanel: (name: string, focus?: string) => void) {
  if (started) return;
  started = true;
  history.scrollRestoration = 'manual';
  addEventListener('popstate', async (e) => {
    const next = parse(loc, !!e.state);
    if (next.path !== loc.path) await loadPage(next.path);
    set({ ...next, y: e.state?.y ?? undefined, from: e.state?.from, restore: e.state?.at });
  });
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.('a');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    if (a.dataset.panel) {
      e.preventDefault();
      return openPanel(a.dataset.panel, a.dataset.focus);
    }
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#') && !href.startsWith('#/')) {
      e.preventDefault();
      const from = placeOf(a);
      return void navigate(loc.path + href, from && { from });
    }
    const url = fromHref(href);
    if (url) {
      e.preventDefault();
      const from = placeOf(a);
      void navigate(url, from && { from });
    }
  });
  // load a page's data as soon as a link to it looks likely to be used
  document.addEventListener('pointerover', (e) => {
    const url = fromHref((e.target as Element).closest?.('a')?.getAttribute('href') ?? '');
    if (url) void loadPage(url.split('#')[0]);
  }, { passive: true });
}
/** After a page or anchor change, go where the reader expects. */
export function settleScroll(l: Loc, first: boolean) {
  if (l.restore) {
    const { href, nth, top, anchor, y } = l.restore, link = href ? [...document.querySelectorAll<HTMLElement>('[data-body] a')].filter((x) => x.getAttribute('href') === href)[nth] : undefined;
    const to = link?.offsetParent ? link : href ? null : document.getElementById(anchor);
    if (to) scrollTo({ top: scrollY + to.getBoundingClientRect().top - top, behavior: 'instant' });
    if (to && to !== link) return;
    if (to && link) {
      link.focus({ preventScroll: true });
      link.dataset.was = ''; // shows for a moment which link it was
      return void setTimeout(() => delete link.dataset.was, 2600);
    }
    if (!anchor || !document.getElementById(anchor)) return scrollTo({ top: y, behavior: 'instant' });
  } else if (l.y !== undefined) return scrollTo({ top: l.y, behavior: 'instant' });
  if (l.anchor) {
    const el = document.getElementById(l.anchor);
    if (el) {
      el.scrollIntoView({ block: 'start', behavior: 'instant' });
      if (l.anchor === 'nd-page') (el.tabIndex = -1), el.focus({ preventScroll: true }); // the skip link
      return;
    }
  }
  if (!first) scrollTo({ top: 0, behavior: 'instant' });
}
