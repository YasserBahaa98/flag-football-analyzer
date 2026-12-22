import { useEffect, useState } from 'preact/hooks';
import { teamStats } from '../core/analyze';
import { teamFocus } from '../core/coach';
import { allInfos } from '../core/export';
import { FIELDS } from '../core/types';
import { f1, pct, PlayLinks, Stat } from './bits';
import { edit, go, href, openProject, teamHasWork, useStore } from './store';

export function Home() {
  const proj = useStore(), [has, setHas] = useState(false);
  useEffect(() => { void teamHasWork().then(setHas); }, [proj.id]);
  if (!proj.games.length) return <Welcome />;
  const infos = allInfos(proj), s = teamStats(proj, infos, 'us'), focus = teamFocus(proj, infos);
  return (
    <>
      <div class="top"><div><h1>{proj.teamName}</h1><p class="muted">{proj.games.length} {proj.games.length === 1 ? 'game' : 'games'}, {proj.plays.length} plays</p></div>
        <div class="row"><a class="btn go" href={href('film')}>Open the film room</a>{proj.id === 'demo' && has && <button class="btn" onClick={() => openProject('team')}>Open my team</button>}</div></div>
      <div class="stack l">
        <div class="stats"><Stat v={pct(s.wins, s.judged)} label="of our plays worked" /><Stat v={f1(s.yards)} label="yards per play" /><Stat v={pct(s.completions, s.passes.length)} label="passes completed" /><Stat v={s.touchdowns} label="touchdowns" /><Stat v={s.interceptions} label="interceptions" /></div>
        <div class="split">
          <section class="panel"><h2 style="margin-bottom:12px">Work on this next</h2>{focus.length ? focus.slice(0, 3).map((f) => <div class="focus" key={f.title}><h3>{f.title}</h3><p>{f.why}</p><PlayLinks proj={proj} plays={f.plays} max={4} /></div>) : <p class="muted">Tag more plays and the app will point out what to work on.</p>}
            {focus.length > 0 && <p style="margin-top:14px"><a href={href('practice')}>Turn this into a practice plan</a></p>}</section>
          <section class="panel"><h2 style="margin-bottom:8px">Games</h2><table><tbody>{[...proj.games].reverse().map((g) => { const l = proj.plays.filter((p) => p.gameId === g.id), tagged = l.filter((p) => p.result).length; return <tr class="pick" key={g.id} onClick={() => go('film', { game: g.id })}><td><a href={href('film', { game: g.id })}>{g.name}</a><div class="small muted">{new Date(`${g.date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</div></td><td class="num">{l.length} plays<div class="small muted">{tagged} tagged</div></td></tr>; })}</tbody></table></section>
        </div>
      </div>
    </>
  );
}

function Welcome() {
  const proj = useStore(), key = Object.entries(FIELDS).find(([, f]) => JSON.stringify(f.field) === JSON.stringify(proj.field))?.[0] ?? 'custom';
  const steps = [['Film from the side', 'Phone sideways, as high as you safely can, with every player in the picture. Turning to follow the play is fine. Stay in one spot and do not cut the video.'], ['Choose the video', 'The app finds the plays, follows the players and builds a 3D replay of each one by itself.'], ['Check and name', 'Say which team is yours and who is who. Tag results, and fix anything the app got wrong.'], ['Learn from it', 'Watch in 3D, see each player\'s focus areas and send everyone their own report.']];
  return (
    <div class="stack l" style="max-width:980px">
      <div class="stack"><h1 style="font-size:3rem;max-width:22ch">See what really happened on every play</h1><p style="font-size:1.12rem">Turn game video into routes, speeds, 3D replays and clear things to practise. Free, no account, and your video never leaves this device.</p>
        <div class="row" style="margin-top:6px"><button class="btn go big" onClick={() => openProject('demo').then(() => go('replay'))}>Try the demo season</button><a class="btn big" href={href('film')}>Start with my own video</a></div></div>
      <ol class="panel" style="list-style:none;margin:0;display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">{steps.map(([t, d], i) => <li key={t}><h3><span style="color:var(--turf)">{i + 1}</span> {t}</h3><p class="small muted" style="margin-top:5px">{d}</p></li>)}</ol>
      <div class="panel stack"><h2>Your team</h2><div class="grid2" style="max-width:620px"><label class="f">Team name<input value={proj.teamName} onChange={(e) => { const v = e.currentTarget.value.trim(); if (v) edit((p) => { p.teamName = v; }); }} /></label>
        <label class="f">Field size<select value={key} onChange={(e) => { const f = FIELDS[e.currentTarget.value]; if (f) edit((p) => { p.field = { ...f.field }; }); }}>{Object.entries(FIELDS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}{key === 'custom' && <option value="custom">My own size</option>}</select></label></div>
        <label class="f" style="max-width:300px">Players on each side<select value={String(proj.size ?? 5)} onChange={(e) => { const v = Number(e.currentTarget.value); edit((p) => { p.size = v; }); }}>{[4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <details><summary>My field is a different size</summary><div class="grid3" style="max-width:620px;margin-top:10px">{([['length', 'Full length with end zones (yd)'], ['width', 'Width (yd)'], ['endzone', 'End zone depth (yd)']] as const).map(([k, l]) => <label class="f" key={k}>{l}<input type="number" min={k === 'endzone' ? 3 : 10} max="130" value={proj.field[k]} onChange={(e) => { const v = Number(e.currentTarget.value); if (v >= 3 && v <= 130) edit((p) => { p.field[k] = v; }); }} /></label>)}</div></details>
        <p class="small muted">Get everyone's agreement before filming, and a parent or guardian's for anyone under 18.</p></div>
    </div>
  );
}
