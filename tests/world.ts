// A made-up game with known answers: a camera that turns and zooms over textured grass, and people who run known lines.
import type { Gray } from '../src/core/camera';
import type { Pt } from '../src/core/types';
import { toGround, toPicture } from '../src/auto/ground';
import { mul, ray, spin, tilt, turn, type Pose } from '../src/auto/view';
import type { Seen } from '../src/auto/people';

export const ASPECT = 16 / 9;
const hash = (x: number, y: number) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
export function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export type World = { height: number; lens: number; lines: boolean; angle: number; look: (t: number) => { yaw: number; zoom: number }; pitch: number; /** How far the ball lies from the end line on the left; the paint then stops at both end lines. */ from?: number };
export const poseOf = (w: World, t: number): Pose => { const { yaw, zoom } = w.look(t); return { t, r: mul(spin(0, yaw, 0), tilt(w.pitch, 0)), f: w.lens * zoom, ok: true }; };
/** Field position (x along the field from the ball, y away from the camera) to a place on the ground seen from the camera. */
export const ground = (w: World, p: Pt, depth = 24): Pt => { const c = Math.cos(w.angle), s = Math.sin(w.angle); return { x: p.x * c - p.y * s, y: depth + p.x * s + p.y * c }; };
export function draw(w: World, t: number, rows: number): Gray {
  const h = rows, W = Math.round((rows * ASPECT) / 2) * 2, d = new Uint8Array(W * h), pose = poseOf(w, t), c = Math.cos(w.angle), s = Math.sin(w.angle), shift = w.from === undefined ? 1.7 : 5 - (w.from % 5), foot = (540 / rows) * 0.0009;
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
    const p = { x: (x + 0.5) / W, y: (y + 0.5) / h }, g = toGround(p, pose, w.height, ASPECT); let v: number;
    if (g && Math.hypot(g.x, g.y) < 90) {
      const far = Math.hypot(g.x, g.y), fine = Math.min(1, 14 / far); v = 92 + 60 * (noise(g.x * 0.7 + 50, g.y * 0.7 + 50) - 0.5) + 50 * fine * (noise(g.x * 3 + 90, g.y * 3) - 0.5);
      if (w.lines) { const u = g.x * c + (g.y - 24) * s, q = -g.x * s + (g.y - 24) * c, blur = 0.06 + far * far * foot * 0.12, near = Math.abs(u - Math.round((u - shift) / 5) * 5 - shift), side = Math.min(Math.abs(q - 12.5), Math.abs(q + 12.5)); const X = w.from === undefined ? 20 : u + w.from, inside = X > -0.1 && X < 70.1, blank = w.from !== undefined && ((X > 0.5 && X < 9.5) || (X > 60.5 && X < 69.5)); if (inside && !blank && Math.abs(q) < 12.6 && near < 0.07 + far * foot) v += 110 * Math.min(1, 0.07 / (far * foot) + 0.3); if (inside && side < blur + 0.05) v += 90 * Math.min(1, 0.1 / blur + 0.2); }
    } else { const q = turn(pose.r, ray(p, pose.f, ASPECT)), a = Math.atan2(q[0], q[2]) * 40, b = (q[1] / Math.hypot(q[0], q[2])) * 40; v = b > 7 ? 205 : 60 + 90 * noise(a + 200, b + 200) + 40 * noise(a * 3 + 200, b * 3 + 200); }
    d[y * W + x] = Math.max(0, Math.min(255, v));
  }
  return { w: W, h, d };
}

export type Runner = { role: 'qb' | 'off' | 'def' | 'ref' | 'crowd'; at: (t: number) => Pt; color: [number, number, number] };
export const SNAP = 2.4, END = 6.6;
const ORANGE: [number, number, number] = [205, 95, 40], BLUE: [number, number, number] = [45, 80, 170];
/** Runs through the given spots at a speed in yards per second, after waiting for the snap. */
const go = (spots: [number, number][], speed: number, wait = 0) => (t: number): Pt => {
  let left = Math.max(0, t - SNAP - wait); left = left < 0.6 ? (left * left) / 1.2 * speed : (left - 0.3) * speed;
  for (let i = 1; i < spots.length; i++) { const [a, b] = [spots[i - 1], spots[i]], n = Math.hypot(b[0] - a[0], b[1] - a[1]); if (left <= n) return { x: a[0] + ((b[0] - a[0]) * left) / n, y: a[1] + ((b[1] - a[1]) * left) / n }; left -= n; }
  const e = spots[spots.length - 1]; return { x: e[0], y: e[1] };
};
/** `way` 1 attacks to the right of the picture, -1 to the left. */
export const people = (way: 1 | -1): Runner[] => {
  const X = (l: [number, number][]) => l.map(([x, y]) => [x * way, y] as [number, number]);
  const o = (s: [number, number][], v: number, role: Runner['role'] = 'off'): Runner => ({ role, at: go(X(s), v), color: ORANGE }), d = (s: [number, number][], v: number, wait = 0.35): Runner => ({ role: 'def', at: go(X(s), v, wait), color: BLUE });
  return [o([[-5, 0], [-6.5, 1]], 1.5, 'qb'), o([[-0.4, 0.2], [5, 1], [6, 5]], 4.6), o([[-0.6, 9], [12, 9], [16, 4]], 6), o([[-0.6, -9], [5, -9], [9, -2]], 5.6), o([[-1.4, 5], [9, 5], [9, 11]], 5.4),
    d([[5, 8.6], [15, 8.2], [15, 4]], 5.6), d([[5, -8.4], [9, -6], [9, -2]], 4.8), d([[6, 4], [10, 6], [10, 11]], 4.7), d([[7, 0], [-4, 0.5]], 5.2, 0), d([[12, 0], [18, 4]], 4),
    { role: 'ref', at: () => ({ x: 2 * way, y: 15.5 }), color: [120, 120, 120] }, ...[-9, -7, 11, 14].map((x): Runner => ({ role: 'crowd', at: (t) => ({ x: x + 0.1 * Math.sin(t), y: 17 }), color: [90, 60, 60 + x * 4] }))];
};
/** Real boxes end below the front foot, not between the feet: 6 % of a person's height lower, measured on 170 places marked by hand in a real game. */
const LOW = 0.06;
/** What the AI would report: boxes with a little error, shorter than they should be when someone bends, and sometimes nothing. */
export function boxes(w: World, l: Runner[], t: number, r: () => number): (Seen & { who: number })[] {
  const pose = poseOf(w, t);
  return l.flatMap((p, who) => {
    const g = ground(w, p.at(t)), foot = toPicture(g, 0, pose, w.height, ASPECT), head = toPicture(g, 1.88 * (0.93 + 0.12 * hash(who, 7)), pose, w.height, ASPECT); if (!foot || !head || r() < 0.06) return [];
    const h = (foot.y - head.y) * (1 + (r() - 0.6) * 0.06), wd = (h * 0.42) / ASPECT, x = foot.x + (r() - 0.5) * h * 0.05, y = foot.y + (foot.y - head.y) * LOW + (r() - 0.5) * h * 0.04;
    return x < 0.01 || x > 0.99 || y > 1 ? [] : [{ x: x - wd / 2, y: y - h, w: wd, h, score: 0.55 + r() * 0.4, color: p.color.map((c) => c + (r() - 0.5) * 22) as [number, number, number], who }];
  });
}
