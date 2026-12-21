import { useEffect, useRef, useState } from 'preact/hooks';
import { betterOption, playInfo, type PlayInfo } from '../core/analyze';
import { ballAt } from '../core/ball';
import { at, between, YPS_TO_MPH } from '../core/motion';
import type { Project } from '../core/types';
import { f1, Jersey, outcome, playTitle, Success, who } from './bits';
import type { CamMode, Scene3D } from './scene3d';
import { go, href, useStore } from './store';

export function Replay({ q }: { q: URLSearchParams }) {
  const proj = useStore(), plays = proj.plays.filter((p) => p.tracks.length && playInfo(proj, p).mapped);
  const play = proj.plays.find((p) => p.id === q.get('play')) ?? plays[0];
  if (!play) return <><div class="top"><h1>Replay</h1></div><div class="panel empty"><h2>No plays to replay yet</h2><p>In the film room, map the field and follow the players on a play. It will then appear here in 2D and 3D.</p><a class="btn go" href={href('film')}>Go to the film room</a></div></>;
  const info = playInfo(proj, play);
  const order = plays.includes(play) ? plays.indexOf(play) : 0;
  return (
    <>
      <div class="top"><div><h1>{playTitle(proj, play)}</h1><p class="muted">{proj.games.find((g) => g.id === play.gameId)?.name} · {outcome(proj, info)} <Success i={info} /></p></div>
        <div class="row"><button class="btn" disabled={order < 1} onClick={() => go('replay', { play: plays[order - 1].id })}>Previous</button>
          <select class="in" style="width:auto;max-width:280px" aria-label="Choose play" value={play.id} onChange={(e) => go('replay', { play: e.currentTarget.value })}>{(plays.includes(play) ? plays : [play, ...plays]).map((p) => <option key={p.id} value={p.id}>{proj.games.length > 1 ? `G${proj.games.findIndex((g) => g.id === p.gameId) + 1} ` : ''}{playTitle(proj, p)}</option>)}</select>
          <button class="btn" disabled={order >= plays.length - 1} onClick={() => go('replay', { play: plays[order + 1].id })}>Next</button><a class="btn" href={href('film', { game: play.gameId, play: play.id })}>See the video</a></div></div>
      {info.mapped && info.players.length ? <Player key={play.id} proj={proj} info={info} focus={q.get('player') ?? undefined} />
        : <div class="panel empty"><h2>This play cannot be replayed yet</h2><p>{play.cameraMoved ? 'The camera moved during the play, so positions in yards would be wrong.' : 'Map the field, follow the players and set each one\'s team first.'}</p><a class="btn go" href={href('film', { game: play.gameId, play: play.id, step: play.cameraMoved || !info.mapped ? 'map' : 'track' })}>Finish this play</a></div>}
    </>
  );
}

function Player({ proj, info, focus }: { proj: Project; info: PlayInfo; focus?: string }) {
  const { play } = info, [view, setView] = useState<'3d' | '2d'>('3d'), [cam, setCam] = useState<CamMode>('free'), [sel, setSel] = useState<string | undefined>(focus);
  const [t, setT] = useState(Math.max(play.start, (play.moments.snap ?? play.start) - 0.4)), [on, setOn] = useState(false), [rate, setRate] = useState(1), [routes, setRoutes] = useState(true), [fail, setFail] = useState('');
  const host = useRef<HTMLDivElement>(null), scene = useRef<Scene3D | null>(null), clock = useRef(t); clock.current = t;

  useEffect(() => {
    if (view !== '3d') return;
    let gone = false;
    import('./scene3d').then(({ Scene3D }) => {
      if (gone || !host.current) return;
      try { const s = new Scene3D(host.current, proj.field, proj); s.load(info); s.setMode(cam, sel); s.render(clock.current); scene.current = s; }
      catch { setFail('This browser could not start 3D graphics, so the 2D view is shown.'); setView('2d'); }
    });
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [view, info]);
  useEffect(() => { scene.current?.setMode(cam, sel); }, [cam, sel]);
  useEffect(() => { if (scene.current) { scene.current.showRoutes = routes; scene.current.render(t); } }, [t, routes]);
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now();
    const loop = (n: number) => { const next = clock.current + ((n - last) / 1000) * rate; last = n; if (next >= play.end) { setT(play.end); setOn(false); return; } setT(next); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [on, rate]);

  const m = play.moments, toggle = () => { if (!on && t >= play.end - 0.02) setT(Math.max(play.start, (m.snap ?? play.start) - 0.4)); setOn(!on); };
  const better = betterOption(info), name = (id?: string) => who(proj, id)?.name ?? 'Unknown', chosen = info.players.find((p) => p.id === sel), eyes = cam === 'eyes' && !sel;
  return (
    <div class="film">
      <div class="stage">
        {view === '3d' ? <div class="replay3d" ref={host}><span class="tag3d">Ball path estimated from the throw and catch</span></div> : <Flat proj={proj} info={info} t={t} sel={sel} routes={routes} />}
        <div class="ctrl">
          <input type="range" min={play.start} max={play.end} step="0.01" value={t} aria-label="Time in play" style="width:100%;accent-color:#f2c500" onInput={(e) => { setOn(false); setT(Number(e.currentTarget.value)); }} />
          <div class="row between"><div class="row"><button class="btn" style="min-width:78px;justify-content:center" onClick={toggle}>{on ? 'Pause' : 'Play'}</button>
            <select class="btn" aria-label="Speed" value={String(rate)} onChange={(e) => setRate(Number(e.currentTarget.value))}><option value="1">Normal speed</option><option value="0.5">Half speed</option><option value="0.25">Slow motion</option></select>
            {(['snap', 'throw', 'catch', 'pull'] as const).map((k) => m[k] !== undefined && <button key={k} class="btn" onClick={() => { setOn(false); setT(m[k]!); }}>{{ snap: 'Snap', throw: 'Throw', catch: 'Catch', pull: 'Flag pull' }[k]}</button>)}</div>
            <button class={`btn ${routes ? 'on' : ''}`} aria-pressed={routes} onClick={() => setRoutes(!routes)}>Routes</button></div>
          <div class="row"><button class={`btn ${view === '2d' ? 'on' : ''}`} onClick={() => setView('2d')}>From above, 2D</button>
            {([['free', '3D: move around'], ['above', '3D: overhead'], ['qb', '3D: behind QB'], ['eyes', '3D: player\'s eyes']] as [CamMode, string][]).map(([k, l]) => <button key={k} class={`btn ${view === '3d' && cam === k ? 'on' : ''}`} onClick={() => { setView('3d'); setCam(k); if (k === 'eyes' && !sel) setSel(play.targetId && info.players.some((p) => p.id === play.targetId) ? play.targetId : info.players[0].id); }}>{l}</button>)}</div>
          <span class="small" style="color:#b9cac0" aria-live="polite">{fail || (view === '3d' && cam === 'free' ? 'Drag to turn, scroll to zoom, right-drag to slide.' : eyes ? 'Choose a player from the list.' : view === '3d' && cam === 'eyes' ? `Seeing what ${name(sel)} could see, looking toward the ball. Choose another player from the list.` : '')}</span>
        </div>
      </div>
      <div class="stack">
        <div class="panel stack"><h2>What happened</h2>
          <div class="stats two"><div class="stat"><b class="num">{info.gain ?? '–'}</b><span>yards gained</span></div><div class="stat"><b class="num">{f1(info.timeToThrow)}</b><span>seconds to throw</span></div>{info.throwAt && <div class="stat"><b class="num">{Math.round(info.throwAt.depth)}</b><span>yards downfield (est.)</span></div>}{info.yac !== undefined && <div class="stat"><b class="num">{Math.round(info.yac)}</b><span>yards after catch (est.)</span></div>}</div>
          {info.losGuessed && <p class="small muted">The line of scrimmage was estimated from where the offence stood.</p>}
          {info.fewDefenders && <p class="small muted">To see who was open, follow at least as many defenders as receivers. This play has {info.fewDefenders.defenders} {info.fewDefenders.defenders === 1 ? 'defender' : 'defenders'} and {info.fewDefenders.receivers} {info.fewDefenders.receivers === 1 ? 'receiver' : 'receivers'}. <a href={href('film', { play: play.id })}>Add players</a></p>}
          {info.open && info.open.length > 0 && <div><h3>Who was open at the throw?</h3><p class="small muted" style="margin:4px 0 8px">Yards to the nearest defender (estimated).</p>
            <table><tbody>{info.open.map((o) => <tr key={o.id}><td style="width:42px"><Jersey p={who(proj, o.id)} /></td><td>{name(o.id)}{o.id === play.targetId && <> <span class="chip">Thrown to</span></>}</td><td style="width:34%"><span data-tip={`${name(o.id)}: ${o.sep.toFixed(1)} yards`} style={`display:block;height:12px;border-radius:0 4px 4px 0;background:${o.id === play.targetId ? '#d9480f' : '#9fb0a6'};width:${Math.min(100, o.sep * 9)}%`} /></td><td class="num">{o.sep.toFixed(1)}</td></tr>)}</tbody></table>
            {better && <div class="note" style="margin-top:10px">{name(better.id)} had {(better.sep - better.targetSep).toFixed(1)} yards more room than the target. Worth pausing on this together: was it a safe throw?</div>}</div>}</div>
        <div class="panel"><h2 style="margin-bottom:8px">Players</h2><div class="plist" style="max-height:none">{info.players.map((p) => <button key={p.id} aria-current={p.id === sel} onClick={() => setSel(p.id === sel && cam !== 'eyes' ? undefined : p.id)}><span class={`dot ${p.side}`} /><span class="g">{who(proj, p.id) ? `${who(proj, p.id)!.number ? `#${who(proj, p.id)!.number} ` : ''}${name(p.id)}` : 'Unnamed'}{p.route && <span class="muted"> · {p.route}</span>}</span><span class="num small">{((at(p.path, t, 0.3)?.speed ?? 0) * YPS_TO_MPH).toFixed(0)} mph</span></button>)}</div>
          {chosen && <div class="note" style="margin-top:10px"><b>{name(chosen.id)}</b>: top speed {chosen.top.toFixed(1)} mph, ran {chosen.distance.toFixed(0)} yards{chosen.route ? `, ${chosen.route.toLowerCase()} route` : ''}. All estimated.</div>}</div>
      </div>
    </div>
  );
}

function Flat({ proj, info, t, sel, routes }: { proj: Project; info: PlayInfo; t: number; sel?: string; routes: boolean }) {
  const f = proj.field, p = info.play, xs = info.players.flatMap((q) => between(q.path, p.start, p.end).map((s) => s.x)), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const w = Math.min(f.length + 4, Math.max((f.width + 4) * 1.6, Math.max(...xs) - Math.min(...xs) + 6)), x0 = Math.max(-2, Math.min(f.length + 2 - w, mid - w / 2)), Y = (y: number) => f.width - y, ball = ballAt(info, t, f);
  return <svg class="replay2d" viewBox={`${x0} -2 ${w} ${f.width + 4}`} role="img" aria-label="Top-down view of the play">
    <rect x="0" y="0" width={f.length} height={f.width} fill="#3c7f57" stroke="#fff" stroke-width=".2" />{[0, f.length - f.endzone].map((x) => <rect key={x} x={x} y="0" width={f.endzone} height={f.width} fill="#24604a" />)}
    {[f.endzone, f.length / 2, f.length - f.endzone].map((x) => <line key={x} x1={x} x2={x} y1="0" y2={f.width} stroke="#fff" stroke-width=".18" />)}{info.los !== null && <line x1={info.los} x2={info.los} y1="0" y2={f.width} stroke="#f2c500" stroke-width=".2" />}
    {routes && info.players.map((q) => <polyline key={q.id} points={between(q.path, p.moments.snap ?? p.start, p.moments.pull ?? p.end).map((s) => `${s.x.toFixed(2)},${Y(s.y).toFixed(2)}`).join(' ')} fill="none" stroke={q.side === 'us' ? '#ffc3a8' : '#c0d6ff'} stroke-width={q.id === sel ? 0.4 : 0.18} opacity={!sel || q.id === sel ? 0.95 : 0.4} />)}
    {info.players.map((q) => { const s = at(q.path, t, 0.4); return s && <g key={q.id}><circle cx={s.x} cy={Y(s.y)} r=".95" fill={q.side === 'us' ? '#d9480f' : '#2563c9'} stroke={q.id === sel ? '#f2c500' : '#fff'} stroke-width={q.id === sel ? 0.4 : 0.14} /><text x={s.x} y={Y(s.y) + 0.37} text-anchor="middle" font-size="1.02" font-weight="700" fill="#fff">{who(proj, q.id)?.number || '?'}</text></g>; })}
    {ball && <ellipse cx={ball.x} cy={Y(ball.y) - 0.25 * ball.z} rx=".48" ry=".3" fill="#6b3416" stroke="#fff" stroke-width=".12" />}
  </svg>;
}
