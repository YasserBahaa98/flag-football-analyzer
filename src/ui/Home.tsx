import { useEffect, useState } from 'preact/hooks';
import { teamStats, type PlayInfo } from '../core/analyze';
import { unchecked } from '../core/again';
import { teamFocus } from '../core/coach';
import { allInfos } from '../core/export';
import { FIELDS, type Project } from '../core/types';
import { f1, outcome, pct, PlayLinks, playTitle, Seg } from './bits';
import { Spark, Thumb } from './charts';
import { DropVideo } from './Film';
import { Icon, PlayIcon, type IconName } from './icons';
import scene from './scene.webp';
import { edit, go, href, openProject, teamHasWork, useStore } from './store';

const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** A play as a picture that opens its 3D replay. */
export const PlayCard = ({ proj, i, player }: { proj: Project; i: PlayInfo; player?: string }) => <a class="playcard" href={href('replay', { play: i.play.id, player })}><span style="position:relative;display:block"><Thumb proj={proj} info={i} focus={player} /><span class="cue"><PlayIcon s={17} /></span></span><span class="text"><b>{playTitle(proj, i.play)}</b><span class="small muted">{outcome(proj, i)}{proj.games.length > 1 && <span style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{proj.games.find((g) => g.id === i.play.gameId)?.name.replace(/^Demo: /, '')}</span>}</span></span></a>;

export function Home() {
  const proj = useStore(), [has, setHas] = useState(false), [show, setShow] = useState<'best' | 'look'>('best');
  useEffect(() => { void teamHasWork().then(setHas); }, [proj.id]);
  if (!proj.games.length) return <Welcome />;
  const games = [...proj.games].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')), last = games[games.length - 1];
  const infos = allInfos(proj), s = teamStats(proj, infos, 'us'), focus = teamFocus(proj, infos), per = games.map((g) => teamStats(proj, infos.filter((i) => i.play.gameId === g.id), 'us')), l = per[per.length - 1], count = proj.plays.filter((p) => p.gameId === last.id).length;
  const ours = infos.filter((i) => i.play.offense === 'us' && i.mapped && i.players.length > 0), ready = ours.filter((i) => i.play.result && !unchecked(i.play)), value = (i: PlayInfo) => (i.play.touchdown ? 100 : 0) + (i.gain ?? 0);
  const best = ready.filter((i) => i.success).sort((a, b) => value(b) - value(a)), look = ready.filter((i) => i.success === false || i.play.result === 'interception').sort((a, b) => Number(b.play.result === 'interception') - Number(a.play.result === 'interception') || value(a) - value(b));
  // Different plays come first, then repeats of the same one.
  const mixed = (l: PlayInfo[]) => { const seen = new Set<string>(), a: PlayInfo[] = [], b: PlayInfo[] = []; for (const i of l) { const k = i.play.call ?? i.play.id; (seen.has(k) ? b : a).push(i); seen.add(k); } return [...a, ...b]; };
  const cards = (ready.length ? mixed(show === 'best' ? best : look) : infos.filter((i) => i.mapped && i.players.length > 0)).slice(0, 6), first = infos.find((i) => i.play.gameId === last.id && i.mapped && i.players.length > 0);
  const line = (v: (t: typeof s) => number | undefined, unit: string, d = 0) => ({ v: per.map(v), label: `By game: ${per.map((t) => { const n = v(t); return n === undefined || !Number.isFinite(n) ? '–' : `${n.toFixed(d)}${unit}`; }).join(', ')}` });
  const tiles: [string | number, string, ReturnType<typeof line> | null][] = [[pct(s.wins, s.judged), 'of our plays worked', line((t) => (t.judged ? (t.wins / t.judged) * 100 : undefined), '%')], [f1(s.yards), 'yards per play', line((t) => t.yards, ' yd', 1)], [pct(s.completions, s.passes.length), 'passes completed', line((t) => (t.passes.length ? (t.completions / t.passes.length) * 100 : undefined), '%')], [s.touchdowns, 'touchdowns', line((t) => t.touchdowns, '')], [s.interceptions, 'interceptions', line((t) => t.interceptions, '')]];
  return (
    <>
      <div class="top"><div><h1>{proj.teamName}</h1><p class="muted">{proj.games.length} {proj.games.length === 1 ? 'game' : 'games'}, {proj.plays.length} plays</p></div>
        <div class="row">{proj.id === 'demo' && has && <button class="btn" onClick={() => openProject('team')}>Open my team</button>}<a class="btn" href={href('team')}><Icon n="team" />Team numbers</a><a class="btn go" href={href('film')}><Icon n="film" />Open the film room</a></div></div>
      <div class="stack l">
        <section class="hero" style={`background-image:url(${scene})`}><div><p class="small">Latest game{last.date && `, ${day(last.date)}`}</p><h2>{last.name}</h2>
          {l.judged > 0 ? <div class="score"><span><b class="num">{pct(l.wins, l.judged)}</b>plays worked</span><span><b class="num">{f1(l.yards)}</b>yards per play</span><span><b class="num">{l.touchdowns}</b>{l.touchdowns === 1 ? 'touchdown' : 'touchdowns'}</span></div> : <p>{count ? `${count} plays. Tag their results to see what worked.` : 'No plays yet. Open the video to get started.'}</p>}
          <div class="row" style="margin-top:4px">{first ? <><a class="btn flag big" href={href('replay', { play: first.play.id })}><PlayIcon s={20} />Watch in 3D</a><a class="btn big" href={href('film', { game: last.id })}>Film room</a></> : <a class="btn flag big" href={href('film', { game: last.id })}>Open the game</a>}</div></div></section>
        <div class="stats">{tiles.map(([v, label, sp]) => <div class="stat" key={label}><b class="num">{v}</b><span>{label}</span>{sp && <Spark {...sp} />}</div>)}</div>
        {cards.length > 0 && <section class="stack"><div class="row between"><h2>{ready.length ? 'Plays to watch together' : 'Your replays'}</h2>{ready.length > 0 && <Seg label="Which plays" value={show} options={[['best', 'Our best'], ['look', 'Worth another look']]} onChange={setShow} />}</div><div class="pcards">{cards.map((i) => <PlayCard key={i.play.id} proj={proj} i={i} />)}</div></section>}
        <div class="split">
          <section class="panel"><div class="row between" style="margin-bottom:12px"><h2>Work on this next</h2>{focus.length > 0 && <a class="btn sm" href={href('practice')}><Icon n="practice" s={18} />Make a practice plan</a>}</div>{focus.length ? focus.slice(0, 3).map((f) => <div class="focus" key={f.title}><h3>{f.title}</h3><p>{f.why}</p><PlayLinks proj={proj} plays={f.plays} max={4} /></div>) : <p class="muted">Tag more plays and the app will point out what to work on.</p>}</section>
          <section class="panel"><h2 style="margin-bottom:8px">Games</h2><table><tbody>{[...games].reverse().map((g) => { const p = proj.plays.filter((q) => q.gameId === g.id), tagged = p.filter((q) => q.result && !unchecked(q)).length; return <tr class="pick" key={g.id} onClick={() => go('film', { game: g.id })}><td><a href={href('film', { game: g.id })} style="font-weight:600">{g.name}</a><div class="small muted">{g.date ? day(g.date) : 'No date'}</div></td><td class="num" style="text-align:right">{p.length} plays<div class="small muted">{tagged} tagged</div></td><td style="width:26px;padding-right:0;color:var(--muted)"><Icon n="right" s={18} /></td></tr>; })}</tbody></table></section>
        </div>
      </div>
    </>
  );
}

function Welcome() {
  const proj = useStore(), key = Object.entries(FIELDS).find(([, f]) => JSON.stringify(f.field) === JSON.stringify(proj.field))?.[0] ?? 'custom';
  const steps: [IconName, string, string][] = [['film', 'Film from the side', 'Phone sideways, as high as you safely can, with every player in the picture. Turning to follow the play is fine. Stay in one spot and do not cut the video.'], ['upload', 'Choose the video', 'The app finds the plays, follows the players and builds a 3D replay of each one by itself.'], ['check', 'Check and name', 'Say which team is yours and who is who. Tag results, and fix anything the app got wrong.'], ['target', 'Learn from it', 'Watch in 3D, see each player\'s focus areas and send everyone their own report.']];
  const demo = () => openProject('demo').then(() => go('replay'));
  return (
    <div class="stack" style="gap:34px;padding-top:52px">
      <section class="welcome"><div class="stack" style="gap:18px"><h1>See what really happened on every play</h1><p style="font-size:1.18rem">Turn your game video into 3D replays, routes, speeds and clear things to practise. Free, no account, and your video never leaves this device.</p>
        <div class="row"><button class="btn go big" onClick={demo}>Try the demo season</button><a class="btn big" href={href('film')}>Start with my own video</a></div></div>
        <button class="shot" style="border:0;padding:0;cursor:pointer" onClick={demo} aria-label="Open the demo replay"><img src={scene} width="1500" height="840" alt="A 3D replay of a flag football play, with the running lines drawn on the grass" /><span class="cue btn flag big"><PlayIcon s={20} />Watch a replay</span></button></section>
      <ol class="howto">{steps.map(([ic, t, d], i) => <li class="panel" key={t}><Icon n={ic} s={30} /><h3>{i + 1}. {t}</h3><p class="small muted" style="margin-top:5px">{d}</p></li>)}</ol>
      <div class="split even" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))">
        <div class="panel stack"><h2>Your team</h2><div class="grid2"><label class="f">Team name<input value={proj.teamName} onChange={(e) => { const v = e.currentTarget.value.trim(); if (v) edit((p) => { p.teamName = v; }); }} /></label>
          <label class="f">Players on each side<select value={String(proj.size ?? 5)} onChange={(e) => { const v = Number(e.currentTarget.value); edit((p) => { p.size = v; }); }}>{[4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}</option>)}</select></label></div>
          <label class="f">Field size<select value={key} onChange={(e) => { const f = FIELDS[e.currentTarget.value]; if (f) edit((p) => { p.field = { ...f.field }; }); }}>{Object.entries(FIELDS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}{key === 'custom' && <option value="custom">My own size</option>}</select></label>
          <details><summary>My field is a different size</summary><div class="grid3" style="margin-top:10px">{([['length', 'Length with end zones (yd)'], ['width', 'Width (yd)'], ['endzone', 'End zone depth (yd)']] as const).map(([k, l]) => <label class="f" style="align-content:end" key={k}>{l}<input type="number" min={k === 'endzone' ? 3 : 10} max="130" value={proj.field[k]} onChange={(e) => { const v = Number(e.currentTarget.value); if (v >= 3 && v <= 130) edit((p) => { p.field[k] = v; }); }} /></label>)}</div></details>
          <p class="small muted">Get everyone's agreement before filming, and a parent or guardian's for anyone under 18.</p></div>
        <DropVideo /></div>
    </div>
  );
}
