import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { betterOption, playInfo, type PlayInfo } from '../core/analyze';
import { sameBall, unchecked } from '../core/again';
import { ballAt, ballGone, spaceAt, type Gone } from '../core/ball';
import { calm } from '../core/line';
import { at, between, YPS_TO_MPH } from '../core/motion';
import type { Play, Project, Pt } from '../core/types';
import { everywhere, isUnseen, missed, onPitch, parts } from '../core/unseen';
import { cameDown, claims, noThrow, toCheck, type Claim } from '../core/contest';
import { ballChoice, effort, forkTime, whatIf, type BallPlan, type Change } from '../core/variation';
import { DOUBT, placed } from './auto';
import { ALONE } from '../core/care';
import { duels } from '../core/duel';
import { withEnding } from '../core/pull';
import { onBoard, download, f1, Jersey, Menu, outcome, playTitle, Seg, smoothLines, Success, who } from './bits';
import { tookSnap } from './auto';
import { Icon, PlayIcon, type IconName } from './icons';
import { VideoPane, type Look } from './Side';
import { useSource } from './source';
import type { CamMode, Placed, RouteMode, Scene3D, Spot3 } from './scene3d';
import { editPlay, go, href, useStore } from './store';

/** These stay as you set them while going from play to play. */
let beside = false, details = true, saving = false;
/** Why 3D could not be shown. It is not tried again by itself: a graphics card that has just failed is left alone. */
let broken = '';
const kept: { cam: CamMode; view: '3d' | '2d'; routes: RouteMode; rate: Rate; /** Who the camera went with: the same person if they play again, otherwise whoever has the same job. */ with?: { id: string; job: 'passer' | 'target' | 'other' }; spot: Spot3 | null } = { cam: 'free', view: '3d', routes: 'offence', rate: '1', spot: null };
/** When somebody last touched something. A replay on repeat does not keep the graphics card busy for an empty chair. */
let touched = performance.now(); for (const k of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(k, () => { touched = performance.now(); }, { passive: true, capture: true });
const ridden = (k: CamMode) => k === 'eyes' || k === 'follow';
/** Who a camera that goes with somebody goes with on this play. */
function rider(info: PlayInfo): string | undefined {
  const { play, players } = info, w = kept.with, has = (id?: string) => (players.some((p) => p.id === id) ? id : undefined);
  return has(w?.id) ?? (w?.job === 'passer' ? has(play.passerId) : undefined) ?? has(play.targetId) ?? players[0]?.id;
}

/** The play last watched in each game, to come back to it. */
const seen = new Map<string, string>();

export function Replay({ q }: { q: URLSearchParams }) {
  const [both, setBoth] = useState(beside), swap = () => { if (saving) return; beside = !both; setBoth(beside); }, [facts, setFacts] = useState(details);
  const proj = useStore(), ready = proj.plays.filter((p) => p.tracks.length && playInfo(proj, p).mapped), of = (id: string) => ready.filter((p) => p.gameId === id).sort((a, b) => a.start - b.start), games = proj.games.filter((g) => ready.some((p) => p.gameId === g.id));
  const play = proj.plays.find((p) => p.id === q.get('play')) ?? (games[0] && of(games[0].id)[0]);
  if (!play) return <><div class="top"><h1>Replay</h1></div><div class="panel empty"><Icon n="replay" s={44} /><h2>No plays to replay yet</h2><p>Choose a game video in the film room. The app finds the plays and builds the 3D replays by itself.</p><a class="btn go big" href={href('film')}>Go to the film room</a></div></>;
  seen.set(play.gameId, play.id); const plays = of(play.gameId), list = plays.includes(play) ? plays : [...plays, play].sort((a, b) => a.start - b.start), choice = games.some((g) => g.id === play.gameId) ? games : proj.games.filter((g) => g.id === play.gameId || games.includes(g));
  const open = (id: string) => { const l = of(id); go('replay', { play: (l.find((p) => p.id === seen.get(id)) ?? l[0]).id }); };
  const check = plays.filter((p) => p !== play && toCheck(withEnding(playInfo(proj, p), proj.field), p)), next = check.find((p) => p.start > play.start) ?? check[0];
  const info = playInfo(proj, play), ok = info.mapped && info.players.length > 0, order = plays.includes(play) ? plays.indexOf(play) : plays.filter((p) => p.start < play.start).length - 0.5, step = (d: number) => go('replay', { play: plays[d < 0 ? Math.ceil(order - 1) : Math.floor(order + 1)].id });
  return (
    <>
      <div class="top"><div class="row" style="flex-wrap:nowrap;min-width:0"><button class="btn sq" aria-label="Previous play" title="Previous play" disabled={order < 0.5} onClick={() => step(-1)}><Icon n="left" /></button><button class="btn sq" aria-label="Next play" title="Next play" disabled={order >= plays.length - 1 || !plays.length} onClick={() => step(1)}><Icon n="right" /></button>
        <div style="min-width:0;margin-left:6px"><h1>{playTitle(proj, play)}</h1><p class="muted small">{proj.games.find((g) => g.id === play.gameId)?.name} · {onBoard(play) && <span title="Read from the score board in the video">{onBoard(play)} · </span>}{outcome(proj, info)} <Success i={info} /></p></div></div>
        <div class="row">{choice.length > 1 && <select class="in pick" aria-label="Choose game" title="Choose a game" value={play.gameId} onChange={(e) => open(e.currentTarget.value)}>{choice.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}
          <select class="in pick" aria-label="Choose play" title="Choose a play of this game" value={play.id} onChange={(e) => go('replay', { play: e.currentTarget.value })}>{list.map((p) => <option key={p.id} value={p.id}>{playTitle(proj, p)}</option>)}</select>
          {next && <button class="btn" data-tour="check" title="Goes to the next play where the app is not sure what happened to the ball" onClick={() => { if (!facts) { details = true; setFacts(true); } go('replay', { play: next.id }); }}>Next to check ({check.length})</button>}
          <a class="btn" href={href('film', { game: play.gameId, play: play.id })}><Icon n="film" />Film room</a>
          {ok && <><button class={`btn ${both ? 'on' : ''}`} aria-pressed={both} data-tour="both" title="Shows the real game video beside the replay (V)" onClick={swap}><Icon n="two" />Video side by side</button>{!both && <button class={`btn sq push2 ${facts ? 'on' : ''}`} aria-pressed={facts} aria-label="Details beside the field" title={facts ? 'Hide the details for a wider field' : 'Show the details beside the field'} onClick={() => { details = !facts; setFacts(details); }}><Icon n="panel" /></button>}</>}</div></div>
      {ok ? <Player key={play.id} proj={proj} info={withEnding(info, proj.field)} raw={play} focus={q.get('player') ?? undefined} both={both} swap={swap} facts={facts} />
        : <div class="panel empty"><Icon n="replay" s={44} /><h2>This play cannot be replayed yet</h2><p>{play.cameraMoved ? 'The camera moved during the play, so positions in yards would be wrong.' : 'Map the field, follow the players and set each one\'s team first.'}</p><a class="btn go" href={href('film', { game: play.gameId, play: play.id, step: play.cameraMoved || !info.mapped ? 'map' : 'track' })}>Finish this play</a></div>}
    </>
  );
}

const CAMS: [CamMode, string, IconName][] = [['free', 'Orbit', 'orbit'], ['roam', 'Free roam', 'roam'], ['side', 'Sideline', 'side'], ['above', 'Overhead', 'above'], ['qb', 'Behind QB', 'qb'], ['defence', 'Defence', 'defence'], ['follow', 'Follow', 'follow'], ['eyes', 'Player\'s eyes', 'eyes']];
type Rate = 'auto' | '1' | '0.5' | '0.25';

const GONE: Record<Gone, string> = { snap: 'the app could not tell who took the snap', throw: 'the app does not see throws', target: 'nobody is set as the one it was thrown to', away: 'the player who had it is out of sight' };
/** The app made this play and picked who took the snap; nobody has confirmed it. */
const guessed = (p: Play) => !!p.auto && !p.auto.told && p.tracks.some((k) => k.id === p.passerId);
const ROAM = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'];

function Player({ proj, info: real, raw, focus, both, swap, facts }: { proj: Project; info: PlayInfo; /** The play as it is stored, without what the app only shows. */ raw: Play; focus?: string; both: boolean; swap: () => void; facts: boolean }) {
  const game = proj.games.find((g) => g.id === real.play.gameId)!, source = useSource(both ? game.id : undefined, game.demo), look = useRef<Look>({ z: 1, x: 0, y: 0 });
  // "What if?": each step is a full version of the play, so undo simply drops the last one. The real play is never touched.
  const [steps, setSteps] = useState<Change[]>([]), top = steps[steps.length - 1], [placing, setPlacing] = useState(false);
  const info = useMemo(() => (top ? whatIf(top, proj.field) : real), [top, real, proj.field]), past = useMemo(() => (info.mapped ? duels(info, proj.field).filter((d) => d.kind === 'past').map((d) => d.t) : []), [info, proj.field]);
  const since = useMemo(() => { const o: Record<string, number> = {}; for (const c of steps) for (const id of Object.keys(c.moves)) o[id] ??= forkTime(c); return o; }, [steps]);
  const board = useMemo(() => { if (!top || !placing) return null; const o = new Map<string, Placed>(); for (const [id, l] of Object.entries(top.moves)) { const e = l[l.length - 1], b = l[Math.max(0, l.length - 5)], s = b === e ? at(everywhere(top.base, top.base.players.find((p) => p.id === id)!, proj.field), forkTime(top), 99)! : b; o.set(id, { ...e, heading: Math.atan2(e.y - s.y, e.x - s.x) }); } return o; }, [top, placing, proj.field]);
  const { play } = info, m = play.moments, from = Math.max(play.start, Math.min(play.end - 0.5, (m.snap ?? play.start) - 0.8));
  const [view, setView] = useState<'3d' | '2d'>(broken ? '2d' : kept.view), [cam, setCam] = useState<CamMode>(kept.cam), [sel, setSel] = useState<string | undefined>(focus ?? (ridden(kept.cam) ? rider(real) : undefined));
  const [t, setT] = useState(from), [on, setOn] = useState(false), [rate, setRate] = useState<Rate>(kept.rate), [routes, setRoutes] = useState<RouteMode>(kept.routes);
  const [space, setSpace] = useState(false), [again, setAgain] = useState(false), [big, setBig] = useState(false), [fail, setFail] = useState(broken), [clip, setClip] = useState<'' | 'saving' | string>(''), [ready, setReady] = useState(false), [smooth, setSmooth] = useState(() => smoothLines());
  const stage = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), bar = useRef<HTMLInputElement>(null), scene = useRef<Scene3D | null>(null), clock = useRef(t), rec = useRef<{ stop: (save: boolean) => void } | null>(null);
  /** Move to a moment. The picture follows at once; the page around it only needs a few updates a second. */
  const show = (v: number, quiet = false) => { clock.current = v; scene.current?.setTime(v); if (bar.current) { bar.current.value = String(v); bar.current.style.setProperty('--p', `${((v - play.start) / (play.end - play.start)) * 100}%`); } if (!quiet) setT(v); };
  const lead = useRef<'video' | 'wait' | 'own'>('own'), want = useRef<number | null>(null), busy = useRef(false);
  /** Bring the video to the replay's moment. While it is still busy, only the newest request is kept. */
  const follow = async () => { if (!source) return; want.current = Math.min(clock.current, real.play.end); if (busy.current) return; busy.current = true; while (want.current !== null) { const w = want.current; want.current = null; await source.seek(w); } busy.current = false; };
  const seek = (v: number) => { lead.current = 'own'; source?.pause(); show(v); void follow(); };
  useEffect(() => { if (!source) return; const rate = source.rate; void follow(); return () => { want.current = null; source.pause(); source.rate = rate; }; }, [source]);
  const name = (id?: string) => who(proj, id)?.name ?? 'Unnamed player';

  useEffect(() => {
    if (view !== '3d') return;
    let gone = false;
    Promise.all([import('./scene3d'), document.fonts.load('700 46px "Barlow Condensed"')]).then(([{ Scene3D }]) => {
      if (gone || !host.current) return;
      try {
        const s = new Scene3D(host.current, proj.field, proj); s.set({ routes, space, smooth }); s.load(real); s.setTime(clock.current); s.setMode(cam, sel); if (kept.spot) s.putBack(kept.spot);
        s.onPick = (id) => setSel((old) => (old === id ? undefined : id)); s.onMove = (id, l) => moved.current(id, l); s.onGrab = () => grab.current(); s.onLost = () => { setFail(broken = 'The graphics card stopped answering, so the 2D view is shown. Reload the page to try 3D again.'); setView('2d'); }; scene.current = s; setReady(true);
      } catch (e) { console.error(e); setFail(broken = 'This browser could not start 3D graphics, so the 2D view is shown.'); setView('2d'); }
    });
    return () => { gone = true; rec.current?.stop(false); if (scene.current) kept.spot = scene.current.spot3(); scene.current?.dispose(); scene.current = null; setReady(false); };
  }, [view, real]);
  useEffect(() => { const s = scene.current; if (!s) return; s.show(top ? { info, from: since } : null); s.setBoard(board); s.setTime(clock.current); }, [ready, info, board]);
  useEffect(() => { if (scene.current) scene.current.canDrag = !on && clip !== 'saving'; }, [ready, on, clip]);
  useEffect(() => { scene.current?.setMode(cam, sel); }, [cam, sel]);
  useEffect(() => { Object.assign(kept, { cam, routes, rate }); if (!fail) kept.view = view; if (sel) kept.with = { id: sel, job: sel === real.play.passerId ? 'passer' : sel === real.play.targetId ? 'target' : 'other' }; }, [cam, view, routes, rate, sel]);
  useEffect(() => { scene.current?.set({ routes, space, smooth }); }, [routes, space, smooth]);
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now(), told = 0, over = false;
    // While both run, the video leads and the replay shows the video's own time, so they cannot drift apart.
    const speed = () => { const now = clock.current, key = [m.throw, m.catch, m.pull, ...past].some((k) => k !== undefined && now > k - 0.45 && now < k + 0.25); return rate === 'auto' ? (key ? 0.3 : 1) : Number(rate); };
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
        else {
          // The video's own time moves on in jumps of a whole picture. The replay runs evenly and is only pulled gently towards it.
          const v = speed(), off = source.time - now; if (source.rate !== v) source.rate = v; next = Math.abs(off) > 0.25 ? Math.max(now, source.time) : now + dt * v * Math.max(0, Math.min(2, 1 + (off / v) * 4));
        }
      } else if (lead.current === 'own') next = now + dt * speed();
      if (next >= play.end) { if (again && !rec.current && performance.now() - touched < ALONE) { seek(top ? forkTime(top) : from); roll(); raf = requestAnimationFrame(loop); return; } seek(play.end); setOn(false); rec.current?.stop(true); return; }
      const quiet = view === '3d' && n - told < 110; if (!quiet) told = n; show(next, quiet); raf = requestAnimationFrame(loop);
    };
    roll(); raf = requestAnimationFrame(loop); return () => { over = true; cancelAnimationFrame(raf); if (lead.current !== 'own') { lead.current = 'own'; source?.pause(); void follow(); } };
  }, [on, rate, again, view, info, source, clip === 'saving']);
  useEffect(() => { saving = clip === 'saving'; if (!clip || saving) return; const id = setTimeout(() => setClip(''), 5000); return () => clearTimeout(id); }, [clip]);
  useEffect(() => () => { saving = false; }, []);

  // Nobody can see it, so it waits. A clip that is being saved goes on.
  useEffect(() => { const l = () => { if (document.hidden && !rec.current) setOn(false); }; document.addEventListener('visibilitychange', l); return () => document.removeEventListener('visibilitychange', l); }, []);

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
    if (clip === 'saving' && [' ', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); return; }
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
    const g = c.getContext('2d')!, u = Math.max(13, c.height / 34), title = top ? `What if?  ${playTitle(proj, play)}` : `${playTitle(proj, play)}  ·  ${outcome(proj, { ...info, play: raw })}`, note = `${top ? 'A coach\'s idea, not what really happened. ' : ''}${proj.id === 'demo' ? 'Made-up demo. ' : ''}Movement and ball path are estimated${hidden ? '. Dark label: not seen in the video' : ''}`;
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

  const lost = info.players.some((p) => isUnseen(p, t)), hidden = info.players.some((p) => missed(p, play.start, play.end));
  const gone = ballGone(info, t, proj.field), better = betterOption({ ...real, play: raw }), chosen = info.players.find((p) => p.id === sel), span = play.end - play.start, here = view === '3d' && cam === 'eyes' ? `Seeing what ${name(sel)} could see. ` : view === '3d' && cam === 'follow' ? `Following ${name(sel)}. ` : '';
  const marks = (['snap', 'throw', 'catch', 'pull'] as const).filter((k) => m[k] !== undefined), LABEL = { snap: 'Snap', throw: 'Throw', catch: play.result === 'incomplete' ? 'Ball lands' : 'Catch', pull: real.ending === 'pull' ? 'Flag pull?' : 'Flag pull' };
  const ball = top && ballChoice(top.base, forkTime(top), proj.field), mates = top ? top.base.players.filter((p) => p.side === play.offense && p.id !== ball?.holder) : [], plan = top ? (typeof top.ball === 'object' ? top.ball.to : top.ball) : 'real';
  const last = placing && top ? Object.keys(top.moves).filter((id) => top.moves[id] !== steps[steps.length - 2]?.moves[id]).pop() ?? Object.keys(top.moves).pop() : undefined, run = last && top ? effort(top, last, proj.field) : null;
  // Without a marked throw nothing was counted yet, but with fewer defenders than receivers the space is never shown.
  const few = !!info.fewDefenders || info.players.filter((p) => p.side !== play.offense).length < info.players.filter((p) => p.side === play.offense && p.id !== play.passerId).length;
  const short = Math.max(proj.size ?? 5, info.players.filter((p) => p.side !== play.offense).length) - info.players.filter((p) => p.side !== play.offense && at(p.path, t)).length;
  return (
    <div class={`big3d ${facts && !both ? 'beside' : ''}`}>
      <div class={`stage replay ${big ? 'big' : ''}`} ref={stage} onClick={(e) => { if (e.detail) (e.target as HTMLElement).closest('button')?.blur(); }} onChange={(e) => { const s = e.target as HTMLElement; if (s.tagName === 'SELECT') s.blur(); }}>
        <div class={`view ${both ? 'two' : ''}`}>{both && <VideoPane {...{ proj, game, source, sel, look }} play={real.play} version={!!top} onPick={(id) => setSel(id === sel && cam !== 'eyes' && cam !== 'follow' ? undefined : id)} />}
          <div class="pane">{view === '3d' ? <div class="replay3d" ref={host}>
          {!ready && <span class="wait">Setting up the field…</span>}
          {ready && !on && !top && clip !== 'saving' && t <= from + 0.01 && <button class="bigplay" onClick={toggle}><PlayIcon s={26} />Watch the play</button>}
        </div> : <Flat proj={proj} info={info} from={since} board={board} t={t} sel={sel} routes={routes} space={space} smooth={smooth} />}
          {!top && (gone || !on) && <span class="tag3d">{gone ? `Ball not shown: ${GONE[gone]}` : `Body movement and ball path are illustrated${guessed(play) ? '. Who took the snap is a guess' : ''}`}{!on && lost && '. Dark label: not seen in the video'}</span>}
          <span class="tip3d" role="status">{fail || (clip === 'saving' ? 'Saving the clip while it plays. Keep this page open.' : clip) || (run && last ? `${name(last)}: ${run.yards.toFixed(0)} yards, about ${run.seconds.toFixed(1)} seconds. Drag again to add to the line, or drag someone else.` : here || (on || top ? '' : view === '2d' ? 'Click a player to highlight them.' : cam === 'roam' ? 'Drag to look around. W A S D to move, E and Q for up and down, Shift to go faster.' : cam === 'free' && !both ? 'Drag the grass to turn, scroll to zoom. Drag a player to try a "What if?"' : 'Drag a player to try a "What if?"'))}</span></div>
          {top && <div class="whatif on" role="group" aria-label="What if?">
            <b>What if?<span>Not what really happened</span></b>
            <button class="btn go" disabled={clip === 'saving'} onClick={() => { if (on) setOn(false); else { seek(forkTime(top)); setPlacing(false); setOn(true); } }}><PlayIcon on={on} s={16} />{on ? 'Pause' : 'Play my version'}</button>
            {!placing && <button class="btn" disabled={clip === 'saving'} onClick={() => edit()}>Keep editing</button>}
            {ball?.holder && <select class="btn" aria-label="Ball" disabled={clip === 'saving'} value={plan} onChange={(e) => { const v = e.currentTarget.value; change({ ball: v === 'real' || v === 'hold' ? v : ({ to: v } as BallPlan) }); }}><option value="real">Ball: as it happened</option><option value="hold">Ball: {name(ball.holder)} keeps it</option>{ball.canPass && mates.map((p) => <option key={p.id} value={p.id}>Ball: pass to {name(p.id)}</option>)}</select>}
            <select class="btn" aria-label="Other players" disabled={clip === 'saving'} value={top.others} onChange={(e) => change({ others: e.currentTarget.value as Change['others'] })}><option value="real">Others: as it happened</option><option value="stay">Others: stand still</option></select>
            <button class="btn" disabled={clip === 'saving'} onClick={undo}><Icon n="undo" s={17} />Undo</button>
            <button class="btn real" disabled={clip === 'saving'} onClick={back}>Back to the real play</button>
          </div>}
        </div>
        <div class="ctrl">
          <div class="run"><button class="btn play" onClick={toggle} disabled={clip === 'saving'} title={on ? 'Pause (space)' : 'Play (space)'}><PlayIcon on={on} s={24} /><span class="sr">{on ? 'Pause' : 'Play'}</span></button>
            <span class="time num" title="Seconds since the snap">{t - (m.snap ?? play.start) < 0 ? '−' : '+'}{Math.abs(t - (m.snap ?? play.start)).toFixed(1)} s</span>
            <div class="tl"><Moments list={marks.map((k) => ({ label: LABEL[k], t: m[k]!, k: (m[k]! - play.start) / span }))} now={t} off={clip === 'saving'} jump={jump} />{top && <i class="fork" style={`left:calc(8px + (100% - 16px) * ${(forkTime(steps[0]) - play.start) / span})`} />}
              <input ref={bar} type="range" min={play.start} max={play.end} step="0.01" defaultValue={String(from)} style={`--p:${((clock.current - play.start) / span) * 100}%`} aria-label="Time in play" disabled={clip === 'saving'} onInput={(e) => jump(Number(e.currentTarget.value))} /></div>
            <select class="btn" aria-label="Speed" value={rate} onChange={(e) => setRate(e.currentTarget.value as Rate)}><option value="1">Normal speed</option><option value="auto">Slow key moments</option><option value="0.5">Half speed</option><option value="0.25">Slow motion</option></select>
            <button class={`btn sq ${again ? 'on' : ''}`} aria-pressed={again} aria-label="Repeat" title="Play again and again" onClick={() => setAgain(!again)}><Icon n="repeat" /></button></div>
          <div class="tools"><div class="cams" role="group" aria-label="Camera">{CAMS.map(([k, l, ic], i) => <button key={k} class={`btn ${view === '3d' && cam === k ? 'on' : ''} ${k === 'roam' ? 'mouse' : ''}`} aria-pressed={view === '3d' && cam === k} title={`${l} (${i + 1})`} onClick={() => pickCam(k)}><Icon n={ic} />{l}</button>)}<button class={`btn ${view === '2d' ? 'on' : ''}`} aria-pressed={view === '2d'} disabled={clip === 'saving'} title="Flat view from above" onClick={() => setView('2d')}><Icon n="flat" />2D</button></div>
            <span class="push" />
            <button class={`btn ${space ? 'on' : ''}`} aria-pressed={space} disabled={few} title={few ? 'Follow more defenders to use this' : 'How far each receiver is from the nearest defender'} onClick={() => setSpace(!space)}><Icon n="space" /><span class="lab">Show space</span></button>
            <Menu icon="tune" label="Lines and view" square>
              <div class="stack" style="gap:6px"><b>Running lines</b><Seg label="Routes" value={routes} options={[['offence', 'Offence'], ['all', 'All'], ['none', 'Hidden']]} onChange={setRoutes} /></div>
              <label class="check" title="Takes small wiggles out of the drawn lines. Speeds and distances do not change."><input type="checkbox" checked={smooth} onChange={() => setSmooth(smoothLines(!smooth))} />Smooth lines</label>
              <p class="small muted">Smoothing only takes small wiggles out of the drawn line. Speeds and distances stay the same.</p>
              {view === '3d' && cam === 'free' && <button class="btn sm" onClick={() => scene.current?.resetFree()}><Icon n="target" s={17} />Put the camera back</button>}
            </Menu>
            <Menu icon="help" label="Mouse and keyboard help" square wide><h3>Mouse and keyboard</h3><dl><dt>Drag the grass</dt><dd>turn the view (right-drag slides)</dd><dt>Scroll</dt><dd>zoom</dd><dt>Click a player</dt><dd>highlight them</dd><dt>Drag a player</dt><dd>start a "What if?" while paused</dd><dt>Space</dt><dd>play or pause</dd><dt>← →</dt><dd>one small step back or forward</dd><dt>1 to 8</dt><dd>change the camera</dd><dt>V</dt><dd>real video beside the replay</dd><dt>F</dt><dd>full screen</dd><dt>Ctrl+Z, B</dt><dd>undo, or back to the real play</dd></dl></Menu>
            {big && <button class={`btn ${both ? 'on' : ''}`} aria-pressed={both} disabled={clip === 'saving'} onClick={swap}><Icon n="two" /><span class="lab">Video</span></button>}
            {view === '3d' && (clip === 'saving' ? <button class="btn on" onClick={() => { setOn(false); rec.current?.stop(false); }}>Stop saving</button> : <button class="btn" title="Save this replay as a video file" aria-label="Save clip" onClick={save}><Icon n="save" /><span class="lab2">Save clip</span></button>)}
            <button class="btn sq" aria-label={big ? 'Close full screen' : 'Full screen'} title={big ? 'Close full screen (F)' : 'Full screen (F)'} onClick={grow}><Icon n={big ? 'shrink' : 'full'} /></button></div>
        </div>
      </div>
      <div class="facts">
        {real.play.auto && !top && <BallPanel play={raw} info={real} chosen={chosen?.id} name={name} now={() => clock.current} jump={jump} pick={setSel} off={clip === 'saving'} />}
        <div class="panel stack"><h2>{top ? 'What really happened' : 'What happened'}</h2>
          <div class="stats two"><div class="stat"><b class="num">{real.gain ?? '–'}</b><span>yards gained</span></div><div class="stat"><b class="num">{f1(real.timeToThrow)}</b><span>seconds to throw</span></div>{real.throwAt && <div class="stat"><b class="num">{Math.round(real.throwAt.depth)}</b><span>yards downfield (est.)</span></div>}{real.yac !== undefined && <div class="stat"><b class="num">{Math.round(real.yac)}</b><span>yards after catch (est.)</span></div>}</div>
          {space && !few && (short > 0 || !spaceAt(info, t, board ?? undefined).length) && <p class="small muted">Show space: {!spaceAt(info, t, board ?? undefined).length ? 'too few defenders are in the picture at this moment to show it.' : 'not every defender is in the picture at this moment, so someone may be closer than shown.'}</p>}
          {play.auto && <p class="small muted">Made by the app. {placed(play)}</p>}
          {play.auto && play.auto.doubts.length > 0 && <details class="small"><summary><b>Not certain about {play.auto.doubts.length} {play.auto.doubts.length === 1 ? 'thing' : 'things'}</b></summary><ul style="margin:4px 0;padding-left:18px">{play.auto.doubts.map((k) => <li key={k}>{DOUBT[k]}</li>)}</ul><a href={href('film', { game: play.gameId, play: play.id })}>Check it in the film room</a></details>}
          {real.losGuessed && <p class="small muted">The line of scrimmage was estimated from where the offence stood.</p>}
          {real.fewDefenders && <p class="small muted">To see who was open, follow at least as many defenders as receivers. This play has {real.fewDefenders.defenders} {real.fewDefenders.defenders === 1 ? 'defender' : 'defenders'} and {real.fewDefenders.receivers} {real.fewDefenders.receivers === 1 ? 'receiver' : 'receivers'}. <a href={href('film', { play: play.id })}>Add players</a></p>}
          {real.open && real.open.length > 0 && <div><div class="row between"><h3>Who was open at the throw?</h3></div><p class="small muted" style="margin:3px 0 6px">Yards to the nearest defender (estimated). {!top && <button class="link" onClick={() => { jump(real.play.moments.throw!); setSpace(true); }}>Show on the field</button>}</p>
            <table class="open"><tbody>{real.open.map((o) => <tr key={o.id}><td style="width:36px"><Jersey xs p={who(proj, o.id)} /></td><td style="line-height:1.2">{name(o.id)}{o.id === play.targetId && <div class="small muted">Thrown to</div>}</td><td style="width:32%"><span data-tip={`${name(o.id)}: ${o.sep.toFixed(1)} yards`} style={`display:block;height:10px;border-radius:0 4px 4px 0;background:${o.id === play.targetId ? '#d9480f' : '#8fa398'};width:${Math.min(100, o.sep * 9)}%`} /></td><td class="num" style="text-align:right;padding-right:0"><b>{o.sep.toFixed(1)}</b></td></tr>)}</tbody></table>
            {better && <div class="note small" style="margin-top:8px">{name(better.id)} had {(better.sep - better.targetSep).toFixed(1)} yards more room than the target. Worth pausing on this together: was it a safe throw?</div>}</div>}</div>
        <div class="panel"><div class="row between" style="margin-bottom:6px"><h2>Players</h2><span class="small muted">mph now</span></div><div class="plist">{info.players.map((p) => { const now = isUnseen(p, t) ? null : at(p.path, t, 0.3), mph = (now?.speed ?? 0) * YPS_TO_MPH; return <button key={p.id} aria-current={p.id === sel} onClick={() => setSel(p.id === sel && cam !== 'eyes' && cam !== 'follow' ? undefined : p.id)}><Jersey xs p={who(proj, p.id) ?? { id: '', number: '', name: '', side: p.side }} /><span class="g">{who(proj, p.id) ? name(p.id) : 'Unnamed'}{p.id === play.passerId && real.play.auto ? <span class="muted small"> {guessed(play) ? 'Took the snap?' : 'Took the snap'}</span> : p.route && <span class="muted small"> {p.route}</span>}</span><span class="speed" aria-hidden="true"><i style={`width:${Math.min(100, mph * 5)}%`} /></span><span class="num small" style="width:20px;text-align:right">{now ? mph.toFixed(0) : <span class="muted" title="Not seen in the video now">–</span>}</span></button>; })}</div>
          {hidden && <p class="small muted" style="margin-top:8px"><i class="darklabel" aria-hidden="true" /> A dark label means the app did not see this player in the video at that moment: they were out of the picture, hidden behind someone, or missed by the app. In a short gap they follow a likely path to where they are seen next. After the last sighting they wait near where they were. Dashed parts of a running line are such a likely path.</p>}
          {chosen && !top && <div class="note small" style="margin-top:10px"><b>{name(chosen.id)}</b>: top speed {chosen.top.toFixed(1)} mph, ran {chosen.distance.toFixed(0)} yards{chosen.route ? `, ${chosen.route.toLowerCase()} route` : ''}. All estimated.</div>}</div>
      </div>
    </div>
  );
}

/** The key moments, written above the timeline. Labels move aside when two moments are close; the tick stays at the true time. */
function Moments({ list, now, off, jump }: { list: { label: string; t: number; k: number }[]; now: number; off: boolean; jump: (t: number) => void }) {
  const ref = useRef<HTMLSpanElement>(null), [W, setW] = useState(0);
  useLayoutEffect(() => { const el = ref.current!.parentElement!, o = new ResizeObserver(() => setW(el.clientWidth)); setW(el.clientWidth); o.observe(el); return () => o.disconnect(); }, []);
  const boxes = list.map((q) => { const w = q.label.length * 6.9 + 18; return { ...q, w, x: 8 + (W - 16) * q.k - w / 2 }; }).sort((a, b) => a.t - b.t);
  boxes.forEach((b, i) => { b.x = Math.max(b.x, i ? boxes[i - 1].x + boxes[i - 1].w + 4 : 0); });
  for (let i = boxes.length - 1; i >= 0; i--) boxes[i].x = Math.min(boxes[i].x, (i < boxes.length - 1 ? boxes[i + 1].x - 4 : W) - boxes[i].w);
  return <><span ref={ref} />{W > 0 && boxes.map((b) => <><i key={`i${b.label}`} style={`left:${8 + (W - 16) * b.k}px`} /><button key={b.label} class={now >= b.t - 0.005 ? 'past' : ''} style={`left:${b.x}px;width:${b.w}px`} disabled={off} onClick={() => jump(b.t)}>{b.label}</button></>)}</>;
}

/** Says what the app assumes about the ball, and lets a coach put it right by clicking players in the replay. */
function BallPanel({ play, info, chosen, name, now, jump, pick, off }: { jump: (t: number) => void; play: Play; info: PlayInfo; chosen?: string; name: (id?: string) => string; now: () => number; pick: (id: string) => void; off: boolean }) {
  const m = play.moments, has = (id?: string) => info.players.some((p) => p.id === id), mine = info.players.find((p) => p.id === chosen && p.side === play.offense)?.id, rival = info.players.find((p) => p.id === chosen && (p.side === play.offense) === (play.result === 'interception'))?.id, set = (fn: (p: Play) => void) => { setNote(''); editPlay(play.id, fn); }, [note, setNote] = useState('');
  const who = (id?: string, lead = true) => <button class="link" onClick={() => pick(id!)} title="Highlight this player">{name(id) === 'Unnamed player' ? (lead ? 'This player' : 'this player') : name(id)}</button>, after = (what: string, fn: (p: Play, t: number) => void) => () => { const t = now(); if (t < (m.snap ?? play.start) + 0.3) setNote(`First move to the moment of the ${what}.`); else set((p) => fn(p, t)); };
  const told = m.throw !== undefined || m.catch !== undefined || !!play.targetId || !!play.result;
  const ask = useMemo(() => claims(info, play), [info, play]), role = (c: Claim, k: number) => (name(c.id) !== 'Unnamed player' ? name(c.id) : `${ask.slice(0, k).some((o) => o.offence === c.offence) ? 'Another' : 'The'} ${c.offence ? 'receiver' : 'defender'}`);
  return <div class="panel stack" data-tour="ball"><h2>The ball</h2>
    {noThrow(play) && <div class="note stack ask" role="group" aria-label="What happened to the ball?"><b>What happened to the ball?</b><span class="small">The app saw no throw in this play.</span>
      <div class="row"><button class="btn sm" disabled={off} title="The passer was stopped with the ball" onClick={() => set((p) => { p.result = 'sack'; p.auto!.agreed = true; })}>Sack</button>
        <button class="btn sm" disabled={off} onClick={() => setNote('Click the runner on the field, then press "Ran with it".')}>It was a run</button>
        <button class="btn sm" disabled={off} onClick={() => setNote('Move to the moment of the throw and press "Thrown now". Then move to the catch, click the catcher and press "Caught it now".')}>It was a pass</button></div></div>}
    {ask.length > 0 && <div class="note stack ask" role="group" aria-label="Who came down with it?"><b>Who came down with it?</b><span class="small">{play.auto!.saw!.dead && info.ending !== 'goal' ? 'Everybody stopped right after, so perhaps it was dropped.' : ask.length > 1 ? 'Several players were close to the ball.' : 'The app is not certain.'} <button class="link" onClick={() => jump(Math.max(play.start, m.catch! - 1))}>Look at the moment</button></span>
      <div class="row">{ask.map((c, k) => <button key={`${c.id} ${c.offence}`} class="btn sm" disabled={off} title={k ? undefined : 'This is what the app thinks'} onClick={() => { set((p) => cameDown(p, c, info)); pick(c.id); }}>{role(c, k)}</button>)}<button class="btn sm" disabled={off} title="Nobody caught it" onClick={() => set((p) => cameDown(p, null, info))}>Nobody, dropped</button></div></div>}
    <p class="small">{!has(play.passerId) ? 'The app could not tell who took the snap, so the ball is not shown after it.' : guessed(play) ? <>The app thinks {who(play.passerId, false)} took the snap{play.auto!.doubts.includes('passer') && ', but is not sure'}.</> : <>{who(play.passerId)} took the snap.</>} {play.result === 'run' && has(play.targetId) ? <>{who(play.targetId)} ran with it.</> : play.result === 'interception' ? 'The pass was intercepted.' : play.result === 'incomplete' && m.throw !== undefined ? (play.auto?.saw?.board && sameBall(play) ? 'Nobody caught the pass: the score board shows that it did not count.' : 'Nobody caught the pass.') : m.catch !== undefined && has(play.targetId) ? (play.auto?.saw && sameBall(play) ? <>The app saw {who(play.targetId, false)} catch the pass.</> : <>{who(play.targetId)} caught it.</>) : m.throw === undefined && has(play.passerId) && play.result !== 'run' && play.result !== 'sack' && (play.auto?.saw ? 'The app saw no throw, so the ball stays with the passer.' : 'The app did not look for throws here, so the ball is only shown for the first seconds.')}</p>
    {mine ? <><span class="small muted">What did {name(mine) === 'Unnamed player' ? 'the highlighted player' : name(mine)} do?</span><div class="row"><button class="btn sm" disabled={off} onClick={() => set((p) => { tookSnap(p, mine); if (p.targetId === mine) p.targetId = undefined; })}>Took the snap</button>
      <button class="btn sm" disabled={off || mine === play.passerId} onClick={after('catch', (p, t) => { p.targetId = mine; p.result = 'complete'; p.moments.catch = t; if (p.moments.throw !== undefined && p.moments.throw >= t) delete p.moments.throw; })}>Caught it now</button>
      <button class="btn sm" disabled={off} onClick={() => set((p) => { p.targetId = mine; p.result = 'run'; delete p.moments.throw; delete p.moments.catch; })}>Ran with it</button></div></>
      : <span class="small muted">{chosen ? '' : 'To put this right, click a player on the field, then say what they did.'}</span>}
    {note && <span class="small" role="status">{note}</span>}
    {info.ending === 'pull' ? <p class="small">It looks like {who(info.play.pullerId, false)} pulled the flag.</p> : info.ending === 'goal' ? <p class="small">It looks like the runner made it into the end zone.</p> : play.pullerId && has(play.pullerId) && m.pull !== undefined ? <p class="small">{who(play.pullerId)} pulled the flag.</p> : null}
    {rival && <><span class="small muted">What did {name(rival) === 'Unnamed player' ? 'the highlighted player' : name(rival)} do?</span><div class="row"><button class="btn sm" disabled={off} onClick={after('flag pull', (p, t) => { p.moments.pull = t; p.pullerId = rival; p.missedPullIds = p.missedPullIds?.filter((k) => k !== rival); })}>Pulled the flag now</button>
      <button class="btn sm" disabled={off} onClick={() => set((p) => { p.missedPullIds = [...new Set([...(p.missedPullIds ?? []), rival])]; if (p.pullerId === rival) { delete p.pullerId; delete p.moments.pull; } if (p.auto?.saw && info.ending === 'pull' && info.play.pullerId === rival) { delete p.auto.saw.pull; delete p.auto.saw.pullerId; } })}>Missed the flag</button></div></>}
    {(unchecked(play) || info.ending) && <div class="row"><button class="btn sm" disabled={off} onClick={() => set((p) => { p.auto!.agreed = true; if (info.ending === 'pull') { p.moments.pull = info.play.moments.pull; p.pullerId = info.play.pullerId; } else if (info.ending === 'goal') p.touchdown = true; p.auto!.doubts = p.auto!.doubts.filter((k) => k !== 'ball'); })}>That's right</button><span class="small muted">Only throws you agree with count in the numbers.</span></div>}
    <div class="row">{has(play.passerId) && <button class="btn sm" disabled={off} onClick={after('throw', (p, t) => { p.moments.throw = t; if (p.result === 'run') p.result = undefined; if (p.moments.catch !== undefined && p.moments.catch <= t) delete p.moments.catch; })}>Thrown now</button>}
      {m.throw !== undefined && play.result === 'complete' && <button class="btn sm" disabled={off} title="The ball reached this player but was not caught" onClick={() => set((p) => { p.result = 'incomplete'; })}>It was dropped</button>}
      {(info.ending === 'pull' || m.pull !== undefined) && <button class="link small" disabled={off} onClick={() => set((p) => { delete p.moments.pull; delete p.pullerId; if (p.auto?.saw) { delete p.auto.saw.pull; delete p.auto.saw.pullerId; } })}>No flag was pulled</button>}
      {told && <button class="link small" disabled={off} onClick={() => set((p) => { delete p.moments.throw; delete p.moments.catch; delete p.targetId; delete p.result; })}>Clear the throw and catch</button>}</div>
  </div>;
}

function Flat({ proj, info, from, board, t, sel, routes, space, smooth }: { proj: Project; info: PlayInfo; from: Record<string, number>; board: Map<string, Placed> | null; t: number; sel?: string; routes: RouteMode; space: boolean; smooth: boolean }) {
  const f = proj.field, p = info.play, xs = info.players.flatMap((q) => between(q.path, p.start, p.end).map((s) => s.x)), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const w = Math.min(f.length + 4, Math.max((f.width + 4) * 1.6, Math.max(...xs) - Math.min(...xs) + 6)), x0 = Math.max(-2, Math.min(f.length + 2 - w, mid - w / 2)), Y = (y: number) => f.width - y, ball = ballAt(info, t, f), draw = (l: { x: number; y: number; t: number }[]) => (smooth ? calm(l) : l);
  const lines = useMemo(() => new Map(info.players.map((q) => [q.id, draw(between(onPitch(q.path, f), p.moments.snap ?? p.start, p.moments.pull ?? p.end))])), [info, smooth]), mine = useMemo(() => new Map(info.players.filter((q) => from[q.id] !== undefined).map((q) => [q.id, draw(between(q.path, from[q.id], Infinity))])), [info, from, smooth]), shown = useMemo(() => new Map(info.players.map((q) => [q.id, everywhere(info, q, f)])), [info]), here = (id: string): Pt | null => board?.get(id) ?? at(shown.get(id)!, t, 9);
  return <svg class="replay2d" viewBox={`${x0} -2 ${w} ${f.width + 4}`} role="img" aria-label="Top-down view of the play">
    <rect x="0" y="0" width={f.length} height={f.width} fill="#3f7d4c" stroke="#fff" stroke-width=".2" />{[0, f.length - f.endzone].map((x) => <rect key={x} x={x} y="0" width={f.endzone} height={f.width} fill="#24604a" />)}
    {[f.endzone, f.length / 2, f.length - f.endzone].map((x) => <line key={x} x1={x} x2={x} y1="0" y2={f.width} stroke="#fff" stroke-width=".18" />)}{info.los !== null && <line x1={info.los} x2={info.los} y1="0" y2={f.width} stroke="#f2c500" stroke-width=".2" />}
    {info.players.filter((q) => routes === 'all' || (routes === 'offence' && (q.side === p.offense || q.id === sel))).flatMap((q) => parts(lines.get(q.id) ?? [], q).map(({ lost, line }, i) => <polyline key={`${q.id}${i}`} points={line.map((s) => `${s.x.toFixed(2)},${Y(s.y).toFixed(2)}`).join(' ')} fill="none" stroke-dasharray={lost ? '.3 .5' : undefined} stroke={q.side === 'us' ? '#ffc3a8' : '#c0d6ff'} stroke-width={q.id === sel ? 0.4 : 0.18} opacity={!sel || q.id === sel ? 0.95 : 0.4} />))}
    {info.players.filter((q) => from[q.id] !== undefined).map((q) => <polyline key={`w${q.id}`} points={(mine.get(q.id) ?? []).map((s) => `${s.x.toFixed(2)},${Y(s.y).toFixed(2)}`).join(' ')} fill="none" stroke="#ff6fdc" stroke-width=".32" />)}
    {space && spaceAt(info, t, board ?? undefined).map((g) => { const a = here(g.id)!, b = here(g.near)!, x = (a.x + b.x) / 2, y = (Y(a.y) + Y(b.y)) / 2; return <g key={g.id}><line x1={a.x} y1={Y(a.y)} x2={b.x} y2={Y(b.y)} stroke={g.yards >= 4 ? '#8cf0a8' : g.yards < 2 ? '#ff8a6e' : '#ffd84d'} stroke-width=".22" /><text x={x} y={y - 1.15} text-anchor="middle" font-size="1.15" font-weight="700" fill="#fff" stroke="#17352a" stroke-width=".3" paint-order="stroke">{g.yards.toFixed(1)}</text></g>; })}
    {info.players.map((q) => { const s = here(q.id), lost = !board?.has(q.id) && isUnseen(q, t), c = q.side === 'us' ? '#d9480f' : '#2563c9'; return s && <g key={q.id}><circle cx={s.x} cy={Y(s.y)} r=".95" fill={lost ? '#1c2a25' : c} stroke={q.id === sel ? '#f2c500' : lost ? c : '#fff'} stroke-width={q.id === sel ? 0.4 : lost ? 0.3 : 0.14} /><text x={s.x} y={Y(s.y) + 0.37} text-anchor="middle" font-size="1.02" font-weight="700" fill="#fff">{who(proj, q.id)?.number || '?'}</text></g>; })}
    {ball && <ellipse cx={ball.x} cy={Y(ball.y) - 0.25 * ball.z} rx=".48" ry=".3" fill="#6b3416" stroke="#fff" stroke-width=".12" />}
  </svg>;
}
