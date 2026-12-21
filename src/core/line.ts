// Calmer lines for drawing on the field. Only the drawing changes: speeds,
// distances and the players' positions always use the path itself.
import type { Pt } from './types';

export type Dot = Pt & { t: number };
/** A drawn point never strays further than this from the path, in yards: under a foot. */
export const LEEWAY = 0.3;
/** How big a turn has to be to count. Higher is straighter. Chosen by measuring against known shapes. */
const TURN = 1.1, STEP = 0.25;

/**
 * Straight lines through the middle of the wiggles, turning only where the player really turned
 * (known as trend filtering). It weighs closeness to the path against the number of turns,
 * so corners stay corners instead of being cut, and shakes that average out disappear.
 */
export function calm(path: Dot[], leeway = LEEWAY, step = STEP): Dot[] {
  const q: Dot[] = path.length ? [path[0]] : []; let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = Math.hypot(b.x - a.x, b.y - a.y); let s = step - carry;
    while (s <= d) { const k = s / d; q.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, t: a.t + (b.t - a.t) * k }); s += step; }
    carry = d - (s - step);
  }
  if (path.length > 1) { const e = path[path.length - 1], l = q[q.length - 1]; if (Math.hypot(e.x - l.x, e.y - l.y) > step / 2 || q.length < 2) q.push(e); else q[q.length - 1] = e; }
  const n = q.length; if (n < 4) return q;
  // Find p with little |second difference| yet close to q, by repeating two easy steps:
  // solve a five-wide band of equations (factored once), then drop the turns that are too small to be real.
  const RHO = TURN * 6, a0 = new Float64Array(n).fill(1), a1 = new Float64Array(n), a2 = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) { a0[i - 1] += RHO; a0[i] += 4 * RHO; a0[i + 1] += RHO; a1[i - 1] -= 2 * RHO; a1[i] -= 2 * RHO; a2[i - 1] += RHO; }
  a0[0] += 1e4; a0[n - 1] += 1e4; // the two ends stay where the player started and finished
  const d = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    d[i] = a0[i] - (i > 0 ? l1[i - 1] ** 2 * d[i - 1] : 0) - (i > 1 ? l2[i - 2] ** 2 * d[i - 2] : 0);
    l1[i] = (a1[i] - (i > 0 ? l1[i - 1] * l2[i - 1] * d[i - 1] : 0)) / d[i]; l2[i] = a2[i] / d[i];
  }
  const solve = (r: Float64Array) => {
    for (let i = 0; i < n; i++) r[i] -= (i > 0 ? l1[i - 1] * r[i - 1] : 0) + (i > 1 ? l2[i - 2] * r[i - 2] : 0);
    for (let i = n - 1; i >= 0; i--) r[i] = r[i] / d[i] - (i < n - 1 ? l1[i] * r[i + 1] : 0) - (i < n - 2 ? l2[i] * r[i + 2] : 0);
  };
  const f64 = () => new Float64Array(n), zx = f64(), zy = f64(), ux = f64(), uy = f64(), px = f64(), py = f64();
  for (let k = 0; k < 250; k++) {
    for (let i = 0; i < n; i++) { const w = i === 0 || i === n - 1 ? 1 + 1e4 : 1; px[i] = q[i].x * w; py[i] = q[i].y * w; }
    for (let i = 1; i < n - 1; i++) { const gx = RHO * (zx[i] - ux[i]), gy = RHO * (zy[i] - uy[i]); px[i - 1] += gx; px[i] -= 2 * gx; px[i + 1] += gx; py[i - 1] += gy; py[i] -= 2 * gy; py[i + 1] += gy; }
    solve(px); solve(py);
    for (let i = 1; i < n - 1; i++) {
      const vx = px[i - 1] - 2 * px[i] + px[i + 1] + ux[i], vy = py[i - 1] - 2 * py[i] + py[i + 1] + uy[i], m = Math.hypot(vx, vy), s = Math.max(0, 1 - TURN / RHO / (m || 1));
      zx[i] = vx * s; zy[i] = vy * s; ux[i] = vx - zx[i]; uy[i] = vy - zy[i];
    }
  }
  // Soften the joints a touch, and never go further from the path than the leeway.
  let out = q.map((p, i) => ({ t: p.t, x: px[i], y: py[i] }));
  for (let k = 0; k < 2; k++) out = out.map((p, i) => (i && i < n - 1 ? { t: p.t, x: (out[i - 1].x + 2 * p.x + out[i + 1].x) / 4, y: (out[i - 1].y + 2 * p.y + out[i + 1].y) / 4 } : p));
  return out.map((p, i) => { const vx = p.x - q[i].x, vy = p.y - q[i].y, far = Math.hypot(vx, vy), s = i === 0 || i === n - 1 ? 0 : far > leeway ? leeway / far : 1; return { t: p.t, x: q[i].x + vx * s, y: q[i].y + vy * s }; });
}
