import { useEffect, useState } from 'preact/hooks';
import { Film } from './Film';
import { Home } from './Home';
import { Icon, type IconName } from './icons';
import { Players } from './Players';
import { Practice } from './Practice';
import { Replay } from './Replay';
import { Share } from './Share';
import { Team } from './Team';
import { Tips } from './bits';
import { HelpButton, Hint, Tour, useHint } from './Tour';
import { getSaveState, go, href, lastOpen, openProject, resetDemo, useRoute, useStore, type Page } from './store';

const NAV: [Page & IconName, string][] = [['home', 'Home'], ['film', 'Film room'], ['replay', 'Replay'], ['players', 'Players'], ['team', 'Team'], ['practice', 'Practice'], ['share', 'Share']];

export function App() {
  const proj = useStore(), { page, q } = useRoute(), [ready, setReady] = useState(false), demo = proj.id === 'demo', hint = useHint() && ready;
  useEffect(() => { openProject(lastOpen() ?? 'team').finally(() => setReady(true)); }, []);
  useEffect(() => { document.title = `${NAV.find((n) => n[0] === page)?.[1] ?? 'Home'} · Flag Football Analyzer`; window.scrollTo(0, 0); }, [page]);
  // A clicked button keeps the focus, and then space would press it again instead of playing the video.
  useEffect(() => { const l = (e: MouseEvent) => { const a = document.activeElement; if (e.detail && a instanceof HTMLButtonElement && !a.closest('dialog')) a.blur(); }; addEventListener('click', l); return () => removeEventListener('click', l); }, []);
  if (!ready) return null;
  const save = getSaveState();
  const body = { home: <Home />, film: <Film q={q} />, replay: <Replay q={q} />, players: <Players q={q} />, team: <Team q={q} />, practice: <Practice />, share: <Share q={q} /> }[page] ?? <Home />;
  return (
    <div class={`shell ${demo ? 'demo' : ''} ${hint ? 'hinted' : ''}`}>
      <aside class="side">
        <a class="brand" href={href('home')} aria-label="Flag Football Analyzer, home" title="Flag Football Analyzer"><svg width="30" height="34" viewBox="0 0 14 17" aria-hidden="true"><path d="M0 0h14v11l-4-3-3 9-3-9-4 3z" fill="#f2c500" /></svg></a>
        <nav aria-label="Main">{NAV.map(([p, l]) => <a key={p} href={href(p)} aria-current={p === page ? 'page' : undefined}><Icon n={p} s={24} />{l}</a>)}</nav>
        <div class={`foot ${save}`} role="status" title={save === 'failed' ? 'Could not save. Download a backup now.' : 'Everything is saved in this browser. Your video never leaves this device.'}><Icon n={save === 'failed' ? 'close' : 'shield'} /><span>{save === 'saved' ? 'Saved on this device' : save === 'saving' ? 'Saving…' : 'Not saved'}</span></div>
      </aside>
      <div class="body">
        {hint && <Hint />}
        {demo && <div class="demo-bar noprint"><b>Demo season</b><span>Made-up players and games.</span><span class="push" /><button class="link reset" onClick={() => { if (confirm('Put the demo season back to how it started? Your own team is not touched.')) resetDemo(); }}>Reset demo</button><button class="link" onClick={() => openProject('team').then(() => go('home'))}>Open my team</button></div>}
        {save === 'failed' && <div class="demo-bar bad" role="alert">This browser could not save your work. Go to "Share" and download a backup.</div>}
        <main class={`p-${page}`} key={page}><HelpButton />{body}</main>
      </div>
      <Tips /><Tour />
    </div>
  );
}
