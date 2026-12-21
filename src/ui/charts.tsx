import { laneOf, type PlayInfo, type Tally } from '../core/analyze';
import { calm } from '../core/line';
import { between } from '../core/motion';
import { smoothLines } from './bits';
import type { Play, Project } from '../core/types';

const INK = '#12211c', MUTED = '#54655d', US = '#d9480f', THEM = '#2563c9';

/** Success by category: bar length is the share, and the count is always written out. */
export function SuccessBars({ rows, onPick }: { rows: Tally[]; onPick?: (r: Tally) => void }) {
  if (!rows.some((r) => r.judged)) return <p class="muted">Nothing to show yet. Tag the down, yards to go and result of each play.</p>;
  return <table><thead><tr><th>Name</th><th style="width:38%">Success rate</th><th>Worked</th><th>Yards per play</th></tr></thead><tbody>{rows.filter((r) => r.judged).slice(0, 10).map((r) => {
    const v = r.wins / r.judged;
    return <tr key={r.label}><td>{onPick ? <button class="link" onClick={() => onPick(r)}>{r.label}</button> : r.label}</td>
      <td><div data-tip={`${r.label}: ${r.wins} of ${r.judged} plays worked`} style="display:flex;align-items:center;gap:8px"><span style="flex:1;height:14px;background:#e7ece8;border-radius:0 4px 4px 0;display:block"><span style={`display:block;height:14px;width:${v * 100}%;background:#17603f;border-radius:0 4px 4px 0`} /></span><span class="num" style="min-width:42px">{Math.round(v * 100)}%</span></div></td>
      <td class="num">{r.wins} of {r.judged}{r.judged < 4 && <span class="muted small"> (few)</span>}</td><td class="num">{r.yards === undefined ? '–' : r.yards.toFixed(1)}</td></tr>;
  })}</tbody></table>;
}

/** Where passes went, seen from behind the quarterback. */
export function ThrowMap({ throws, width, link }: { throws: { depth: number; right: number; play: Play }[]; width: number; link?: (p: Play) => string }) {
  if (!throws.length) return <p class="muted">Needs plays with a mapped field, a followed receiver and a tagged throw.</p>;
  const top = Math.max(18, ...throws.map((t) => t.depth + 2)), H = top + 6, Y = (d: number) => top - d;
  const lanes = ['Left', 'Middle', 'Right'].map((l) => { const g = throws.filter((t) => laneOf(t.right, width) === l); return { l, n: g.length, ok: g.filter((t) => t.play.result === 'complete').length }; });
  return <figure style="margin:0"><svg viewBox={`${-width / 2 - 3.6} -1 ${width + 4.6} ${H + 3.4}`} style="width:100%;max-width:430px;display:block" role="img" aria-label={`Throws: ${lanes.map((l) => `${l.l} ${l.ok} of ${l.n} complete`).join(', ')}`}>
    <rect x={-width / 2} y="0" width={width} height={H} fill="#eef4f0" />
    {[0, 5, 12, 20].filter((d) => d < top).map((d) => <g key={d}><line x1={-width / 2} x2={width / 2} y1={Y(d)} y2={Y(d)} stroke={d ? '#c4d2c9' : INK} stroke-width={d ? 0.09 : 0.2} /><text x={-width / 2 - 0.4} y={Y(d) + 0.35} font-size="1.05" text-anchor="end" fill={MUTED}>{d ? `${d} yd` : 'Line'}</text></g>)}
    {[-width / 6, width / 6].map((x) => <line key={x} x1={x} x2={x} y1="0" y2={H} stroke="#c4d2c9" stroke-width=".09" />)}
    {throws.map((t, i) => {
      const x = Math.max(-width / 2 + 0.6, Math.min(width / 2 - 0.6, t.right)), y = Y(t.depth), done = t.play.result === 'complete', pick = t.play.result === 'interception';
      const mark = <g data-tip={`${t.play.call ?? 'Pass'}: ${done ? 'complete' : pick ? 'intercepted' : 'incomplete'}, about ${Math.round(t.depth)} yards deep`} tabIndex={0}><circle cx={x} cy={y} r="1.3" fill="transparent" />{done ? <circle cx={x} cy={y} r=".55" fill={US} stroke="#fff" stroke-width=".14" /> : pick ? <rect x={x - 0.5} y={y - 0.5} width="1" height="1" fill={INK} stroke="#fff" stroke-width=".14" /> : <path d={`M${x - 0.45} ${y - 0.45}l.9 .9m0 -.9l-.9 .9`} stroke={INK} stroke-width=".24" />}</g>;
      return link ? <a key={i} href={link(t.play)}>{mark}</a> : <g key={i}>{mark}</g>;
    })}
    {lanes.map((l, i) => <text key={l.l} x={(i - 1) * (width / 3)} y={H + 1.6} text-anchor="middle" font-size="1.1" fill={INK}>{l.l}: {l.ok} of {l.n}</text>)}
  </svg><figcaption class="small muted row" style="gap:14px"><span><svg width="12" height="12" viewBox="-1 -1 2 2"><circle r=".8" fill={US} /></svg> Complete</span><span><svg width="12" height="12" viewBox="-1 -1 2 2"><path d="M-.7 -.7L.7 .7M.7 -.7L-.7 .7" stroke={INK} stroke-width=".35" /></svg> Incomplete</span><span><svg width="12" height="12" viewBox="-1 -1 2 2"><rect x="-.7" y="-.7" width="1.4" height="1.4" fill={INK} /></svg> Intercepted</span></figcaption></figure>;
}

/** One number across games. */
export function Trend({ points, unit, label }: { points: { name: string; v?: number; n: number }[]; unit: string; label: string }) {
  const known = points.map((p, i) => ({ ...p, i })).filter((p): p is { name: string; v: number; n: number; i: number } => p.v !== undefined);
  if (known.length < 2) return <p class="muted small">{label}: needs at least two games.</p>;
  const W = 260, H = 104, max = Math.max(...known.map((k) => k.v)) * 1.22 || 1, X = (i: number) => 24 + (i * (W - 48)) / Math.max(1, points.length - 1), Y = (v: number) => H - 22 - (v / max) * (H - 40);
  return <figure style="margin:0"><figcaption class="small" style="font-weight:600">{label}</figcaption><svg viewBox={`0 0 ${W} ${H}`} style="width:100%;max-width:320px;display:block" role="img" aria-label={`${label}: ${known.map((k) => `${k.name} ${k.v.toFixed(1)}${unit}`).join(', ')}`}>
    <line x1="8" x2={W - 8} y1={H - 22} y2={H - 22} stroke="#c4d2c9" /><polyline points={known.map((k) => `${X(k.i)},${Y(k.v)}`).join(' ')} fill="none" stroke={US} stroke-width="2" />
    {known.map((k) => <g key={k.i} data-tip={`${k.name}: ${k.v.toFixed(1)}${unit} from ${k.n} ${k.n === 1 ? 'play' : 'plays'}`} tabIndex={0}><circle cx={X(k.i)} cy={Y(k.v)} r="13" fill="transparent" /><circle cx={X(k.i)} cy={Y(k.v)} r="4.5" fill={US} stroke="#fff" stroke-width="2" /><text x={X(k.i)} y={Y(k.v) - 9} text-anchor="middle" font-size="12" font-weight="600" fill={INK}>{k.v.toFixed(unit === '%' ? 0 : 1)}{unit}</text></g>)}
    {points.map((p, i) => <text key={i} x={X(i)} y={H - 6} text-anchor="middle" font-size="11" fill={MUTED}>Game {i + 1}</text>)}</svg></figure>;
}

/** Play diagram with the offence going up the page. */
export function PlayDiagram({ proj, info, focus, width = 220 }: { proj: Project; info: PlayInfo; focus?: string; width?: number }) {
  if (!info.mapped || info.los === null) return null;
  const w = proj.field.width, p = info.play, snap = p.moments.snap ?? p.start, end = p.moments.pull ?? p.end;
  const lines = info.players.map((q) => ({ q, pts: (smoothLines() ? calm(between(q.path, snap, end)) : between(q.path, snap, end).filter((_, i) => i % 2 === 0)).map(info.rel) })).filter((l) => l.pts.length > 1);
  const top = Math.min(34, Math.max(12, ...lines.flatMap((l) => l.pts.map((s) => s.depth))) + 2), low = -8, X = (r: number) => r + w / 2, Y = (d: number) => top - d;
  return <svg viewBox={`0 0 ${w} ${top - low}`} style={`width:100%;max-width:${width}px;display:block;background:#eef4f0;border-radius:4px`} role="img" aria-label={`Diagram of ${p.call ?? 'the play'}`}>
    {[0, 5, 10, 15, 20, 25, 30].filter((d) => d < top).map((d) => <line key={d} x1="0" x2={w} y1={Y(d)} y2={Y(d)} stroke={d ? '#d3ded7' : INK} stroke-width={d ? 0.1 : 0.22} />)}
    {[...lines].sort((a, b) => Number(a.q.id === focus) - Number(b.q.id === focus)).map(({ q, pts }) => {
      const on = !focus || q.id === focus, c = q.side === 'us' ? US : THEM, last = pts[pts.length - 1], num = proj.players.find((k) => k.id === q.id)?.number ?? '';
      const dim = on ? 1 : 0.3;
      return <g key={q.id} opacity={dim}><polyline points={pts.map((s) => `${X(s.right).toFixed(2)},${Y(s.depth).toFixed(2)}`).join(' ')} fill="none" stroke={c} stroke-width={q.id === focus ? 0.5 : 0.28} stroke-dasharray={q.side === p.offense ? undefined : '.7 .5'} stroke-linejoin="round" />
        <circle cx={X(last.right)} cy={Y(last.depth)} r=".35" fill={c} /><circle cx={X(pts[0].right)} cy={Y(pts[0].depth)} r="1.15" fill={c} /><text x={X(pts[0].right)} y={Y(pts[0].depth) + 0.45} text-anchor="middle" font-size="1.25" font-weight="700" fill="#fff">{num}</text></g>;
    })}</svg>;
}
