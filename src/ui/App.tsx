import { useEffect, useState } from 'preact/hooks';
import { Film } from './Film';
import { Home } from './Home';
import { Players } from './Players';
import { Practice } from './Practice';
import { Replay } from './Replay';
import { Share } from './Share';
import { Team } from './Team';
import { Tips } from './bits';
import { getSaveState, go, href, lastOpen, openProject, resetDemo, useRoute, useStore, type Page } from './store';

const NAV: [Page, string][] = [['home', 'Home'], ['film', 'Film room'], ['replay', 'Replay'], ['players', 'Players'], ['team', 'Team'], ['practice', 'Practice plan'], ['share', 'Share and save']];

export function App() {
  const proj = useStore(), { page, q } = useRoute(), [ready, setReady] = useState(false);
  useEffect(() => { openProject(lastOpen() ?? 'team').finally(() => setReady(true)); }, []);
  useEffect(() => { document.title = `${NAV.find((n) => n[0] === page)?.[1] ?? 'Home'} · Flag Football Analyzer`; window.scrollTo(0, 0); }, [page]);
  if (!ready) return null;
  const save = getSaveState();
  const body = { home: <Home />, film: <Film q={q} />, replay: <Replay q={q} />, players: <Players q={q} />, team: <Team q={q} />, practice: <Practice />, share: <Share q={q} /> }[page] ?? <Home />;
  return (
    <div class="shell">
      <aside class="side">
        <a class="brand" href={href('home')}><svg width="26" height="30" viewBox="0 0 14 20" aria-hidden="true"><path d="M0 0h14v11l-4-3-3 12-3-12-4 3z" fill="#f2c500" /></svg>Flag Football Analyzer</a>
        <nav aria-label="Main">{NAV.map(([p, l]) => <a key={p} href={href(p)} aria-current={p === page ? 'page' : undefined}>{l}</a>)}</nav>
        <div class="foot"><span>{save === 'saved' ? 'All changes saved on this device' : save === 'saving' ? 'Saving…' : 'Could not save. Download a backup now.'}</span><span>Your video never leaves this device.</span></div>
      </aside>
      <div style="min-width:0">
        {proj.id === 'demo' && <div class="demo-bar noprint"><span>You are looking at a made-up demo season. No real players or games.</span>
          <button class="btn sm" onClick={() => openProject('team').then(() => go('home'))}>Open my team</button><button class="btn sm" onClick={resetDemo}>Reset demo</button></div>}
        {save === 'failed' && <div class="demo-bar" role="alert">This browser could not save your work. Go to "Share and save" and download a backup.</div>}
        <main>{body}</main>
      </div>
      <Tips />
    </div>
  );
}
