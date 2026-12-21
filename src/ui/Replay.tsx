import { useEffect, useRef, useState } from 'preact/hooks';
import { betterOption, playInfo, type PlayInfo } from '../core/analyze';
import { ballAt, spaceAt } from '../core/ball';
import { at, between, YPS_TO_MPH } from '../core/motion';
import type { Project } from '../core/types';
import { download, f1, Jersey, outcome, playTitle, Success, who } from './bits';
import type { CamMode, RouteMode, Scene3D } from './scene3d';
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

const CAMS: [CamMode, string][] = [['free', 'Move around'], ['side', 'Sideline'], ['above', 'Overhead'], ['qb', 'Behind QB'], ['defence', 'Defence'], ['follow', 'Follow'], ['eyes', 'Player\'s eyes']];
type Rate = 'auto' | '1' | '0.5' | '0.25';

function Player({ proj, info, focus }: { proj: Project; info: PlayInfo; focus?: string }) {
  const { play } = info, m = play.moments, from = Math.max(play.start, (m.snap ?? play.start) - 0.8);
  const [view, setView] = useState<'3d' | '2d'>('3d'), [cam, setCam] = useState<CamMode>('free'), [sel, setSel] = useState<string | undefined>(focus);
  const [t, setT] = useState(from), [on, setOn] = useState(false), [rate, setRate] = useState<Rate>('1'), [routes, setRoutes] = useState<RouteMode>('offence');
  const [space, setSpace] = useState(false), [again, setAgain] = useState(false), [big, setBig] = useState(false), [fail, setFail] = useState(''), [clip, setClip] = useState<'' | 'saving' | string>(''), [ready, setReady] = useState(false);
  const stage = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), bar = useRef<HTMLInputElement>(null), scene = useRef<Scene3D | null>(null), clock = useRef(t), rec = useRef<{ stop: (save: boolean) => void } | null>(null);
  /** Move to a moment. The picture follows at once; the page around it only needs a few updates a second. */
  const seek = (v: number, quiet = false) => { clock.current = v; scene.current?.setTime(v); if (bar.current) bar.current.value = String(v); if (!quiet) setT(v); };
  const name = (id?: string) => who(proj, id)?.name ?? 'Unknown';

  useEffect(() => {
    if (view !== '3d') return;
    let gone = false;
    Promise.all([import('./scene3d'), document.fonts.load('700 46px "Barlow Condensed"')]).then(([{ Scene3D }]) => {
      if (gone || !host.current) return;
      try {
        const s = new Scene3D(host.current, proj.field, proj); s.load(info); s.set({ routes, space }); s.setTime(clock.current); s.setMode(cam, sel);
        s.onPick = (id) => setSel((old) => (old === id ? undefined : id)); scene.current = s; setReady(true);
      } catch (e) { console.error(e); setFail('This browser could not start 3D graphics, so the 2D view is shown.'); setView('2d'); }
    });
    return () => { gone = true; rec.current?.stop(false); scene.current?.dispose(); scene.current = null; setReady(false); };
  }, [view, info]);
  useEffect(() => { scene.current?.setMode(cam, sel); }, [cam, sel]);
  useEffect(() => { scene.current?.set({ routes, space }); }, [routes, space]);
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now(), told = 0;
    const loop = (n: number) => {
      const now = clock.current, key = [m.throw, m.catch, m.pull].some((k) => k !== undefined && now > k - 0.45 && now < k + 0.25), next = now + Math.min(0.1, (n - last) / 1000) * (rate === 'auto' ? (key ? 0.3 : 1) : Number(rate)); last = n;
      if (next >= play.end) { if (again && !rec.current) { seek(from); raf = requestAnimationFrame(loop); return; } seek(play.end); setOn(false); rec.current?.stop(true); return; }
      const quiet = view === '3d' && n - told < 110; if (!quiet) told = n; seek(next, quiet); raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [on, rate, again, view]);

  const toggle = () => { if (!on && clock.current >= play.end - 0.02) seek(from); setOn(!on); };
  const jump = (v: number) => { setOn(false); seek(v); };
  const pickCam = (k: CamMode) => { setView('3d'); setCam(k); if ((k === 'eyes' || k === 'follow') && !sel) setSel(play.targetId && info.players.some((p) => p.id === play.targetId) ? play.targetId : info.players[0].id); };
  const grow = () => { const next = !big; setBig(next); if (next) stage.current?.requestFullscreen?.().catch(() => undefined); else if (document.fullscreenElement) void document.exitFullscreen(); };
  useEffect(() => { const l = () => { if (!document.fullscreenElement) setBig(false); }; document.addEventListener('fullscreenchange', l); return () => document.removeEventListener('fullscreenchange', l); }, []);
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input:not([type=range]),select,textarea,dialog')) return;
    const act = e.key === ' ' && !(e.target as HTMLElement).closest?.('button,a,summary') ? toggle : e.key === 'ArrowLeft' ? () => jump(Math.max(play.start, clock.current - 0.1)) : e.key === 'ArrowRight' ? () => jump(Math.min(play.end, clock.current + 0.1)) : e.key === 'f' ? grow : e.key === 'Escape' && big ? grow : CAMS[Number(e.key) - 1] ? () => pickCam(CAMS[Number(e.key) - 1][0]) : null;
    if (act) { e.preventDefault(); act(); }
  };
  useEffect(() => { const l = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', l); return () => removeEventListener('keydown', l); }, []);

  /** Records the replay as it plays, with a caption, into a video file to send to the team. */
  const save = () => {
    const s = scene.current, type = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((k) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(k)), src = host.current?.querySelector('canvas');
    if (!s || !src || !type) { setClip('This browser cannot save video. Try Chrome or Edge.'); return; }
    const k = Math.min(1, 1280 / src.width), c = document.createElement('canvas'); c.width = Math.round((src.width * k) / 2) * 2; c.height = Math.round((src.height * k) / 2) * 2;
    const g = c.getContext('2d')!, u = Math.max(13, c.height / 34), title = `${playTitle(proj, play)}  ·  ${outcome(proj, info)}`, note = `${proj.id === 'demo' ? 'Made-up demo. ' : ''}Movement and ball path are estimated`;
    s.onFrame = (from) => { g.drawImage(from, 0, 0, c.width, c.height); g.fillStyle = 'rgba(11,20,17,.78)'; g.fillRect(0, c.height - u * 2.9, c.width, u * 2.9); g.fillStyle = '#fff'; g.font = `600 ${u * 1.15}px Barlow, sans-serif`; g.fillText(title, u, c.height - u * 1.6, c.width - 2 * u); g.fillStyle = '#c3d3ca'; g.font = `400 ${u * 0.82}px Barlow, sans-serif`; g.fillText(note, u, c.height - u * 0.55, c.width - 2 * u); };
    const r = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 9e6 }), parts: Blob[] = []; let keep = false, done = false;
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => { s.onFrame = undefined; if (keep) download(`${playTitle(proj, play).replace(/[^\w ]/g, '')} replay.${type.includes('mp4') ? 'mp4' : 'webm'}`, new Blob(parts), type.split(';')[0]); setClip(keep ? 'Clip saved to your downloads.' : ''); };
    rec.current = { stop: (ok) => { if (done) return; done = true; keep = ok; rec.current = null; const end = performance.now() + (ok ? 700 : 0), hold = () => { if (performance.now() < end) { s.setTime(clock.current); requestAnimationFrame(hold); } else r.stop(); }; hold(); } };
    seek(from); setClip('saving'); r.start(); setOn(true);
  };

  const better = betterOption(info), chosen = info.players.find((p) => p.id === sel), span = play.end - play.start, here = view === '3d' && cam === 'eyes' ? `Seeing what ${name(sel)} could see. ` : view === '3d' && cam === 'follow' ? `Following ${name(sel)}. ` : '';
  const marks = (['snap', 'throw', 'catch', 'pull'] as const).filter((k) => m[k] !== undefined), LABEL = { snap: 'Snap', throw: 'Throw', catch: 'Catch', pull: 'Flag pull' };
  return (
    <div class="film">
      <div class={`stage replay ${big ? 'big' : ''}`} ref={stage}>
        {view === '3d' ? <div class="replay3d" ref={host}>
          {!ready && <span class="wait">Setting up the field…</span>}
          {ready && !on && clip !== 'saving' && t <= from + 0.01 && <button class="bigplay" onClick={toggle} aria-label="Play the replay"><svg viewBox="0 0 24 24" width="34" height="34"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg></button>}
          <span class="tag3d">Body movement and ball path are illustrated</span>
        </div> : <Flat proj={proj} info={info} t={t} sel={sel} routes={routes} space={space} />}
        <div class="ctrl">
          <div class="tl"><input ref={bar} type="range" min={play.start} max={play.end} step="0.01" defaultValue={String(from)} aria-label="Time in play" onInput={(e) => jump(Number(e.currentTarget.value))} />{marks.map((k) => <i key={k} style={`left:calc(8px + (100% - 16px) * ${(m[k]! - play.start) / span})`} />)}</div>
          <div class="row"><button class="btn play" onClick={toggle} disabled={clip === 'saving'}>{on ? 'Pause' : 'Play'}</button>
            {marks.map((k) => <button key={k} class="btn" disabled={clip === 'saving'} onClick={() => jump(m[k]!)}>{LABEL[k]}</button>)}
            <select class="btn" aria-label="Speed" value={rate} onChange={(e) => setRate(e.currentTarget.value as Rate)}><option value="1">Normal speed</option><option value="auto">Slow at key moments</option><option value="0.5">Half speed</option><option value="0.25">Slow motion</option></select>
            <button class={`btn ${again ? 'on' : ''}`} aria-pressed={again} onClick={() => setAgain(!again)}>Repeat</button></div>
          <div class="cams" role="group" aria-label="Camera">{CAMS.map(([k, l]) => <button key={k} class={`btn ${view === '3d' && cam === k ? 'on' : ''}`} aria-pressed={view === '3d' && cam === k} onClick={() => pickCam(k)}>{l}</button>)}<button class={`btn ${view === '2d' ? 'on' : ''}`} aria-pressed={view === '2d'} disabled={clip === 'saving'} onClick={() => setView('2d')}>2D</button></div>
          <div class="row"><select class="btn" aria-label="Routes" value={routes} onChange={(e) => setRoutes(e.currentTarget.value as RouteMode)}><option value="offence">Routes: offence</option><option value="all">Routes: everyone</option><option value="none">Routes: hidden</option></select>
            <button class={`btn ${space ? 'on' : ''}`} aria-pressed={space} disabled={!!info.fewDefenders} title={info.fewDefenders ? 'Follow more defenders to use this' : undefined} onClick={() => setSpace(!space)}>Show space</button>
            {view === '3d' && cam === 'free' && <button class="btn" onClick={() => scene.current?.resetFree()}>Reset view</button>}
            <span class="push" />{view === '3d' && (clip === 'saving' ? <button class="btn" onClick={() => { setOn(false); rec.current?.stop(false); }}>Stop saving</button> : <button class="btn" onClick={save}>Save clip</button>)}
            <button class="btn" onClick={grow}>{big ? 'Close full screen' : 'Full screen'}</button></div>
          <span class="small hint" role="status">{fail || (clip === 'saving' ? 'Saving the clip while it plays. Keep this page open.' : clip) || `${here}${view === '3d' && cam === 'free' ? 'Drag to turn, pinch or scroll to zoom. ' : ''}Tap a player to highlight them.`}</span>
        </div>
      </div>
      <div class="stack">
        <div class="panel stack"><h2>What happened</h2>
          <div class="stats two"><div class="stat"><b class="num">{info.gain ?? '–'}</b><span>yards gained</span></div><div class="stat"><b class="num">{f1(info.timeToThrow)}</b><span>seconds to throw</span></div>{info.throwAt && <div class="stat"><b class="num">{Math.round(info.throwAt.depth)}</b><span>yards downfield (est.)</span></div>}{info.yac !== undefined && <div class="stat"><b class="num">{Math.round(info.yac)}</b><span>yards after catch (est.)</span></div>}</div>
          {info.losGuessed && <p class="small muted">The line of scrimmage was estimated from where the offence stood.</p>}
          {info.fewDefenders && <p class="small muted">To see who was open, follow at least as many defenders as receivers. This play has {info.fewDefenders.defenders} {info.fewDefenders.defenders === 1 ? 'defender' : 'defenders'} and {info.fewDefenders.receivers} {info.fewDefenders.receivers === 1 ? 'receiver' : 'receivers'}. <a href={href('film', { play: play.id })}>Add players</a></p>}
          {info.open && info.open.length > 0 && <div><div class="row between"><h3>Who was open at the throw?</h3><button class="link small" onClick={() => { jump(m.throw!); setSpace(true); }}>Show on the field</button></div><p class="small muted" style="margin:4px 0 8px">Yards to the nearest defender (estimated).</p>
            <table><tbody>{info.open.map((o) => <tr key={o.id}><td style="width:42px"><Jersey p={who(proj, o.id)} /></td><td>{name(o.id)}{o.id === play.targetId && <> <span class="chip">Thrown to</span></>}</td><td style="width:34%"><span data-tip={`${name(o.id)}: ${o.sep.toFixed(1)} yards`} style={`display:block;height:12px;border-radius:0 4px 4px 0;background:${o.id === play.targetId ? '#d9480f' : '#9fb0a6'};width:${Math.min(100, o.sep * 9)}%`} /></td><td class="num">{o.sep.toFixed(1)}</td></tr>)}</tbody></table>
            {better && <div class="note" style="margin-top:10px">{name(better.id)} had {(better.sep - better.targetSep).toFixed(1)} yards more room than the target. Worth pausing on this together: was it a safe throw?</div>}</div>}</div>
        <div class="panel"><h2 style="margin-bottom:8px">Players</h2><div class="plist" style="max-height:none">{info.players.map((p) => <button key={p.id} aria-current={p.id === sel} onClick={() => setSel(p.id === sel && cam !== 'eyes' && cam !== 'follow' ? undefined : p.id)}><span class={`dot ${p.side}`} /><span class="g">{who(proj, p.id) ? `${who(proj, p.id)!.number ? `#${who(proj, p.id)!.number} ` : ''}${name(p.id)}` : 'Unnamed'}{p.route && <span class="muted"> · {p.route}</span>}</span><span class="num small">{((at(p.path, t, 0.3)?.speed ?? 0) * YPS_TO_MPH).toFixed(0)} mph</span></button>)}</div>
          {chosen && <div class="note" style="margin-top:10px"><b>{name(chosen.id)}</b>: top speed {chosen.top.toFixed(1)} mph, ran {chosen.distance.toFixed(0)} yards{chosen.route ? `, ${chosen.route.toLowerCase()} route` : ''}. All estimated.</div>}</div>
        <p class="small muted keys">Keyboard: space plays, arrows step, 1 to 7 change the camera, F is full screen.</p>
      </div>
    </div>
  );
}

function Flat({ proj, info, t, sel, routes, space }: { proj: Project; info: PlayInfo; t: number; sel?: string; routes: RouteMode; space: boolean }) {
  const f = proj.field, p = info.play, xs = info.players.flatMap((q) => between(q.path, p.start, p.end).map((s) => s.x)), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const w = Math.min(f.length + 4, Math.max((f.width + 4) * 1.6, Math.max(...xs) - Math.min(...xs) + 6)), x0 = Math.max(-2, Math.min(f.length + 2 - w, mid - w / 2)), Y = (y: number) => f.width - y, ball = ballAt(info, t, f);
  return <svg class="replay2d" viewBox={`${x0} -2 ${w} ${f.width + 4}`} role="img" aria-label="Top-down view of the play">
    <rect x="0" y="0" width={f.length} height={f.width} fill="#3c7f57" stroke="#fff" stroke-width=".2" />{[0, f.length - f.endzone].map((x) => <rect key={x} x={x} y="0" width={f.endzone} height={f.width} fill="#24604a" />)}
    {[f.endzone, f.length / 2, f.length - f.endzone].map((x) => <line key={x} x1={x} x2={x} y1="0" y2={f.width} stroke="#fff" stroke-width=".18" />)}{info.los !== null && <line x1={info.los} x2={info.los} y1="0" y2={f.width} stroke="#f2c500" stroke-width=".2" />}
    {info.players.filter((q) => routes === 'all' || (routes === 'offence' && (q.side === p.offense || q.id === sel))).map((q) => <polyline key={q.id} points={between(q.path, p.moments.snap ?? p.start, p.moments.pull ?? p.end).map((s) => `${s.x.toFixed(2)},${Y(s.y).toFixed(2)}`).join(' ')} fill="none" stroke={q.side === 'us' ? '#ffc3a8' : '#c0d6ff'} stroke-width={q.id === sel ? 0.4 : 0.18} opacity={!sel || q.id === sel ? 0.95 : 0.4} />)}
    {space && spaceAt(info, t).map((g) => { const a = at(info.players.find((q) => q.id === g.id)!.path, t)!, b = at(info.players.find((q) => q.id === g.near)!.path, t)!, x = (a.x + b.x) / 2, y = (Y(a.y) + Y(b.y)) / 2; return <g key={g.id}><line x1={a.x} y1={Y(a.y)} x2={b.x} y2={Y(b.y)} stroke={g.yards >= 4 ? '#8cf0a8' : g.yards < 2 ? '#ff8a6e' : '#ffd84d'} stroke-width=".22" /><text x={x} y={y - 1.15} text-anchor="middle" font-size="1.15" font-weight="700" fill="#fff" stroke="#17352a" stroke-width=".3" paint-order="stroke">{g.yards.toFixed(1)}</text></g>; })}
    {info.players.map((q) => { const s = at(q.path, t, 0.4); return s && <g key={q.id}><circle cx={s.x} cy={Y(s.y)} r=".95" fill={q.side === 'us' ? '#d9480f' : '#2563c9'} stroke={q.id === sel ? '#f2c500' : '#fff'} stroke-width={q.id === sel ? 0.4 : 0.14} /><text x={s.x} y={Y(s.y) + 0.37} text-anchor="middle" font-size="1.02" font-weight="700" fill="#fff">{who(proj, q.id)?.number || '?'}</text></g>; })}
    {ball && <ellipse cx={ball.x} cy={Y(ball.y) - 0.25 * ball.z} rx=".48" ry=".3" fill="#6b3416" stroke="#fff" stroke-width=".12" />}
  </svg>;
}
