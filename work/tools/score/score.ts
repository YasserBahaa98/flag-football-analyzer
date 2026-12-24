// score.ts <project.json> <truth folder or files, comma separated> [late=0] [--json out.json]
// How well the replays, as the app draws them, agree with the hand marks. `late`: seconds the project's pictures are later than their label (0.08 for old bench data, 0 for the app itself).
// Every number is about TRUE players at marked moments between the true snap and the true end of the play.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { playInfo } from '/home/user/flag-football-analyzer/src/core/analyze';
import { ballAt } from '/home/user/flag-football-analyzer/src/core/ball';
import { at } from '/home/user/flag-football-analyzer/src/core/motion';
import { isUnseen } from '/home/user/flag-football-analyzer/src/core/unseen';
import { viewMap } from '/home/user/flag-football-analyzer/src/core/view';
const args = process.argv.slice(2), ji = args.indexOf('--json'), jout = ji >= 0 ? args.splice(ji, 2)[1] : null, [file, where, late0] = args, late = Number(late0 ?? 0), GATE = 2;
const files = where.split(',').flatMap((w) => (w.endsWith('.json') ? [w] : readdirSync(w).filter((f) => /^[a-z]\d+\.json$/.test(f)).map((f) => `${w}/${f}`)));
const proj = JSON.parse(readFileSync(file, 'utf8')), far = (a: any, b: any) => Math.hypot(a.x - b.x, a.y - b.y);
/** Best one-to-one pairing (largest total), by the Hungarian method. */
function pair(w: number[][]): number[] {
  const n = Math.max(w.length, w[0]?.length ?? 0), c = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => -(w[i]?.[j] ?? 0))), u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) { p[0] = i; let j0 = 0; const m = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false);
    do { used[j0] = true; const i0 = p[j0]; let d = Infinity, j1 = 0; for (let j = 1; j <= n; j++) if (!used[j]) { const cur = c[i0 - 1][j - 1] - u[i0] - v[j]; if (cur < m[j]) { m[j] = cur; way[j] = j0; } if (m[j] < d) { d = m[j]; j1 = j; } } for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else m[j] -= d; j0 = j1; } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0); }
  const out = Array(w.length).fill(-1); for (let j = 1; j <= n; j++) if (p[j] - 1 < w.length && j - 1 < (w[0]?.length ?? 0)) out[p[j] - 1] = j - 1; return out;
}
const T = { truth: 0, right: 0, near: 0, drawn: 0, extra: 0, swaps: 0, persons: 0, whole: 0, side: 0, sided: 0, refs: 0, err: [] as number[], ball: 0, ballRight: 0, ballShown: 0, air: 0, airRight: 0, snap: [] as (number | null)[], thr: [] as (number | null)[], cat: [] as (number | null)[], passer: 0, plays: 0, found: 0, five: 0 }, rows: any[] = [];
for (const f of files.sort()) {
  const g = JSON.parse(readFileSync(f, 'utf8')), snap = g.events.snap ?? g.from, end = Math.min(g.events.end ?? g.to, g.to), M = g.moments.filter((m: any) => m.t >= snap - 0.26 && m.t <= end + 0.01); T.plays++;
  const hit = proj.plays.map((p: any) => ({ p, o: Math.min(p.end, end) - Math.max(p.start, snap) })).filter((q: any) => q.o > 0.4 * (end - snap)).sort((a: any, b: any) => b.o - a.o)[0]?.p;
  const ids = Object.keys(g.ids).filter((k) => /^[OD]/.test(k)), marks = M.flatMap((m: any) => ids.filter((k) => ['seen', 'part'].includes(m.people[k]?.how) && m.people[k].x != null).map((k) => ({ t: m.t, k, x: m.people[k].x / 1280, y: m.people[k].y / 720 })));
  const r: any = { play: g.play, marks: marks.length }; T.truth += marks.length; T.persons += ids.length;
  const balls = (g.ball ?? []).filter((b: any) => b.t >= snap && b.t <= end && (b.by || b.state === 'air')); T.ball += balls.length; T.air += balls.filter((b: any) => b.state === 'air').length;
  if (!hit) { r.missing = true; T.snap.push(null); if (g.events.throw != null) T.thr.push(null); if (g.events.catch != null) T.cat.push(null); rows.push(r); continue; } T.found++;
  const map = viewMap(hit.view), i = playInfo(proj, hit), P = i.players; if (P.filter((q) => q.side === 'us').length === 5 && P.filter((q) => q.side === 'them').length === 5) T.five++;
  const where = (q: any, t: number) => (isUnseen(q, t - late) ? null : at(q.path, t - late, 0.3)), W = ids.map(() => P.map(() => 0)), E: any[] = [];
  for (const m of marks) { const gnd = map.toField(m, m.t - late); if (!gnd) continue; P.forEach((q, j) => { const a = where(q, m.t); if (a && far(a, gnd) < GATE) W[ids.indexOf(m.k)][j]++; }); E.push({ ...m, gnd }); }
  const own = pair(W); let right = 0, drawn = 0, swaps = 0, side = 0, sided = 0; const errs: number[] = [], last: Record<string, number> = {}, good: Record<string, number> = {};
  for (const m of E) {
    const k = ids.indexOf(m.k), j = own[k], a = j >= 0 && W[k][j] > 0 ? where(P[j], m.t) : null; if (a && far(a, m.gnd) < GATE) { right++; good[m.k] = (good[m.k] ?? 0) + 1; errs.push(far(a, m.gnd)); }
    // Whoever is drawn nearest this person now, one to one within the moment.
    const now = E.filter((q) => q.t === m.t); let best = -1, d = GATE; P.forEach((q, n) => { const b = where(q, m.t); if (b && far(b, m.gnd) < d && !now.some((o) => o !== m && far(b, o.gnd) < far(b, m.gnd) - 1e-9)) { d = far(b, m.gnd); best = n; } });
    if (best >= 0) { T.near++; if (last[m.k] !== undefined && last[m.k] !== best) swaps++; last[m.k] = best; sided++; if ((P[best].side === hit.offense) === (m.k[0] === 'O')) side++; }
  }
  for (const t of new Set(E.map((q) => q.t))) P.forEach((q) => { if (where(q, t as number)) drawn++; });
  const refs = Object.keys(g.ids).filter((k) => /^R/.test(k)); let rr = 0; P.forEach((q) => { let n = 0, c = 0; for (const m of M) { const a = where(q, m.t); if (!a) continue; c++; if (refs.some((k) => { const s = m.people[k]; const z = s?.x != null && map.toField({ x: s.x / 1280, y: s.y / 720 }, m.t - late); return z && far(z, a) < GATE; }) && !E.some((e) => e.t === m.t && far(e.gnd, a) < GATE)) n++; } if (c && n / c > 0.5) rr++; });
  const whole = ids.filter((k) => { const n = marks.filter((m: any) => m.k === k).length; return n > 0 && (good[k] ?? 0) >= 0.9 * n; }).length;
  let bOk = 0, bShown = 0, airOk = 0; for (const b of balls) { const q = ballAt(i, b.t - late, proj.field); if (!q) continue; bShown++; if (b.state === 'air') { if (!q.by) { airOk++; bOk++; } } else { const n = q.by ? P.findIndex((x) => x.id === q.by) : -1; if (n >= 0 && own[ids.indexOf(b.by)] === n) bOk++; } }
  const gap = (a: any, b: any) => (a == null ? undefined : b == null ? null : Math.abs(a - (b + late))), s = gap(g.events.snap, hit.moments.snap), th = gap(g.events.throw, hit.moments.throw), ca = gap(g.events.catch, hit.moments.catch); if (s !== undefined) T.snap.push(s); if (th !== undefined) T.thr.push(th); if (ca !== undefined) T.cat.push(ca);
  const pass = g.passer && P.findIndex((q) => q.id === hit.passerId) >= 0 && own[ids.indexOf(g.passer)] === P.findIndex((q) => q.id === hit.passerId); if (pass) T.passer++;
  T.right += right; T.drawn += drawn; T.extra += drawn - right; T.swaps += swaps; T.whole += whole; T.side += side; T.sided += sided; T.refs += rr; T.err.push(...errs); T.ballRight += bOk; T.ballShown += bShown; T.airRight += airOk;
  rows.push(Object.assign(r, { right, drawn, whole: `${whole}/${ids.length}`, swaps, side: `${side}/${sided}`, refs: rr, err: +(mid(errs) ?? 0).toFixed(2), snap: s?.toFixed?.(2), throw: th?.toFixed?.(2), catch: ca?.toFixed?.(2), passer: pass, ball: `${bOk}/${balls.length}` }));
}
function mid(v: number[]) { return v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : null; }
const pc = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '-'), p90 = [...T.err].sort((a, b) => a - b)[Math.floor(T.err.length * 0.9)], times = (l: (number | null)[]) => `${l.filter((v) => v !== null).length}/${l.length} found, middle error ${mid(l.filter((v): v is number => v !== null))?.toFixed(2) ?? '-'} s`;
for (const r of rows) console.log(JSON.stringify(r));
console.log(`plays with a replay ${T.found}/${T.plays}; five a side ${T.five}
A  player-moments shown by the right figure all through (main number): ${pc(T.right, T.truth)}  -> mistakes ${pc(T.truth - T.right, T.truth)} of ${T.truth}
B  player-moments with some figure on them: ${pc(T.near, T.truth)};  figures that are nobody's or the wrong one: ${pc(T.extra, T.drawn)}
C  players followed right for at least 90% of the play: ${T.whole}/${T.persons};  swaps: ${T.swaps};  right team: ${pc(T.side, T.sided)};  referees or others counted: ${T.refs}
D  distance from the mark, right figures only: middle ${mid(T.err)?.toFixed(2)} yd, 9 in 10 under ${p90?.toFixed(2)} yd  (uses the app's own camera, so a wrong field does not show here)
E  ball right: ${pc(T.ballRight, T.ball)} of ${T.ball} moments (shown ${pc(T.ballShown, T.ball)}; in the air right ${T.airRight}/${T.air});  passer right ${T.passer}/${T.plays}
F  snap ${times(T.snap)};  throw ${times(T.thr)};  catch ${times(T.cat)}`);
if (jout) writeFileSync(jout, JSON.stringify({ rows, T }));
