import { useState } from 'preact/hooks';
import { laneOf, teamStats, tendencies, zoneOf, type PlayInfo } from '../core/analyze';
import { teamFocus } from '../core/coach';
import { allInfos } from '../core/export';
import { RESULTS, type Project, type Side } from '../core/types';
import { f1, outcome, pct, PlayLinks, playTitle, Seg, Stat, Success, who } from './bits';
import { SuccessBars, ThrowMap } from './charts';
import { FocusList } from './Players';
import { href, useStore } from './store';

type Filter = { call: string; formation: string; down: string; result: string; zone: string; text: string };
const NONE: Filter = { call: '', formation: '', down: '', result: '', zone: '', text: '' };

export function Team({ q }: { q: URLSearchParams }) {
  const proj = useStore(), [game, setGame] = useState(q.get('game') ?? ''), [side, setSide] = useState<Side>('us'), [filter, setFilter] = useState<Filter>(NONE), [by, setBy] = useState<'byCall' | 'byFormation' | 'byDown' | 'byLook'>('byCall');
  const infos = allInfos(proj, game || undefined), s = teamStats(proj, infos, side), habits = tendencies(proj, infos, side), focus = teamFocus(proj, infos), them = side === 'them';
  if (!proj.plays.length) return <><div class="top"><h1>Team</h1></div><div class="panel empty"><h2>No plays yet</h2><p>Cut and tag some plays first. Team numbers build up from there.</p><a class="btn go" href={href('film')}>Go to the film room</a></div></>;
  return (
    <>
      <div class="top"><h1>Team</h1><div class="row"><Seg label="Which team" value={side} options={[['us', 'Our offence'], ['them', 'Their offence']]} onChange={(v) => { setSide(v); setFilter(NONE); }} />
        <select class="in" style="width:auto" aria-label="Games" value={game} onChange={(e) => setGame(e.currentTarget.value)}><option value="">All games</option>{proj.games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div></div>
      <div class="stack l">
        <div class="stats"><Stat v={pct(s.wins, s.judged)} label={`of ${s.judged} plays worked`} /><Stat v={f1(s.yards)} label="yards per play" /><Stat v={`${s.completions} of ${s.passes.length}`} label="passes completed" /><Stat v={f1(s.timeToThrow)} label="seconds to throw" /><Stat v={f1(s.yac)} label="yards after catch (est.)" /><Stat v={f1(s.spacing)} label="yards between receivers (est.)" /></div>
        <div class="split"><div class="stack l">
          <section class="panel stack" data-tour="works"><div class="row between"><h2>What works</h2><Seg label="Group by" value={by} options={[['byCall', 'Play'], ['byFormation', 'Formation'], ['byDown', 'Down'], ['byLook', 'Defence']]} onChange={setBy} /></div>
            <div class="scroll"><SuccessBars rows={s[by]} onPick={by === 'byCall' || by === 'byFormation' ? (r) => { setFilter({ ...NONE, [by === 'byCall' ? 'call' : 'formation']: r.label }); document.getElementById('library')?.scrollIntoView({ behavior: 'smooth' }); } : undefined} /></div>
            <p class="small muted">A play works if it scores, or gains 40% of the yards needed on 1st down, 60% on 2nd, or all of them on 3rd and 4th.</p></section>
          <section class="panel"><h2 style="margin-bottom:12px">{them ? 'What to expect from them' : 'Work on this next'}</h2>{them ? <Habits proj={proj} list={habits} /> : focus.length ? <FocusList proj={proj} items={focus} /> : <p class="muted">Nothing stands out yet. More tagged plays will help.</p>}</section>
          </div><div class="stack l">
          <section class="panel stack"><h2>Where passes go</h2><ThrowMap throws={s.throws} width={proj.field.width} link={(p) => href('replay', { play: p.id })} /><p class="small muted">Seen from behind the quarterback. Depth is estimated, and marks that overlap are moved apart a little. Click one to watch the pass in 3D.</p></section>
          </div>
        </div>
        {!them && <section class="panel"><h2 style="margin-bottom:4px">Habits a defence could spot</h2><p class="small muted" style="margin-bottom:10px">One choice made at least 60% of the time.</p><div class="cols"><Habits proj={proj} list={habits} /></div></section>}
        <Library proj={proj} infos={s.plays} filter={filter} setFilter={setFilter} />
      </div>
    </>
  );
}

const Habits = ({ proj, list }: { proj: Project; list: ReturnType<typeof tendencies> }) => list.length ? <>{list.map((t) => <div class="focus" key={t.text}><div class="row between" style="flex-wrap:nowrap;align-items:start"><span>{t.text}</span><b class="num" style="white-space:nowrap">{Math.round(t.share * 100)}% <span class="muted small" style="font-weight:400">of {t.n}</span></b></div><PlayLinks proj={proj} plays={t.plays} max={4} /></div>)}</> : <p class="muted">No strong habits found. This needs at least 4 plays in a situation.</p>;

function Library({ proj, infos, filter, setFilter }: { proj: Project; infos: PlayInfo[]; filter: Filter; setFilter: (f: Filter) => void }) {
  const [all, setAll] = useState(false);
  const text = filter.text.toLowerCase(), hits = infos.filter((i) => {
    const p = i.play, blob = [p.call, p.formation, p.look, who(proj, p.targetId)?.name, who(proj, p.passerId)?.name, ...p.comments.map((c) => c.text), i.throwAt && laneOf(i.throwAt.right, proj.field.width), ...i.players.map((q) => q.route)].join(' ').toLowerCase();
    return (!filter.call || p.call === filter.call) && (!filter.formation || p.formation === filter.formation) && (!filter.down || String(p.down) === filter.down) && (!filter.result || p.result === filter.result) && (!filter.zone || (i.throwAt && zoneOf(i.throwAt.depth) === filter.zone)) && (!text || blob.includes(text));
  });
  const uniq = (k: 'call' | 'formation') => [...new Set(infos.map((i) => i.play[k]).filter((v): v is string => !!v))].sort();
  const S = ({ k, all, opts }: { k: keyof Filter; all: string; opts: [string, string][] }) => <select class="in" style="width:auto" aria-label={all} value={filter[k]} onChange={(e) => setFilter({ ...filter, [k]: e.currentTarget.value })}><option value="">{all}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  return <section class="panel stack" id="library"><div class="row between"><h2>Play library</h2><span class="muted num">{hits.length} of {infos.length} plays, {pct(hits.filter((i) => i.success).length, hits.filter((i) => i.success !== undefined).length)} worked</span></div>
    <div class="row"><input class="in" type="search" style="width:220px" placeholder="Search player, route, comment" aria-label="Search plays" value={filter.text} onInput={(e) => setFilter({ ...filter, text: e.currentTarget.value })} />{S({ k: 'call', all: 'All plays', opts: uniq('call').map((v) => [v, v]) })}{S({ k: 'formation', all: 'All formations', opts: uniq('formation').map((v) => [v, v]) })}{S({ k: 'down', all: 'All downs', opts: [['1', '1st down'], ['2', '2nd down'], ['3', '3rd down'], ['4', '4th down']] })}{S({ k: 'result', all: 'All results', opts: Object.entries(RESULTS) })}{S({ k: 'zone', all: 'All depths', opts: ['Behind or short (under 5)', 'Middle (5 to 12)', 'Deep (over 12)'].map((z) => [z, z]) })}{Object.values(filter).some(Boolean) && <button class="link" onClick={() => setFilter(NONE)}>Clear</button>}</div>
    <div class="scroll"><table><thead><tr><th>Play</th><th>Down</th><th>Formation</th><th>Thrown to</th><th>Result</th><th /><th /></tr></thead><tbody>{(all ? hits : hits.slice(0, 12)).map((i) => <tr key={i.play.id}><td><a href={href('film', { game: i.play.gameId, play: i.play.id })}>{proj.games.length > 1 ? `G${proj.games.findIndex((g) => g.id === i.play.gameId) + 1} ` : ''}{playTitle(proj, i.play)}</a></td><td class="num">{i.play.down ? `${i.play.down} and ${i.play.toGo ?? '?'}` : '–'}</td><td>{i.play.formation ?? '–'}</td><td>{who(proj, i.play.targetId)?.name ?? '–'}</td><td>{outcome(proj, i)}</td><td><Success i={i} /></td><td>{i.mapped && i.players.length > 0 && <a href={href('replay', { play: i.play.id })}>3D replay</a>}</td></tr>)}</tbody></table></div>{hits.length > 12 && <button class="btn" style="justify-self:center" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${hits.length} plays`}</button>}{!hits.length && <p class="muted">No plays match. Try clearing a filter.</p>}</section>;
}
