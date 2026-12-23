// Finds throws. The ball finder names a dozen spots in every picture and most are wrong: a shoe, a glove, a painted mark. But only
// a thrown ball crosses the picture fast, on a smooth curve, and mostly outside of everybody's outline.
import type { Pt } from '../core/types';
import type { Pose } from './view';
import { ray, turn } from './view';

export type Spot = { x: number; y: number; s: number };
/** Where people are in one picture, as the share of the picture: middle, top, bottom and half the width. */
export type Box = { x: number; top: number; low: number; half: number };
export type Look = { t: number; pose: Pose; spots: Spot[]; boxes: Box[] };
/** One spot of a flight, seen as a direction from the camera that does not turn with it. */
export type Dot = { t: number; img: Pt; a: number; e: number; s: number; free: boolean };
export type Flight = { from: number; to: number; dots: Dot[]; score: number; /** Radians a second. */ speed: number; /** Set when it was seen in two halves. */ halves?: [Flight, Flight] };

/** A look keeps the camera's turn out of it: left-right and up-down angles on the ground's own level. */
export function aim(p: Pt, pose: Pose, aspect: number): { a: number; e: number } {
  const d = turn(pose.r, ray(p, pose.f, aspect)); return { a: Math.atan2(d[0], d[2]), e: Math.atan2(d[1], Math.hypot(d[0], d[2])) };
}
/** Pictures a flight may be without a spot, how far off its course a spot may lie (rows of a 720-row picture), and the slowest and fastest turn of the head (radians a second). */
const GAP = 5, OFF = 14, SLOW = 0.16, QUICK = 2.6;
/** Gravity as an angle for something 25 yards away. */
const FALL = 10.7 / 25;

/** Takes out spots that stay at one place of the picture while the camera turns: a logo, a score board. */
export function moving<T extends { spots: Spot[] }>(looks: T[]): T[] {
  const cell = new Map<string, number>(), at = (s: Spot, i = 0, j = 0) => `${Math.round(s.x * 160) + i},${Math.round(s.y * 90) + j}`;
  for (const l of looks) for (const k of new Set(l.spots.map((s) => at(s)))) cell.set(k, (cell.get(k) ?? 0) + 1);
  const often = Math.max(8, looks.length * 0.25), still = (s: Spot) => { let n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n = Math.max(n, cell.get(at(s, i, j)) ?? 0); return n > often; };
  return looks.map((l) => ({ ...l, spots: l.spots.filter((s) => !still(s)) }));
}
/** All stretches that look like a flight, best first. They do not share spots. */
export function flights(looks: Look[], aspect: number, most = 12): Flight[] {
  const dots = looks.map((l) => l.spots.map((s): Dot => { const { a, e } = aim(s, l.pose, aspect); return { t: l.t, img: s, a, e, s: s.s, free: !l.boxes.some((b) => Math.abs(s.x - b.x) < b.half * 1.1 && s.y > b.top - (b.low - b.top) * 0.06 && s.y < b.low + (b.low - b.top) * 0.04) }; }));
  const rows = looks.map((l) => l.pose.f * 720), worth = (d: Dot) => (0.25 + Math.max(0, Math.min(1, (d.s - 0.25) / 0.5))) * (d.free ? 1.5 : 0.35);
  type Link = { i: number; p: number; j: number; q: number; score: number; back: Link | null; n: number };
  // Every pair of spots close in time that could be one ball, and the best way to have got there.
  const into: Link[][][] = dots.map((l) => l.map(() => [])); const all: Link[] = [];
  for (let j = 1; j < dots.length; j++) for (let q = 0; q < dots[j].length; q++) for (let i = Math.max(0, j - GAP); i < j; i++) {
    const dt = looks[j].t - looks[i].t; if (dt > 0.25) continue; const b = dots[j][q];
    for (let p = 0; p < dots[i].length; p++) {
      const a = dots[i][p], va = (b.a - a.a) / dt, ve = (b.e - a.e) / dt, v = Math.hypot(va, ve); if (v < SLOW || v > QUICK) continue;
      const own = worth(b) - (j - i - 1) * 0.45; let best: Link | null = null, top = worth(a);
      for (const l of into[i][p]) {
        const o = dots[l.i][l.p], d1 = a.t - o.t, ua = (a.a - o.a) / d1, ue = (a.e - o.e) / d1, mid = (dt + d1) / 2, ra = (va - ua) * dt * rows[j], re = (ve - ue + FALL * mid) * dt * rows[j], off = Math.hypot(ra, re) / Math.sqrt(1 + (dt / d1) ** 2) * 1.4; if (off > OFF) continue;
        const c = l.score - (off / (OFF * 0.5)) ** 2 * 0.6; if (c > top) { top = c; best = l; }
      }
      const link: Link = { i, p, j, q, score: top + own, back: best, n: (best?.n ?? 1) + 1 }; into[j][q].push(link); if (link.n >= 5) all.push(link);
    }
  }
  const used = new Set<Dot>(), out: Flight[] = [];
  for (const l of all.sort((a, b) => b.score - a.score)) {
    if (out.length >= most) break; const path: Dot[] = [dots[l.j][l.q]]; for (let k: Link | null = l; k; k = k.back) path.push(dots[k.i][k.p]); path.reverse(); if (path.some((d) => used.has(d))) continue;
    const kept = longer(smoothest(path, rows[l.j]), dots, rows[l.j]); path.forEach((d) => used.add(d)); if (kept.length < 5) continue; const f = kept[0], e = kept[kept.length - 1];
    out.push({ from: f.t, to: e.t, dots: kept, score: kept.reduce((a, d) => a + worth(d), 0), speed: Math.hypot(e.a - f.a, e.e - f.e) / (e.t - f.t) });
  }
  return out.sort((a, b) => b.score - a.score);
}
/** Fits one curve through the whole flight and drops what does not lie on it, such as a hand at either end. */
function smoothest(dots: Dot[], rows: number): Dot[] {
  let l = dots;
  for (let round = 0; round < 6 && l.length > 5; round++) {
    const m = l[l.length >> 1].t, A = curve(l.map((d) => [d.t - m, d.a])), E = curve(l.map((d) => [d.t - m, d.e])), off = l.map((d) => Math.hypot(A(d.t - m) - d.a, E(d.t - m) - d.e) * rows), worst = off.indexOf(Math.max(...off)); if (off[worst] < 7) break; l = l.filter((_, i) => i !== worst);
  }
  return l;
}
/** Picks up spots on the same curve that were too weak or too far apart to be noticed, in the gaps and at both ends. */
function longer(dots: Dot[], all: Dot[][], rows: number): Dot[] {
  if (dots.length < 5) return dots; let l = [...dots]; const has = new Set(l.map((d) => d.t)), times = all.map((q) => q[0]?.t ?? NaN);
  const add = (i: number, near: number) => {
    const t = times[i]; if (!(t > 0) || has.has(t)) return false; const m = t < l[0].t ? l.slice(0, 9) : t > l[l.length - 1].t ? l.slice(-9) : l, A = curve(m.map((d) => [d.t - t, d.a])), E = curve(m.map((d) => [d.t - t, d.e])); let best: Dot | null = null, off = near;
    for (const d of all[i]) { const q = Math.hypot(A(0) - d.a, E(0) - d.e) * rows; if (q < off) { off = q; best = d; } } if (!best) return false; l.push(best); l.sort((a, b) => a.t - b.t); has.add(t); return true;
  };
  const first = times.indexOf(l[0].t), last = times.indexOf(l[l.length - 1].t); for (let i = first + 1; i < last; i++) add(i, 6);
  for (const way of [-1, 1]) for (let i = way < 0 ? first - 1 : last + 1, gap = 0; i >= 0 && i < all.length && gap < 4; i += way) gap = add(i, 6 + gap * 2) ? 0 : gap + 1;
  return l;
}
/** Best parabola through points. */
export function curve(p: number[][]): (x: number) => number {
  const s = [0, 0, 0, 0, 0], b = [0, 0, 0]; for (const [x, y] of p) { let w = 1; for (let k = 0; k < 5; k++) { s[k] += w; if (k < 3) b[k] += w * y; w *= x; } }
  const M = [[s[0], s[1], s[2], b[0]], [s[1], s[2], s[3], b[1]], [s[2], s[3], s[4], b[2]]];
  for (let i = 0; i < 3; i++) { let k = i; for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[k][i])) k = r; [M[i], M[k]] = [M[k], M[i]]; const d = M[i][i] || 1e-12; for (let r = 0; r < 3; r++) if (r !== i) { const f = M[r][i] / d; for (let c = i; c < 4; c++) M[r][c] -= f * M[i][c]; } }
  const c = M.map((r, i) => r[3] / (r[i] || 1e-12)); return (x) => c[0] + c[1] * x + c[2] * x * x;
}
