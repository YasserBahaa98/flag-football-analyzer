import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { betterOption, playInfo, type PlayInfo } from '../core/analyze';
import { ballAt, spaceAt } from '../core/ball';
import { calm } from '../core/line';
import { at, between, YPS_TO_MPH } from '../core/motion';
import type { Project, Pt } from '../core/types';
import { ballChoice, effort, forkTime, whatIf, type BallPlan, type Change } from '../core/variation';
import { download, f1, Jersey, outcome, playTitle, smoothLines, Success, who } from './bits';
import { VideoPane, type Look } from './Side';
import { useSource } from './source';
import type { CamMode, Placed, RouteMode, Scene3D } from './scene3d';
import { go, href, useStore } from './store';

/** Stays on while going from play to play. */
let beside = false;

export function Replay({ q }: { q: URLSearchParams }) {
  const [both, setBoth] = useState(beside), swap = () => { beside = !both; setBoth(beside); };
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
          <button class="btn" disabled={order >= plays.length - 1} onClick={() => go('replay', { play: plays[order + 1].id })}>Next</button><a class="btn" href={href('film', { game: play.gameId, play: play.id })}>Film room</a>{info.mapped && info.players.length > 0 && <button class={`btn ${both ? 'go' : ''}`} aria-pressed={both} onClick={swap}>Game video side by side</button>}</div></div>
      {info.mapped && info.players.length ? <Player key={play.id} proj={proj} info={info} focus={q.get('player') ?? undefined} both={both} swap={swap} />
        : <div class="panel empty"><h2>This play cannot be replayed yet</h2><p>{play.cameraMoved ? 'The camera moved during the play, so positions in yards would be wrong.' : 'Map the field, follow the players and set each one\'s team first.'}</p><a class="btn go" href={href('film', { game: play.gameId, play: play.id, step: play.cameraMoved || !info.mapped ? 'map' : 'track' })}>Finish this play</a></div>}
    </>
  );
}

const CAMS: [CamMode, string][] = [['free', 'Orbit'], ['roam', 'Free roam'], ['side', 'Sideline'], ['above', 'Overhead'], ['qb', 'Behind QB'], ['defence', 'Defence'], ['follow', 'Follow'], ['eyes', 'Player\'s eyes']];
type Rate = 'auto' | '1' | '0.5' | '0.25';

const ROAM = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'];

function Player({ proj, info: real, focus, both, swap }: { proj: Project; info: PlayInfo; focus?: string; both: boolean; swap: () => void }) {
  const game = proj.games.find((g) => g.id === real.play.gameId)!, source = useSource(both ? game.id : undefined, game.demo), look = useRef<Look>({ z: 1, x: 0, y: 0 });
  // "What if?": each step is a full version of the play, so undo simply drops the last one. The real play is never touched.
  const [steps, setSteps] = useState<Change[]>([]), top = steps[steps.length - 1], [placing, setPlacing] = useState(false);
  const info = useMemo(() => (top ? whatIf(top, proj.field) : real), [top, real, proj.field]);
  const since = useMemo(() => { const o: Record<string, number> = {}; for (const c of steps) for (const id of Object.keys(c.moves)) o[id] ??= forkTime(c); return o; }, [steps]);
  const board = useMemo(() => { if (!top || !placing) return null; const o = new Map<string, Placed>(); for (const [id, l] of Object.entries(top.moves)) { const e = l[l.length - 1], b = l[Math.max(0, l.length - 5)], s = b === e ? at(top.base.players.find((p) => p.id === id)!.path, forkTime(top), 99)! : b; o.set(id, { ...e, heading: Math.atan2(e.y - s.y, e.x - s.x) }); } return o; }, [top, placing]);
  const { play } = info, m = play.moments, from = Math.max(play.start, (m.snap ?? play.start) - 0.8);
  const [view, setView] = useState<'3d' | '2d'>('3d'), [cam, setCam] = useState<CamMode>('free'), [sel, setSel] = useState<string | undefined>(focus);
  const [t, setT] = useState(from), [on, setOn] = useState(false), [rate, setRate] = useState<Rate>('1'), [routes, setRoutes] = useState<RouteMode>('offence');
  const [space, setSpace] = useState(false), [again, setAgain] = useState(false), [big, setBig] = useState(false), [fail, setFail] = useState(''), [clip, setClip] = useState<'' | 'saving' | string>(''), [ready, setReady] = useState(false), [smooth, setSmooth] = useState(() => smoothLines());
  const stage = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), bar = useRef<HTMLInputElement>(null), scene = useRef<Scene3D | null>(null), clock = useRef(t), rec = useRef<{ stop: (save: boolean) => void } | null>(null);
  /** Move to a moment. The picture follows at once; the page around it only needs a few updates a second. */
  const show = (v: number, quiet = false) => { clock.current = v; scene.current?.setTime(v); if (bar.current) bar.current.value = String(v); if (!quiet) setT(v); };
  const lead = useRef<'video' | 'wait' | 'own'>('own'), want = useRef<number | null>(null), busy = useRef(false);
  /** Bring the video to the replay's moment. While it is still busy, only the newest request is kept. */
  const follow = async () => { if (!source) return; want.current = Math.min(clock.current, real.play.end); if (busy.current) return; busy.current = true; while (want.current !== null) { const w = want.current; want.current = null; await source.seek(w); } busy.current = false; };
  const seek = (v: number) => { lead.current = 'own'; source?.pause(); show(v); void follow(); };
  useEffect(() => { if (!source) return; const rate = source.rate; void follow(); return () => { want.current = null; source.pause(); source.rate = rate; }; }, [source]);
  const name = (id?: string) => who(proj, id)?.name ?? 'Unknown';

  useEffect(() => {
    if (view !== '3d') return;
    let gone = false;
    Promise.all([import('./scene3d'), document.fonts.load('700 46px "Barlow Condensed"')]).then(([{ Scene3D }]) => {
      if (gone || !host.current) return;
      try {
        const s = new Scene3D(host.current, proj.field, proj); s.set({ routes, space, smooth }); s.load(real); s.setTime(clock.current); s.setMode(cam, sel);
        s.onPick = (id) => setSel((old) => (old === id ? undefined : id)); s.onMove = (id, l) => moved.current(id, l); s.onGrab = () => grab.current(); scene.current = s; setReady(true);
      } catch (e) { console.error(e); setFail('This browser could not start 3D graphics, so the 2D view is shown.'); setView('2d'); }
    });
    return () => { gone = true; rec.current?.stop(false); scene.current?.dispose(); scene.current = null; setReady(false); };
  }, [view, real]);
  useEffect(() => { const s = scene.current; if (!s) return; s.show(top ? { info, from: since } : null); s.setBoard(board); s.setTime(clock.current); }, [ready, info, board]);
  useEffect(() => { if (scene.current) scene.current.canDrag = !on && clip !== 'saving'; }, [ready, on, clip]);
  useEffect(() => { scene.current?.setMode(cam, sel); }, [cam, sel]);
  useEffect(() => { scene.current?.set({ routes, space, smooth }); }, [routes, space, smooth]);
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now(), told = 0, over = false;
    // While both run, the video leads and the replay shows the video's own time, so they cannot drift apart.
    const speed = () => { const now = clock.current, key = [m.throw, m.catch, m.pull].some((k) => k !== undefined && now > k - 0.45 && now < k + 0.25); return rate === 'auto' ? (key ? 0.3 : 1) : Number(rate); };
    const roll = () => {
      if (!source || clock.current >= real.play.end - 0.05) { lead.current = 'own'; return; }
      lead.current = 'wait'; want.current = null; source.pause();
      void source.seek(clock.current).then(() => { if (over || lead.current !== 'wait') return; source.rate = speed(); source.play(); lead.current = 'video'; });
    };
    const loop = (n: number) => {
      const now = clock.current, dt = Math.min(0.1, (n - last) / 1000); let next = now; last = n;
      if (lead.current === 'video' && source) {
        // Past the end of the real play, a "What if?" version runs on alone. The same if the video stops by itself.
        if (now >= real.play.end - 0.01 || !source.playing) { lead.current = 'own'; source.pause(); }
        else { const v = speed(); if (source.rate !== v) source.rate = v; next = Math.max(now, source.time); }
      } else if (lead.current === 'own') next = now + dt * speed();
      if (next >= play.end) { if (again && !rec.current) { seek(top ? forkTime(top) : from); roll(); raf = requestAnimationFrame(loop); return; } seek(play.end); setOn(false); rec.current?.stop(true); return; }
      const quiet = view === '3d' && n - told < 110; if (!quiet) told = n; show(next, quiet); raf = requestAnimationFrame(loop);
    };
    roll(); raf = requestAnimationFrame(loop); return () => { over = true; cancelAnimationFrame(raf); if (lead.current !== 'own') { lead.current = 'own'; source?.pause(); void follow(); } };
  }, [on, rate, again, view, info, source]);

  const toggle = () => { setPlacing(false); if (!on && clock.current >= play.end - 0.02) seek(top ? forkTime(top) : from); setOn(!on); };
  const jump = (v: number) => { setPlacing(false); setOn(false); seek(v); };
  const grab = useRef<() => void>(() => undefined), moved = useRef<(id: string, l: Pt[]) => void>(() => undefined);
  // Before the snap nobody can run yet, so a line drawn there starts at the snap.
  grab.current = () => { if (!placing) seek(Math.max(clock.current, Math.min(play.end, m.snap ?? clock.current))); };
  moved.current = (id, l) => {
    if (top && placing) setSteps([...steps, { ...top, moves: { ...top.moves, [id]: [...(top.moves[id] ?? []), ...l] } }]);
    else setSteps([...steps, { base: info, at: clock.current, moves: { [id]: l }, others: top?.others ?? 'real', ball: 'real' }]);
    setPlacing(true);
  };
  const change = (o: Partial<Change>) => { setSteps([...steps, { ...top, ...o }]); edit(); };
  const edit = (c = top) => { setOn(false); seek(forkTime(c)); setPlacing(true); };
  const undo = () => { const l = steps.slice(0, -1); if (!l.length) return back(); setSteps(l); edit(l[l.length - 1]); };
  const back = () => { setOn(false); setPlacing(false); setSteps([]); seek(steps[0].at); };
  const pickCam = (k: CamMode) => { setView('3d'); setCam(k); if ((k === 'eyes' || k === 'follow') && !sel) setSel(play.targetId && info.players.some((p) => p.id === play.targetId) ? play.targetId : info.players[0].id); };
  const grow = () => { const next = !big; setBig(next); if (next) stage.current?.requestFullscreen?.().catch(() => undefined); else if (document.fullscreenElement) void document.exitFullscreen(); };
  useEffect(() => { const l = () => { if (!document.fullscreenElement) setBig(false); }; document.addEventListener('fullscreenchange', l); return () => document.removeEventListener('fullscreenchange', l); }, []);
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    if (top && clip !== 'saving' && (e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input:not([type=range]),select,textarea,dialog')) return;
    if (view === '3d' && cam === 'roam' && ROAM.includes(e.code)) { scene.current?.key(e.code, true); e.preventDefault(); return; }
    const act = e.key === ' ' && !(e.target as HTMLElement).closest?.('button,a,summary') ? toggle : e.key === 'ArrowLeft' ? () => jump(Math.max(play.start, clock.current - 0.1)) : e.key === 'ArrowRight' ? () => jump(Math.min(play.end, clock.current + 0.1)) : e.key === 'b' && top && clip !== 'saving' ? back : e.key === 'f' ? grow : e.key === 'v' && clip !== 'saving' ? swap : e.key === 'Escape' && big ? grow : CAMS[Number(e.key) - 1] ? () => pickCam(CAMS[Number(e.key) - 1][0]) : null;
    if (act) { e.preventDefault(); act(); }
  };
  useEffect(() => {
    const l = (e: KeyboardEvent) => keys.current(e), up = (e: KeyboardEvent) => scene.current?.key(e.code, false), off = () => scene.current?.letGo();
    addEventListener('keydown', l); addEventListener('keyup', up); addEventListener('blur', off); return () => { removeEventListener('keydown', l); removeEventListener('keyup', up); removeEventListener('blur', off); };
  }, []);

  /** Records the replay as it plays, with a caption, into a video file to send to the team. */
  const save = () => {
    const s = scene.current, type = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((k) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(k)), src = host.current?.querySelector('canvas');
    if (!s || !src || !type) { setClip('This browser cannot save video. Try Chrome or Edge.'); return; }
    const two = source ? 2 : 1, k = Math.min(1, (source ? 960 : 1280) / src.width), c = document.createElement('canvas'), w = Math.round((src.width * k) / 2) * 2; c.width = w * two; c.height = Math.round((src.height * k) / 2) * 2;
    const g = c.getContext('2d')!, u = Math.max(13, c.height / 34), title = top ? `What if?  ${playTitle(proj, play)}` : `${playTitle(proj, play)}  ·  ${outcome(proj, info)}`, note = `${top ? 'A coach\'s idea, not what really happened. ' : ''}${proj.id === 'demo' ? 'Made-up demo. ' : ''}Movement and ball path are estimated`;
    /** The real video as it is framed on screen, on the left half. */
    const left = () => {
      if (!source) return;
      const l = look.current, b = host.current!.getBoundingClientRect().width, z = l.z * (w / b), fw = Math.min(b, (b * c.height) / w * source.aspect) * z, fh = fw / source.aspect;
      g.save(); g.beginPath(); g.rect(0, 0, w, c.height); g.clip(); g.fillStyle = '#0b1411'; g.fillRect(0, 0, w, c.height); g.drawImage(source.frame(), w / 2 + l.x * (w / b) - fw / 2, c.height / 2 + l.y * (w / b) - fh / 2, fw, fh); g.restore();
    };
    s.onFrame = (from) => { left(); g.drawImage(from, c.width - w, 0, w, c.height); g.fillStyle = 'rgba(11,20,17,.78)'; g.fillRect(0, c.height - u * 2.9, c.width, u * 2.9); g.fillStyle = '#fff'; g.font = `600 ${u * 1.15}px Barlow, sans-serif`; g.fillText(title, u, c.height - u * 1.6, c.width - 2 * u); g.fillStyle = '#c3d3ca'; g.font = `400 ${u * 0.82}px Barlow, sans-serif`; g.fillText(note, u, c.height - u * 0.55, c.width - 2 * u); };
    const r = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 9e6 }), parts: Blob[] = []; let keep = false, done = false;
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => { s.onFrame = undefined; if (keep) download(`${playTitle(proj, play).replace(/[^\w ]/g, '')} ${top ? 'what if' : 'replay'}.${type.includes('mp4') ? 'mp4' : 'webm'}`, new Blob(parts), type.split(';')[0]); setClip(keep ? 'Clip saved to your downloads.' : ''); };
    rec.current = { stop: (ok) => { if (done) return; done = true; keep = ok; rec.current = null; const end = performance.now() + (ok ? 700 : 0), hold = () => { if (performance.now() < end) { s.setTime(clock.current); requestAnimationFrame(hold); } else r.stop(); }; hold(); } };
    setPlacing(false); seek(from); setClip('saving'); r.start(); setOn(true);
  };

  const better = betterOption(real), chosen = info.players.find((p) => p.id === sel), span = play.end - play.start, here = view === '3d' && cam === 'eyes' ? `Seeing what ${name(sel)} could see. ` : view === '3d' && cam === 'follow' ? `Following ${name(sel)}. ` : '';
  const marks = (['snap', 'throw', 'catch', 'pull'] as const).filter((k) => m[k] !== undefined), LABEL = { snap: 'Snap', throw: 'Throw', catch: 'Catch', pull: 'Flag pull' };
  const ball = top && ballChoice(top.base, forkTime(top), proj.field), mates = top ? top.base.players.filter((p) => p.side === play.offense && p.id !== ball?.holder) : [], plan = top ? (typeof top.ball === 'object' ? top.ball.to : top.ball) : 'real';
  const last = placing && top ? Object.keys(top.moves).filter((id) => top.moves[id] !== steps[steps.length - 2]?.moves[id]).pop() ?? Object.keys(top.moves).pop() : undefined, run = last && top ? effort(top, last) : null;
  return (
    <div class="big3d">
      <div class={`stage replay ${big ? 'big' : ''}`} ref={stage} onClick={(e) => { if (e.detail) (e.target as HTMLElement).closest('button')?.blur(); }} onChange={(e) => { const s = e.target as HTMLElement; if (s.tagName === 'SELECT') s.blur(); }}>
        <div class={`view ${both ? 'two' : ''}`}>{both && <VideoPane {...{ proj, game, source, sel, look }} play={real.play} version={!!top} onPick={(id) => setSel(id === sel && cam !== 'eyes' && cam !== 'follow' ? undefined : id)} />}
          <div class="pane">{view === '3d' ? <div class="replay3d" ref={host}>
          {!ready && <span class="wait">Setting up the field…</span>}
          {ready && !on && !top && clip !== 'saving' && t <= from + 0.01 && <button class="bigplay" onClick={toggle} aria-label="Play the replay"><svg viewBox="0 0 24 24" width="34" height="34"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg></button>}
          <span class={`tag3d ${top ? 'mine' : ''}`}>{top ? 'What if? This is your version, not what really happened' : 'Body movement and ball path are illustrated'}</span>
        </div> : <Flat proj={proj} info={info} from={since} board={board} t={t} sel={sel} routes={routes} space={space} smooth={smooth} />}
          <span class="tip3d" role="status">{fail || (clip === 'saving' ? 'Saving the clip while it plays. Keep this page open.' : clip) || `${run && last ? `${name(last)}: ${run.yards.toFixed(0)} yards, about ${run.seconds.toFixed(1)} seconds. Drag again to add to the line, or drag someone else. ` : `${here}${view === '3d' && cam === 'free' ? 'Drag the field to turn, right-drag to slide, scroll to zoom. ' : view === '3d' && cam === 'roam' ? 'Drag to look around. W A S D to move, E and Q for up and down, Shift to go faster. ' : ''}${both ? '' : 'Click a player to highlight them.'}`}`}</span></div>
        </div>
        <div class={`whatif ${top ? 'on' : ''}`} role="group" aria-label="What if?">
          <b>What if?</b>
          {top ? <>
            <button class="btn go" disabled={clip === 'saving'} onClick={() => { if (on) setOn(false); else { seek(forkTime(top)); setPlacing(false); setOn(true); } }}>{on ? 'Pause' : 'Play my version'}</button>
            {!placing && <button class="btn" disabled={clip === 'saving'} onClick={() => edit()}>Keep editing</button>}
            {ball?.holder && <select class="btn" aria-label="Ball" disabled={clip === 'saving'} value={plan} onChange={(e) => { const v = e.currentTarget.value; change({ ball: v === 'real' || v === 'hold' ? v : ({ to: v } as BallPlan) }); }}><option value="real">Ball: as it happened</option><option value="hold">Ball: {name(ball.holder)} keeps it</option>{ball.canPass && mates.map((p) => <option key={p.id} value={p.id}>Ball: pass to {name(p.id)}</option>)}</select>}
            <select class="btn" aria-label="Other players" disabled={clip === 'saving'} value={top.others} onChange={(e) => change({ others: e.currentTarget.value as Change['others'] })}><option value="real">Others: as it happened</option><option value="stay">Others: stand still</option></select>
            <button class="btn" disabled={clip === 'saving'} onClick={undo}>Undo</button>
            <span class="push" /><button class="btn real" disabled={clip === 'saving'} onClick={back}>Back to the real play</button>
          </> : <span class="small">{view === '2d' ? 'Switch to a 3D view and pause to drag players.' : on ? 'Pause at any moment, then drag a player to try something else.' : 'Drag any player on the field to try something else. The real play stays safe.'}</span>}
        </div>
        <div class="ctrl">
          <div class="tl"><input ref={bar} type="range" min={play.start} max={play.end} step="0.01" defaultValue={String(from)} aria-label="Time in play" onInput={(e) => jump(Number(e.currentTarget.value))} />{marks.map((k) => <i key={k} style={`left:calc(8px + (100% - 16px) * ${(m[k]! - play.start) / span})`} />)}{top && <i class="fork" style={`left:calc(8px + (100% - 16px) * ${(forkTime(steps[0]) - play.start) / span})`} />}</div>
          <div class="row"><button class="btn play" onClick={toggle} disabled={clip === 'saving'}>{on ? 'Pause' : 'Play'}</button>
            {marks.map((k) => <button key={k} class="btn" disabled={clip === 'saving'} onClick={() => jump(m[k]!)}>{LABEL[k]}</button>)}
            <select class="btn" aria-label="Speed" value={rate} onChange={(e) => setRate(e.currentTarget.value as Rate)}><option value="1">Normal speed</option><option value="auto">Slow key moments</option><option value="0.5">Half speed</option><option value="0.25">Slow motion</option></select>
            <button class={`btn ${again ? 'on' : ''}`} aria-pressed={again} onClick={() => setAgain(!again)}>Repeat</button>
            <span class="push" />
            <select class="btn" aria-label="Routes" value={routes} onChange={(e) => setRoutes(e.currentTarget.value as RouteMode)}><option value="offence">Routes: offence</option><option value="all">Routes: all</option><option value="none">Routes: hidden</option></select>
            <button class={`btn ${smooth ? 'on' : ''}`} aria-pressed={smooth} title="Takes small wiggles out of the drawn lines. Speeds and distances do not change." onClick={() => setSmooth(smoothLines(!smooth))}>Smooth lines</button>
            <button class={`btn ${space ? 'on' : ''}`} aria-pressed={space} disabled={!!info.fewDefenders} title={info.fewDefenders ? 'Follow more defenders to use this' : undefined} onClick={() => setSpace(!space)}>Show space</button></div>
          <div class="row last"><div class="cams" role="group" aria-label="Camera">{CAMS.map(([k, l]) => <button key={k} class={`btn ${view === '3d' && cam === k ? 'on' : ''} ${k === 'roam' ? 'mouse' : ''}`} aria-pressed={view === '3d' && cam === k} onClick={() => pickCam(k)}>{l}</button>)}<button class={`btn ${view === '2d' ? 'on' : ''}`} aria-pressed={view === '2d'} disabled={clip === 'saving'} onClick={() => setView('2d')}>2D</button></div>
            {view === '3d' && cam === 'free' && <button class="btn" onClick={() => scene.current?.resetFree()}>Reset</button>}
            <span class="push" />{view === '3d' && (clip === 'saving' ? <button class="btn" onClick={() => { setOn(false); rec.current?.stop(false); }}>Stop saving</button> : <button class="btn" onClick={save}>Save clip</button>)}
            {big && <button class={`btn ${both ? 'on' : ''}`} aria-pressed={both} disabled={clip === 'saving'} onClick={swap}>Video</button>}
            <button class="btn" onClick={grow}>{big ? 'Close full screen' : 'Full screen'}</button></div>
        </div>
      </div>
      <div class="facts">
        <div class="panel stack"><h2>{top ? 'What really happened' : 'What happened'}</h2>
          <div class="stats two"><div class="stat"><b class="num">{real.gain ?? '–'}</b><span>yards gained</span></div><div class="stat"><b class="num">{f1(real.timeToThrow)}</b><span>seconds to throw</span></div>{real.throwAt && <div class="stat"><b class="num">{Math.round(real.throwAt.depth)}</b><span>yards downfield (est.)</span></div>}{real.yac !== undefined && <div class="stat"><b class="num">{Math.round(real.yac)}</b><span>yards after catch (est.)</span></div>}</div>
          {real.losGuessed && <p class="small muted">The line of scrimmage was estimated from where the offence stood.</p>}
          {real.fewDefenders && <p class="small muted">To see who was open, follow at least as many defenders as receivers. This play has {real.fewDefenders.defenders} {real.fewDefenders.defenders === 1 ? 'defender' : 'defenders'} and {real.fewDefenders.receivers} {real.fewDefenders.receivers === 1 ? 'receiver' : 'receivers'}. <a href={href('film', { play: play.id })}>Add players</a></p>}
          {real.open && real.open.length > 0 && <div><div class="row between"><h3>Who was open at the throw?</h3>{!top && <button class="link small" onClick={() => { jump(real.play.moments.throw!); setSpace(true); }}>Show on the field</button>}</div><p class="small muted" style="margin:4px 0 8px">Yards to the nearest defender (estimated).</p>
            <table><tbody>{real.open.map((o) => <tr key={o.id}><td style="width:42px"><Jersey p={who(proj, o.id)} /></td><td>{name(o.id)}{o.id === play.targetId && <> <span class="chip">Thrown to</span></>}</td><td style="width:34%"><span data-tip={`${name(o.id)}: ${o.sep.toFixed(1)} yards`} style={`display:block;height:12px;border-radius:0 4px 4px 0;background:${o.id === play.targetId ? '#d9480f' : '#9fb0a6'};width:${Math.min(100, o.sep * 9)}%`} /></td><td class="num">{o.sep.toFixed(1)}</td></tr>)}</tbody></table>
            {better && <div class="note" style="margin-top:10px">{name(better.id)} had {(better.sep - better.targetSep).toFixed(1)} yards more room than the target. Worth pausing on this together: was it a safe throw?</div>}</div>}</div>
        <div class="panel"><h2 style="margin-bottom:8px">Players</h2><div class="plist" style="max-height:none">{info.players.map((p) => <button key={p.id} aria-current={p.id === sel} onClick={() => setSel(p.id === sel && cam !== 'eyes' && cam !== 'follow' ? undefined : p.id)}><span class={`dot ${p.side}`} /><span class="g">{who(proj, p.id) ? `${who(proj, p.id)!.number ? `#${who(proj, p.id)!.number} ` : ''}${name(p.id)}` : 'Unnamed'}{p.route && <span class="muted"> · {p.route}</span>}</span><span class="num small">{((at(p.path, t, 0.3)?.speed ?? 0) * YPS_TO_MPH).toFixed(0)} mph</span></button>)}</div>
          {chosen && !top && <div class="note" style="margin-top:10px"><b>{name(chosen.id)}</b>: top speed {chosen.top.toFixed(1)} mph, ran {chosen.distance.toFixed(0)} yards{chosen.route ? `, ${chosen.route.toLowerCase()} route` : ''}. All estimated.</div>}</div>
        <p class="small muted keys">Keyboard: space plays, left and right arrows step, 1 to 8 change the camera, V shows the real video beside the replay, F is full screen. In "What if?", Ctrl+Z undoes and B goes back to the real play.</p>
      </div>
    </div>
  );
}

function Flat({ proj, info, from, board, t, sel, routes, space, smooth }: { proj: Project; info: PlayInfo; from: Record<string, number>; board: Map<string, Placed> | null; t: number; sel?: string; routes: RouteMode; space: boolean; smooth: boolean }) {
  const f = proj.field, p = info.play, xs = info.players.flatMap((q) => between(q.path, p.start, p.end).map((s) => s.x)), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const w = Math.min(f.length + 4, Math.max((f.width + 4) * 1.6, Math.max(...xs) - Math.min(...xs) + 6)), x0 = Math.max(-2, Math.min(f.length + 2 - w, mid - w / 2)), Y = (y: number) => f.width - y, ball = ballAt(info, t, f), draw = (l: { x: number; y: number; t: number }[]) => (smooth ? calm(l) : l);
  const lines = useMemo(() => new Map(info.players.map((q) => [q.id, draw(between(q.path, p.moments.snap ?? p.start, p.moments.pull ?? p.end))])), [info, smooth]), mine = useMemo(() => new Map(info.players.filter((q) => from[q.id] !== undefined).map((q) => [q.id, draw(between(q.path, from[q.id], Infinity))])), [info, from, smooth]), here = (id: string): Pt | null => board?.get(id) ?? at(info.players.find((q) => q.id === id)!.path, t, 0.4);
  return <svg class="replay2d" viewBox={`${x0} -2 ${w} ${f.width + 4}`} role="img" aria-label="Top-down view of the play">
    <rect x="0" y="0" width={f.length} height={f.width} fill="#3c7f57" stroke="#fff" stroke-width=".2" />{[0, f.length - f.endzone].map((x) => <rect key={x} x={x} y="0" width={f.endzone} height={f.width} fill="#24604a" />)}
    {[f.endzone, f.length / 2, f.length - f.endzone].map((x) => <line key={x} x1={x} x2={x} y1="0" y2={f.width} stroke="#fff" stroke-width=".18" />)}{info.los !== null && <line x1={info.los} x2={info.los} y1="0" y2={f.width} stroke="#f2c500" stroke-width=".2" />}
    {info.players.filter((q) => routes === 'all' || (routes === 'offence' && (q.side === p.offense || q.id === sel))).map((q) => <polyline key={q.id} points={(lines.get(q.id) ?? []).map((s) => `${s.x.toFixed(2)},${Y(s.y).toFixed(2)}`).join(' ')} fill="none" stroke={q.side === 'us' ? '#ffc3a8' : '#c0d6ff'} stroke-width={q.id === sel ? 0.4 : 0.18} opacity={!sel || q.id === sel ? 0.95 : 0.4} />)}
    {info.players.filter((q) => from[q.id] !== undefined).map((q) => <polyline key={`w${q.id}`} points={(mine.get(q.id) ?? []).map((s) => `${s.x.toFixed(2)},${Y(s.y).toFixed(2)}`).join(' ')} fill="none" stroke="#ff6fdc" stroke-width=".32" />)}
    {space && spaceAt(info, t, board ?? undefined).map((g) => { const a = here(g.id)!, b = here(g.near)!, x = (a.x + b.x) / 2, y = (Y(a.y) + Y(b.y)) / 2; return <g key={g.id}><line x1={a.x} y1={Y(a.y)} x2={b.x} y2={Y(b.y)} stroke={g.yards >= 4 ? '#8cf0a8' : g.yards < 2 ? '#ff8a6e' : '#ffd84d'} stroke-width=".22" /><text x={x} y={y - 1.15} text-anchor="middle" font-size="1.15" font-weight="700" fill="#fff" stroke="#17352a" stroke-width=".3" paint-order="stroke">{g.yards.toFixed(1)}</text></g>; })}
    {info.players.map((q) => { const s = here(q.id); return s && <g key={q.id}><circle cx={s.x} cy={Y(s.y)} r=".95" fill={q.side === 'us' ? '#d9480f' : '#2563c9'} stroke={q.id === sel ? '#f2c500' : '#fff'} stroke-width={q.id === sel ? 0.4 : 0.14} /><text x={s.x} y={Y(s.y) + 0.37} text-anchor="middle" font-size="1.02" font-weight="700" fill="#fff">{who(proj, q.id)?.number || '?'}</text></g>; })}
    {ball && <ellipse cx={ball.x} cy={Y(ball.y) - 0.25 * ball.z} rx=".48" ry=".3" fill="#6b3416" stroke="#fff" stroke-width=".12" />}
  </svg>;
}
