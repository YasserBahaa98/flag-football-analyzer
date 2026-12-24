import { useState } from 'preact/hooks';
import { playInfo, playerStats, mean, type PlayInfo } from '../core/analyze';
import { playerFocus, strengths, type Focus } from '../core/coach';
import { giveName } from '../core/again';
import { allInfos } from '../core/export';
import { uid, type Player, type Project } from '../core/types';
import { clock, f1, Jersey, Modal, PlayLinks, playTitle, Stat } from './bits';
import { Thumb, Trend } from './charts';
import { Icon } from './icons';
import { edit, go, href, useStore } from './store';

export const FocusList = ({ proj, items, player }: { proj: Project; items: Focus[]; player?: string }) => <>{items.map((f) => (
  <div class="focus" key={f.title}><div class="row"><h3>{f.title}</h3>{f.small && <span class="chip">Few plays so far</span>}</div><p>{f.why}</p><PlayLinks proj={proj} plays={f.plays} player={player} />
    <details><summary><b>Drill: {f.drill.name}</b> ({f.drill.minutes} min)</summary><p style="margin-top:4px">{f.drill.how}</p></details></div>))}</>;

export function Players({ q }: { q: URLSearchParams }) {
  const proj = useStore(), [form, setForm] = useState<Player | 'new' | null>(null), p = proj.players.find((k) => k.id === q.get('id'));
  const us = proj.players.filter((k) => k.side === 'us').sort((a, b) => Number(a.number) - Number(b.number)), infos = allInfos(proj);
  if (p) return <Profile proj={proj} p={p} infos={infos} />;
  return (
    <>
      <div class="top"><div><h1>Players</h1><p class="muted">Pick someone to see their numbers, routes and what to work on.</p></div><button class="btn go" data-tour="add-player" onClick={() => setForm('new')}><Icon n="plus" />Add a player</button></div>
      {form && <PlayerForm player={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
      {!us.length ? <div class="panel empty"><h2>Build your roster</h2><p>Add your players here, or as you tag plays in the film room. Shirt numbers alone are enough.</p><button class="btn go" onClick={() => setForm('new')}>Add a player</button></div>
        : <div class="cards">{us.map((k, i) => { const s = playerStats(proj, infos, k.id), focus = playerFocus(proj, infos, k.id, s)[0]; return (
          <a class="panel pcard" key={k.id} data-tour={i ? undefined : 'player'} href={href('players', { id: k.id })}><div class="in-card"><div class="row" style="flex-wrap:nowrap"><Jersey p={k} /><div style="min-width:0"><h3>{k.name}</h3><span class="small muted">{k.position || 'No position'}, {s.plays} plays</span></div></div>
            {s.plays > 0 && <div class="mini">{headline(s).map(([v, l]) => <div key={l}><b class="num">{v}</b><span>{l}</span></div>)}</div>}
            <p class="small">{focus ? <><b>Next:</b> {focus.title}</> : <span class="muted">{s.plays ? 'Nothing stands out to fix yet.' : 'Not in any plays yet.'}</span>}</p></div>{s.seen[0] ? <Thumb proj={proj} info={(s.byRoute[0]?.runs[0] ?? s.seen[0]).i} focus={k.id} /> : <span class="field" />}</a>); })}</div>}
    </>
  );
}

/** The two or three numbers that say most about this player. */
const headline = (s: ReturnType<typeof playerStats>): [string, string][] => ([
  s.passes.length > 0 && [`${s.passComplete}/${s.passes.length}`, 'completed'], s.targets.length > 0 && [`${s.catches.length}/${s.targets.length}`, 'caught'], s.pulls.length + s.missed.length > 0 && [`${s.pulls.length}/${s.pulls.length + s.missed.length}`, 'flag pulls'], s.seen.length > 0 && [f1(s.top), 'mph top'],
].filter(Boolean) as [string, string][]).slice(0, 3);

function PlayerForm({ player, onClose }: { player?: Player; onClose: () => void }) {
  const [v, set] = useState({ name: player?.name ?? '', number: player?.number ?? '', position: player?.position ?? '' });
  return <Modal title={player ? 'Edit player' : 'Add a player'} onClose={onClose}><form class="stack" onSubmit={(e) => {
    e.preventDefault(); const name = v.name.trim() || `Player ${v.number}`;
    edit((p) => { const old = player && p.players.find((k) => k.id === player.id); if (old) Object.assign(old, v, { name }); else p.players.push({ id: uid(), side: 'us', ...v, name }); }); onClose();
  }}><div class="grid2"><label class="f">Name or nickname<input value={v.name} autofocus onInput={(e) => set({ ...v, name: e.currentTarget.value })} /></label><label class="f">Shirt number<input value={v.number} maxLength={3} required={!v.name} onInput={(e) => set({ ...v, number: e.currentTarget.value })} /></label></div>
    <label class="f">Position<input list="pos" value={v.position} onInput={(e) => set({ ...v, position: e.currentTarget.value })} /><datalist id="pos">{['Quarterback', 'Center', 'Receiver', 'Rusher', 'Defensive back', 'Safety'].map((x) => <option key={x} value={x} />)}</datalist></label>
    <div class="row"><button class="btn go">Save</button><button type="button" class="btn" onClick={onClose}>Cancel</button></div></form></Modal>;
}

function Profile({ proj, p, infos }: { proj: Project; p: Player; infos: PlayInfo[] }) {
  const [game, setGame] = useState(''), [form, setForm] = useState(false), [more, setMore] = useState(false), l = game ? infos.filter((i) => i.play.gameId === game) : infos;
  const s = playerStats(proj, l, p.id), focus = playerFocus(proj, l, p.id, s), good = strengths(s, focus), measured = s.seen.length > 0;
  const per = proj.games.map((g) => ({ g, s: playerStats(proj, infos.filter((i) => i.play.gameId === g.id), p.id) }));
  const clips = [...new Set([...s.targets, ...s.passes, ...s.pulls, ...s.missed, ...s.seen.map((x) => x.i)])].sort((a, b) => infos.indexOf(a) - infos.indexOf(b));
  const role = (i: PlayInfo) => [i.play.passerId === p.id && 'Passer', i.play.targetId === p.id && (i.play.result === 'run' ? 'Ball carrier' : i.play.result === 'complete' ? 'Caught it' : 'Thrown to'), i.play.pullerId === p.id && 'Pulled the flag', i.play.missedPullIds?.includes(p.id) && 'Missed a pull'].filter(Boolean).join(', ') || i.players.find((k) => k.id === p.id)?.route || (i.play.offense === p.side ? 'On offence' : 'On defence');
  return (
    <>
      <div class="top"><div class="row" style="gap:16px"><Jersey p={p} xl /><div><a href={href('players')} class="small">All players</a><h1>{p.name}</h1><span class="muted">{p.position || 'No position'} · {s.plays} plays</span></div></div>
        <div class="row"><select class="in" style="width:auto" aria-label="Games" value={game} onChange={(e) => setGame(e.currentTarget.value)}><option value="">All games</option>{proj.games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select><button class="btn" onClick={() => setForm(true)}><Icon n="edit" s={18} />Edit</button><a class="btn go" href={href('share', { player: p.id })}><Icon n="share" s={18} />Make a report</a></div></div>
      {form && <PlayerForm player={p} onClose={() => setForm(false)} />}
      <div class="stack l">
        <div class="stats">{measured && <><Stat v={f1(s.top)} label="top speed, mph (est.)" /><Stat v={s.distance!.toFixed(0)} label="yards run (est.)" /></>}
          {s.targets.length > 0 && <><Stat v={`${s.catches.length} of ${s.targets.length}`} label="passes caught" /><Stat v={s.yards} label="receiving yards" /></>}{s.sepThrow !== undefined && <Stat v={f1(s.sepThrow)} label="yards of room (est.)" />}
          {s.passes.length > 0 && <><Stat v={`${s.passComplete} of ${s.passes.length}`} label="passes completed" /><Stat v={f1(s.timeToThrow)} label="seconds to throw" /></>}{s.pulls.length + s.missed.length > 0 && <Stat v={`${s.pulls.length} of ${s.pulls.length + s.missed.length}`} label="flag pulls made" />}{s.plays === 0 && <Stat v="0" label="plays so far" />}</div>
        {!measured && s.plays > 0 && <div class="note">Speed, distance and routes appear once this player is followed on a play with a mapped field.</div>}
        <div class="split">
          <section class="panel"><h2 style="margin-bottom:12px">Focus areas</h2>{focus.length ? <FocusList proj={proj} items={focus} player={p.id} /> : <p class="muted">{s.plays < 4 ? 'At least a few tagged plays are needed before suggesting anything.' : 'Nothing stands out as a problem in these plays.'}</p>}</section>
          <section class="stack">{good.length > 0 && <div class="panel"><h2 style="margin-bottom:8px">Going well</h2><ul style="margin:0;padding-left:18px">{good.map((g) => <li key={g}>{g}</li>)}</ul></div>}
            <div class="panel stack"><h2>Progress</h2>{proj.games.length < 2 ? <p class="muted">Charts appear after a second game.</p> : <Trends per={per} />}</div></section>
        </div>
        {s.byRoute.length > 0 && <section class="panel"><h2 style="margin-bottom:4px">Routes</h2><p class="small muted" style="margin-bottom:12px">Named automatically from the path. {p.name} is the yellow line.</p><div class="pcards">{s.byRoute.slice(0, 8).map((r) => <a key={r.route} class="playcard" href={href('replay', { play: r.runs[0].i.play.id, player: p.id })}><Thumb proj={proj} info={r.runs[0].i} focus={p.id} /><span class="text"><b>{r.route}</b><span class="small muted">{r.runs.length} {r.runs.length === 1 ? 'time' : 'times'}{r.sep !== undefined ? `, ${r.sep.toFixed(1)} yd of room` : ''}</span></span></a>)}</div></section>}
        {s.comments.length > 0 && <section class="panel stack"><h2>Coach's comments</h2>{s.comments.map(({ play, comment }) => <div key={comment.id} class="row" style="align-items:start">{comment.still && <img src={comment.still} alt="" style="width:180px;border-radius:5px" />}<div><p>{comment.text}</p><a class="small" href={href('film', { play: play.id, t: String(comment.t), step: 'notes' })}>{playTitle(proj, play)}, {clock(comment.t)}</a></div></div>)}</section>}
        {clips.length > 0 && <section class="panel"><div class="row between"><h2>Clips</h2><span class="muted small">Opens in the film room at the right moment</span></div><div class="scroll"><table><thead><tr><th>Play</th><th>What {p.name.split(' ')[0]} did</th><th>Down</th><th /></tr></thead><tbody>{clips.slice(0, more ? 200 : 10).map((i) => <tr key={i.play.id}><td><a href={href('film', { game: i.play.gameId, play: i.play.id })}>{proj.games.length > 1 ? `G${proj.games.findIndex((g) => g.id === i.play.gameId) + 1} ` : ''}{playTitle(proj, i.play)}</a></td><td>{role(i)}</td><td class="num">{i.play.down ? `${i.play.down} and ${i.play.toGo ?? '?'}` : '–'}</td><td>{playInfo(proj, i.play).mapped && <a href={href('replay', { play: i.play.id, player: p.id })}>3D replay</a>}</td></tr>)}</tbody></table></div>{clips.length > 10 && <button class="btn" style="margin-top:10px" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${clips.length} clips`}</button>}</section>}
        <p class="noprint"><button class="link" style="color:var(--bad)" onClick={() => { if (confirm(`Remove ${p.name} from the team? Their name is taken off every play.`)) { edit((d) => { d.players = d.players.filter((k) => k.id !== p.id); d.plays.forEach((y) => { y.tracks.forEach((t) => { if (t.playerId === p.id) giveName(y, t); }); for (const k of ['passerId', 'targetId', 'takerId', 'pullerId'] as const) if (y[k] === p.id) y[k] = undefined; y.missedPullIds = y.missedPullIds?.filter((x) => x !== p.id); y.comments = y.comments.filter((c) => c.playerId !== p.id); }); }); go('players'); } }}>Remove this player and their comments</button></p>
      </div>
    </>
  );
}

export function Trends({ per }: { per: { g: { name: string }; s: ReturnType<typeof playerStats> }[] }) {
  const T = (label: string, unit: string, v: (s: ReturnType<typeof playerStats>) => number | undefined, n: (s: ReturnType<typeof playerStats>) => number) => {
    const points = per.map(({ g, s }) => ({ name: g.name, v: n(s) ? v(s) : undefined, n: n(s) }));
    return points.filter((x) => x.v !== undefined).length > 1 ? <Trend key={label} label={label} unit={unit} points={points} /> : null;
  };
  const list = [
    T('Room when the ball is thrown', ' yd', (s) => s.sepThrow, (s) => s.routes.length), T('Seconds to throw', ' s', (s) => s.timeToThrow, (s) => s.passes.length),
    T('Top speed, average of the 3 fastest plays', ' mph', (s) => mean([...s.seen].map((q) => q.me.top).sort((a, b) => b - a).slice(0, 3)), (s) => s.seen.length), T('Flag pulls made', '%', (s) => (s.pulls.length / (s.pulls.length + s.missed.length)) * 100, (s) => s.pulls.length + s.missed.length),
  ].filter(Boolean).slice(0, 3);
  return list.length ? <>{list}</> : <p class="muted">Not enough measured plays in two games yet.</p>;
}
