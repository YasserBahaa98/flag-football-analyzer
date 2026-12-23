import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fieldMap, landmarks, onField, wellSpread } from '../core/homography';
import { playInfo } from '../core/analyze';
import { uid, RESULTS, type Drawing, type Game, type Mapping, type Moment, type Play, type Project, type Pt, type Result, type Side, type Track } from '../core/types';
import { cameraMoved, getEngine, grayFrame, packGray, suggestTracks, type Progress, type Shirts } from '../detect/client';
import { clock, Jersey, Modal, outcome, playNumber, playTitle, Seg, who } from './bits';
import { Thumb } from './charts';
import { Icon, PlayIcon } from './icons';
import { AutoBar, AutoNote, canAuto, flipPlay, sizeOf, startAuto, stopAuto, tookSnap, useJob } from './auto';
import { byHand, unchecked } from '../core/again';
import { gameFromFile, NEW_GAME, oldAutoName } from '../core/name';
import { trailAt, viewMap } from '../core/view';
import { canUndo, edit, editPlay, go, href, undo, useStore } from './store';
import { setSource, step, still, useSource, useTime, VideoSource, type Source } from './source';

type Tab = 'tag' | 'map' | 'track' | 'notes';
const COLOR = { us: '#ff7a3d', them: '#5b9bff', none: '#ffffff' };
const colorOf = (t: Track) => COLOR[t.side ?? 'none'];
const MOMENTS: [Moment, string, string][] = [['snap', 'Snap', 's'], ['throw', 'Throw', 't'], ['catch', 'Catch', 'c'], ['pull', 'Flag pull', 'f']];

/** Image position of a track at a time, or null when it is not being followed then. */
export function spot(t: Track, time: number): Pt | null {
  const p = t.points;
  if (!p.length || time < p[0].t - 0.2 || time > p[p.length - 1].t + 0.2) return null;
  const i = p.findIndex((q) => q.t >= time);
  if (i === 0) return p[0];
  if (i < 0) return p[p.length - 1];
  const a = p[i - 1], b = p[i], f = (time - a.t) / (b.t - a.t || 1);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

export function Film({ q }: { q: URLSearchParams }) {
  const proj = useStore();
  const game = proj.games.find((g) => g.id === q.get('game')) ?? proj.games.find((g) => g.id === proj.plays.find((p) => p.id === q.get('play'))?.gameId) ?? proj.games[proj.games.length - 1];
  const [adding, setAdding] = useState(false), [renaming, setRenaming] = useState(false);
  if (!game) return <><div class="top"><h1>Film room</h1></div><div class="stack" style="max-width:760px"><DropVideo /><p class="muted">Rather set up the game first? <button class="link" onClick={() => setAdding(true)}>Add a game</button>, then choose its video.</p></div>{adding && <GameForm onClose={() => setAdding(false)} />}</>;
  return (
    <>
      <div class="top"><h1>Film room</h1><div class="row">
        <label class="row small muted">Game <select class="in" style="width:auto;max-width:320px" value={game.id} onChange={(e) => go('film', { game: e.currentTarget.value })}>{proj.games.map((g) => <option value={g.id} key={g.id}>{g.name}</option>)}</select></label>
        <button class="btn sq" aria-label="Change the game's name or date" title="Change the game's name or date" onClick={() => setRenaming(true)}><Icon n="edit" s={18} /></button><button class="btn sq" data-tour="bin" aria-label="Delete this game" title="Delete this game" onClick={() => removeGame(proj, game)}><Icon n="bin" s={18} /></button><button class="btn" data-tour="add" onClick={() => setAdding(true)}><Icon n="plus" />Add a game</button></div></div>
      {adding && <GameForm onClose={() => setAdding(false)} />}{renaming && <GameForm game={game} onClose={() => setRenaming(false)} />}
      <Room key={game.id} proj={proj} game={game} playId={q.get('play') ?? undefined} at={q.get('t')} startTab={q.get('step') as Tab | null} />
    </>
  );
}

/** Deletes a game with everything that belongs to it. The video file itself is never touched. */
function removeGame(proj: Project, game: Game) {
  const plays = proj.plays.filter((p) => p.gameId === game.id), n = plays.length, own = plays.filter(byHand).length;
  if (!confirm(`Delete "${game.name}"${n ? ` with its ${n} ${n === 1 ? 'play' : 'plays'}${own ? `, ${own} of them with your own tags, names or notes` : ''}` : ''}?\n\nThis cannot be undone. Your video file is not touched.`)) return;
  stopAuto(game.id); setSource(game.id, null);
  edit((p) => { p.plays = p.plays.filter((q) => q.gameId !== game.id); p.games = p.games.filter((g) => g.id !== game.id); }); go('film');
}

/** A video chosen before its game exists. It is opened as soon as the new game's page appears. */
let waiting: { game: string; file: File } | null = null;
/** One step from a video file to a new game. */
export function DropVideo() {
  const [over, setOver] = useState(false), input = useRef<HTMLInputElement>(null);
  const take = (file?: File) => { if (!file) return; const id = uid(); waiting = { game: id, file }; edit((p) => { p.games.push({ id, ...gameFromFile(file.name), opponent: '', mappings: [] }); }); go('film', { game: id }); };
  return <div class={`drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer?.files[0]); }}>
    <Icon n="upload" s={40} /><h2>Drop your game video here</h2><p class="muted">The app finds the plays, follows the players and builds a 3D replay of each one. The video stays on this computer.</p>
    <input ref={input} type="file" accept="video/*,.mp4,.mov,.m4v,.webm" class="sr" aria-label="Choose a game video" onChange={(e) => take(e.currentTarget.files?.[0])} /><button class="btn go big" onClick={() => input.current?.click()}>Choose a video</button></div>;
}

function GameForm({ game, onClose }: { game?: Game; onClose: () => void }) {
  const [name, setName] = useState(game?.name ?? ''), [date, setDate] = useState(game?.date ?? '');
  return <Modal title={game ? 'Name and date' : 'Add a game'} onClose={onClose}><form class="stack" onSubmit={(e) => {
    e.preventDefault(); const n = name.trim();
    if (game) { edit((p) => { const g = p.games.find((q) => q.id === game.id)!; g.name = n || g.name; g.date = date; }); return onClose(); }
    const id = uid(); edit((p) => { p.games.push({ id, name: n || NEW_GAME, date, opponent: /^vs?\.? +(.+)/i.exec(n)?.[1] ?? '', mappings: [] }); }); onClose(); go('film', { game: id });
  }}>
    <label class="f">{game ? 'Name' : 'Name, such as "v Comets". Leave it empty to use the name of the video'}<input value={name} onInput={(e) => setName(e.currentTarget.value)} autofocus /></label>
    <label class="f">Day it was played (optional)<input type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} /></label>
    <div class="row"><button class="btn go">{game ? 'Save' : 'Add game'}</button><button type="button" class="btn" onClick={onClose}>Cancel</button></div>
  </form></Modal>;
}

export function OpenVideo({ game }: { game: Game }) {
  const [state, setState] = useState<'idle' | 'opening' | 'bad'>('idle'), [other, setOther] = useState<{ s: VideoSource; name: string } | null>(null), input = useRef<HTMLInputElement>(null), [auto, setAuto] = useState(true), proj = useStore(), fresh = !game.video && !proj.plays.some((p) => p.gameId === game.id);
  const use = (s: VideoSource, name: string) => { if (fresh && auto) void startAuto(game, s); edit((p) => { const g = p.games.find((q) => q.id === game.id)!; g.video = { name, duration: s.duration, aspect: s.aspect }; if (oldAutoName(g.name)) { const f = gameFromFile(name); g.name = f.name; g.date ||= f.date; } }); setSource(game.id, s); };
  const open = async (file?: File) => {
    if (!file) return;
    setState('opening');
    try {
      const s = await VideoSource.open(file);
      // Plays are stored as times in the video, so a different or trimmed file would show the wrong moments.
      if (game.video && Math.abs(game.video.duration - s.duration) > 1) { other?.s.dispose(); setOther({ s, name: file.name }); setState('idle'); return; }
      use(s, file.name);
    } catch { setState('bad'); }
  };
  useEffect(() => { if (waiting?.game === game.id) { const { file } = waiting; waiting = null; void open(file); } }, [game.id]);
  return (
    <div class="panel empty" data-tour="open" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void open(e.dataTransfer?.files[0]); }}><Icon n="film" s={44} />
      <h2>{game.video ? `Open "${game.video.name}" again` : 'Choose the game video'}</h2>
      <p>{game.video ? 'Browsers cannot keep videos open between visits. Your plays, tags and tracks are saved and will reappear.' : 'Pick a file or drop it here. The app finds the plays, follows the players and builds the 3D replays by itself. The video is read directly from your computer and is never uploaded.'}</p>
      {fresh && <div class="row" style="justify-content:center"><label class="row small">Players on each side <select class="in" style="width:auto" value={String(sizeOf(proj))} onChange={(e) => { const v = Number(e.currentTarget.value); edit((p) => { p.size = v; }); }}>{[4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}</option>)}</select></label><label class="check small"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.currentTarget.checked)} />Find the plays for me</label></div>}
      <input ref={input} type="file" accept="video/*,.mp4,.mov,.m4v,.webm" class="sr" aria-label="Choose video file" onChange={(e) => open(e.currentTarget.files?.[0])} />
      <button class="btn go big" disabled={state === 'opening'} onClick={() => input.current?.click()}>{state === 'opening' ? 'Opening…' : 'Choose video'}</button>
      {other && <div class="note warn" role="alert" style="text-align:left"><b>This looks like a different video.</b><br />"{other.name}" is {clock(other.s.duration)} long, but this game's video was {clock(game.video!.duration)}. Your plays would show at the wrong moments. Choose the original file, or <button class="link" onClick={() => use(other.s, other.name)}>use this one anyway</button>.</div>}
      {state === 'bad' && <div class="note err" role="alert" style="text-align:left"><b>This browser cannot read that video format.</b><br />iPhones often record in HEVC, which some browsers cannot open. Either open this page in Safari or Edge, or convert the file to MP4 (H.264) with a free tool such as HandBrake. For next time: iPhone Settings, Camera, Formats, Most Compatible.</div>}
    </div>
  );
}

/** Is this moment part of the play? A key moment outside it would leave the replay without anything to show. */
const within = (p: Play, t: number) => t >= p.start - 0.05 && t <= p.end + 0.05;
function useWithin(source: Source, p: Play) { const [on, set] = useState(true); useEffect(() => { const l = () => set(within(p, source.time)); l(); return source.listen(l); }, [source, p.id, p.start, p.end]); return on; }
/** Moments the play no longer reaches are dropped. */
const trim = (p: Play) => { for (const [k] of MOMENTS) if (p.moments[k] !== undefined && !within(p, p.moments[k]!)) delete p.moments[k]; };
function Room({ proj, game, playId, at, startTab }: { proj: Project; game: Game; playId?: string; at: string | null; startTab: Tab | null }) {
  const source = useSource(game.id, game.demo), busy = !!useJob(game.id)?.run;
  const plays = proj.plays.filter((p) => p.gameId === game.id).sort((a, b) => a.start - b.start);
  const play = plays.find((p) => p.id === playId);
  const [tab, setTab] = useState<Tab>(startTab ?? 'tag'), [sel, setSel] = useState<string | null>(null);
  const [pending, setPending] = useState<Pt | null>(null), [mode, setMode] = useState<'pick' | 'trace'>('pick'), [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<Drawing['kind'] | null>(null), [draft, setDraft] = useState<Pt[] | null>(null), [mark, setMark] = useState<number | null>(null), [whole, setWhole] = useState(!playId);
  const select = (p?: Play) => { setSel(null); setPending(null); setMark(null); go('film', { game: game.id, play: p?.id }); if (p && source) { source.pause(); void source.seek(p.start); } };

  useEffect(() => { if (source && play) void source.seek(at ? Number(at) : play.start); }, [source, playId, at]);

  useEffect(() => () => source?.pause(), [source]);
  useEffect(() => setWhole(!play), [play?.id]);
  // With a play chosen, the video stops where the play ends, and the play button starts it over. "Whole game" lets it run on.
  const only = play && !whole && mark === null ? play : undefined;
  useEffect(() => {
    if (!source || !only) return; let inside = source.time < only.end - 0.02;
    return source.listen(() => { const t = source.time; if (source.playing && inside && t >= only.end) { inside = false; source.pause(); void source.seek(only.end); } else if (t < only.end - 0.02) inside = true; else if (!source.playing) inside = false; });
  }, [source, only?.id, only?.end]);
  const toggle = () => { if (!source) return; if (source.playing) return source.pause(); if (only && Math.abs(source.time - only.end) < 0.06) void source.seek(only.start).then(() => source.play()); else source.play(); };

  const mapping = game.mappings.find((m) => m.id === play?.mappingId);
  const clickAt = (pt: Pt) => {
    if (!source) return;
    if (tab === 'map' && play) return setPending(pt);
    if (tab === 'track' && play && mode === 'trace' && sel) {
      const t = source.time;
      editPlay(play.id, (p) => {
        const k = p.tracks.find((q) => q.id === sel); if (!k) return;
        // A hand-placed point replaces AI points around it, since the AI was wrong there.
        k.points = [...k.points.filter((q) => Math.abs(q.t - t) > (q.by === 'hand' ? 0.05 : 0.24)), { t, ...pt, by: 'hand' as const }].sort((a, b) => a.t - b.t);
      });
      if (t < play.end - 0.05) { source.pause(); void source.seek(Math.min(play.end, t + 0.5)); }
    }
  };
  const start = () => { if (source) setMark(source.time); };
  const finish = () => {
    if (!source || mark === null) return;
    const [a, b] = [Math.min(mark, source.time), Math.max(mark, source.time)];
    if (b - a < 0.8) return;
    const last = plays[plays.length - 1], id = uid();
    edit((p) => { p.plays.push({ id, gameId: game.id, start: a, end: b, offense: last?.offense ?? 'us', dir: last?.dir ?? 1, moments: {}, mappingId: game.mappings[game.mappings.length - 1]?.id, passerId: last?.offense === 'us' ? last.passerId : undefined, tracks: [], drawings: [], comments: [] }); });
    setMark(null); setTab('tag'); go('film', { game: game.id, play: id });
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!source || (e.target as Element).closest?.('input,select,textarea,dialog,a') || (e.key === ' ' && (e.target as Element).closest?.('button'))) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); const id = undo(); if (id && id !== play?.id) select(plays.find((p) => p.id === id)); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === ' ') { e.preventDefault(); toggle(); }
      else if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); void step(source, (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 30 : 1)); }
      else if (k === '[') start(); else if (k === ']') finish();
      else if (play && tab === 'tag') { const m = MOMENTS.find((q) => q[2] === k); if (m && within(play, source.time)) editPlay(play.id, (p) => { p.moments[m[0]] = source.time; }); }
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });

  if (!source) return <OpenVideo game={game} />;
  const map = fieldMap(mapping), steps: [Tab, string, boolean][] = [['tag', 'Tag', !!play?.result && !unchecked(play)], ['map', 'Field', !!map], ['track', 'Players', !!play?.tracks.some((t) => t.playerId)], ['notes', 'Notes', !!play && play.comments.length + play.drawings.length > 0]];
  const at0 = play ? plays.indexOf(play) : -1;
  return (
    <div class="film">
      <div class="stack">
        <div class="stage" style={`--a:${source.aspect}`}>
          <Stage {...{ source, play, tab, sel, setSel, mode, pending, mapping, proj, zoom, tool, draft, setDraft, clickAt }} />
          <Controls {...{ source, plays, play, select, zoom, setZoom, mark, start, finish, cancel: () => setMark(null), whole, setWhole, toggle }} />
        </div>
        {!play && plays.length === 0 && !busy && <div class="note"><b>Cut the video into plays.</b> Press "Start of play" just before the snap and "End of play" after the flag pull. Shortcuts: <b>[</b> and <b>]</b>, space to play, arrow keys to step one frame.</div>}
        {!play && plays.length > 0 && !busy && <p class="small muted">Pick a play to tag it, name the players or watch it in 3D. To cut a new one, press "Start of play" just before the snap and "End of play" after the flag pull.</p>}
        {play && <PlayStrip {...{ proj, plays, play, select }} />}
      </div>
      <div class="aside">
        <AutoBar proj={proj} game={game} source={source} />
        {!play ? <PlayList {...{ proj, plays, select }} /> : <div class="panel" data-tour="play">
          <div class="row between" style="margin-bottom:12px;flex-wrap:nowrap"><div style="min-width:0"><h2>{playTitle(proj, play)}</h2><span class="small muted">{outcome(proj, playInfo(proj, play))}</span></div><div class="row" style="gap:5px;flex-wrap:nowrap"><button class="btn sq sm" style="width:34px" aria-label="Previous play" disabled={at0 < 1} onClick={() => select(plays[at0 - 1])}><Icon n="left" s={18} /></button><button class="btn sq sm" style="width:34px" aria-label="Next play" disabled={at0 >= plays.length - 1} onClick={() => select(plays[at0 + 1])}><Icon n="right" s={18} /></button>{playInfo(proj, play).mapped && play.tracks.length > 0 && !play.auto && <a class="btn sm go" href={href('replay', { play: play.id })}>Watch in 3D</a>}</div></div>
          <div class="steps" role="tablist">{steps.map(([k, l, ok]) => <button role="tab" key={k} data-tour={`tab-${k}`} aria-selected={tab === k} onClick={() => { setTab(k); setTool(null); setPending(null); }}>{l}{ok && <span class="ok" aria-label="done"> ✓</span>}</button>)}</div>
          {(tab === 'tag' || tab === 'track') && play.auto && <div style="margin-bottom:12px"><AutoNote game={game} play={play} source={source} /></div>}
          {tab === 'tag' && <TagStep {...{ proj, play, source, select }} />}
          {tab === 'map' && <MapStep {...{ proj, game, play, source, mapping, pending, setPending, next: () => setTab('track') }} />}
          {tab === 'track' && <TrackStep key={play.id} {...{ proj, game, play, source, mapping, sel, setSel, mode, setMode }} />}
          {tab === 'notes' && <NotesStep {...{ proj, play, source, tool, setTool }} />}
        </div>}
      </div>
    </div>
  );
}

/** Every play of the game, shown while none is chosen. */
function PlayList({ proj, plays, select }: { proj: Project; plays: Play[]; select: (p?: Play) => void }) {
  const [only, setOnly] = useState<'all' | 'us' | 'them'>('all'), l = plays.filter((p) => only === 'all' || p.offense === only), both = plays.some((p) => p.offense === 'us') && plays.some((p) => p.offense === 'them');
  return <div class="panel stack" data-tour="plays"><div class="row between"><h2>Plays</h2><span class="muted small">{plays.length} in this game</span></div>
    {both && <Seg label="Which plays" value={only} options={[['all', 'All'], ['us', 'Our ball'], ['them', 'Their ball']]} onChange={setOnly} />}
    {!plays.length && <p class="muted">No plays yet. They appear here as soon as they are found or cut.</p>}
    <div class="plist">{l.map((p) => { const i = playInfo(proj, p); return <button key={p.id} onClick={() => select(p)}><Thumb proj={proj} info={i} /><span class="g"><b class="num">{playNumber(proj, p)}</b> {p.call || 'Unnamed play'}<span class="muted small" style="display:block">{outcome(proj, i)}{p.tracks.length > 0 && !i.mapped ? ', not in yards' : ''}</span></span><span class={`dot ${p.offense}`} title={p.offense === 'us' ? 'Our ball' : 'Their ball'} /><span class="muted small num">{clock(p.start)}</span></button>; })}</div></div>;
}

/** The same plays in one row under the video, so the chosen play's panel keeps the full height. */
function PlayStrip({ proj, plays, play, select }: { proj: Project; plays: Play[]; play: Play; select: (p?: Play) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const b = box.current!, c = b.querySelector<HTMLElement>('[aria-current=true]'); if (c) b.scrollLeft = c.offsetLeft - b.offsetLeft - (b.clientWidth - c.offsetWidth) / 2; }, [play.id]);
  return <div class="strip"><button class="btn all" onClick={() => select()}>All plays<span>{plays.length} in this game</span></button>
    <div class="cardsx" ref={box}>{plays.map((p) => { const i = playInfo(proj, p); return <button key={p.id} aria-current={p.id === play.id} onClick={() => select(p)}><Thumb proj={proj} info={i} /><span class="t"><b><span class="num">{playNumber(proj, p)}</span> {p.call || 'Unnamed'}</b><span class="small muted">{outcome(proj, i)}</span></span></button>; })}</div></div>;
}

function Stage(o: { source: Source; play?: Play; tab: Tab; sel: string | null; setSel: (s: string | null) => void; mode: 'pick' | 'trace'; pending: Pt | null; mapping?: Mapping; proj: Project; zoom: number; tool: Drawing['kind'] | null; draft: Pt[] | null; setDraft: (p: Pt[] | null) => void; clickAt: (p: Pt) => void }) {
  const { source, play, tab, sel, mapping, proj } = o, host = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), view = useRef<HTMLDivElement>(null);
  const t = useTime(source), H = 1000 / source.aspect;
  useEffect(() => { source.el.classList.add('src'); host.current!.replaceChildren(source.el); }, [source]);
  useEffect(() => { const v = view.current!; v.scrollTo({ left: (v.scrollWidth - v.clientWidth) / 2, top: (v.scrollHeight - v.clientHeight) / 2 }); }, [o.zoom]);
  const point = (e: PointerEvent): Pt => { const r = svg.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  const map = fieldMap(mapping), f = proj.field, u = 1 / Math.sqrt(o.zoom);
  const line = (a: Pt, b: Pt) => {
    if (!map) return '';
    let d = '', pen = false;
    for (let i = 0; i <= 24; i++) {
      const w = { x: a.x + ((b.x - a.x) * i) / 24, y: a.y + ((b.y - a.y) * i) / 24 }, q = map.toImage(w), back = map.toField(q);
      if (q.x < -1 || q.x > 2 || q.y < -0.2 || q.y > 2 || !onField(back, f, 3)) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${(q.x * 1000).toFixed(1)} ${(q.y * H).toFixed(1)}`; pen = true;
    }
    return d;
  };
  // On a play the app made, the yard lines are drawn into the moving picture, so you can see whether they lie on the ground.
  const own = play?.view && (!map || play.cameraMoved) && tab === 'map' && t >= play.start - 0.4 && t <= play.end + 0.4 ? play.view : undefined, vm = own && viewMap(own);
  // Where the pitch is known, these are its own lines, so any mistake shows at once.
  const { x: ax, y: ay } = own?.at ?? { x: 0, y: 0 }, whole = own?.known?.x && own.known.y, [y0, y1] = own?.known?.y ? [0, f.width] : [ay - 14, ay + 14], xs = whole ? Array.from({ length: Math.floor(f.length / 5) + 1 }, (_, i) => i * 5) : Array.from({ length: 13 }, (_, i) => ax + (i - 6) * 5), [x0, x1] = whole ? [0, f.length] : [ax - 30, ax + 30];
  const ruler = !vm ? [] : [...xs.filter((x) => x !== ax).map((x) => [{ x, y: y0 }, { x, y: y1 }, false] as const), [{ x: ax, y: y0 }, { x: ax, y: y1 }, true] as const, ...[y0, y1].map((y) => [{ x: x0, y }, { x: x1, y }, false] as const)].map(([a, b, main]) => {
    let d = '', pen = false; for (let i = 0; i <= 40; i++) { const q = vm.toImage({ x: a.x + ((b.x - a.x) * i) / 40, y: a.y + ((b.y - a.y) * i) / 40 }, t); if (!q || q.x < -0.5 || q.x > 1.5 || q.y > 1.6) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${(q.x * 1000).toFixed(1)} ${(q.y * H).toFixed(1)}`; pen = true; }
    return { d, main };
  });
  const grid = useMemo(() => !map ? [] : [...[0, f.endzone, f.length / 2, f.length - f.endzone, f.length].map((x) => line({ x, y: 0 }, { x, y: f.width })), line({ x: 0, y: 0 }, { x: f.length, y: 0 }), line({ x: 0, y: f.width }, { x: f.length, y: f.width })], [mapping && JSON.stringify(mapping.points), f, H]);
  const drawing = tab === 'notes' && o.tool, pick = tab === 'map' || (tab === 'track' && o.mode === 'trace' && sel);
  const shown = play && t >= play.start - 0.3 && t <= play.end + 0.3 ? play : undefined;
  return (
    <div class="view" ref={view}><div class="inner" style={{ width: `${o.zoom * 100}%` }}><div ref={host} />
      <svg ref={svg} class={`over ${pick || drawing ? 'cross' : ''}`} viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-label="Video overlay"
        onPointerDown={(e) => { if (drawing) { (e.currentTarget as Element).setPointerCapture(e.pointerId); o.setDraft([point(e)]); } }}
        onPointerMove={(e) => { if (drawing && o.draft) o.setDraft(o.tool === 'free' ? [...o.draft, point(e)] : [o.draft[0], point(e)]); }}
        onPointerUp={() => { if (drawing && o.draft && play) { const pts = o.draft, kind = o.tool!; if (pts.length > 1) editPlay(play.id, (p) => { p.drawings.push({ id: uid(), kind, pts, t: source.time }); }); o.setDraft(null); } }}
        onClick={(e) => { if (!drawing) o.clickAt(point(e as unknown as PointerEvent)); }}>
        {(tab === 'map' || (tab === 'track' && o.mode === 'trace')) && grid.map((d, i) => <path key={i} d={d} fill="none" stroke="#f2c500" stroke-width={1.6 * u} opacity={tab === 'map' ? 0.95 : 0.4} />)}
        {ruler.map((l, i) => <path key={`r${i}`} d={l.d} fill="none" stroke={l.main ? '#ffffff' : '#f2c500'} stroke-width={(l.main ? 2.6 : 1.4) * u} opacity=".85" />)}
        {tab === 'map' && mapping?.points.map((p, i) => <g key={i}><circle cx={p.img.x * 1000} cy={p.img.y * H} r={7 * u} fill="none" stroke="#fff" stroke-width={2 * u} /><text x={p.img.x * 1000 + 10 * u} y={p.img.y * H - 7 * u} fill="#fff" stroke="#0b1411" stroke-width={3 * u} paint-order="stroke" font-size={15 * u} font-weight="600">{i + 1}</text></g>)}
        {tab === 'map' && o.pending && <circle cx={o.pending.x * 1000} cy={o.pending.y * H} r={8 * u} fill="#f2c500" stroke="#0b1411" stroke-width={2 * u} />}
        {tab !== 'map' && shown?.tracks.map((k) => {
          const p = spot(k, t); if (!p) return null;
          const on = k.id === sel, trail = trailAt(k.points, !map || play!.cameraMoved ? play!.view : undefined, !!play!.cameraMoved, t), name = who(proj, k.playerId), label = name ? name.number || name.name.slice(0, 2) : '?';
          return <g key={k.id} style="cursor:pointer" onClick={(e) => { if (tab === 'track' && o.mode === 'pick') { e.stopPropagation(); o.setSel(k.id); } }}>
            <polyline points={trail.map((q) => `${q.x * 1000},${q.y * H}`).join(' ')} fill="none" stroke={colorOf(k)} stroke-width={2 * u} opacity=".8" />
            <ellipse cx={p.x * 1000} cy={p.y * H} rx={14 * u} ry={5 * u} fill={on ? '#f2c500' : 'transparent'} fill-opacity=".45" stroke={on ? '#f2c500' : colorOf(k)} stroke-width={(on ? 3.4 : 2.2) * u} />
            <text x={p.x * 1000} y={p.y * H + 18 * u} text-anchor="middle" font-size={13 * u} font-weight="600" fill="#fff" stroke="#0b1411" stroke-width={3 * u} paint-order="stroke">{label}</text></g>;
        })}
        {shown?.drawings.filter((d) => Math.abs(d.t - t) < 1.2 || tab === 'notes').map((d) => <Draw key={d.id} d={d} H={H} />)}
        {o.draft && o.draft.length > 1 && o.tool && <Draw d={{ id: '', kind: o.tool, pts: o.draft, t }} H={H} />}
      </svg></div></div>
  );
}

function Draw({ d, H }: { d: Drawing; H: number }) {
  const P = d.pts.map((p) => ({ x: p.x * 1000, y: p.y * H })), a = P[0], b = P[P.length - 1], s = { fill: 'none', stroke: '#f2c500', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;
  if (d.kind === 'circle') return <ellipse cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} rx={Math.abs(b.x - a.x) / 2} ry={Math.abs(b.y - a.y) / 2} {...s} />;
  if (d.kind === 'free') return <polyline points={P.map((p) => `${p.x},${p.y}`).join(' ')} {...s} />;
  const g = Math.atan2(b.y - a.y, b.x - a.x), w = (o: number) => `${b.x - 18 * Math.cos(g + o)} ${b.y - 18 * Math.sin(g + o)}`;
  return <path d={`M${a.x} ${a.y}L${b.x} ${b.y}M${w(0.5)}L${b.x} ${b.y}L${w(-0.5)}`} {...s} />;
}

function Controls({ source, plays, play, select, zoom, setZoom, mark, start, finish, cancel, whole, setWhole, toggle }: { cancel: () => void; whole: boolean; setWhole: (w: boolean) => void; toggle: () => void; source: Source; plays: Play[]; play?: Play; select: (p?: Play) => void; zoom: number; setZoom: (z: number) => void; mark: number | null; start: () => void; finish: () => void }) {
  const t = useTime(source), bar = useRef<HTMLDivElement>(null);
  const a = play && !whole ? Math.max(0, play.start - 0.5) : 0, b = play && !whole ? Math.min(source.duration, play.end + 0.5) : source.duration, X = (v: number) => `${((v - a) / (b - a)) * 100}%`;
  const scrub = (e: PointerEvent) => { const r = bar.current!.getBoundingClientRect(); source.pause(); void source.seek(a + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (b - a)); };
  return (
    <div class="ctrl">
      <div class="line" ref={bar} onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); scrub(e); }} onPointerMove={(e) => { if (e.buttons) scrub(e); }}>
        <div class="bar" />{plays.filter((p) => p.end > a && p.start < b).map((p) => <button key={p.id} class={`seg-play ${p.id === play?.id ? 'sel' : ''}`} style={{ left: X(Math.max(a, p.start)), width: `calc(${X(Math.min(b, p.end))} - ${X(Math.max(a, p.start))})` }} aria-label={`Play at ${clock(p.start)}`} onPointerDown={(e) => { if (whole) e.stopPropagation(); }} onClick={() => { if (whole) select(p); }} />)}
        {!whole && play && MOMENTS.map(([k, l]) => play.moments[k] !== undefined && <span class="mk" key={k} style={{ left: X(play.moments[k]!) }}><i>{l}</i></span>)}
        {mark !== null && <span class="mk" style={{ left: X(mark), background: '#f2c500' }}><i>Start</i></span>}
        <div class="head" style={{ left: X(t) }} />
      </div>
      <div class="row between">
        <div class="row">
          <button class="btn play" onClick={toggle} title={source.playing ? 'Pause (space)' : 'Play (space)'}><PlayIcon on={source.playing} s={21} /><span class="sr">{source.playing ? 'Pause' : 'Play'}</span></button>
          <button class="btn sq" onClick={() => step(source, -1)} aria-label="Back one frame" title="Back one frame (left arrow)"><Icon n="left" s={18} /></button><button class="btn sq" onClick={() => step(source, 1)} aria-label="Forward one frame" title="Forward one frame (right arrow)"><Icon n="right" s={18} /></button>
          <select class="btn" aria-label="Speed" value={String(source.rate)} onChange={(e) => { source.rate = Number(e.currentTarget.value); e.currentTarget.blur(); }}>{[0.25, 0.5, 1, 2].map((r) => <option value={r} key={r}>{r === 1 ? 'Normal speed' : r < 1 ? `Slow ${r}×` : `Fast ${r}×`}</option>)}</select>
          <span class="num" style="min-width:58px">{clock(t)}</span>
        </div>
        <div class="row">
          {play && <button class="btn" onClick={() => setWhole(!whole)}>{whole ? 'Only this play' : 'Whole game'}</button>}
          <button class="btn" aria-label="Zoom picture" onClick={() => setZoom(zoom === 1 ? 1.8 : zoom < 2 ? 3 : 1)}>Picture {zoom}×</button>
          {mark === null ? <button class="btn on" onClick={start}>Start of play</button> : <><button class="btn" onClick={cancel}>Cancel</button><button class="btn on" onClick={finish} disabled={Math.abs(t - mark) < 0.8}>End of play</button></>}
        </div>
      </div>
    </div>
  );
}

function Pick({ proj, side, value, onChange, label }: { proj: Project; side: Side; value?: string; onChange: (id?: string) => void; label: string }) {
  return <label class="f">{label}<select value={value ?? ''} onChange={(e) => {
    const v = e.currentTarget.value;
    if (v !== '+') return onChange(v || undefined);
    const number = prompt('Shirt number (or a short name)')?.trim();
    if (!number) { e.currentTarget.value = value ?? ''; return; }
    const id = uid();
    edit((p) => { p.players.push({ id, side, number: /^\d+$/.test(number) ? number : '', name: /^\d+$/.test(number) ? (side === 'us' ? `Player ${number}` : `Opponent ${number}`) : number }); }); onChange(id);
  }}><option value="">Not set</option>{value && !who(proj, value) && <option value={value}>Found by the app, not named</option>}{proj.players.filter((p) => p.side === side).map((p) => <option key={p.id} value={p.id}>{p.number ? `#${p.number} ` : ''}{p.name}</option>)}<option value="+">Add someone new…</option></select></label>;
}

function TagStep({ proj, play, source, select }: { proj: Project; play: Play; source: Source; select: (p?: Play) => void }) {
  const set = (fn: (p: Play) => void) => editPlay(play.id, fn), num = (v: string) => (v === '' ? undefined : Number(v));
  const uniq = (k: 'formation' | 'call' | 'look') => [...new Set(proj.plays.map((p) => p[k]).filter(Boolean))], def: Side = play.offense === 'us' ? 'them' : 'us', run = play.result === 'run';
  const info = playInfo(proj, play), inside = useWithin(source, play);
  return (
    <div class="stack">
      <div class="row between"><Seg label="Whose ball" value={play.offense} options={[['us', 'Our ball'], ['them', 'Their ball']]} onChange={(v) => set((p) => { if (p.offense === v) return; if (p.auto) flipPlay(p); else { p.offense = v; p.passerId = undefined; } p.targetId = p.pullerId = undefined; p.missedPullIds = []; })} />
        <Seg label="Direction of attack" value={String(play.dir)} options={[['-1', '← Going'], ['1', 'Going →']]} onChange={(v) => set((p) => { p.dir = Number(v) as 1 | -1; })} /></div>
      <div class="grid2"><label class="f">Down<select value={play.down ?? ''} onChange={(e) => { const v = num(e.currentTarget.value); set((p) => { p.down = v; }); }}><option value="">Not set</option>{[1, 2, 3, 4].map((d) => <option key={d} value={d}>{['1st', '2nd', '3rd', '4th'][d - 1]}</option>)}</select></label>
        <label class="f">Yards to go<input type="number" min="1" max="60" value={play.toGo ?? ''} onChange={(e) => { const v = num(e.currentTarget.value); set((p) => { p.toGo = v; }); }} /></label></div>
      <div class="grid2">{([['formation', 'Formation'], ['call', 'Play name']] as const).map(([k, l]) => <label class="f" key={k}>{l}<input list={`l-${k}`} value={play[k] ?? ''} onChange={(e) => { const v = e.currentTarget.value.trim() || undefined; set((p) => { p[k] = v; }); }} /><datalist id={`l-${k}`}>{uniq(k).map((v) => <option key={v} value={v} />)}</datalist></label>)}</div>
      <label class="f">What the defence showed<input list="l-look" placeholder="For example: One deep, Man, Blitz" value={play.look ?? ''} onChange={(e) => { const v = e.currentTarget.value.trim() || undefined; set((p) => { p.look = v; }); }} /><datalist id="l-look">{[...new Set([...uniq('look'), 'One deep', 'Two deep', 'No deep', 'Man', 'Blitz'])].map((v) => <option key={v} value={v} />)}</datalist></label>
      <div class="stack" style="gap:6px" data-tour="tag-ball"><b>Key moments</b><span class="small muted">{inside ? 'Step to the exact frame, then press the button or its letter.' : 'The video is outside this play now. Go back into the play to mark a moment.'}</span>
        <div class="grid2">{MOMENTS.map(([k, l, key]) => <div class="row" key={k} style="gap:4px;flex-wrap:nowrap"><button class={`btn sm ${play.moments[k] !== undefined ? 'on' : ''}`} style="flex:1" disabled={!inside} onClick={() => set((p) => { p.moments[k] = source.time; })}>{l} <span style="opacity:.7">({key.toUpperCase()})</span></button>
          {play.moments[k] !== undefined && <><button class="link small num" aria-label={`Go to ${l}`} onClick={() => source.seek(play.moments[k]!)}>{(play.moments[k]! - play.start).toFixed(1)}s</button><button class="link small" aria-label={`Clear ${l}`} onClick={() => set((p) => { delete p.moments[k]; })}>✕</button></>}</div>)}</div></div>
      <div class="grid2"><label class="f">Result<select value={play.result ?? ''} onChange={(e) => { const v = (e.currentTarget.value || undefined) as Result | undefined; set((p) => { p.result = v; }); }}><option value="">Not set</option>{Object.entries(RESULTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{unchecked(play) && <span class="small muted" data-read>Read by the app. <button type="button" class="link small" onClick={() => set((p) => { p.auto!.agreed = true; p.auto!.doubts = p.auto!.doubts.filter((k) => k !== 'ball'); })}>That's right</button></span>}</label>
        <label class="f">Yards gained<input type="number" value={play.gain ?? ''} placeholder={info.gain !== undefined ? `About ${info.gain}` : ''} onChange={(e) => { const v = num(e.currentTarget.value); set((p) => { p.gain = v; }); }} /></label></div>
      <label class="check"><input type="checkbox" checked={!!play.touchdown} onChange={(e) => { const v = e.currentTarget.checked; set((p) => { p.touchdown = v; }); }} />Touchdown</label>
      <div class="grid2" data-tour="tag-ball"><Pick proj={proj} side={play.offense} label="Passer" value={play.passerId} onChange={(v) => set((p) => { tookSnap(p, v); })} /><Pick proj={proj} side={play.offense} label={run ? 'Ball carrier' : 'Thrown to'} value={play.targetId} onChange={(v) => set((p) => { p.targetId = v; })} /></div>
      <Pick proj={proj} side={def} label="Flag pulled by" value={play.pullerId} onChange={(v) => set((p) => { p.pullerId = v; })} />
      <Pick proj={proj} side={def} label="Add a missed flag pull" value={undefined} onChange={(v) => v && set((p) => { p.missedPullIds = [...(p.missedPullIds ?? []), v]; })} />
      {!!play.missedPullIds?.length && <div class="row">{play.missedPullIds.map((id, i) => <button class="chip" key={i} onClick={() => set((p) => { p.missedPullIds!.splice(i, 1); })}>{who(proj, id)?.name ?? 'Unknown'} missed ✕</button>)}</div>}
      <details><summary>Change where this play starts or ends</summary><div class="row" style="margin-top:8px"><button class="btn sm" onClick={() => source.time < play.end - 0.8 && set((p) => { p.start = source.time; trim(p); })}>Start here</button><button class="btn sm" onClick={() => source.time > play.start + 0.8 && set((p) => { p.end = source.time; trim(p); })}>End here</button>
        <button class="btn sm risk" onClick={() => { if (confirm('Delete this play with its tags and tracks?')) { edit((p) => { p.plays = p.plays.filter((q) => q.id !== play.id); }); select(); } }}>Delete play</button></div></details>
    </div>
  );
}

function MapStep({ proj, game, play, source, mapping, pending, setPending, next }: { proj: Project; game: Game; play: Play; source: Source; mapping?: Mapping; pending: Pt | null; setPending: (p: Pt | null) => void; next: () => void }) {
  const f = proj.field, marks = landmarks(f), map = fieldMap(mapping), n = mapping?.points.length ?? 0, [xy, setXy] = useState({ x: '', y: '' });
  const newSpot = () => { const id = uid(); edit((p) => { const g = p.games.find((q) => q.id === game.id)!; g.mappings.push({ id, name: `Camera spot ${g.mappings.length + 1}`, points: [] }); p.plays.find((q) => q.id === play.id)!.mappingId = id; }); return id; };
  const add = (field: Pt) => {
    if (!pending) return;
    const id = mapping?.id ?? newSpot(), ref = source.demo ? undefined : packGray(grayFrame(source));
    edit((p) => { const m = p.games.find((g) => g.id === game.id)!.mappings.find((q) => q.id === id)!; m.points = [...m.points.filter((q) => Math.hypot(q.field.x - field.x, q.field.y - field.y) > 0.1), { img: pending, field }]; m.ref ??= ref; p.plays.forEach((q) => { if (q.mappingId === id) delete q.cameraMoved; }); });
    setPending(null);
  };
  const shared = proj.plays.filter((p) => p.mappingId && p.mappingId === mapping?.id).length, err = map?.checkError;
  return (
    <div class="stack">
      {play.view && !map && <div class="note"><b>The app worked out this field by itself</b>, from {play.view.method === 'lines' ? 'the painted lines' : 'how tall people look'}. The yellow lines are 5 yards apart and the white one is where the play started. They should lie flat on the ground and stay put as the camera moves. {play.view.method === 'lines' ? 'They should also run along the painted lines.' : ''}</div>}
      <p>{play.view ? 'If it is clearly wrong and the camera stood still, you can match' : 'Match'} at least 4 spots so the app can turn the picture into yards. Do this once each time the camera moves.</p>
      {game.mappings.length > 0 && <div class="row"><select class="in" style="width:auto;flex:1" aria-label="Camera spot" value={play.mappingId ?? ''} onChange={(e) => { const v = e.currentTarget.value || undefined; editPlay(play.id, (p) => { p.mappingId = v; delete p.cameraMoved; }); }}><option value="">Not mapped</option>{game.mappings.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.points.length} points)</option>)}</select><button class="btn" onClick={() => { newSpot(); setPending(null); }}>Camera moved: start again</button></div>}
      <div class={`note ${pending ? 'warn' : ''}`}>{!pending ? <><b>1.</b> Click a cone, corner or line crossing in the video. Use "Picture 1×" to zoom in.</> : <><b>2.</b> Now click the same spot on this field.</>}</div>
      <svg viewBox={`-3 -3.5 ${f.length + 6} ${f.width + 9.5}`} style="width:100%;display:block;background:#2f6b48;border-radius:6px" role="group" aria-label="Field diagram">
        <rect x="0" y="0" width={f.length} height={f.width} fill="#3c7f57" stroke="#fff" stroke-width=".3" />{[f.endzone, f.length / 2, f.length - f.endzone].map((x) => <line key={x} x1={x} x2={x} y1="0" y2={f.width} stroke="#fff" stroke-width=".3" />)}
        {[f.endzone + 5, f.length - f.endzone - 5].map((x) => <line key={x} x1={x} x2={x} y1="0" y2={f.width} stroke="#fff" stroke-width=".2" stroke-dasharray="1 .8" />)}
        {marks.map((m) => { const used = mapping?.points.findIndex((p) => Math.hypot(p.field.x - m.field.x, p.field.y - m.field.y) < 0.1) ?? -1; return (
          <g key={m.label} role="button" tabIndex={pending ? 0 : -1} aria-label={m.label} data-tip={m.label} style={{ cursor: pending ? 'pointer' : 'default' }} onClick={() => add(m.field)} onKeyDown={(e) => { if (e.key === 'Enter') add(m.field); }}>
            <circle cx={m.field.x} cy={f.width - m.field.y} r="2.3" fill="transparent" /><circle cx={m.field.x} cy={f.width - m.field.y} r="1.25" fill={used >= 0 ? '#f2c500' : pending ? '#fff' : '#b8d3c3'} stroke="#12211c" stroke-width=".2" />{used >= 0 && <text x={m.field.x} y={f.width - m.field.y + 0.6} text-anchor="middle" font-size="1.8" font-weight="700" fill="#12211c">{used + 1}</text>}</g>); })}
        <text x={f.length / 2} y={f.width + 4.4} text-anchor="middle" font-size="2.6" fill="#fff">Camera side (near sideline)</text>
      </svg>
      <details><summary>My cone is somewhere else</summary><div class="grid2" style="margin-top:8px"><label class="f">Yards from the left end line<input type="number" min="0" max={f.length} step="0.5" value={xy.x} onInput={(e) => setXy({ ...xy, x: e.currentTarget.value })} /></label><label class="f">Yards from the near sideline<input type="number" min="0" max={f.width} step="0.5" value={xy.y} onInput={(e) => setXy({ ...xy, y: e.currentTarget.value })} /></label></div>
        <button class="btn" style="margin-top:8px" disabled={!pending || xy.x === '' || xy.y === ''} onClick={() => { add({ x: Number(xy.x), y: Number(xy.y) }); setXy({ x: '', y: '' }); }}>Use these yards</button></details>
      {n > 0 && <div class="row between"><span>{n < 4 ? <><b class="num">{n}</b> of at least 4 spots matched</> : <><b class="num">{n}</b> spots matched</>}</span><button class="link" onClick={() => edit((p) => { p.games.find((g) => g.id === game.id)!.mappings.find((m) => m.id === mapping!.id)!.points.pop(); })}>Remove last</button></div>}
      {n >= 4 && !map && <div class="note err">These points are too close to one line. Add spots on both the near and far sidelines.</div>}
      {map && (err === null || err === undefined ? <div class="note warn">Mapped. Add a 5th spot so the app can check how accurate it is. The yellow lines should sit on the real lines.</div> : <div class={`note ${err > 1 ? 'err' : ''}`}><b>{err > 1 ? 'Something does not line up.' : 'Mapped and checked.'}</b> Points agree to within {err < 0.1 ? 'a tenth of a yard' : `about ${err.toFixed(1)} yards`}.{err > 1 && ' One point is probably matched to the wrong spot.'}</div>)}
      {map && <div class="row between"><span class="small muted">Used by {shared} {shared === 1 ? 'play' : 'plays'}</span><button class="btn go" onClick={next}>Next: players</button></div>}
      {n > 0 && n < 4 && wellSpread(marks.map((m) => m.field)) && <p class="small muted">Spread your points out: two on the near sideline and two on the far one is ideal.</p>}
    </div>
  );
}

function shirtsOf(proj: Project, game: Game): Shirts {
  const out: Shirts = {};
  for (const side of ['us', 'them'] as Side[]) {
    const c = proj.plays.filter((p) => p.gameId === game.id).flatMap((p) => p.tracks.filter((t) => t.side === side && t.playerId && t.color).map((t) => t.color!));
    if (c.length) out[side] = [0, 1, 2].map((k) => c.reduce((s, v) => s + v[k], 0) / c.length) as [number, number, number];
  }
  return out;
}

function TrackStep({ proj, game, play, source, mapping, sel, setSel, mode, setMode }: { proj: Project; game: Game; play: Play; source: Source; mapping?: Mapping; sel: string | null; setSel: (s: string | null) => void; mode: 'pick' | 'trace'; setMode: (m: 'pick' | 'trace') => void }) {
  const [prog, setProg] = useState<Progress | null>(null), [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null), [joining, setJoining] = useState(false), stop = useRef<AbortController | null>(null);
  const map = fieldMap(mapping), track = play.tracks.find((t) => t.id === sel), t = useTime(source), busy = !!useJob(game.id)?.run;
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (source.demo || play.cameraMoved !== undefined || !mapping?.ref) return;
    let live = true;
    cameraMoved(source, play, mapping.ref).then((m) => { if (live) editPlay(play.id, (p) => { p.cameraMoved = m; }); }).catch(() => undefined);
    return () => { live = false; };
  }, [play.id, mapping?.id]);

  const run = async () => {
    if (play.tracks.some((k) => k.playerId || k.points.some((q) => q.by === 'hand')) && !confirm('Keep the players you have named and replace only the unnamed AI suggestions?')) return;
    const ctl = new AbortController(); stop.current = ctl; setMsg(null); setProg({ stage: 'model', done: 0, total: 0 });
    try {
      const r = await suggestTracks({ source, play, map: play.cameraMoved ? null : map, field: proj.field, shirts: shirtsOf(proj, game), signal: ctl.signal, onProgress: setProg });
      editPlay(play.id, (p) => { p.tracks = [...p.tracks.filter((k) => k.playerId || k.points.some((q) => q.by === 'hand')), ...r.tracks]; });
      setMsg({ text: r.tracks.length ? `Found ${r.tracks.length} possible players${r.dropped ? ` and ignored ${r.dropped} people off the field` : ''}. Click each one in the video and choose who it is. Delete any that are wrong.` : 'No players found. Trace them by hand instead: choose "Trace a player".' });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg({ bad: true, text: `AI tracking did not work here (${(e as Error).message}). You can trace players by hand, and everything else still works. The first use needs an internet connection to fetch the 31 to 58 MB AI file.` });
    }
    setProg(null);
  };
  const patch = (fn: (k: Track, p: Play) => void) => editPlay(play.id, (p) => { const k = p.tracks.find((q) => q.id === sel); if (k) fn(k, p); });
  const add = () => { const id = uid(); editPlay(play.id, (p) => { p.tracks.push({ id, side: p.offense, points: [] }); }); setSel(id); setMode('trace'); source.pause(); void source.seek(play.start); };
  const pickTrack = (id: string) => { if (joining && track && id !== sel) { patch((k, p) => { const o = p.tracks.find((q) => q.id === id)!; const mine = k.points; k.points = [...mine, ...o.points.filter((q) => !mine.some((m) => Math.abs(m.t - q.t) < 0.1))].sort((a, b) => a.t - b.t); k.playerId ??= o.playerId; k.side ??= o.side; p.tracks = p.tracks.filter((q) => q.id !== id); }); setJoining(false); } else { setSel(id === sel ? null : id); setMode('pick'); } };
  const list = [...play.tracks].sort((a, b) => Number(!!b.playerId) - Number(!!a.playerId) || (a.side ?? 'z').localeCompare(b.side ?? 'z')), eng = getEngine();
  return (
    <div class="stack">
      {!map && !play.view && <div class="note warn">Map the field first if you want speeds and distances. Without it you can still follow players on the video.</div>}
      {play.cameraMoved && !play.view && <div class="note err"><b>The camera moved during this play, or since you mapped the field.</b> Yard measurements are hidden because they would be wrong. If it moved before the play, map the field again. <button class="link" onClick={() => editPlay(play.id, (p) => { p.cameraMoved = false; })}>The camera was still, measure anyway</button></div>}
      {prog ? <div class="stack" style="gap:6px" role="status"><b>{prog.stage === 'model' ? 'Getting the AI ready (first time only)' : `Looking for players: ${prog.done} of ${prog.total}`}</b><progress max={prog.total || 1} value={prog.total ? prog.done : undefined} /><div class="row between small muted"><span>{prog.stage === 'model' ? `${(prog.done / 1e6).toFixed(0)}${prog.total ? ` of ${(prog.total / 1e6).toFixed(0)}` : ''} MB` : prog.left !== undefined ? `About ${Math.ceil(prog.left)} seconds left` : ''}</span><button class="link" onClick={() => stop.current?.abort()}>Stop</button></div></div>
        : <div class="row">{map && !play.cameraMoved ? <button class="btn go" disabled={busy} onClick={run}>Find players with AI</button> : canAuto(source) ? !play.auto && <button class="btn go" disabled={busy} onClick={() => startAuto(game, source, play)}>Do it all for me</button> : <button class="btn go" disabled={busy} onClick={run}>Find players with AI</button>}<button class="btn" onClick={add}>Trace a player</button></div>}
      {msg && <div class={`note ${msg.bad ? 'err' : ''}`} role="status">{msg.text}</div>}
      {eng && !prog && <p class="small muted">AI is using your {eng.engine === 'gpu' ? 'graphics processor' : `processor (${eng.threads} ${eng.threads === 1 ? 'core' : 'cores'})`}.</p>}
      {track && <div class="note stack" style="gap:10px">
        {mode === 'trace' ? <><b>Click this player's feet in the video.</b><span>The video jumps ahead half a second after each click. {track.points.length} points so far.</span></> : <b>{who(proj, track.playerId)?.name ?? 'Unnamed player'}</b>}
        <div class="grid2"><label class="f">Team<select value={track.side ?? ''} onChange={(e) => { const v = (e.currentTarget.value || undefined) as Side | undefined; patch((k) => { k.side = v; k.playerId = undefined; }); }}><option value="">Not set</option><option value="us">{proj.teamName}</option><option value="them">{game.opponent || 'Opponent'}</option></select></label>
          {track.side ? <Pick proj={proj} side={track.side} label="Player" value={track.playerId} onChange={(v) => patch((k, p) => { p.tracks.forEach((q) => { if (q !== k && q.playerId === v) q.playerId = undefined; }); if (v && p.passerId === (k.playerId ?? k.id)) p.passerId = v; k.playerId = v; })} /> : <span />}</div>
        <div class="row">{mode === 'pick' ? <button class="btn sm" onClick={() => setMode('trace')}>Correct by clicking</button> : <button class="btn sm on" onClick={() => setMode('pick')}>Done clicking</button>}
          <button class={`btn sm ${joining ? 'on' : ''}`} onClick={() => setJoining(!joining)}>Join with…</button>
          <button class="btn sm" disabled={!track.points.some((q) => q.t < t) || !track.points.some((q) => q.t > t)} onClick={() => patch((k, p) => { p.tracks.push({ id: uid(), side: k.side, color: k.color, points: k.points.filter((q) => q.t > t) }); k.points = k.points.filter((q) => q.t <= t); })}>Split here</button>
          <button class="btn sm risk" onClick={() => { editPlay(play.id, (p) => { p.tracks = p.tracks.filter((k) => k.id !== sel); }); setSel(null); setMode('pick'); }}>Delete</button></div>
        {joining && <span>Now choose the other track for the same person from the list below.</span>}</div>}
      <div class="row between"><b>{play.tracks.length} tracks</b><span class="row">{play.tracks.some((k) => k.side) && <button class="link small" onClick={() => editPlay(play.id, (p) => { p.tracks.forEach((k) => { if (k.side && !k.playerId) k.side = k.side === 'us' ? 'them' : 'us'; if (k.off) k.off = k.off === 'us' ? 'them' : 'us'; }); })}>Swap teams (unnamed)</button>}<button class="link small" disabled={!canUndo()} onClick={undo}>Undo</button></span></div>
      <div class="plist">{list.map((k) => { const p = who(proj, k.playerId); return <button key={k.id} aria-current={k.id === sel} onClick={() => pickTrack(k.id)}><span class={`dot ${k.side ?? ''}`} /><span class="g">{p ? `${p.number ? `#${p.number} ` : ''}${p.name}` : <span class="muted">Who is this?</span>}</span><span class="muted small num">{k.points.length ? `${(k.points[k.points.length - 1].t - k.points[0].t).toFixed(1)}s` : 'empty'}</span></button>; })}</div>
      {play.tracks.some((k) => k.playerId) && <a class="btn go" href={href('replay', { play: play.id })}>Watch the replay</a>}
    </div>
  );
}

function Now({ source }: { source: Source }) { return <>{clock(useTime(source))}</>; }
function NotesStep({ proj, play, source, tool, setTool }: { proj: Project; play: Play; source: Source; tool: Drawing['kind'] | null; setTool: (t: Drawing['kind'] | null) => void }) {
  const [text, setText] = useState(''), [player, setPlayer] = useState<string | undefined>();
  const side = proj.players.filter((p) => p.side === 'us');
  return (
    <div class="stack l">
      <div class="stack"><h3>Draw on this frame</h3><div class="row">{([['arrow', 'Arrow'], ['circle', 'Circle'], ['free', 'Pen']] as const).map(([k, l]) => <button key={k} class={`btn ${tool === k ? 'on' : ''}`} onClick={() => { source.pause(); setTool(tool === k ? null : k); }}>{l}</button>)}{play.drawings.length > 0 && <button class="link" onClick={() => editPlay(play.id, (p) => { p.drawings.pop(); })}>Remove last</button>}</div><span class="small muted">Drag on the picture. Drawings show for about a second around this moment.</span></div>
      <form class="stack" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; const c = { id: uid(), t: source.time, text: text.trim(), playerId: player, still: still(source) }; editPlay(play.id, (p) => { p.comments.push(c); }); setText(''); }}>
        <h3>Leave a comment at <Now source={source} /></h3>
        <label class="f">For<select value={player ?? ''} onChange={(e) => setPlayer(e.currentTarget.value || undefined)}><option value="">The whole team</option>{side.map((p) => <option key={p.id} value={p.id}>{p.number ? `#${p.number} ` : ''}{p.name}</option>)}</select></label>
        <label class="f">Comment<textarea rows={3} value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder="What went well, or what to try next time" /></label>
        <button class="btn go" disabled={!text.trim()}>Save comment</button><span class="small muted">A still picture of this moment is saved with it and appears in the player's report.</span></form>
      {play.comments.map((c: { id: string; t: number; text: string; playerId?: string }) => <div key={c.id} class="row" style="align-items:start;flex-wrap:nowrap"><Jersey p={who(proj, c.playerId)} /><div style="flex:1"><b>{who(proj, c.playerId)?.name ?? 'Whole team'}</b> <button class="link small num" onClick={() => source.seek(c.t)}>{clock(c.t)}</button><p>{c.text}</p></div><button class="link small" aria-label="Delete comment" onClick={() => editPlay(play.id, (p) => { p.comments = p.comments.filter((q) => q.id !== c.id); })}>✕</button></div>)}
    </div>
  );
}
