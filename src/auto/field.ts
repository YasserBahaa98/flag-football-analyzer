// Uses painted lines to sharpen the camera. On any marked field the lines run in two directions at
// right angles, and flag and American football lines sit a whole number of 5 yards apart.
import { levelFrom, TALL, toGround, toPicture, type Level, type Person } from './ground';
import type { Segment } from './lines';
import { polish } from './polish';
import { mul, solveN, tilt, replay, type Link, type Pose } from './view';

export type Frame = { pose: Pose; people: Person[]; lines: Segment[] };
export type Paint = {
  /** Direction of one set of lines on the ground, in radians from "right of the camera"; the other set is at right angles. */
  angle: number; share: number; count: number;
  /** Set when the lines sit on a 5-yard grid: which set (0 or 1), and where the grid starts along its normal. */
  grid?: { across: 0 | 1; offset: number; match: number; lines: number[]; error?: number };
};
export type Solved = { poses: Pose[]; height: number; level: Level; paint?: Paint; f0: number; method: 'lines' | 'people' };

const SIG = 0.0022;
/** How far a painted piece is from running along `angle` on the ground, in picture heights. */
export function slant(s: Segment, pose: Pose, H: number, angle: number, aspect: number): number {
  const m = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, g = toGround(m, pose, H, aspect); if (!g) return 1;
  const far = Math.hypot(g.x, g.y); if (far > 110) return 1; const k = far * 0.02, q = toPicture({ x: g.x + Math.cos(angle) * k, y: g.y + Math.sin(angle) * k }, 0, pose, H, aspect); if (!q) return 1;
  const ux = (q.x - m.x) * aspect, uy = q.y - m.y, vx = (s.b.x - s.a.x) * aspect, vy = s.b.y - s.a.y, l = Math.hypot(ux, uy); return l < 1e-9 ? 1 : ((ux * vy - uy * vx) / l) / 2;
}
const tilted = (p: Pose, pitch: number, roll: number): Pose => ({ ...p, r: mul(tilt(pitch, roll), p.r) });

type Fit = { p: number[]; cost: number; share: number };
export function alignLines(use: { s: Segment; pose: Pose }[], lev: Level, aspect: number): Fit | null {
  const total = use.reduce((a, q) => a + q.s.len, 0); if (use.length < 6 || total < 1.2) return null;
  const one = (p: number[], q: (typeof use)[0]) => { const pose = tilted(q.pose, p[0], p[1]), a = slant(q.s, pose, lev.height, p[2], aspect), b = slant(q.s, pose, lev.height, p[2] + Math.PI / 2, aspect); return Math.abs(a) < Math.abs(b) ? a : b; };
  const cost = (p: number[], sig: number) => { let c = 0; for (const q of use) { const e = one(p, q) / sig; c += q.s.len * (1 - 1 / (1 + e * e)); } return c / total + 0.6 * ((p[0] - lev.pitch) / 0.12) ** 2 * 0.05 + ((p[1] - lev.roll) / 0.06) ** 2 * 0.03; };
  let best: Fit | null = null;
  for (let a = 0; a < 90; a += 3) for (const dp of [-0.06, -0.03, 0, 0.03, 0.06]) { const p = [lev.pitch + dp, lev.roll, (a * Math.PI) / 180], c = cost(p, SIG * 4); if (!best || c < best.cost) best = { p, cost: c, share: 0 }; }
  let { p } = best!;
  for (const sig of [SIG * 4, SIG * 2, SIG]) {
    let c0 = cost(p, sig), lam = 1e-3;
    for (let it = 0; it < 25; it++) {
      const A = [[1e-9, 0, 0], [0, 1e-9, 0], [0, 0, 1e-9]], g = [0, 0, 0], eps = 1e-5;
      for (const q of use) { const e = one(p, q); if (Math.abs(e) > sig * 6) continue; const w = q.s.len / (1 + (e / sig) ** 2) ** 2 / sig ** 2 / total, J = [0, 1, 2].map((i) => { const s = [...p]; s[i] += eps; return (one(s, q) - e) / eps; }); for (let a = 0; a < 3; a++) { g[a] -= w * J[a] * e; for (let b = 0; b < 3; b++) A[a][b] += w * J[a] * J[b]; } }
      const k1 = 0.03 / 0.0144, k2 = 0.03 / 0.0036; A[0][0] += k1; g[0] -= k1 * (p[0] - lev.pitch); A[1][1] += k2; g[1] -= k2 * (p[1] - lev.roll); for (let a = 0; a < 3; a++) A[a][a] *= 1 + lam;
      const s = solveN(A, g); if (!s) break; const n = p.map((v, i) => v + s[i]), c = cost(n, sig); if (c < c0) { const d = c0 - c; c0 = c; p = n; lam /= 4; if (d < 1e-7) break; } else { lam = Math.max(lam * 6, 1e-4); if (lam > 1e5) break; }
    }
  }
  const good = use.filter((q) => Math.abs(one(p, q)) < SIG * 2).reduce((a, q) => a + q.s.len, 0) / total;
  return { p, cost: cost(p, SIG), share: good };
}

/** Looks for a 5-yard grid in one set of lines. `at` are distances along the normal, in roughly-right yards. */
export function findGrid(at: { d: number; w: number }[], reach = 0.22): { scale: number; offset: number; match: number; lines: number[] } | null {
  if (at.length < 3) return null; const W = at.reduce((a, q) => a + q.w, 0); let best = { m: 0, k: 1, ph: 0 };
  for (let k = 1 - reach; k <= 1 + reach; k += 0.002) { let c = 0, s = 0; for (const q of at) { const a = (2 * Math.PI * q.d * k) / 5; c += q.w * Math.cos(a); s += q.w * Math.sin(a); } const m = Math.hypot(c, s) / W - 0.25 * Math.log(k) ** 2; if (m > best.m) best = { m, k, ph: Math.atan2(s, c) }; }
  const offset = (best.ph * 5) / (2 * Math.PI), near = new Map<number, number>();
  for (const q of at) { const v = (q.d * best.k - offset) / 5, n = Math.round(v); if (Math.abs(v - n) < 0.12) near.set(n, (near.get(n) ?? 0) + q.w); }
  const lines = [...near].filter(([, w]) => w > W * 0.02).map(([n]) => n).sort((a, b) => a - b);
  return lines.length >= 3 && best.m > 0.8 ? { scale: best.k, offset, match: best.m, lines } : null;
}

type Set = { d: number; w: number; dir: number }[];
/** Distance of each painted line from the camera's foot, for one of the two directions. */
function offsets(all: { s: Segment; pose: Pose }[], p: number[], k: number, H: number, aspect: number): Set {
  const dir = p[2] + (k * Math.PI) / 2, nx = -Math.sin(dir), ny = Math.cos(dir);
  return all.flatMap((q) => {
    const pose = tilted(q.pose, p[0], p[1]), u = toGround(q.s.a, pose, H, aspect), v = toGround(q.s.b, pose, H, aspect); if (!u || !v || Math.abs(slant(q.s, pose, H, dir, aspect)) > SIG * 3) return [];
    const du = u.x * nx + u.y * ny, dv = v.x * nx + v.y * ny; return Math.abs(du - dv) < 0.1 * Math.hypot(u.x - v.x, u.y - v.y) ? [{ d: (du + dv) / 2, w: Math.min(q.s.len, 0.5), dir }] : [];
  });
}
/** Everything about one unbroken shot: lens, tilt, camera height, field direction and scale. */
export function solveShot(frames: Frame[], links: Link[], aspect: number, tol: number, opt: { f0?: number; tall?: number; noLines?: boolean } = {}): Solved | null {
  // Paint gives long straight strips in every picture. Rough grass and shadows only give scraps, which must not pass for lines.
  const looked = frames.filter((f) => f.lines.length).length, painted = frames.reduce((n, f) => n + f.lines.filter((s) => s.len > 0.4).length, 0) >= looked * 1.2;
  const base = frames.map((f) => f.pose), long = opt.noLines || !painted ? [] : frames.flatMap((f, i) => f.lines.filter((s) => s.len > 0.2).map((s) => ({ s, i }))), every = Math.max(1, long.length / 220), pickd = long.filter((_, n) => Math.floor(n / every) !== Math.floor((n - 1) / every));
  const tryLens = (f0: number) => {
    const rp = replay(base, links, f0, tol), fr = frames.map((f, i) => ({ ...f, pose: rp.poses[i] })).filter((f) => f.pose.ok), lev = levelFrom(fr, aspect); if (!lev) return null;
    const all = pickd.filter((q) => rp.poses[q.i].ok).map((q) => ({ s: q.s, pose: rp.poses[q.i] })).filter((q) => { const p = tilted(q.pose, lev.pitch, lev.roll); return [q.s.a, q.s.b].every((e) => { const g = toGround(e, p, lev.height * 1.1, aspect); return g && Math.hypot(g.x, g.y) < 100; }); });
    let fit = alignLines(all, lev, aspect); if (fit && fit.share < 0.4) fit = null;
    let held = lev, grid: { across: 0 | 1; g: NonNullable<ReturnType<typeof findGrid>> } | null = null;
    if (fit) { held = levelFrom(fr, aspect, { pitch: fit.p[0], roll: fit.p[1] }) ?? lev; for (const k of [0, 1] as const) { const g = findGrid(offsets(all, fit.p, k, held.height * (opt.tall ?? 1), aspect)); if (g && (!grid || g.match * g.lines.length > grid.g.match * grid.g.lines.length)) grid = { across: k, g }; } }
    // The right lens makes the background, the people and the painted lines all agree.
    const cost = (rp.err / tol) * 5 + held.cost * 1.5 + (fit ? fit.cost * 3 - (grid ? grid.g.match * Math.min(1, grid.g.lines.length / 6) * 0.6 : 0) : 3) + 0.12 * (Math.log(f0 / 1.25) / 0.5) ** 2;
    return { f0, rp, lev: held, fit, all, grid, cost };
  };
  type Got = NonNullable<ReturnType<typeof tryLens>>; let best: Got | null = null;
  const tried: Got[] = []; const look = (f: number) => { const g = tryLens(f); if (g) tried.push(g); if (g && (!best || g.cost < best.cost)) best = g; };
  if (opt.f0) look(opt.f0); else { for (const f of [0.75, 0.95, 1.2, 1.5, 1.9, 2.4, 3.1, 4, 5]) look(f); for (const w of [0.12, 0.055, 0.025]) { const c = (best as Got | null)?.f0; if (!c) break; look(c * (1 - w)); look(c * (1 + w)); } }
  const b = best as Got | null; if (!b) return null;
  const finish = (c: Got): Solved & { score: number } => {
    let height = c.lev.height * (opt.tall ?? 1), paint: Paint | undefined, poses = c.rp.poses.map((p) => tilted(p, c.lev.pitch, c.lev.roll)), score = 0;
    if (c.fit) paint = { angle: c.fit.p[2], share: c.fit.share, count: c.all.length };
    if (paint && c.grid) {
      const { g, across } = c.grid, turned = (across * Math.PI) / 2, done = polish(poses, frames.map((f) => f.lines), { angle: paint.angle + turned, offset: g.offset, height: height * g.scale }, aspect);
      if (done && done.share > 0.6 && done.lines.length >= 3) { poses = done.poses; height = done.grid.height; paint.angle = done.grid.angle - turned; paint.grid = { across, offset: done.grid.offset, match: done.share, lines: done.lines, error: done.error }; score = done.share * done.weight; }
    }
    return { poses, height, level: c.lev, paint, f0: c.f0, method: paint ? 'lines' : 'people', score };
  };
  // Several lenses can look right from one angle, so each good one is finished and the best match with the paint wins.
  const spread: Got[] = []; for (const g of tried.filter((q) => q.grid).sort((x, y) => y.grid!.g.match * Math.min(8, y.grid!.g.lines.length) - y.cost - (x.grid!.g.match * Math.min(8, x.grid!.g.lines.length) - x.cost))) if (spread.length < 4 && spread.every((q) => Math.abs(Math.log(q.f0 / g.f0)) > 0.1)) spread.push(g);
  const near = (f0: number) => { const g = tryLens(f0); return g?.grid ? [g] : []; }; if (spread[0] && !opt.f0) spread.push(...near(spread[0].f0 * 0.87), ...near(spread[0].f0 * 1.15));
  const done = spread.map(finish).sort((x, y) => y.score - x.score)[0]; return done?.score ? done : finish({ ...b, grid: null });
}
export { TALL };
