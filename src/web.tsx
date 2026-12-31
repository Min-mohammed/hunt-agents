import { hydrateRoot } from 'react-dom/client';
import './theme.css';
import { App } from './app';
import { patchClipboard } from './copy';
import { loadPage } from './data';
import { currentLoc, oldAddress, startRouter } from './router';
import { openPanel } from './state';
import { surviveTranslation } from './translated';

// The page is there already, written by scripts/web.mjs. This makes it work: the menu, the search, the copy buttons and the links.
const old = oldAddress();
if (old) location.replace(old);
patchClipboard();
surviveTranslation();
await loadPage(currentLoc().path);
hydrateRoot(document.getElementById('app')!, <App />);
startRouter(openPanel);
