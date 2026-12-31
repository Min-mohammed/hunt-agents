import { Component, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { RootProvider } from 'fumadocs-ui/provider/base';
import { FrameworkProvider } from 'fumadocs-core/framework';
import { Console, consoleTitle } from '#console';
import { getPage, site } from './data';
import { Docs, DocPage, NotFound } from './docs';
import { Home } from './home';
import { OFFLINE, router, settleScroll, toHref, useLoc, usePathname } from './router';
import { consolePaths } from './paths';
import { titleOf } from './seo';
import { Copied } from './ui/copied';
import { Panel } from './ui/panel';
import { Search } from './ui/search';

const Link = ({ href = '#', prefetch: _, ...props }: ComponentProps<'a'> & { prefetch?: boolean }) => <a href={toHref(href)} {...props} />;
const useRouter = () => router;
const useParams = () => ({});

function Route() {
  const loc = useLoc(), first = useRef(true);
  const work = consolePaths.includes(loc.path), page = getPage(loc.path), home = !work && loc.path === '/';
  useLayoutEffect(() => {
    document.title = !OFFLINE && page ? titleOf(page) : home ? `${site.name}: ${site.tagline}` : `${consoleTitle(loc.path) ?? page?.title ?? 'Not found'} | ${site.name}`;
    settleScroll(loc, first.current);
    first.current = false;
  }, [loc]);
  if (work) return <Console path={loc.path} />;
  return home ? <Home /> : <Docs>{page ? <DocPage page={page} /> : <NotFound />}</Docs>;
}
/** If a page can't be drawn, somebody in the middle of an attack must never be left with an empty window. */
class Fallback extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  render() {
    if (!this.state.broken) return this.props.children;
    const look = 'inline-flex min-h-12 cursor-pointer items-center rounded-xl px-5 font-semibold';
    return (
      <main className="mx-auto w-full max-w-xl px-6 py-20 leading-relaxed">
        <h1 className="text-2xl font-semibold">This page didn’t load properly</h1>
        <p className="mt-3 text-fd-muted-foreground">Load it again. What you filled in and ticked is kept. If it happens again and your browser is translating the site, turn the translation off for this page, or use another browser.</p>
        <p className="mt-6 flex flex-wrap gap-3"><button type="button" onClick={() => location.reload()} className={`${look} bg-signal text-on-signal`}>Load it again</button><a href={toHref('/')} onClick={() => setTimeout(() => location.reload(), 50)} className={`${look} border`}>Go to the home page</a></p>
      </main>
    );
  }
}
export function App() {
  return (
    <Fallback>
      <FrameworkProvider Link={Link as never} usePathname={usePathname} useRouter={useRouter} useParams={useParams}>
        <RootProvider theme={{ defaultTheme: 'dark', enableSystem: false }} search={{ SearchDialog: Search }}>
          <Route />
          <Panel />
          <Copied />
        </RootProvider>
      </FrameworkProvider>
    </Fallback>
  );
}
