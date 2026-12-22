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
  // That needs one reload on the very first visit. Skip it once someone is choosing a video or typing, or their work would be lost.
  let busy = false;
  for (const k of ['keydown', 'change', 'dragenter', 'drop']) addEventListener(k, () => { busy = true; }, true);
  addEventListener('click', (e) => { if (e.target instanceof HTMLInputElement && e.target.type === 'file') busy = true; }, true);
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!busy && !crossOriginIsolated && !sessionStorage.getItem('ffa-reloaded')) { sessionStorage.setItem('ffa-reloaded', '1'); location.reload(); }
  }).catch(() => undefined);
}
render(<App />, document.getElementById('app')!);
