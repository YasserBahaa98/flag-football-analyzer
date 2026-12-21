// Builds a single HTML file that opens on any phone with no app, account or connection.
import { renderToString } from 'preact-render-to-string';
import { playerStats, teamStats, type PlayInfo } from '../core/analyze';
import { playerFocus, strengths, teamFocus, type Focus } from '../core/coach';
import { at } from '../core/motion';
import type { Play, Player, Project } from '../core/types';
import { f1, outcome, pct, playTitle, Stat, who } from './bits';
import { PlayDiagram, SuccessBars, ThrowMap } from './charts';
import { Trends } from './Players';

const CSS = `body{margin:0;font:16px/1.5 system-ui,-apple-system,sans-serif;color:#12211c;background:#f2f5f2}main{max-width:720px;margin:auto;padding:18px 16px 50px;display:grid;gap:16px}h1{font-size:1.75rem;line-height:1.1;margin:0}h2{font-size:1.25rem;margin:0 0 10px}h3{font-size:1.06rem;margin:0}p{margin:4px 0}section{background:#fff;border:1px solid #d7dfd9;border-radius:8px;padding:16px;min-width:0}.head{background:#0f3f2b;color:#fff;border:0}.head p{color:#cfe0d6}.stats{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#fff;border:1px solid #d7dfd9;border-radius:8px;overflow:hidden}.stat{background:#fff;padding:11px 13px;box-shadow:0 0 0 1px #d7dfd9}.stat:last-child:nth-child(odd){grid-column:1/-1}.stat b{display:block;font-size:1.6rem;line-height:1.1}.stat span,.small{font-size:.88rem}.muted,.stat span{color:#54655d}.item{padding:13px 0;border-top:1px solid #e7ece8}.item:first-of-type{border:0;padding-top:0}.play{display:grid;grid-template-columns:150px minmax(0,1fr);gap:14px;align-items:start}svg{max-width:100%;height:auto}button{font:inherit;font-weight:600;border:0;border-radius:6px;background:#17603f;color:#fff;padding:9px 14px;margin-top:8px}img{max-width:100%;border-radius:6px}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:6px 8px 6px 0;border-bottom:1px solid #e7ece8;font-size:.92rem}.row{display:flex;flex-wrap:wrap;gap:8px}figure{margin:0}a{color:inherit;text-decoration:none}.scroll{overflow-x:auto}`;
const JS = `document.querySelectorAll('[data-anim]').forEach(function(b){var d=JSON.parse(b.nextElementSibling.textContent),svg=b.closest('.item').querySelector('svg'),g;b.onclick=function(){if(g)g.remove();g=document.createElementNS('http://www.w3.org/2000/svg','g');svg.appendChild(g);var c=d.p.map(function(p){var e=document.createElementNS('http://www.w3.org/2000/svg','circle');e.setAttribute('r',p.f?1.15:.85);e.setAttribute('fill',p.c);e.setAttribute('stroke',p.f?'#f2c500':'#fff');e.setAttribute('stroke-width',p.f?.45:.2);g.appendChild(e);return e}),s=performance.now();(function f(n){var i=(n-s)/200;if(i>=d.n-1){return}var k=Math.floor(i),r=i-k;d.p.forEach(function(p,j){var a=p.s[k],z=p.s[k+1];if(!a||!z){c[j].style.display='none';return}c[j].style.display='';c[j].setAttribute('cx',a[0]+(z[0]-a[0])*r);c[j].setAttribute('cy',a[1]+(z[1]-a[1])*r)});requestAnimationFrame(f)})(s)}})`;

function Anim({ proj, info, focus }: { proj: Project; info: PlayInfo; focus?: string }) {
  if (!info.mapped || info.los === null) return null;
  // Must use the same frame as PlayDiagram so the dots sit on the lines.
  const p = info.play, a = p.moments.snap ?? p.start, b = p.moments.pull ?? p.end, w = proj.field.width, n = Math.ceil((b - a) * 5) + 1;
  const depths = info.players.flatMap((q) => q.path.filter((s) => s.t >= a - 1e-6 && s.t <= b + 1e-6).filter((_, i) => i % 2 === 0).map((s) => info.rel(s).depth)), top = Math.min(34, Math.max(12, ...depths) + 2);
  const data = { n, p: info.players.map((q) => ({ c: q.side === 'us' ? '#d9480f' : '#2563c9', f: q.id === focus ? 1 : 0, s: Array.from({ length: n }, (_, i) => { const s = at(q.path, a + i / 5, 0.3); if (!s) return null; const r = info.rel(s); return [Math.round((r.right + w / 2) * 100) / 100, Math.round((top - r.depth) * 100) / 100]; }) })) };
  return <><button data-anim="1">Play it</button><script type="application/json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} /></>;
}

const PlayBlock = ({ proj, info, focus, note }: { proj: Project; info: PlayInfo; focus?: string; note?: string }) => <div class="item play"><PlayDiagram proj={proj} info={info} focus={focus} width={150} /><div><h3>{playTitle(proj, info.play)}</h3><p class="small muted">{proj.games.find((g) => g.id === info.play.gameId)?.name}. {outcome(proj, info)}.</p>{note && <p>{note}</p>}<Anim proj={proj} info={info} focus={focus} /></div></div>;

const FocusBlock = ({ items, proj }: { items: Focus[]; proj: Project }) => <>{items.map((f) => <div class="item" key={f.title}><h3>{f.title}</h3><p>{f.why}</p><p class="small muted">See: {f.plays.slice(0, 4).map((p: Play) => `${proj.games.length > 1 ? `${proj.games.find((g) => g.id === p.gameId)?.name}, ` : ''}${playTitle(proj, p)}`).join('; ')}</p><p><b>{f.drill.name}</b> ({f.drill.minutes} min). {f.drill.how}</p></div>)}</>;

function page(title: string, body: preact.JSX.Element) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title.replace(/[<>&]/g, '')}</title><style>${CSS}</style></head><body>${renderToString(body)}<script>${JS}</script></body></html>`;
}
const Foot = ({ demo }: { demo: boolean }) => <p class="small muted">{demo && <b>Demo data: this player and these games are made up. </b>}Speeds, distances and room are estimates from one camera. Use them to compare and to start a conversation, not as exact measurements.</p>;

export function playerReport(proj: Project, infos: PlayInfo[], p: Player, message: string) {
  const s = playerStats(proj, infos, p.id), focus = playerFocus(proj, infos, p.id, s), good = strengths(s, focus);
  const watch = [...new Map([...focus.flatMap((f) => f.plays.slice(0, 1).map((y) => [y.id, f.title] as const)), ...s.comments.map((c) => [c.play.id, ''] as const)]).entries()].slice(0, 4);
  const best = [...s.catches, ...s.pulls, ...s.passes.filter((i) => i.play.result === 'complete')].filter((i) => i.mapped).sort((a, b) => Number(!!b.play.touchdown) - Number(!!a.play.touchdown) || (b.gain ?? 0) - (a.gain ?? 0))[0];
  const seen = watch.filter(([id]) => id !== best?.play.id);
  const per = proj.games.map((g) => ({ g, s: playerStats(proj, infos.filter((i) => i.play.gameId === g.id), p.id) })), info = (id: string) => infos.find((i) => i.play.id === id)!;
  return page(`${p.name}: player report`, <main>
    <section class="head"><p>{proj.teamName}</p><h1>{p.number && `#${p.number} `}{p.name}</h1><p>{s.plays} {s.plays === 1 ? 'play' : 'plays'} from {new Set(infos.map((i) => i.play.gameId)).size} {infos.length && new Set(infos.map((i) => i.play.gameId)).size === 1 ? 'game' : 'games'}</p></section>
    {message && <section><h2>From your coach</h2><p style="white-space:pre-wrap">{message}</p></section>}
    <div class="stats">{s.top !== undefined && <Stat v={f1(s.top)} label="top speed, mph" />}{s.targets.length > 0 && <Stat v={`${s.catches.length} of ${s.targets.length}`} label="passes caught" />}{s.sepThrow !== undefined && <Stat v={f1(s.sepThrow)} label="yards of room" />}{s.passes.length > 0 && <><Stat v={`${s.passComplete} of ${s.passes.length}`} label="passes completed" /><Stat v={f1(s.timeToThrow)} label="seconds to throw" /></>}{s.pulls.length + s.missed.length > 0 && <Stat v={`${s.pulls.length} of ${s.pulls.length + s.missed.length}`} label="flag pulls made" />}{s.distance !== undefined && <Stat v={s.distance.toFixed(0)} label="yards run" />}</div>
    {(good.length > 0 || best) && <section><h2>Going well</h2>{good.map((g) => <p key={g}>{g}</p>)}{best && <PlayBlock proj={proj} info={best} focus={p.id} note="Your best play in these games." />}</section>}
    {focus.length > 0 && <section><h2>Work on this</h2><FocusBlock items={focus} proj={proj} /></section>}
    {seen.some(([id]) => info(id)?.mapped) && <section><h2>Plays to watch</h2>{seen.filter(([id]) => info(id)?.mapped).map(([id, why]) => <PlayBlock key={id} proj={proj} info={info(id)} focus={p.id} note={why && `Shows: ${why.toLowerCase()}.`} />)}</section>}
    {s.comments.length > 0 && <section><h2>Coach's comments</h2>{s.comments.map(({ play, comment }) => <div class="item" key={comment.id}>{comment.still && <img src={comment.still} alt={`Still from ${playTitle(proj, play)}`} />}<p>{comment.text}</p><p class="small muted">{playTitle(proj, play)}</p></div>)}</section>}
    {proj.games.length > 1 && <section><h2>Progress</h2><Trends per={per} /></section>}
    <Foot demo={proj.id === 'demo'} /></main>);
}

export function teamReport(proj: Project, infos: PlayInfo[], message: string) {
  const s = teamStats(proj, infos, 'us'), focus = teamFocus(proj, infos), best = [...s.plays].filter((i) => i.mapped && i.success).sort((a, b) => Number(!!b.play.touchdown) - Number(!!a.play.touchdown) || (b.gain ?? 0) - (a.gain ?? 0)).slice(0, 3);
  return page(`${proj.teamName}: team report`, <main>
    <section class="head"><h1>{proj.teamName}</h1><p>Team report from {infos.length} plays</p></section>{message && <section><h2>From your coach</h2><p style="white-space:pre-wrap">{message}</p></section>}
    <div class="stats"><Stat v={pct(s.wins, s.judged)} label="of our plays worked" /><Stat v={f1(s.yards)} label="yards per play" /><Stat v={`${s.completions} of ${s.passes.length}`} label="passes completed" /><Stat v={s.touchdowns} label="touchdowns" /></div>
    <section><h2>What works</h2><div class="scroll"><SuccessBars rows={s.byCall} /></div></section>{s.throws.length > 0 && <section><h2>Where our passes go</h2><ThrowMap throws={s.throws} width={proj.field.width} /></section>}
    {best.length > 0 && <section><h2>Our best plays</h2>{best.map((i) => <PlayBlock key={i.play.id} proj={proj} info={i} focus={i.play.targetId} note={`${who(proj, i.play.targetId)?.name ?? 'The ball carrier'} is highlighted.`} />)}</section>}
    {focus.length > 0 && <section><h2>Work on this</h2><FocusBlock items={focus} proj={proj} /></section>}<Foot demo={proj.id === 'demo'} /></main>);
}
