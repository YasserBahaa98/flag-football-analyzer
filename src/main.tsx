import { render } from 'preact';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './ui/styles.css';
import { App } from './ui/App';

// The service worker makes the app open without a connection and lets AI
// tracking use several processor cores on simple web hosts.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!crossOriginIsolated && !sessionStorage.getItem('ffa-reloaded')) { sessionStorage.setItem('ffa-reloaded', '1'); location.reload(); }
  }).catch(() => undefined);
}
render(<App />, document.getElementById('app')!);
