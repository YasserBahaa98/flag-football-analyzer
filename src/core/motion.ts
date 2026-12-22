import { solve } from './homography';

export type Sample = { t: number; x: number; y: number; vx: number; vy: number; speed: number };
export const YPS_TO_MPH = 3600 / 1760;

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/**
 * Turn noisy or sparse positions into a smooth path with speed.
 * Each output fits a parabola to the points around it, so it copes with uneven
 * spacing (hand clicks every half second, or AI points several times a second).
 */
export function smooth(points: { t: number; x: number; y: number }[], step = 0.1): Sample[] {
  const p = [...points].sort((a, b) => a.t - b.t).filter((q, i, a) => i === 0 || q.t - a[i - 1].t > 1e-4);
  if (p.length < 2) return p.map((q) => ({ ...q, vx: 0, vy: 0, speed: 0 }));
  const gap = median(p.slice(1).map((q, i) => q.t - p[i].t));
  // Jitter shows up as back-and-forth between neighbouring points. More jitter, more smoothing.
  const wobble = p.slice(2).map((q, i) => Math.hypot(q.x - 2 * p[i + 1].x + p[i].x, q.y - 2 * p[i + 1].y + p[i].y));
  const jitter = gap < 0.3 ? median(wobble) / 2.45 : 0;
  const base = Math.max(0.45 + Math.min(0.55, Math.max(0, jitter - 0.12) * 1.3), gap * 2.2);
  const out: Sample[] = [];
  const n = Math.round((p[p.length - 1].t - p[0].t) / step);
  for (let i = 0; i <= n; i++) {
    const t = Math.min(p[0].t + i * step, p[p.length - 1].t);
    let h = base;
    let near = p.filter((q) => Math.abs(q.t - t) < h);
    while (near.length < Math.min(4, p.length) && h < 4) { h *= 1.3; near = p.filter((q) => Math.abs(q.t - t) < h); }
    out.push(fitAt(near, t, h, gap < 0.3) ?? linearAt(p, t));
  }
  return out;
}

function fitAt(near: { t: number; x: number; y: number }[], t: number, h: number, dense: boolean): Sample | null {
  if (near.length < 4) return null;
  const s = new Array(5).fill(0), bx = [0, 0, 0], by = [0, 0, 0];
  for (const q of near) {
    const d = q.t - t, w = (1 - Math.abs(d / h) ** 3) ** 3;
    let pow = w;
    for (let k = 0; k < 5; k++) { s[k] += pow; if (k < 3) { bx[k] += pow * q.x; by[k] += pow * q.y; } pow *= d; }
  }
  const a = [[s[0], s[1], s[2]], [s[1], s[2], s[3]], [s[2], s[3], s[4]]];
  const cx = solve(a, bx), cy = solve(a, by);
  if (!cx || !cy) return null;
  // At the ends of a path all points lie on one side, and there the slope of a parabola is mostly guesswork: people seemed to
  // sprint at 18 yards a second in their first or last moment. The slope of a straight line takes over there. Places stay as they are.
  // Hand clicks are half a second apart, and a straight line over so long a time would be worse.
  const lean = s[1] / s[0], one = !dense ? 0 : Math.min(1, Math.max(0, (Math.abs(lean) / h - 0.06) / 0.14)), wide = s[2] - s[1] * lean;
  const slope = (c: number[], b: number[]) => (one > 0 && wide > 1e-9 ? c[1] + ((b[1] - b[0] * lean) / wide - c[1]) * one : c[1]), vx = slope(cx, bx), vy = slope(cy, by);
  return { t, x: cx[0], y: cy[0], vx, vy, speed: Math.hypot(vx, vy) };
}

function linearAt(p: { t: number; x: number; y: number }[], t: number): Sample {
  let i = p.findIndex((q) => q.t >= t);
  if (i < 1) i = 1;
  const a = p[i - 1], b = p[i], dt = b.t - a.t || 1, f = (t - a.t) / dt;
  const vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
  return { t, x: a.x + vx * dt * f, y: a.y + vy * dt * f, vx, vy, speed: Math.hypot(vx, vy) };
}

/** Position at a time, or null outside the tracked period (with a little slack). */
export function at(path: Sample[], t: number, slack = 0.25): Sample | null {
  if (!path.length || t < path[0].t - slack || t > path[path.length - 1].t + slack) return null;
  if (t <= path[0].t) return path[0];
  if (t >= path[path.length - 1].t) return path[path.length - 1];
  let lo = 0, hi = path.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path[m].t <= t) lo = m; else hi = m; }
  const a = path[lo], b = path[hi], f = (t - a.t) / (b.t - a.t || 1), mix = (u: number, v: number) => u + (v - u) * f;
  return { t, x: mix(a.x, b.x), y: mix(a.y, b.y), vx: mix(a.vx, b.vx), vy: mix(a.vy, b.vy), speed: mix(a.speed, b.speed) };
}

export const between = (path: Sample[], a: number, b: number) => path.filter((s) => s.t >= a - 1e-6 && s.t <= b + 1e-6);

/**
 * Yards covered while actually moving. Tracking jitter makes a standing player
 * look like they are shuffling, so slow drift is ignored and the path is
 * measured in 0.3 s strides.
 */
export function distance(path: Sample[], still = 1.2): number {
  let sum = 0, from = 0;
  for (let i = 1; i < path.length; i++) {
    if (path[i].t - path[from].t < 0.3 - 1e-6 && i < path.length - 1) continue;
    const d = Math.hypot(path[i].x - path[from].x, path[i].y - path[from].y), dt = path[i].t - path[from].t;
    if (dt > 0 && d / dt > still) sum += d;
    from = i;
  }
  return sum;
}

/** Fastest speed held for about 0.3 s, which ignores single-frame spikes. */
export function topSpeed(path: Sample[]): number {
  const inner = path.length > 6 ? path.slice(2, -2) : path;
  let best = 0;
  for (let i = 0; i < inner.length; i++) {
    const w = inner.slice(Math.max(0, i - 1), i + 2);
    best = Math.max(best, w.reduce((s, q) => s + q.speed, 0) / w.length);
  }
  return best;
}

/** Best speed gain over 0.5 s, in yards per second squared. */
export function burst(path: Sample[]): number {
  let best = 0;
  for (let i = 5; i < path.length; i++) best = Math.max(best, (path[i].speed - path[i - 5].speed) / (path[i].t - path[i - 5].t || 1));
  return best;
}
