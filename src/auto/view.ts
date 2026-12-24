// The camera as a point that stands still while it turns and zooms. Lengths are yards.
// "Level" space: X to the right, Y up, Z away from the camera, with the ground at Y = 0.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';
import { corners, follow, Looks, type Pyramid, type Rect } from './flow';
import { size } from './size';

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

/** Working space for fitTurn, used again every time. */
let room = [0, 1, 2, 3].map(() => new Float64Array(0));
/** How many details end up within `lim` of where they were seen. Stops as soon as it cannot be more than `beat` any more. */
function agree(rx: Float64Array, ry: Float64Array, tx: Float64Array, ty: Float64Array, n: number, r: M3, zoom: number, f0: number, lim: number, beat: number): number {
  const m0 = r[0], m1 = r[1], m2 = r[2], m3 = r[3], m4 = r[4], m5 = r[5], m6 = r[6], m7 = r[7], m8 = r[8]; let left = n - Math.max(0, beat);
  for (let i = 0; i < n; i++) { const x = rx[i], y = ry[i], d = m6 * x + m7 * y + m8; if (!(size(((m0 * x + m1 * y + m2) / d) * f0 * zoom - tx[i], ((m3 * x + m4 * y + m5) / d) * f0 * zoom - ty[i]) < lim) && --left < 0) return -1; }
  return left + Math.max(0, beat);
}
/** One step of the fit: how strongly all details together pull at the turn (three ways) and the zoom. `m` is the turn, then the same turn nudged three ways. */
const pulls = new Float64Array(14);
function pull(rx: Float64Array, ry: Float64Array, tx: Float64Array, ty: Float64Array, n: number, m: M3[], zoom: number, f0: number, lim: number, eps: number) {
  const [[a0, a1, a2, a3, a4, a5, a6, a7, a8], [b0, b1, b2, b3, b4, b5, b6, b7, b8], [c0, c1, c2, c3, c4, c5, c6, c7, c8], [d0, d1, d2, d3, d4, d5, d6, d7, d8]] = m;
  let s00 = 0, s01 = 0, s02 = 0, s03 = 0, s11 = 0, s12 = 0, s13 = 0, s22 = 0, s23 = 0, s33 = 0, g0 = 0, g1 = 0, g2 = 0, g3 = 0;
  for (let i = 0; i < n; i++) {
    const x = rx[i], y = ry[i], q = a6 * x + a7 * y + a8, qx = ((a0 * x + a1 * y + a2) / q) * f0 * zoom, qy = ((a3 * x + a4 * y + a5) / q) * f0 * zoom, ex = tx[i] - qx, ey = ty[i] - qy, e = size(ex, ey) / lim; if (e >= 1) continue;
    const k = 1 - e * e, w = k * k, t = b6 * x + b7 * y + b8, u = c6 * x + c7 * y + c8, v = d6 * x + d7 * y + d8;
    const tX = (((b0 * x + b1 * y + b2) / t) * f0 * zoom - qx) / eps, tY = (((b3 * x + b4 * y + b5) / t) * f0 * zoom - qy) / eps, uX = (((c0 * x + c1 * y + c2) / u) * f0 * zoom - qx) / eps, uY = (((c3 * x + c4 * y + c5) / u) * f0 * zoom - qy) / eps, vX = (((d0 * x + d1 * y + d2) / v) * f0 * zoom - qx) / eps, vY = (((d3 * x + d4 * y + d5) / v) * f0 * zoom - qy) / eps;
    g0 += w * (tX * ex + tY * ey); g1 += w * (uX * ex + uY * ey); g2 += w * (vX * ex + vY * ey); g3 += w * (qx * ex + qy * ey);
    s00 += w * (tX * tX + tY * tY); s01 += w * (tX * uX + tY * uY); s02 += w * (tX * vX + tY * vY); s03 += w * (tX * qx + tY * qy); s11 += w * (uX * uX + uY * uY); s12 += w * (uX * vX + uY * vY); s13 += w * (uX * qx + uY * qy); s22 += w * (vX * vX + vY * vY); s23 += w * (vX * qx + vY * qy); s33 += w * (qx * qx + qy * qy);
  }
  pulls[0] = s00; pulls[1] = s01; pulls[2] = s02; pulls[3] = s03; pulls[4] = s11; pulls[5] = s12; pulls[6] = s13; pulls[7] = s22; pulls[8] = s23; pulls[9] = s33; pulls[10] = g0; pulls[11] = g1; pulls[12] = g2; pulls[13] = g3;
}
type Turned = { r: M3; zoom: number; kept: number; share: number; err: number };
/** The turn and zoom that best explain how background details moved. Pixels are fractions of picture height, centred. */
export function fitTurn(from: Pt[], to: Pt[], f0: number, start?: { r: M3; zoom: number }, tol = 0.004, tries = 120): Turned | null {
  const n = from.length; if (n < 10) return null;
  // Plain lists of numbers: direction of each detail (rx, ry, 1) and where it went (tx, ty).
  if (room[0].length < n) room = room.map(() => new Float64Array(n * 2)); const [rx, ry, tx, ty] = room; for (let i = 0; i < n; i++) { rx[i] = from[i].x / f0; ry[i] = from[i].y / f0; tx[i] = to[i].x; ty[i] = to[i].y; }
  let best = { r: start?.r ?? IDENTITY.slice(), zoom: start?.zoom ?? 1 }, bestN = -1;
  const count = (c: { r: M3; zoom: number }, lim: number, beat: number) => agree(rx, ry, tx, ty, n, c.r, c.zoom, f0, lim, beat);
  if (start) bestN = count(start, tol * 1.5, -1);
  // Two details are enough to propose a turn plus zoom; keep the proposal most details agree with.
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < tries; k++) {
    const i = Math.floor(rnd() * n), j = Math.floor(rnd() * n), ax = from[j].x - from[i].x, ay = from[j].y - from[i].y, bx = to[j].x - to[i].x, by = to[j].y - to[i].y, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la < 0.15 || lb < 0.02) continue;
    const zoom = lb / la, roll = Math.atan2(by, bx) - Math.atan2(ay, ax); if (zoom < 0.6 || zoom > 1.7 || Math.abs(Math.atan2(Math.sin(roll), Math.cos(roll))) > 0.35) continue;
    let r = spin(0, 0, roll);
    for (let it = 0; it < 4; it++) { const d = turn(r, [rx[i], ry[i], 1]), want = [to[i].x / (f0 * zoom), to[i].y / (f0 * zoom)], cur = [d[0] / d[2], d[1] / d[2]]; r = mul(spin(-(Math.atan(want[1]) - Math.atan(cur[1])), Math.atan(want[0]) - Math.atan(cur[0]), 0), r); }
    const c = { r, zoom }, m = count(c, tol * 1.5, bestN); if (m > bestN) { bestN = m; best = c; }
  }
  let { r, zoom } = best;
  for (let it = 0; it < 15; it++) {
    const lim = tol * (it < 3 ? 6 : it < 6 ? 2.5 : 1), A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), b = [0, 0, 0, 0], eps = 1e-5;
    pull(rx, ry, tx, ty, n, [r, mul(spin(eps, 0, 0), r), mul(spin(0, eps, 0), r), mul(spin(0, 0, eps), r)], zoom, f0, lim, eps); for (let a = 0, k = 0; a < 4; a++) { b[a] = pulls[10 + a]; for (let c = a; c < 4; c++) A[a][c] = A[c][a] = pulls[k++]; }
    A[3][3] += 0.02; // zoom only when the picture clearly shows it
    const s = solveN(A, b); if (!s) return null;
    r = mul(spin(s[0], s[1], s[2]), r); zoom *= Math.exp(s[3]);
    if (Math.hypot(...s) < 1e-7) break;
  }
  let kept = 0, sum = 0; const z = zoom, [m0, m1, m2, m3, m4, m5, m6, m7, m8] = r;
  for (let i = 0; i < n; i++) { const x = rx[i], y = ry[i], d = m6 * x + m7 * y + m8, e = size(((m0 * x + m1 * y + m2) / d) * f0 * z - tx[i], ((m3 * x + m4 * y + m5) / d) * f0 * z - ty[i]); if (e < tol) { kept++; sum += e; } }
  return kept < 8 ? null : { r, zoom, kept, share: kept / n, err: sum / kept };
}

/**
 * The same without knowing the lens. A first guess of the zoom that is far off makes a wide swing look as if the details did not agree,
 * so longer lenses are tried as well. The turn is given as `f0` would see it.
 */
export function fitAnyLens(from: Pt[], to: Pt[], f0: number, tol: number): Turned | null {
  let best: Turned | null = null;
  for (const k of [1, 1.8, 3.2, 5.6]) { const q = fitTurn(from, to, f0 * k, undefined, tol); if (q && q.kept > (best?.kept ?? 0) * 1.1) best = { ...q, r: part(q.r, k) }; }
  return best;
}

/** Roughly how far the whole picture shifted, in pixels of the sharpest level. */
export function swing(a: Pyramid, b: Pyramid): Pt | null {
  const l = Math.min(3, a.length - 1), A = a[l], B = b[l], k = 2 ** l, mx = Math.floor(A.w * 0.45), my = Math.floor(A.h * 0.35), w = A.w, h = A.h, Ad = A.d, Bd = B.d; let best = 1e9, at: Pt | null = null;
  /** Mean difference in one place, after taking out a change in brightness. Gives up once it is sure to be above `most`. */
  const unlike = (u: number, v: number, most: number) => {
    const x0 = Math.max(0, -u), x1 = Math.min(w, w - u), y0 = Math.max(0, -v), y1 = Math.min(h, h - v), n = Math.ceil((x1 - x0) / 2) * Math.ceil((y1 - y0) / 2), stop = most * n * (1 + 1e-9); let s = 0, m = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0, i = y * w + x, j = (y + v) * w + x + u; x < x1; x += 2, i += 2, j += 2) m += Ad[i] - Bd[j]; m /= n;
    for (let y = y0; y < y1; y += 2) { for (let x = x0, i = y * w + x, j = (y + v) * w + x + u; x < x1; x += 2, i += 2, j += 2) s += Math.abs(Ad[i] - Bd[j] - m); if (s > stop) return Infinity; }
    return s / n;
  };
  const still = unlike(0, 0, Infinity);
  for (let v = -my; v <= my; v++) for (let u = -mx; u <= mx; u++) { const d = unlike(u, v, Math.min(best, still)); if (d < best) { best = d; at = { x: u * k, y: v * k }; } }
  return at;
}
/** For how long, in seconds, pictures may be skipped, and the mark on the link of a skipped one. */
const SKIP = 0.3;
/** Instead of the number of the picture it was linked to: this one was filled in between its neighbours. */
export const BETWEEN = -2;
/** The camera on its way from one pose to another. */
const between = (a: Pose, b: Pose, t: number): Pose => { const k = (t - a.t) / (b.t - a.t); return { t, r: mul(part(mul(b.r, flip(a.r)), k), a.r), f: a.f * (b.f / a.f) ** k, ok: true }; };
/** Follows the camera through a run of frames. Each frame is compared with an older key frame too, so errors do not pile up. */
export class CameraFollower {
  poses: Pose[] = [];
  private key?: { pyr: Pyramid; pts: Pt[]; pose: Pose; looks: Looks }; private last?: { pyr: Pyramid; boxes: Rect[]; pose: Pose };
  /** What moved where between frames, kept so another lens can be tried without looking at the pictures again. */
  /** Parts of the picture that stay put while everything else moves, such as a scoreboard (24 x 14 cells). */
  stuck = new Float32Array(24 * 14); private tries = new Float32Array(24 * 14);
  graphics(): Rect[] { const o: Rect[] = []; this.stuck.forEach((s, i) => { if (s >= 6 && s > this.tries[i] * 0.5) o.push({ x: (i % 24) / 24, y: Math.floor(i / 24) / 14, w: 1 / 24, h: 1 / 14 }); }); return o; }
  private held?: { pyr: Pyramid; boxes: Rect[]; pose: Pose; at: number; before?: Pose };
  links: { from: number; a: Pt[]; b: Pt[]; /** How many times less exact these are, when they come from a smaller copy of the picture. */ rough?: number }[] = []; private lastAt = -1; private keyAt = -1;
  constructor(private f0: number) {}
  /**
   * A fast swing also smears the picture, so fine details look different from one picture to the next. Half-size and quarter-size copies
   * are hardly smeared. They tell less exactly how the camera turned, so they only bridge the pictures that cannot be followed otherwise.
   */
  private smeared(t: number, pyr: Pyramid, last: NonNullable<typeof this.last>, before?: Pose, far = swing(last.pyr, pyr)) {
    const H = pyr[0].h; let best: { a: Pt[]; b: Pt[]; r: M3; zoom: number; kept: number; share: number; err: number; n: number; pose: Pose; rough?: number } | null = null;
    const k = before ? (t - last.pose.t) / Math.max(1e-3, last.pose.t - before.t) : 0, goes = before?.ok && last.pose.ok ? part(mul(flip(last.pose.r), before.r), k) : null;
    for (const l of [0, 1, 2]) {
      const A = last.pyr.slice(l), B = pyr.slice(l), { w, h } = A[0], pts = corners(A[0], last.boxes, [20, 14, 10][l], 2), c = (p: Pt): Pt => ({ x: (p.x + 0.5 - w / 2) / h, y: (h / 2 - p.y - 0.5) / h }), f = last.pose.f;
      // Two ideas of where everything went: the best match of the tiny copies, and the swing going on as it was.
      const on = goes && pts.map((p) => { const q = c(p), d = turn(goes, [q.x / f, q.y / f, 1]); return d[2] > 0.1 ? { x: (d[0] / d[2]) * f * h + w / 2 - 0.5, y: h / 2 - (d[1] / d[2]) * f * h - 0.5 } : null; });
      for (const guess of [far && pts.map((p) => ({ x: p.x + (far.x * h) / H, y: p.y + (far.y * h) / H })), on]) {
        if (!guess) continue; const a: Pt[] = [], b: Pt[] = []; follow(A, B, pts, guess).forEach((q, i) => { if (q) { a.push(c(pts[i])); b.push(c(q)); } });
        const fit = fitAnyLens(a, b, f, 1.1 / h); if (fit && fit.kept >= 14 && fit.share > 0.35 && a.length > pts.length * 0.2 && fit.kept > (best?.kept ?? 0)) best = { ...fit, a, b, n: pts.length, rough: 2 ** l, pose: { t, r: mul(last.pose.r, flip(fit.r)), f: f * fit.zoom, ok: true } };
      }
      if (best) return best;
    }
    return best;
  }
  add(t: number, pyr: Pyramid, people: Rect[]): Pose {
    const boxes = [...people, ...this.graphics()];
    const { w, h } = pyr[0], c = (p: Pt): Pt => ({ x: (p.x - w / 2) / h, y: (h / 2 - p.y) / h });
    const seen = (one: { a: Pt[]; b: Pt[]; r: M3; zoom: number }, f: number) => one.a.forEach((p, i) => { const d = turn(one.r, [p.x / f, p.y / f, 1]), ex = (d[0] / d[2]) * f * one.zoom - p.x, ey = (d[1] / d[2]) * f * one.zoom - p.y; if (Math.hypot(ex, ey) * h < 2.5) return; const k = Math.min(13, Math.floor((0.5 - p.y) * 14)) * 24 + Math.min(23, Math.max(0, Math.floor(((p.x * h) / w + 0.5) * 24))); this.tries[k]++; if (Math.hypot(one.b[i].x - p.x, one.b[i].y - p.y) * h < 0.5) this.stuck[k]++; });
    const step = (from: { pyr: Pyramid; pose: Pose }, pts: Pt[], looks?: Looks, guess?: Pose, jump?: Pt) => {
      const back = guess && mul(flip(guess.r), from.pose.r);
      const g = jump ? pts.map((p) => ({ x: p.x + jump.x, y: p.y + jump.y })) : guess && pts.map((p) => { const q = c(p), d = turn(back!, [q.x / from.pose.f, q.y / from.pose.f, 1]); return d[2] > 0.1 ? { x: (d[0] / d[2]) * guess.f * h + w / 2, y: h / 2 - (d[1] / d[2]) * guess.f * h } : null; });
      const to = follow(from.pyr, pyr, pts, g, looks), a: Pt[] = [], b: Pt[] = []; to.forEach((q, i) => { if (q) { a.push(c(pts[i])); b.push(c(q)); } });
      const fit = fitTurn(a, b, from.pose.f, guess && { r: back!, zoom: guess.f / from.pose.f }, 1.1 / h);
      return fit && { ...fit, a, b, n: pts.length, pose: { t, r: mul(from.pose.r, flip(fit.r)), f: from.pose.f * fit.zoom, ok: true } as Pose };
    };
    let pose: Pose, link: Link = { from: -1, a: [], b: [] };
    if (!this.last) { pose = { t, r: IDENTITY.slice(), f: this.f0, ok: true }; }
    else {
      // After a cut to another camera nearly every detail is lost, and the few left, such as a scoreboard, agree with each other. That is not the same shot.
      const same = this.key?.pyr === this.last.pyr ? this.key : undefined, pts = same?.pts ?? corners(this.last.pyr[0], this.last.boxes), good = (q: typeof one, share: number) => !!q && q.share > share && q.kept >= 12 && q.a.length > q.n * 0.2; let one: ReturnType<typeof step> | ReturnType<typeof this.smeared> = step(this.last, pts, same?.looks);
      // A fast swing can move everything too far to follow. Tiny copies of the two pictures show roughly how far, and then it can.
      let j: Pt | null | undefined; if (!good(one, 0.5)) { j = swing(this.last.pyr, pyr); const again = j && step(this.last, pts, same?.looks, undefined, j); if (again && again.share > 0.25 && again.kept > Math.max(30, one?.kept ?? 0)) one = again; }
      if (!good(one, 0.25)) one = this.smeared(t, pyr, this.last, this.poses[this.poses.length - 2], j) ?? one;
      pose = one && good(one, 0.25) ? one.pose : { ...this.last.pose, t, ok: false };
      if (one && pose.ok) { seen(one, this.last.pose.f); link = { from: this.lastAt, a: one.a, b: one.b, rough: 'rough' in one ? one.rough : undefined }; }
      // One or two pictures that cannot be read at all need not end the play: this one may still follow from the last good one before them.
      if (this.held && t - this.held.pose.t < SKIP) {
        const { at, before, pose: was } = this.held, over = this.smeared(t, pyr, this.held, before);
        if (over) { pose = over.pose; link = { from: at, a: over.a, b: over.b, rough: over.rough }; this.key = undefined; this.poses.slice(at + 1).forEach((p, n) => { Object.assign(p, between(was, pose, p.t)); this.links[at + 1 + n] = { from: BETWEEN, a: [], b: [] }; }); this.held = undefined; }
      } else this.held = undefined;
      if (!pose.ok && this.last.pose.ok) this.held = { ...this.last, at: this.lastAt, before: this.poses[this.poses.length - 2] };
      if (this.key && pose.ok) { const k = step(this.key, this.key.pts, this.key.looks, pose); if (k && k.kept > 25 && k.kept / this.key.pts.length > 0.3) { pose = k.pose; link = { from: this.keyAt, a: k.a, b: k.b }; } else this.key = undefined; }
      if (!pose.ok) this.key = undefined;
    }
    this.lastAt = this.poses.length; if (!this.key) { this.keyAt = this.lastAt; const pts = corners(pyr[0], boxes); this.key = { pyr, pts, pose, looks: new Looks(pts.length, pyr.length) }; }
    this.last = { pyr, boxes, pose }; this.poses.push(pose); this.links.push(link); return pose;
  }
}
export type Link = CameraFollower['links'][number];
/** The same camera path worked out again for another lens. `err` is how badly the background fits, in picture heights. */
export function replay(poses: Pose[], links: Link[], f0: number, tol: number): { poses: Pose[]; err: number; zoomed: number } {
  const out: Pose[] = []; let sum = 0, n = 0, low = f0, high = f0;
  poses.forEach((p, i) => {
    const l = links[i]; if (l.from < 0) { out.push({ ...p, r: i ? out[i - 1].r : IDENTITY.slice(), f: i ? out[i - 1].f : f0 }); return; }
    const from = out[l.from], was = poses[l.from], guess = { r: part(mul(flip(p.r), was.r), was.f / from.f), zoom: p.f / was.f }, fit = fitTurn(l.a, l.b, from.f, guess, tol * (l.rough ?? 1), 0);
    if (!fit) { out.push({ ...p, r: out[i - 1].r, f: out[i - 1].f, ok: false }); for (let k = i - 1; k > l.from && links[k].from === BETWEEN; k--) out[k].ok = false; return; }
    if ((l.rough ?? 1) === 1) { sum += Math.min(fit.err, tol) * fit.kept + tol * (l.a.length - fit.kept); n += l.a.length; }
    const f = from.f * fit.zoom; low = Math.min(low, f); high = Math.max(high, f); out.push({ t: p.t, r: mul(from.r, flip(fit.r)), f, ok: p.ok });
    for (let k = i - 1; k > l.from && links[k].from === BETWEEN; k--) out[k] = between(from, out[i], out[k].t);
  });
  return { poses: out, err: n ? sum / n : 0, zoomed: high / low };
}
export const grayOf = (d: Uint8Array, w: number, h: number): Gray => ({ w, h, d });
