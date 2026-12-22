// Uses painted lines to sharpen the camera. On any marked field the lines run in two directions at
// right angles, and flag and American football lines sit a whole number of 5 yards apart.
import type { Field } from '../core/types';
import { levelFrom, TALL, toGround, toPicture, type Level, type Person } from './ground';
import type { Segment } from './lines';
import { layPitch, type Laid } from './pitch';
import { polish, type Rails } from './polish';
import { mul, solveN, tilt, replay, type Link, type M3, type Pose } from './view';
import { size } from './size';

export type Frame = { pose: Pose; people: Person[]; lines: Segment[] };
export type Paint = {
  /** Direction of one set of lines on the ground, in radians from "right of the camera"; the other set is at right angles. */
  angle: number; share: number; count: number;
  /** Set when the lines sit on a 5-yard grid: which set (0 or 1), and where the grid starts along its normal. */
  grid?: { across: 0 | 1; offset: number; match: number; lines: number[]; error?: number };
  /** Where the whole pitch lies on the paint, when the sidelines show. */
  laid?: Laid;
};
export type Solved = { poses: Pose[]; height: number; level: Level; paint?: Paint; f0: number; method: 'lines' | 'people' };

const SIG = 0.0022;
/** How far a painted piece is from running along `angle` on the ground, in picture heights. */
export function slant(s: Segment, pose: Pose, H: number, angle: number, aspect: number): number {
  const m = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, g = toGround(m, pose, H, aspect); if (!g) return 1;
  const far = Math.hypot(g.x, g.y); if (far > 110) return 1; const k = far * 0.02, q = toPicture({ x: g.x + Math.cos(angle) * k, y: g.y + Math.sin(angle) * k }, 0, pose, H, aspect); if (!q) return 1;
  const ux = (q.x - m.x) * aspect, uy = q.y - m.y, vx = (s.b.x - s.a.x) * aspect, vy = s.b.y - s.a.y, l = Math.hypot(ux, uy); return l < 1e-9 ? 1 : ((ux * vy - uy * vx) / l) / 2;
}
const tilted = (p: Pose, by: M3): Pose => ({ ...p, r: mul(by, p.r) });

type Fit = { p: number[]; cost: number; share: number };
export function alignLines(use: { s: Segment; pose: Pose }[], lev: Level, aspect: number): Fit | null {
  const total = use.reduce((a, q) => a + q.s.len, 0); if (use.length < 6 || total < 1.2) return null;
  const n = use.length, H = lev.height, had = Float64Array.from(use.flatMap(({ s, pose }) => { const x = (s.a.x + s.b.x) / 2, y = (s.a.y + s.b.y) / 2; return [...pose.r, x, y, ((x - 0.5) * aspect) / pose.f, (0.5 - y) / pose.f, pose.f, (s.b.x - s.a.x) * aspect, s.b.y - s.a.y, s.len]; }));
  // For one tilt: where the middle of each piece meets the ground, 2% of how far away that is (-1 when it does not), and the camera's turn. The direction of the lines is not needed for this, so it is worked out once per tilt.
  type Aim = Float64Array; const spare = (): Aim => new Float64Array(n * 12);
  const aim = (into: Aim, p: number[]): Aim => {
    const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = tilt(p[0], p[1]);
    for (let i = 0, o = 0, q = 0; i < n; i++, o += 17, q += 12) {
      const b0 = had[o], b1 = had[o + 1], b2 = had[o + 2], b3 = had[o + 3], b4 = had[o + 4], b5 = had[o + 5], b6 = had[o + 6], b7 = had[o + 7], b8 = had[o + 8], x = had[o + 11], y = had[o + 12];
      const r0 = a0 * b0 + a1 * b3 + a2 * b6, r1 = a0 * b1 + a1 * b4 + a2 * b7, r2 = a0 * b2 + a1 * b5 + a2 * b8, r3 = a3 * b0 + a4 * b3 + a5 * b6, r4 = a3 * b1 + a4 * b4 + a5 * b7, r5 = a3 * b2 + a4 * b5 + a5 * b8, r6 = a6 * b0 + a7 * b3 + a8 * b6, r7 = a6 * b1 + a7 * b4 + a8 * b7, r8 = a6 * b2 + a7 * b5 + a8 * b8;
      const down = r3 * x + r4 * y + r5; into[q + 2] = -1; if (!(down < -1e-3)) continue; const gx = (-(r0 * x + r1 * y + r2) * H) / down, gy = (-(r6 * x + r7 * y + r8) * H) / down, far = size(gx, gy); if (far > 110) continue;
      into[q] = gx; into[q + 1] = gy; into[q + 2] = far * 0.02; into[q + 3] = r0; into[q + 4] = r1; into[q + 5] = r2; into[q + 6] = r3; into[q + 7] = r4; into[q + 8] = r5; into[q + 9] = r6; into[q + 10] = r7; into[q + 11] = r8;
    }
    return into;
  };
  /** The same as `slant`, for piece `i` and the direction (c, s). */
  const lean = (v: Aim, i: number, c: number, s: number): number => {
    const q = i * 12, o = i * 17, k = v[q + 2]; if (k < 0) return 1; const x = v[q] + c * k, y = v[q + 1] + s * k, d = v[q + 5] * x + v[q + 8] * -H + v[q + 11] * y; if (!(d > 1e-3)) return 1; const f = had[o + 13];
    const ux = (0.5 + (((v[q + 3] * x + v[q + 6] * -H + v[q + 9] * y) / d) * f) / aspect - had[o + 9]) * aspect, uy = 0.5 - ((v[q + 4] * x + v[q + 7] * -H + v[q + 10] * y) / d) * f - had[o + 10], l = size(ux, uy); return l < 1e-9 ? 1 : ((ux * had[o + 15] - uy * had[o + 14]) / l) / 2;
  };
  /** How far each piece is from the nearer of the two directions at right angles. */
  const ways = (angle: number) => [Math.cos(angle), Math.sin(angle), Math.cos(angle + Math.PI / 2), Math.sin(angle + Math.PI / 2)];
  const one = (v: Aim, i: number, w: number[]) => { const a = lean(v, i, w[0], w[1]), b = lean(v, i, w[2], w[3]); return Math.abs(a) < Math.abs(b) ? a : b; };
  /** Stops early once it is sure to be above `most`, and then gives Infinity. */
  const cost = (p: number[], v: Aim, sig: number, most: number) => { const w = ways(p[2]), more = 0.6 * ((p[0] - lev.pitch) / 0.12) ** 2 * 0.05, side = ((p[1] - lev.roll) / 0.06) ** 2 * 0.03; let c = 0; for (let i = 0; i < n; i++) { const e = one(v, i, w) / sig; c += had[i * 17 + 16] * (1 - 1 / (1 + e * e)); if ((i & 15) === 15 && c / total + more + side > most) return Infinity; } return c / total + more + side; };
  let best: Fit | null = null; const tips = [-0.06, -0.03, 0, 0.03, 0.06].map((dp) => { const p = [lev.pitch + dp, lev.roll, 0]; return { p, v: aim(spare(), p) }; });
  for (let a = 0; a < 90; a += 3) for (const t of tips) { const p = [t.p[0], t.p[1], (a * Math.PI) / 180], c = cost(p, t.v, SIG * 4, best ? best.cost : Infinity); if (!best || c < best.cost) best = { p, cost: c, share: 0 }; }
  let { p } = best!, [now, next, up, over] = tips.map((t) => t.v); aim(now, p); const J = [0, 0, 0], eps = 1e-5;
  for (const sig of [SIG * 4, SIG * 2, SIG]) {
    let c0 = cost(p, now, sig, Infinity), lam = 1e-3, A0: number[][] | null = null, g = [0, 0, 0];
    for (let it = 0; it < 25; it++) {
      // After a step that did not help, only the step size changes, so the sums are still good.
      if (!A0) {
        A0 = [[1e-9, 0, 0], [0, 1e-9, 0], [0, 0, 1e-9]]; g = [0, 0, 0]; const w0 = ways(p[2]), w1 = ways(p[2] + eps); aim(up, [p[0] + eps, p[1]]); aim(over, [p[0], p[1] + eps]);
        for (let i = 0; i < n; i++) { const e = one(now, i, w0); if (Math.abs(e) > sig * 6) continue; const w = had[i * 17 + 16] / (1 + (e / sig) ** 2) ** 2 / sig ** 2 / total; J[0] = (one(up, i, w0) - e) / eps; J[1] = (one(over, i, w0) - e) / eps; J[2] = (one(now, i, w1) - e) / eps; for (let a = 0; a < 3; a++) { g[a] -= w * J[a] * e; for (let b = 0; b < 3; b++) A0[a][b] += w * J[a] * J[b]; } }
        const k1 = 0.03 / 0.0144, k2 = 0.03 / 0.0036; A0[0][0] += k1; g[0] -= k1 * (p[0] - lev.pitch); A0[1][1] += k2; g[1] -= k2 * (p[1] - lev.roll);
      }
      const A = A0.map((r) => [...r]); for (let a = 0; a < 3; a++) A[a][a] *= 1 + lam;
      const s = solveN(A, g); if (!s) break; const to = p.map((v, i) => v + s[i]), c = cost(to, aim(next, to), sig, c0); if (c < c0) { const d = c0 - c; c0 = c; p = to; [now, next] = [next, now]; A0 = null; lam /= 4; if (d < 1e-7) break; } else { lam = Math.max(lam * 6, 1e-4); if (lam > 1e5) break; }
    }
  }
  const w = ways(p[2]), good = use.filter((_, i) => Math.abs(one(now, i, w)) < SIG * 2).reduce((a, q) => a + q.s.len, 0) / total;
  return { p, cost: cost(p, now, SIG, Infinity), share: good };
}

/** Looks for a 5-yard grid in one set of lines. `at` are distances along the normal, in roughly-right yards. */
export function findGrid(at: { d: number; w: number }[], reach = 0.22, need = 0.8): { scale: number; offset: number; match: number; lines: number[] } | null {
  if (at.length < 3) return null; const W = at.reduce((a, q) => a + q.w, 0); let best = { m: 0, k: 1, ph: 0 };
  for (let k = 1 - reach; k <= 1 + reach; k += 0.002) { let c = 0, s = 0; for (const q of at) { const a = (2 * Math.PI * q.d * k) / 5; c += q.w * Math.cos(a); s += q.w * Math.sin(a); } const m = Math.hypot(c, s) / W - 0.25 * Math.log(k) ** 2; if (m > best.m) best = { m, k, ph: Math.atan2(s, c) }; }
  const offset = (best.ph * 5) / (2 * Math.PI), near = new Map<number, number>();
  for (const q of at) { const v = (q.d * best.k - offset) / 5, n = Math.round(v); if (Math.abs(v - n) < 0.12) near.set(n, (near.get(n) ?? 0) + q.w); }
  const lines = [...near].filter(([, w]) => w > W * 0.02).map(([n]) => n).sort((a, b) => a - b);
  return lines.length >= (need < 0.8 ? 2 : 3) && best.m > need ? { scale: best.k, offset, match: best.m, lines } : null;
}

type Set = { d: number; w: number; dir: number }[];
/** Distance of each painted line from the camera's foot, for one of the two directions. */
function offsets(all: { s: Segment; pose: Pose }[], p: number[], k: number, H: number, aspect: number): Set {
  const dir = p[2] + (k * Math.PI) / 2, nx = -Math.sin(dir), ny = Math.cos(dir), by = tilt(p[0], p[1]);
  return all.flatMap((q) => {
    const pose = tilted(q.pose, by), u = toGround(q.s.a, pose, H, aspect), v = toGround(q.s.b, pose, H, aspect); if (!u || !v || Math.abs(slant(q.s, pose, H, dir, aspect)) > SIG * 3) return [];
    const du = u.x * nx + u.y * ny, dv = v.x * nx + v.y * ny; return Math.abs(du - dv) < 0.1 * Math.hypot(u.x - v.x, u.y - v.y) ? [{ d: (du + dv) / 2, w: Math.min(q.s.len, 0.5), dir }] : [];
  });
}
/** Everything about one unbroken shot: lens, tilt, camera height, field direction and scale. */
export function solveShot(frames: Frame[], links: Link[], aspect: number, tol: number, opt: { f0?: number; tall?: number; noLines?: boolean; field?: Field } = {}): Solved | null {
  // Paint gives long straight strips in every picture. Rough grass and shadows only give scraps, which must not pass for lines.
  const looked = frames.filter((f) => f.lines.length).length, painted = frames.reduce((n, f) => n + f.lines.filter((s) => s.len > 0.4).length, 0) >= looked * 1.2, maybe = !!opt.field && frames.reduce((n, f) => n + f.lines.filter((s) => s.len > 0.2).length, 0) >= looked * 3;
  const base = frames.map((f) => f.pose), long = opt.noLines || !(painted || maybe) ? [] : frames.flatMap((f, i) => f.lines.filter((s) => s.len > 0.2).map((s) => ({ s, i }))), every = Math.max(1, long.length / 220), pickd = long.filter((_, n) => Math.floor(n / every) !== Math.floor((n - 1) / every));
  type Way = { across: 0 | 1; g: NonNullable<ReturnType<typeof findGrid>> };
  const lay = (poses: Pose[], height: number, angle: number, offset: number) => (opt.field ? layPitch(frames, poses, height, aspect, angle, offset, opt.field) : null);
  const tryLens = (f0: number) => {
    const rp = replay(base, links, f0, tol), fr = frames.map((f, i) => ({ ...f, pose: rp.poses[i] })).filter((f) => f.pose.ok), lev = levelFrom(fr, aspect); if (!lev) return null; const by = tilt(lev.pitch, lev.roll);
    const all = pickd.filter((q) => rp.poses[q.i].ok).map((q) => ({ s: q.s, pose: rp.poses[q.i] })).filter((q) => { const p = tilted(q.pose, by); return [q.s.a, q.s.b].every((e) => { const g = toGround(e, p, lev.height * 1.1, aspect); return g && Math.hypot(g.x, g.y) < 100; }); });
    let fit = alignLines(all, lev, aspect); if (fit && fit.share < 0.4) fit = null;
    let held = lev, grid: Way | null = null; const ways: Way[] = [];
    if (fit) { held = levelFrom(fr, aspect, { pitch: fit.p[0], roll: fit.p[1] }) ?? lev; for (const k of [0, 1] as const) { const g = findGrid(offsets(all, fit.p, k, held.height * (opt.tall ?? 1), aspect), 0.22, opt.field ? 0.5 : 0.8); if (g) ways.push({ across: k, g }); if (g && (!grid || g.match * g.lines.length > grid.g.match * grid.g.lines.length)) grid = { across: k, g }; } }
    // The right lens makes the background, the people and the painted lines all agree.
    const cost = (rp.err / tol) * 5 + held.cost * 1.5 + (fit ? fit.cost * 3 - (grid ? grid.g.match * Math.min(1, grid.g.lines.length / 6) * 0.6 : 0) : 3) + 0.12 * (Math.log(f0 / 1.25) / 0.5) ** 2;
    return { f0, rp, lev: held, fit, all, grid, ways, cost };
  };
  type Got = NonNullable<ReturnType<typeof tryLens>>; let best: Got | null = null;
  const tried: Got[] = []; const look = (f: number) => { const g = tryLens(f); if (g) tried.push(g); if (g && (!best || g.cost < best.cost)) best = g; };
  if (opt.f0) look(opt.f0); else { for (const f of [0.75, 0.95, 1.2, 1.5, 1.9, 2.4, 3.1, 4, 5]) look(f); for (const w of [0.12, 0.055, 0.025]) { const c = (best as Got | null)?.f0; if (!c) break; look(c * (1 - w)); look(c * (1 + w)); } }
  const b = best as Got | null; if (!b) return null;
  type Seg = { poses: Pose[]; grid: { angle: number; offset: number; height: number } };
  const on = (n: Seg, rails?: Rails) => polish(n.poses, frames.map((f) => f.lines), n.grid, aspect, rails), certain = (l: Laid | null): l is Laid => !!l && l.share > 0.35 && l.lead > 0.12 && (l.good >= 3 || (l.good === 2 && l.share > 1)) && Math.abs(l.far - l.near - opt.field!.width) < 1.3;
  const finish = (c: Got): Solved & { score: number } => {
    const by = tilt(c.lev.pitch, c.lev.roll); let height = c.lev.height * (opt.tall ?? 1), paint: Paint | undefined, poses = c.rp.poses.map((p) => tilted(p, by)), score = 0;
    if (c.fit) paint = { angle: c.fit.p[2], share: c.fit.share, count: c.all.length };
    if (paint && c.grid) {
      const { g, across } = c.grid, turned = (across * Math.PI) / 2;
      let done = on({ poses, grid: { angle: paint.angle + turned, offset: g.offset, height: height * g.scale } }), laid = done && lay(done.poses, done.grid.height, done.grid.angle, done.grid.offset);
      // The sidelines are a known distance apart, so further passes hold them there too. That settles a lens the yard lines alone leave open.
      while (done && laid && laid.share > 0.2) {
        const W = opt.field!.width, more: ReturnType<typeof on> = on(done, { near: laid.near, far: laid.far, width: W }), l: Laid | null = more && lay(more.poses, more.grid.height, more.grid.angle, more.grid.offset);
        if (!more || !l || more.share < done.share - 0.08 || l.share <= laid.share) break; done = more; laid = l; if (Math.abs(l.far - l.near - W) < 0.6) break;
      }
      const sure = certain(laid);
      if (done && done.share > (sure ? 0.4 : painted ? 0.6 : 2) && done.lines.length >= 3) {
        poses = done.poses; height = done.grid.height; paint.angle = done.grid.angle - turned; paint.grid = { across, offset: done.grid.offset, match: done.share, lines: done.lines, error: done.error }; if (sure) paint.laid = laid!;
        // Two sidelines can pass for 5-yard lines too, so what counts is how well the whole pitch lies on the paint.
        score = done.share * done.weight * (opt.field ? (0.5 + 2 * Math.max(-0.2, Math.min(1.5, laid?.share ?? -0.2))) * (laid && laid.good < 2 ? 0.05 : 0.2 + 0.27 * Math.min(3, laid?.good ?? 0)) * (laid ? 0.4 + 0.6 * Math.exp(-(((laid.far - laid.near - opt.field.width) / 1.5) ** 2)) : 1) : 1);
      }
    }
    return { poses, height, level: c.lev, paint, f0: c.f0, method: paint ? 'lines' : 'people', score };
  };
  // Several lenses can look right from one angle, so each good one is finished and the best match with the paint wins.
  const worth = (q: Got) => q.grid!.g.match * Math.min(8, q.grid!.g.lines.length) - q.cost, options = tried.flatMap((q) => q.ways.map((grid): Got => ({ ...q, grid }))).sort((x, y) => worth(y) - worth(x)), spread: Got[] = [];
  for (const g of options) if (spread.length < 4 && spread.every((q) => q.grid!.across !== g.grid!.across || Math.abs(Math.log(q.f0 / g.f0)) > 0.1)) spread.push(g);
  const near = (f0: number) => { const g = tryLens(f0); return g?.grid ? [g] : []; }; if (spread[0] && !opt.f0) spread.push(...near(spread[0].f0 * 0.87), ...near(spread[0].f0 * 1.15));
  const done = spread.map(finish).sort((x, y) => y.score - x.score)[0];
  // Faint lines are only believed when the whole pitch fits on them.
  if (!painted && maybe && !opt.noLines && !done?.paint?.laid) return solveShot(frames, links, aspect, tol, { ...opt, noLines: true });
  return done?.score ? done : finish({ ...b, grid: null });
}
export { TALL };
