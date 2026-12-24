// The automatic pass over a game video. It keeps going while you look at other pages.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { AutoRun, toPlay, type Skipped, type Step } from '../auto/run';
import type { Made } from '../auto/make';
import { viewMap } from '../core/view';
import { doneTo, findAgain, byHand, redo, sameBall, sofar, takeIn, waiting } from '../core/again';
import { advice } from '../core/advice';
import { care, failures, type Care } from '../core/care';
import type { Doubt, Game, Play, Project, Side } from '../core/types';
import { crowd, noBall, lines, type RunLog } from '../auto/log';
import { putBoard, settle } from '../core/scores';
import { clock, download } from './bits';
import { Icon } from './icons';
import { edit, editPlay, getProject, href, placeGame } from './store';
import { DemoSource, VideoSource, type Source } from './source';

type Job = { run?: { cancel(): void }; step?: Step; /** What came of reading only the score board. */ board?: string; done?: { made: number; skipped: Skipped[]; stopped?: boolean }; /** The replays made so far, while it goes on. */ found?: { n: number; first?: string }; error?: string; playId?: string; log?: RunLog };
const jobs = new Map<string, Job>(), subs = new Set<() => void>();
const set = (id: string, j: Job) => { jobs.set(id, j); subs.forEach((s) => s()); };
export function useJob(gameId: string): Job | undefined {
  const [, tick] = useState(0); useEffect(() => { const l = () => tick((n) => n + 1); subs.add(l); return () => { subs.delete(l); }; }, []); return jobs.get(gameId);
}
export const canAuto = (s: Source | null): s is VideoSource => s instanceof VideoSource && !(s instanceof DemoSource);
export const sizeOf = (p: Project) => p.size ?? 5;

/** A small picture of one player, so "which team is yours" can be answered at a glance. */
async function faces(s: VideoSource, m: Made): Promise<Partial<Record<Side, string>> | undefined> {
  const map = viewMap(m.view), c = document.createElement('canvas'), out: Partial<Record<Side, string>> = {}; await s.seek(m.snap); const [vw, vh] = s.size(); c.width = 120; c.height = 160;
  for (const off of [true, false]) {
    // The biggest player who stands clear of the others.
    const spots = m.tracks.map((k) => ({ k, p: k.points.reduce((a, b) => (Math.abs(b.t - m.snap) < Math.abs(a.t - m.snap) ? b : a)) })).filter((q) => Math.abs(q.p.t - m.snap) < 0.3).map((q) => { const f = map.toField(q.p, q.p.t), up = f && map.toImage({ x: f.x, y: f.y }, q.p.t, 1.88); return { ...q, tall: up ? q.p.y - up.y : 0 }; });
    const own = spots.filter((q) => q.k.offence === off && q.tall > 0.02 && q.p.y < 0.98).map((q) => ({ ...q, room: Math.min(1.2, ...spots.filter((o) => o !== q).map((o) => Math.hypot((o.p.x - q.p.x) * s.aspect, o.p.y - q.p.y) / q.tall)) })).sort((a, b) => b.room * b.tall ** 0.3 - a.room * a.tall ** 0.3)[0]; if (!own) return undefined;
    const h = own.tall * 1.2 * vh, w = h * 0.75; c.getContext('2d')!.drawImage(s.frame(), own.p.x * vw - w / 2, (own.p.y - own.tall * 1.12) * vh, w, h, 0, 0, 120, 160); out[off ? 'us' : 'them'] = c.toDataURL('image/jpeg', 0.75);
  }
  return out;
}

/** Changes which team is which on a play the app made. Players already named by hand stay as they are. */
export function flipPlay(p: Play) { const o = (s: Side): Side => (s === 'us' ? 'them' : 'us'); p.offense = o(p.offense); p.tracks.forEach((k) => { if (k.side && !k.playerId) k.side = o(k.side); if (k.off) k.off = o(k.off); }); if (!p.tracks.some((k) => k.id === p.passerId)) p.passerId = undefined; }
/** Someone says who took the snap, so it is no longer a guess. */
export function tookSnap(p: Play, id?: string) { p.passerId = id; if (p.auto) { p.auto.told = true; p.auto.doubts = p.auto.doubts.filter((k) => k !== 'passer'); } }
const swapGame = (id: string) => edit((p) => { const g = p.games.find((q) => q.id === id)!; const { us, them } = g.shirts ?? {}; g.shirts = { us: them, them: us }; g.faces = { us: g.faces?.them, them: g.faces?.us }; p.plays.filter((q) => q.gameId === id && q.auto && !q.tracks.some((k) => k.playerId)).forEach(flipPlay); });

/** Ends the work on a game that is being deleted. */
export function stopAuto(id: string) { const j = jobs.get(id); j?.run?.cancel(); jobs.delete(id); }

const opening = new Set<string>();
/** A second copy of the video to work on. Nothing when something is running already, also right after two quick clicks. */
async function second(game: Game, source: VideoSource): Promise<VideoSource | undefined> {
  if (jobs.get(game.id)?.run || opening.has(game.id)) return undefined; opening.add(game.id);
  try { return await VideoSource.open(source.file); } catch { set(game.id, { error: 'The video could not be opened a second time.' }); return undefined; } finally { opening.delete(game.id); }
}
/** Reads the score board of these plays and puts right what the score says about them. Says for the speed report how it went. */
async function scoreboard(game: Game, copy: VideoSource, /** Only this play, or all of them. */ only: string | undefined, signal: AbortSignal, home: () => Promise<Game | undefined>, onStep: (s: Step) => void) {
  const mine = await home(), plays = mine ? getProject().plays.filter((p) => p.gameId === game.id && p.auto && (!only || p.id === only)) : []; if (!plays.length) return undefined; onStep({ stage: 'board', done: 0, total: plays.length });
  const { readBoards } = await import('../board/client'), r = await readBoards(copy, plays, signal, (done, total) => onStep({ stage: 'board', done, total })); if (!await home()) return undefined;
  edit((p) => { for (const q of p.plays) { const b = r.boards.get(q.id); if (b) putBoard(q, b); } if (!only && r.boards.size) p.games.find((q) => q.id === game.id)!.board = true; settle(p, game.id); }); return { note: r.note, ms: r.ms };
}
/** Only the score board, for a game whose replays are there already. */
export async function readScores(game: Game, source: VideoSource) {
  const copy = await second(game, source); if (!copy) return;
  const proj = getProject(), stop = new AbortController(), run = { cancel: () => stop.abort() }, home = async () => (getProject().id === proj.id ? getProject().games.find((q) => q.id === game.id) : undefined); set(game.id, { run });
  const r = await scoreboard(game, copy, undefined, stop.signal, home, (step) => set(game.id, { run, step })).catch(() => undefined); copy.dispose(); set(game.id, { board: r?.note ?? 'stopped' });
}

/** Starts on a second copy of the video, so the one on screen stays yours. With a play, only that play is done again. With `again`, the whole video is gone through once more: new replays take the place of the old ones, except where someone has worked on them. `from` goes on where it was broken off. */
export async function startAuto(game: Game, source: VideoSource, play?: Play, again = false, from = 0) {
  const copy = await second(game, source); if (!copy) return;
  if (again && !from) edit((p) => redo(p, game.id), false);
  const proj = getProject(), found: { n: number; first?: string } = { n: 0 }, away = () => { if (document.hidden) run.log.hidden = true; };
  /** The game, as soon as its own team is open: you may be looking at the demo season meanwhile. Nothing if the game was deleted. */
  const home = async (): Promise<Game | undefined> => { while (getProject().id !== proj.id && !run.stopped) await new Promise((r) => setTimeout(r, 300)); return getProject().id === proj.id ? getProject().games.find((q) => q.id === game.id) : undefined; };
  const run: AutoRun = new AutoRun({
    source: copy, field: proj.field, size: sizeOf(proj), onStep: (step) => { const j = jobs.get(game.id); if (j?.run === run) set(game.id, { ...j, step }); },
    onPlay: async (m) => {
      // Stopped before this one could be put in its place: then nothing after it counts as done either.
      const g = await home(); if (!g) { if (run.stopped) throw new DOMException('Stopped', 'AbortError'); return; }
      const pics = m.colors && !g.faces ? await faces(copy, m).catch(() => undefined) : undefined; if (pics && !await home()) return; const made = toPlay(m, g);
      edit((p) => { const q = p.games.find((x) => x.id === game.id)!; if (m.colors && !q.shirts) { q.shirts = { us: m.colors.offence, them: m.colors.defence }; if (pics) q.faces = pics; } }, false);
      if (play) { editPlay(play.id, (p) => {
        const free = sameBall(p) && !p.auto?.agreed, agreed = p.auto?.agreed || (!!p.auto?.saw && !sameBall(p)), board = p.auto?.board, before = p.tracks, was = p.offense, snap = p.auto?.saw?.snap !== undefined && p.moments.snap === p.auto.saw.snap, mine = p.tracks.filter((k) => k.playerId || k.points.some((q) => q.by === 'hand')); p.tracks = [...mine, ...made.tracks]; p.view = made.view; p.auto = { ...made.auto!, ...(agreed && { agreed }), ...(board && { board }) }; p.offense = made.offense; p.dir = made.dir; p.losX = made.losX; p.passerId = p.passerId && mine.some((k) => k.playerId === p.passerId) ? p.passerId : made.passerId; if (snap) p.moments.snap = made.moments.snap; else p.moments.snap ??= made.moments.snap;
        // What the app read about the throw is replaced; what a person said about it stays.
        if (free) { p.result = made.result; p.targetId = made.targetId; p.moments.throw = made.moments.throw; p.moments.catch = made.moments.catch; } else findAgain(p, before, mine, made.tracks, { was, now: p.offense }, made.auto?.saw?.turned ? made.takerId ?? made.auto.saw.takerId : undefined);
      }); edit((p) => { placeGame(p, game.id); }, false); }
      // Plays you cut yourself are left alone.
      else edit((p) => { const n = takeIn(p.plays, made, waiting(p, game.id)); if (n) { p.plays = n; found.n++; found.first ??= made.id; placeGame(p, game.id); } }, again);
      const j = jobs.get(game.id); if (!play && j?.run === run) set(game.id, { ...j, found: { ...found } });
    },
    // A long video is done in stretches. Whatever is behind it stays, should the page be closed.
    onDone: async (until) => { if (!play && until < copy.duration && await home()) edit((p) => doneTo(p, game.id, until), again); },
  });
  set(game.id, { run, playId: play?.id }); const { log } = run; document.addEventListener('visibilitychange', away);
  try {
    const r = await run.run(play && { start: play.start, end: play.end }, from ? sofar(proj, game.id, from) : undefined);
    if (!play && await home()) edit((p) => doneTo(p, game.id), again);
    if (r.made || from) { const b = await scoreboard(game, copy, play?.id, run.signal, home, (step) => set(game.id, { run, step, playId: play?.id, found: play ? undefined : { ...found } })).catch(() => undefined); if (b) log.board = b; }
    // Going on where it was broken off, the replays from before count as well.
    set(game.id, { done: { made: play ? r.made : from ? getProject().plays.filter((p) => p.gameId === game.id && p.auto).length : found.n, skipped: r.skipped }, playId: play?.id, log });
  } catch (e) { set(game.id, (e as Error).name === 'AbortError' ? { done: { made: found.n, skipped: [], stopped: true }, playId: play?.id } : { error: log.error = (e as Error).message, playId: play?.id, log }); }
  document.removeEventListener('visibilitychange', away); copy.dispose();
}

const WHY: Record<Skipped['why'], string> = {
  short: 'The video cuts away, or the camera moved too fast to follow.', ground: 'The ground could not be worked out from the picture.',
  people: 'Too few players were in the picture.', calm: 'People were moving about, but it did not look like a snap.',
};
/** How long each step took, to look at or to send to whoever is improving the app. */
function Report({ log }: { log: RunLog }) {
  return <details style="margin-top:6px"><summary>Speed report</summary><table class="small" style="margin:6px 0"><tbody>{lines(log).map(([k, v]) => <tr key={k}><td class="muted" style="white-space:nowrap;vertical-align:top">{k}</td><td>{v}</td></tr>)}</tbody></table>
    <div class="row"><button class="btn sm" onClick={() => download('speed-report.json', JSON.stringify(log), 'application/json')}>Download the report</button><span class="small muted">Times, computer type and counts only. No video, pictures or names. It is only shared if you send it.</span></div></details>;
}
/** How hard the graphics card may work. It counts from the next search on. */
function CardLoad() {
  const [v, set] = useState(care());
  return <details class="small"><summary>Graphics card: {{ normal: 'normal', gentle: 'gentle', off: 'not used' }[v]}</summary><div class="stack" style="gap:6px;margin-top:6px">
    {([['normal', 'Normal', 'One piece of work at a time, with a rest after each. At most 80 % of the time.'], ['gentle', 'Gentle', 'Working at most half of the time, so it stays cooler and quieter. It takes longer.'], ['off', 'Do not use it for the search', 'The processor does the work. Much slower, and the ball may be left out.']] as [Care, string, string][]).map(([k, name, what]) => <label key={k} class="check"><input type="radio" name="card" checked={v === k} onChange={() => set(care(k))} /><span><b>{name}.</b> {what}</span></label>)}
    <span class="muted">The app takes longer rests when the card slows down, leaves it alone after two failures, and lets go of it when the search is done. A web page cannot read the temperature; the card watches that itself.{failures() > 1 ? ' It failed twice today, so the processor is used until you reload the page.' : ''}</span></div></details>;
}
/** A place in a long video, to the second. */
const place = (t: number) => clock(Math.floor(t)).slice(0, -2);
const left = (s?: number) => (s === undefined ? '' : s < 90 ? `About ${Math.max(5, Math.ceil(s / 5) * 5)} seconds left` : `About ${Math.ceil(s / 60)} minutes left`);
/** How to film a game so that the app can read it. */
export function FilmTips() {
  return <details class="small" style="text-align:left"><summary>How to film a game</summary><ul style="margin:6px 0 0;padding-left:18px">
    <li><b>All the players in the picture, all the time.</b> This matters most. Do not zoom in on the passer: the receivers and the catch are lost.</li>
    <li><b>From one spot at the side, near the middle of the field, as high as you safely can.</b> A stand or a tall tripod helps the app tell players apart.</li>
    <li><b>Turn the camera slowly</b> and do not walk with it. It does not have to follow the ball closely.</li>
    <li><b>Two clearly different shirt colours.</b> Bibs do the job.</li>
    <li><b>Some lines or cones in the picture,</b> so that the app can measure yards.</li>
    <li><b>Phone sideways, in 1080p or better.</b> The whole game in one video is best. On an iPhone, choose Settings, Camera, Formats, Most Compatible.</li></ul></details>;
}
/** Says why the replays of this video are worse than they could be. Nothing when it was filmed well. */
function Advise({ plays, size }: { plays: Play[]; size: number }) {
  const l = useMemo(() => advice(plays, size), [plays.length, size]); if (!l.length) return null;
  return <div class="note warn stack" role="status" style="gap:6px"><b>This video is hard to read, so check the replays with care.</b>
    {l.map((a) => <span key={a.kind}>{a.kind === 'cut off' ? `Only about ${a.seen} of the ${a.of} players were in the picture at the start of most plays. Throws to the others are missed. Next time, film from further away or zoom out.` : 'The shirts of the two teams look alike, so players may be on the wrong side and the wrong player may have the ball. Next time, bibs for one team would help.'}</span>)}<FilmTips /></div>;
}
export function AutoBar({ proj, game, source }: { proj: Project; game: Game; source: Source }) {
  const job = useJob(game.id), own = proj.plays.filter((p) => p.gameId === game.id && byHand(p)).length, plays = proj.plays.filter((p) => p.gameId === game.id && p.auto).sort((a, b) => a.start - b.start), s = job?.step, first = plays[0];
  if (!canAuto(source)) return null;
  const ask = plays.length > 0 && game.shirts && !game.teamKnown;
  return (
    <>
      {job?.run ? <div class="panel stack auto" role="status">
        <div class="row between"><b>{!s || s.stage === 'model' ? 'Getting the AI ready (a download the first time only)' : s.stage === 'search' ? `Looking for plays: ${place(s.done)} of ${place(s.total)}` : s.stage === 'board' ? 'Reading the score board' : job.playId ? 'Following the players on this play' : s.all === undefined ? `Building replay ${s.play} of ${s.plays}` : `Building the replays up to ${place(s.upTo!)} of ${place(source.duration)}`}</b><button class="btn sm" onClick={() => job.run!.cancel()}>Stop</button></div>
        <progress max={s?.all !== undefined ? 1 : s?.total || 1} value={s?.all ?? (s?.total ? s.done : undefined)} /><div class="row between small muted"><span>{s?.stage === 'model' && s.total ? `${(s.done / 1e6).toFixed(0)} of ${(s.total / 1e6).toFixed(0)} MB` : s?.all !== undefined && s.left === undefined ? 'The time left is known after the first replays' : left(s?.left)}</span><span>Keep this page open. You can use the rest of the app meanwhile.</span></div>
        {job.found?.first && !job.playId && <span><b>{job.found.n} {job.found.n === 1 ? 'replay is' : 'replays are'} ready so far.</b> <a href={href('replay', { play: job.found.first })}>Watch the first one</a></span>}</div>
        : job?.board ? <div class="note" role="status">{job.board.startsWith('read') ? <><b>The score board was read.</b> Catches that brought no points were put right, and the downs were filled in where they were empty.</> : job.board === 'no score board' ? 'No score board was found in this video, so nothing was changed.' : 'Reading the score board stopped, so nothing was changed.'}</div>
        : job?.error ? <div class="note err" role="alert"><b>The automatic part stopped.</b> {job.error}. The first use needs an internet connection to fetch the AI. <button class="link" onClick={() => (job.playId ? startAuto(game, source, proj.plays.find((p) => p.id === job.playId)) : startAuto(game, source, undefined, !!game.redo, game.searchedTo))}>Try again</button> You can also cut plays and follow players by hand.{job.log && <Report log={job.log} />}</div>
          : job?.done && job.playId ? (job.done.made ? null : <div class="note warn" role="status">This play could not be built. {job.done.skipped[0] ? WHY[job.done.skipped[0].why] : ''}</div>)
          : job?.done ? <div class="note" role="status">{job.done.made ? <><b>{job.done.made} {job.done.made === 1 ? 'replay is' : 'replays are'} ready.</b> {first && <a href={href('replay', { play: first.id })}>Watch the first one</a>}</> : job.done.stopped ? <>Stopped.{!plays.length && !game.searchedTo && <> <button class="link" onClick={() => startAuto(game, source)}>Start again</button></>}</> : job.log && job.log.beats.length > 4 && crowd(job.log) < 4 ? <><b>The AI saw hardly anyone in this video.</b> If you can see the players clearly yourself, something went wrong in the app. The speed report below shows what.</>
            : <><b>No plays could be built from this video.</b> It works best filmed from the side with all the players in the picture. You can cut plays by hand under the video.</>}
            {job.done.skipped.length > 0 && <details style="margin-top:6px"><summary>{job.done.skipped.length} other {job.done.skipped.length === 1 ? 'stretch was' : 'stretches were'} looked at and left out</summary><p class="small muted">If one of these is a real play, mark its start and end yourself, then press "Do it all for me" under Players.</p>{job.done.skipped.map((p) => <div key={p.start}><button class="link num" onClick={() => { source.pause(); void source.seek(p.start); }}>{clock(p.start)}</button> {WHY[p.why]}</div>)}</details>}{job.done.made > 0 && job.log && noBall(job.log) && <p class="small"><b>The ball could not be looked for all the way.</b> {/too long without/.test(job.log.ball!.note) ? 'It needs a graphics card, and none could be used here.' : /by jumping/.test(job.log.ball!.note) ? 'This video can only be read by jumping about in it, which is too slow for that.' : 'Something went wrong in the app.'} Without it, the replays show who probably had the ball, and throws have to be marked by hand. The speed report below says what happened.</p>}{job.log && <Report log={job.log} />}</div>
            : !game.searched && !plays.length && !game.searchedTo ? <div class="panel stack"><b>The app can find the plays and build the 3D replays by itself.</b><button class="btn go" onClick={() => startAuto(game, source)}>Find plays for me</button></div> : null}
      {!job?.run && !!game.searchedTo && <div class="panel stack"><b>The plays up to {place(game.searchedTo)} of {place(source.duration)} are done.</b><span class="small muted">The search was broken off there.</span><div class="row"><button class="btn go" onClick={() => startAuto(game, source, undefined, !!game.redo, game.searchedTo)}>Go on from there</button></div></div>}
      {!job?.playId && <Advise plays={plays} size={sizeOf(proj)} />}
      {!job?.run && <CardLoad />}
      {!job?.run && plays.length > 0 && <div class="row">{!game.board && <button class="btn sm" title="If the video shows the score, the app can use it to tell drops from catches" onClick={() => readScores(game, source)}>Read the score board</button>}<button class="btn sm" data-tour="again" onClick={() => { if (confirm(`Go through the whole video again?\n\nNew replays take the place of the old ones.${own ? ` The ${own} ${own === 1 ? 'play' : 'plays'} you tagged, named or marked yourself will stay as ${own === 1 ? 'it is' : 'they are'}.` : ''}`)) void startAuto(game, source, undefined, true); }}><Icon n="repeat" s={16} />Go through the video again</button><span class="small muted">Useful after the app has been improved.</span></div>}
      {ask && <div class="panel stack"><b>Which team is {proj.teamName}?</b><div class="row">{(['us', 'them'] as Side[]).map((k) => <button key={k} class="btn team-pick" onClick={() => { if (k === 'them') swapGame(game.id); edit((p) => { p.games.find((g) => g.id === game.id)!.teamKnown = true; }, false); }} aria-label={k === 'us' ? 'First team' : 'Second team'}>{game.faces?.[k] && <img src={game.faces[k]} alt="" width="60" height="80" />}<i style={{ background: `rgb(${game.shirts![k]?.map(Math.round).join(',')})` }} />These shirts</button>)}</div></div>}
    </>
  );
}

export const DOUBT: Record<Doubt, string> = {
  snap: 'The exact moment of the snap. If it is off, step to the right frame and press Snap.',
  passer: 'Who took the snap. Choose the passer under Tag, or click them in the replay and press "Took the snap".',
  teams: 'Who is on which team. The shirts looked alike, so players were split by where they lined up.',
  way: 'Which way the offence was going. Change it with the arrows below if it is wrong.',
  yards: 'Where on the pitch it was. The painted lines did not show it all, so the place is worked out from the other plays and from where everyone fits on the pitch. Without any lines, distances can be off too.',
  ball: 'The ball. No throw was seen, or it is not certain that it was read right. Check it in the replay under The ball.',
  people: 'Players. Someone may be missing, or somebody who is not playing, such as a referee, may be counted.',
};
/** How the app knows where on the pitch a play was. */
export const placed = (p: Play) => { const k = p.view?.known, l = [k?.x, k?.y]; return l.every((h) => h === 'paint' || h === 'camera') ? 'Where on the pitch it was comes from the painted lines.' : l.every(Boolean) ? 'Where on the pitch it was is worked out from all the plays together.' : 'Where on the pitch it was is a guess: the lines did not show it.'; };
export function AutoNote({ game, play, source }: { game: Game; play: Play; source: Source }) {
  const job = useJob(game.id); if (!play.auto) return null; const d = play.auto.doubts;
  return <div class={`note ${d.length ? 'warn' : ''} stack`} style="gap:6px"><b>{d.length ? 'Made by the app. Worth checking:' : 'Made by the app.'}</b>{d.length > 0 && <ul style="margin:0;padding-left:18px">{d.map((k) => <li key={k}>{DOUBT[k]}</li>)}</ul>}
    <span class="small muted">{placed(play)}</span>
    <div class="row"><a class="btn sm go" href={href('replay', { play: play.id })}>Watch the replay</a>{d.length > 0 && <button class="btn sm" onClick={() => editPlay(play.id, (p) => { p.auto!.doubts = []; })}>Looks right</button>}{canAuto(source) && !job?.run && <button class="btn sm" onClick={() => { if (confirm('Follow the players on this play again? Players you have named are kept.')) void startAuto(game, source, play); }}>Do this play again</button>}</div></div>;
}
