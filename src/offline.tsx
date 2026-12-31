import { createRoot } from 'react-dom/client';
import './theme.css';
import { App } from './app';
import { patchClipboard } from './copy';
import { loadPage } from './data';
import { currentLoc, startRouter } from './router';
import { openPanel } from './state';
import { surviveTranslation } from './translated';

patchClipboard();
surviveTranslation();
await loadPage(currentLoc().path);
createRoot(document.getElementById('app')!).render(<App />);
startRouter(openPanel);
