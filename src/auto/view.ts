// The camera as a point that stands still while it turns and zooms. Lengths are yards.
// "Level" space: X to the right, Y up, Z away from the camera, with the ground at Y = 0.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';
import { corners, follow, type Pyramid, type Rect } from './flow';

export type M3 = number[];
export const IDENTITY: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const mul = (a: M3, b: M3): M3 => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]; return o; };
export const flip = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const turn = (m: M3, v: number[]) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
/** Rotation by a small (or large) vector angle. */
export function spin(x: number, y: number, z: number): M3 {
  const a = Math.hypot(x, y, z); if (a < 1e-12) return IDENTITY.slice();
  const [u, v, w] = [x / a, y / a, z / a], c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [c + u * u * k, u * v * k - w * s, u * w * k + v * s, v * u * k + w * s, c + v * v * k, v * w * k - u * s, w * u * k - v * s, w * v * k + u * s, c + w * w * k];
}
/** The same turn, made larger or smaller. */
export function part(m: M3, k: number): M3 {
  const s = Math.hypot(m[7] - m[5], m[2] - m[6], m[3] - m[1]) / 2, a = Math.atan2(s, (m[0] + m[4] + m[8] - 1) / 2); if (s < 1e-9) return m;
  const q = (a * k) / (2 * s); return spin((m[7] - m[5]) * q, (m[2] - m[6]) * q, (m[3] - m[1]) * q);
}
/** pitch > 0 looks up, roll > 0 tips the right side up. */
export const tilt = (pitch: number, roll: number): M3 => mul(spin(-pitch, 0, 0), spin(0, 0, roll));

/** Direction through a picture point (fractions). `f` is the focal length in picture heights. */
export const ray = (p: Pt, f: number, aspect: number) => [((p.x - 0.5) * aspect) / f, (0.5 - p.y) / f, 1];
export const pixel = (d: number[], f: number, aspect: number): Pt | null => (d[2] > 1e-3 ? { x: 0.5 + ((d[0] / d[2]) * f) / aspect, y: 0.5 - (d[1] / d[2]) * f } : null);

/** One frame: R turns camera directions into level directions, f is the zoom. */
export type Pose = { t: number; r: M3; f: number; ok: boolean };

/** Small least-squares helper: solves A x = b for a symmetric matrix. */
export function solveN(A: number[][], b: number[]): number[] | null {
  const n = b.length, m = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-14) return null; [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = m[r][c] / m[c][c]; for (let q = c; q <= n; q++) m[r][q] -= k * m[c][q]; }
  }
  return m.map((r, i) => r[n] / r[i]);
}

type Turned = { r: M3; zoom: number; kept: number; share: number; err: number };
/** The turn and zoom that best explain how background details moved. Pixels are fractions of picture height, centred. */
export function fitTurn(from: Pt[], to: Pt[], f0: number, start?: { r: M3; zoom: number }, tol = 0.004, tries = 120): Turned | null {
  const n = from.length; if (n < 10) return null;
  const rays = from.map((p) => [p.x / f0, p.y / f0, 1]);
  const project = (r: M3, z: number, i: number) => { const d = turn(r, rays[i]); return [(d[0] / d[2]) * f0 * z, (d[1] / d[2]) * f0 * z]; };
  let best = { r: start?.r ?? IDENTITY.slice(), zoom: start?.zoom ?? 1 }, bestN = -1;
  const count = (c: { r: M3; zoom: number }, lim: number) => { let k = 0; for (let i = 0; i < n; i++) { const q = project(c.r, c.zoom, i); if (Math.hypot(q[0] - to[i].x, q[1] - to[i].y) < lim) k++; } return k; };
  if (start) bestN = count(start, tol * 1.5);
  // Two details are enough to propose a turn plus zoom; keep the proposal most details agree with.
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < tries; k++) {
    const i = Math.floor(rnd() * n), j = Math.floor(rnd() * n), ax = from[j].x - from[i].x, ay = from[j].y - from[i].y, bx = to[j].x - to[i].x, by = to[j].y - to[i].y, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la < 0.15 || lb < 0.02) continue;
    const zoom = lb / la, roll = Math.atan2(by, bx) - Math.atan2(ay, ax); if (zoom < 0.6 || zoom > 1.7 || Math.abs(Math.atan2(Math.sin(roll), Math.cos(roll))) > 0.35) continue;
    let r = spin(0, 0, roll);
    for (let it = 0; it < 4; it++) { const d = turn(r, rays[i]), want = [to[i].x / (f0 * zoom), to[i].y / (f0 * zoom)], cur = [d[0] / d[2], d[1] / d[2]]; r = mul(spin(-(Math.atan(want[1]) - Math.atan(cur[1])), Math.atan(want[0]) - Math.atan(cur[0]), 0), r); }
    const c = { r, zoom }, m = count(c, tol * 1.5); if (m > bestN) { bestN = m; best = c; }
  }
  let { r, zoom } = best;
  for (let it = 0; it < 15; it++) {
    const lim = tol * (it < 3 ? 6 : it < 6 ? 2.5 : 1), A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), b = [0, 0, 0, 0], eps = 1e-5;
    const moves = [mul(spin(eps, 0, 0), r), mul(spin(0, eps, 0), r), mul(spin(0, 0, eps), r)];
    for (let i = 0; i < n; i++) {
      const q = project(r, zoom, i), ex = to[i].x - q[0], ey = to[i].y - q[1], e = Math.hypot(ex, ey) / lim; if (e >= 1) continue;
      const w = (1 - e * e) ** 2, J = moves.map((m) => { const p = project(m, zoom, i); return [(p[0] - q[0]) / eps, (p[1] - q[1]) / eps]; }); J.push(q);
      for (let a = 0; a < 4; a++) { b[a] += w * (J[a][0] * ex + J[a][1] * ey); for (let c = 0; c < 4; c++) A[a][c] += w * (J[a][0] * J[c][0] + J[a][1] * J[c][1]); }
    }
    A[3][3] += 0.02; // zoom only when the picture clearly shows it
    const s = solveN(A, b); if (!s) return null;
    r = mul(spin(s[0], s[1], s[2]), r); zoom *= Math.exp(s[3]);
    if (Math.hypot(...s) < 1e-7) break;
  }
  let kept = 0, sum = 0; for (let i = 0; i < n; i++) { const q = project(r, zoom, i), e = Math.hypot(q[0] - to[i].x, q[1] - to[i].y); if (e < tol) { kept++; sum += e; } }
  return kept < 8 ? null : { r, zoom, kept, share: kept / n, err: sum / kept };
}

/** Follows the camera through a run of frames. Each frame is compared with an older key frame too, so errors do not pile up. */
/** Roughly how far the whole picture shifted, in pixels of the sharpest level. */
export function swing(a: Pyramid, b: Pyramid): Pt | null {
  const l = Math.min(3, a.length - 1), A = a[l], B = b[l], k = 2 ** l, mx = Math.floor(A.w * 0.45), my = Math.floor(A.h * 0.35); let best = 1e9, at: Pt | null = null;
  for (let v = -my; v <= my; v++) for (let u = -mx; u <= mx; u++) {
    const x0 = Math.max(0, -u), x1 = Math.min(A.w, A.w - u), y0 = Math.max(0, -v), y1 = Math.min(A.h, A.h - v); let s = 0, n = 0, m = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { m += A.d[y * A.w + x] - B.d[(y + v) * A.w + x + u]; n++; } m /= n;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) s += Math.abs(A.d[y * A.w + x] - B.d[(y + v) * A.w + x + u] - m);
    if (s / n < best) { best = s / n; at = { x: u * k, y: v * k }; }
  }
  return at;
}
export class CameraFollower {
  poses: Pose[] = [];
  private key?: { pyr: Pyramid; pts: Pt[]; pose: Pose }; private last?: { pyr: Pyramid; boxes: Rect[]; pose: Pose };
  /** What moved where between frames, kept so another lens can be tried without looking at the pictures again. */
  /** Parts of the picture that stay put while everything else moves, such as a scoreboard (24 x 14 cells). */
  stuck = new Float32Array(24 * 14); private tries = new Float32Array(24 * 14);
  graphics(): Rect[] { const o: Rect[] = []; this.stuck.forEach((s, i) => { if (s >= 6 && s > this.tries[i] * 0.5) o.push({ x: (i % 24) / 24, y: Math.floor(i / 24) / 14, w: 1 / 24, h: 1 / 14 }); }); return o; }
  links: { from: number; a: Pt[]; b: Pt[] }[] = []; private lastAt = -1; private keyAt = -1;
  constructor(private f0: number) {}
  add(t: number, pyr: Pyramid, people: Rect[]): Pose {
    const boxes = [...people, ...this.graphics()];
    const { w, h } = pyr[0], c = (p: Pt): Pt => ({ x: (p.x - w / 2) / h, y: (h / 2 - p.y) / h });
    const seen = (one: { a: Pt[]; b: Pt[]; r: M3; zoom: number }, f: number) => one.a.forEach((p, i) => { const d = turn(one.r, [p.x / f, p.y / f, 1]), ex = (d[0] / d[2]) * f * one.zoom - p.x, ey = (d[1] / d[2]) * f * one.zoom - p.y; if (Math.hypot(ex, ey) * h < 2.5) return; const k = Math.min(13, Math.floor((0.5 - p.y) * 14)) * 24 + Math.min(23, Math.max(0, Math.floor(((p.x * h) / w + 0.5) * 24))); this.tries[k]++; if (Math.hypot(one.b[i].x - p.x, one.b[i].y - p.y) * h < 0.5) this.stuck[k]++; });
    const step = (from: { pyr: Pyramid; pose: Pose }, pts: Pt[], guess?: Pose, jump?: Pt) => {
      const g = jump ? pts.map((p) => ({ x: p.x + jump.x, y: p.y + jump.y })) : guess && pts.map((p) => { const q = c(p), d = turn(mul(flip(guess.r), from.pose.r), [q.x / from.pose.f, q.y / from.pose.f, 1]); return d[2] > 0.1 ? { x: (d[0] / d[2]) * guess.f * h + w / 2, y: h / 2 - (d[1] / d[2]) * guess.f * h } : null; });
      const to = follow(from.pyr, pyr, pts, g), a: Pt[] = [], b: Pt[] = []; to.forEach((q, i) => { if (q) { a.push(c(pts[i])); b.push(c(q)); } });
      const fit = fitTurn(a, b, from.pose.f, guess && { r: mul(flip(guess.r), from.pose.r), zoom: guess.f / from.pose.f }, 1.1 / h);
      return fit && { ...fit, a, b, n: pts.length, pose: { t, r: mul(from.pose.r, flip(fit.r)), f: from.pose.f * fit.zoom, ok: true } as Pose };
    };
    let pose: Pose, link = { from: -1, a: [] as Pt[], b: [] as Pt[] };
    if (!this.last) { pose = { t, r: IDENTITY.slice(), f: this.f0, ok: true }; }
    else {
      const pts = corners(this.last.pyr[0], this.last.boxes), good = (q: typeof one, share: number) => !!q && q.share > share && q.kept >= 12; let one = step(this.last, pts);
      // A fast swing can move everything too far to follow. Tiny copies of the two pictures show roughly how far, and then it can.
      if (!good(one, 0.5)) { const j = swing(this.last.pyr, pyr), again = j && step(this.last, pts, undefined, j); if (again && again.share > 0.25 && again.kept > Math.max(30, one?.kept ?? 0)) one = again; }
      pose = one && good(one, 0.25) ? one.pose : { ...this.last.pose, t, ok: false };
      if (one && pose.ok) seen(one, this.last.pose.f);
      if (one && pose.ok) link = { from: this.lastAt, a: one.a, b: one.b };
      if (this.key && pose.ok) { const k = step(this.key, this.key.pts, pose); if (k && k.kept > 25 && k.kept / this.key.pts.length > 0.3) { pose = k.pose; link = { from: this.keyAt, a: k.a, b: k.b }; } else this.key = undefined; }
      if (!pose.ok) this.key = undefined;
    }
    this.lastAt = this.poses.length; if (!this.key) { this.keyAt = this.lastAt; this.key = { pyr, pts: corners(pyr[0], boxes), pose }; }
    this.last = { pyr, boxes, pose }; this.poses.push(pose); this.links.push(link); return pose;
  }
}
export type Link = CameraFollower['links'][number];
/** The same camera path worked out again for another lens. `err` is how badly the background fits, in picture heights. */
export function replay(poses: Pose[], links: Link[], f0: number, tol: number): { poses: Pose[]; err: number; zoomed: number } {
  const out: Pose[] = []; let sum = 0, n = 0, low = f0, high = f0;
  poses.forEach((p, i) => {
    const l = links[i]; if (l.from < 0) { out.push({ ...p, r: i ? out[i - 1].r : IDENTITY.slice(), f: i ? out[i - 1].f : f0 }); return; }
    const from = out[l.from], was = poses[l.from], guess = { r: part(mul(flip(p.r), was.r), was.f / from.f), zoom: p.f / was.f }, fit = fitTurn(l.a, l.b, from.f, guess, tol, 0);
    if (!fit) { out.push({ ...p, r: out[i - 1].r, f: out[i - 1].f, ok: false }); return; }
    sum += Math.min(fit.err, tol) * fit.kept + tol * (l.a.length - fit.kept); n += l.a.length;
    const f = from.f * fit.zoom; low = Math.min(low, f); high = Math.max(high, f); out.push({ t: p.t, r: mul(from.r, flip(fit.r)), f, ok: p.ok });
  });
  return { poses: out, err: n ? sum / n : 0, zoomed: high / low };
}
export const grayOf = (d: Uint8Array, w: number, h: number): Gray => ({ w, h, d });
