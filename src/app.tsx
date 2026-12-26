import { useLayoutEffect, useRef, type ComponentProps } from 'react';
import { RootProvider } from 'fumadocs-ui/provider/base';
import { FrameworkProvider } from 'fumadocs-core/framework';
import { Console, consoleTitle } from '#console';
import { getPage, site } from './data';
import { Docs, DocPage, NotFound } from './docs';
import { Home } from './home';
import { OFFLINE, router, settleScroll, toHref, useLoc, usePathname } from './router';
import { consolePaths } from './paths';
import { titleOf } from './seo';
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
export function App() {
  return (
    <FrameworkProvider Link={Link as never} usePathname={usePathname} useRouter={useRouter} useParams={useParams}>
      <RootProvider theme={{ defaultTheme: 'dark', enableSystem: false }} search={{ SearchDialog: Search }}>
        <Route />
        <Panel />
      </RootProvider>
    </FrameworkProvider>
  );
}
