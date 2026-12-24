// Finds the plays in a whole recording: people stand set, then many of them run at once.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';
import { corners, follow, type Pyramid, type Rect } from './flow';
import { size } from './size';
import { fitAnyLens, fitTurn, swing, turn } from './view';

/** `link` is the share of background details that can still be found since the look before: near 1 for a steady camera, near 0 after a cut. */
export type Beat = { t: number; run: number; people: number; cut: boolean; link?: number; /** How fast the picture moves sideways, in picture widths a second. */ pan?: number };
/** At this speed nothing may be left of the picture before by the next look, though it is the same shot. */
const PANS = 0.6;
/** Working space that is used again for every person, so no memory has to be cleaned up afterwards. */
const space: Float64Array[] = Array.from({ length: 8 }, () => new Float64Array(0));
const room = (i: number, n: number) => (space[i].length < n ? (space[i] = new Float64Array(n + (n >> 2))) : space[i]);
/** How far a person's chest moved, in pixels, beyond the background's own movement (gx, gy). The whole chest is matched at once:
 *  following a few spots on a shirt loses them in a sprint, which is exactly when it matters.
 *  Every place in reach counts, but most are ruled out without a full comparison: from sums over small tiles we know the most that
 *  a place could possibly score, and only places that could still beat the best one so far are compared pixel by pixel. */
function shift(a: Gray, b: Gray, p: Rect, gx: number, gy: number): number | null {
  const h = p.h * a.h, k = Math.max(1, Math.round(h / 60)), x0 = Math.round((p.x + p.w * 0.25) * a.w), y0 = Math.round((p.y + p.h * 0.14) * a.h), nx = Math.floor((p.w * 0.5 * a.w) / k), ny = Math.floor((h * 0.34) / k), n = nx * ny;
  if (n < 30 || x0 < 0 || y0 < 0 || x0 + nx * k >= a.w || y0 + ny * k >= a.h) return null;
  const T = room(0, n); let mean = 0; for (let j = 0, q = 0; j < ny; j++) for (let i = 0, o = (y0 + j * k) * a.w + x0; i < nx; i++, q++, o += k) mean += T[q] = a.d[o]; mean /= n; let var0 = 0; for (let q = 0; q < n; q++) { const v = T[q] = Math.fround(T[q] - mean); var0 += v * v; } if (var0 / n < 30) return null;
  const rx = Math.ceil((h * 0.7) / k), ry = Math.ceil((h * 0.3) / k), X0 = Math.round(x0 + gx), Y0 = Math.round(y0 + gy);
  const u0 = Math.max(-rx, Math.ceil(-X0 / k)), u1 = Math.min(rx, Math.ceil((b.w - X0) / k) - nx - 1), v0 = Math.max(-ry, Math.ceil(-Y0 / k)), v1 = Math.min(ry, Math.ceil((b.h - Y0) / k) - ny - 1), nu = u1 - u0 + 1, nv = v1 - v0 + 1; if (!(nu > 0 && nv > 0)) return null;
  // The part of the picture in reach, one pixel in every k, with running totals so that any block can be summed at once.
  const gw = nu + nx - 1, gh = nv + ny - 1, W = gw + 1, full = W * (gh + 1), grid = room(1, gw * gh), sums = room(2, full), squares = room(3, full); sums.fill(0, 0, W); squares.fill(0, 0, W); const Bd = b.d;
  for (let y = 0, q = 0; y < gh; y++) { let s = 0, ss = 0, t = (y + 1) * W; sums[t] = squares[t] = 0; for (let x = 0, o = (Y0 + (v0 + y) * k) * b.w + X0 + u0 * k; x < gw; x++, o += k) { const e = Bd[o]; grid[q++] = e; s += e; ss += e * e; t++; sums[t] = sums[t - W] + s; squares[t] = squares[t - W] + ss; } }
  // Tiles over the chest: their mean and spread in the first picture, and for every place in the second one.
  let bw = 3, bh = 3; for (const q of [4, 5]) { if (nx % q <= nx % bw && nx >= q) bw = q; if (ny % q <= ny % bh && ny >= q) bh = q; }
  const cols = Math.floor(nx / bw), rows = Math.floor(ny / bh), m = bw * bh, tiles = cols * rows, rest = n - tiles * m, cw = cols * bw, ch = rows * bh, mw = gw - bw + 1, mh = gh - bh + 1, tm = new Float64Array(tiles), ts = new Float64Array(tiles); let rm = 0, rs = 0;
  for (let j = 0, t = 0; j < rows; j++) for (let i = 0; i < cols; i++, t++) { let s = 0, ss = 0; for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const e = T[(j * bh + y) * nx + i * bw + x]; s += e; ss += e * e; } tm[t] = s / m; ts[t] = Math.sqrt(Math.max(0, ss - (s * s) / m)); }
  if (rest) { let s = 0, ss = 0; for (let y = 0, q = 0; y < ny; y++) for (let x = 0; x < nx; x++, q++) if (x >= cw || y >= ch) { s += T[q]; ss += T[q] * T[q]; } rm = s / rest; rs = Math.sqrt(Math.max(0, ss - (s * s) / rest)); }
  const means = room(4, mw * mh), spreads = room(5, mw * mh), im = 1 / m;
  for (let y = 0, q = 0; y < mh; y++) for (let x = 0, t = y * W, o = t + bh * W; x < mw; x++, t++, o++) { const s = sums[o + bw] - sums[o] - sums[t + bw] + sums[t], v = squares[o + bw] - squares[o] - squares[t + bw] + squares[t] - s * s * im; means[q] = s; spreads[q++] = v > 0 ? Math.sqrt(v) : 0; }
  const limits = room(6, nu * nv); let top = -1, first = -1;
  for (let v = 0, c = 0; v < nv; v++) for (let u = 0; u < nu; u++, c++) {
    const t = v * W + u, o = t + ny * W, s = sums[o + nx] - sums[o] - sums[t + nx] + sums[t], ss = squares[o + nx] - squares[o] - squares[t + nx] + squares[t]; let most = 0;
    for (let j = 0, q = 0, z = v * mw + u; j < rows; j++, z += bh * mw) for (let i = 0, g = z; i < cols; i++, q++, g += bw) most += means[g] * tm[q] + spreads[g] * ts[q];
    if (rest) { const r = t + ch * W, es = s - (sums[r + cw] - sums[r] - sums[t + cw] + sums[t]), ess = ss - (squares[r + cw] - squares[r] - squares[t + cw] + squares[t]), ev = ess - (es * es) / rest; most += es * rm + (ev > 0 ? Math.sqrt(ev) : 0) * rs; }
    const lim = most / Math.sqrt(var0 * Math.max(1, ss - (s * s) / n)) - ((size(u + u0, v + v0) * k) / h) * 0.12 + 1e-9; limits[c] = lim; if (lim > top) { top = lim; first = c; }
  }
  // A match below 0.5 is no match. The most promising place goes first, since a high score early on rules out more of the others.
  let best = 0.5, at = -1, far: number | null = null;
  for (let r = -1, all = nu * nv; r < all; r++) {
    const c = r < 0 ? first : r; if (c < 0 || limits[c] < best || (c === first && r >= 0)) continue;
    const u = c % nu, v = (c - u) / nu, t = v * W + u, o = t + ny * W, s = sums[o + nx] - sums[o] - sums[t + nx] + sums[t], ss = squares[o + nx] - squares[o] - squares[t + nx] + squares[t];
    let st = 0; for (let j = 0, q = 0; j < ny; j++) for (let i = 0, g = (v + j) * gw + u; i < nx; i++, q++, g++) st += grid[g] * T[q];
    const d = size(u + u0, v + v0) * k, like = st / Math.sqrt(var0 * Math.max(1, ss - (s * s) / n)) - (d / h) * 0.12; if (like > best || (like === best && at >= 0 && c < at)) { best = like; far = d; at = c; }
  }
  return far;
}
const middle = (w: number, h: number) => (p: Pt): Pt => ({ x: (p.x - w / 2) / h, y: (h / 2 - p.y) / h });
function link(a: Pyramid, b: Pyramid): number {
  const { w, h } = a[0], c = middle(w, h), pts = corners(a[0], []), share = (jump?: Pt) => {
    const to = follow(a, b, pts, jump && pts.map((p) => ({ x: p.x + jump.x, y: p.y + jump.y }))), A: Pt[] = [], B: Pt[] = []; to.forEach((q, i) => { if (q) { A.push(c(pts[i])); B.push(c(q)); } });
    return (fitAnyLens(A, B, 1.5, 1.5 / h)?.kept ?? 0) / Math.max(1, pts.length);
  }, near = share(); if (near > 0.35) return near;
  // Perhaps the camera only swung too far to follow; tiny copies of both pictures show roughly how far.
  const far = swing(a, b); return far ? Math.max(near, share(far)) : near;
}
/** How many people are running, from two pictures a moment apart. Each person's movement is compared with
 *  the background and with their own size, so a turning or zooming camera does not count. */
export function stir(A2: Pyramid, B2: Pyramid, dt: number, people: Rect[], before?: Pyramid): Omit<Beat, 't'> {
  // The sharpest level is for people, who may be small; the background is followed one level down.
  const a = A2.slice(1), b = B2.slice(1), { w, h } = a[0], H = A2[0].h, c = middle(w, h), f0 = 1.5, joined = before && link(before.slice(1), a);
  let cut = false; if (before) { let d = 0; const x = before[before.length - 1], y = a[a.length - 1]; for (let i = 0; i < x.d.length; i++) d += Math.abs(x.d[i] - y.d[i]); cut = d / x.d.length > 38; }
  const pts = corners(a[0], people), to = follow(a, b, pts), A: Pt[] = [], B: Pt[] = []; to.forEach((q, i) => { if (q) { A.push(c(pts[i])); B.push(c(q)); } });
  const fit = fitTurn(A, B, f0, undefined, 1.2 / h); if (!fit || fit.share < 0.25) return { run: NaN, people: people.length, cut, link: joined };
  // The turn is not exact everywhere, so each person is compared with the background details nearest to them.
  const rest = A.map((p, i) => { const d = turn(fit.r, [p.x / f0, p.y / f0, 1]); return { p, x: B[i].x - (d[0] / d[2]) * f0 * fit.zoom, y: B[i].y - (d[1] / d[2]) * f0 * fit.zoom }; }).filter((q) => Math.hypot(q.x, q.y) < 4 / h), med = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1] ?? 0;
  let run = 0; const near = new Float64Array(9), who = new Int32Array(9);
  for (const b0 of people) {
    if (b0.h < 0.035 || b0.h > 0.6) continue;
    const at = c({ x: (b0.x + b0.w / 2) * w, y: (b0.y + b0.h / 2) * h }), d = turn(fit.r, [at.x / f0, at.y / f0, 1]), gx = (d[0] / d[2]) * f0 * fit.zoom - at.x, gy = (d[1] / d[2]) * f0 * fit.zoom - at.y; let n = 0;
    for (let i = 0; i < rest.length; i++) { const far = size(rest[i].p.x - at.x, rest[i].p.y - at.y); if (n === 9 && !(far < near[8])) continue; let q = n < 9 ? n++ : 8; for (; q > 0 && near[q - 1] > far; q--) { near[q] = near[q - 1]; who[q] = who[q - 1]; } near[q] = far; who[q] = i; }
    const close = Array.from(who.subarray(0, n), (i) => rest[i]), bx = gx + med(close.map((q) => q.x)), by = gy + med(close.map((q) => q.y));
    const m = shift(A2[0], B2[0], b0, bx * H, -by * H); if (m === null) continue;
    run += Math.max(0, Math.min(1, (m / (b0.h * H) / dt - 0.7) / 0.9));
  }
  const mid = turn(fit.r, [0, 0, 1]);
  return { run, people: people.length, cut, link: joined, pan: (Math.abs(mid[0] / mid[2]) * f0 * fit.zoom * h) / w / dt };
}
/** Where a new shot starts: nothing matches the picture before, and right after that the camera is steady. A fast swing of the
 *  camera also loses the background, but needs longer to settle. Soft fades between two shots are found as well. */
export function shotStarts(beats: Beat[]): number[] {
  const l = beats.map((b) => b.link ?? 1), all: number[] = []; for (let i = 1; i < l.length; i++) { const next = Math.max(l[i + 1] ?? 0, l[i + 2] ?? 0); const pans = !beats[i].cut && Math.max(beats[i - 1].pan ?? 0, beats[i].pan ?? 0) > PANS; if (l[i] < 0.35 && !pans && next >= 0.45 && next - l[i] >= 0.35) all.push(i); }
  return [0, ...all.filter((i) => !all.includes(i + 1))];
}
/** Looks for snaps: moments when far more people run just after than just before. It lets doubtful ones through,
 *  because the detailed pass can tell a snap from people walking about, but it can never bring back a missed play.
 *  In edited videos a shot often starts just before the snap, so there is no standing still to compare with. */
export function findPlays(beats: Beat[]): { start: number; end: number; strength: number; /** So many more people run than just before. */ burst: number; from: number; to: number }[] {
  if (beats.length < 6) return []; const step = beats[1].t - beats[0].t, w = Math.max(2, Math.round(2.5 / step)), shots = shotStarts(beats), n = beats.length, avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  // A fade between two shots can look like a crowd sprinting, so there is a limit to what one look can say.
  const run = beats.map((b, i) => Math.min(MOST, Number.isFinite(b.run) ? b.run : beats[i - 1]?.run || 0)), shot = (i: number) => { let k = 0; while (k + 1 < shots.length && shots[k + 1] <= i) k++; return [shots[k], shots.find((q) => q > i && (beats[q].link ?? 1) < 0.15) ?? n]; };
  // Only a very clear cut ends a play here. After a fast swing of the camera it is the same play, and the detailed pass can tell.
  const rise = run.map((_, i) => {
    const [s0, s1] = shot(i), a = run.slice(Math.max(s0, i - w), i), b = run.slice(i, Math.min(s1, i + w)), fresh = s0 > 0 && a.length < 2;
    return (a.length < 2 && !fresh) || b.length < 2 || beats.slice(Math.max(1, i - 1), i + 3).some((q, k) => q.cut && !(fresh && Math.max(1, i - 1) + k <= i)) ? 0 : avg(b) - (fresh ? 0 : avg(a));
  });
  const peaks: number[] = []; for (const i of rise.map((_, i) => i).sort((a, b) => rise[b] - rise[a])) { if (rise[i] < 0.8) break; if (peaks.every((k) => Math.abs(k - i) * step >= 5 || shot(k)[0] !== shot(i)[0])) peaks.push(i); }
  if (!peaks.length) return []; const top = rise[peaks[0]], snaps = [...new Set(peaks.flatMap((i) => { const s0 = shot(i)[0]; return rise[i] >= top * 0.4 ? i : s0 > 0 && (i - s0) * step < 5 && rise[s0] >= FEW && beats[s0].people >= 8 && !peaks.some((k) => shot(k)[0] === s0 && rise[k] >= top * 0.4) ? s0 : []; }))];
  return snaps.sort((a, b) => a - b).map((i, k) => {
    // It lasts until hardly anyone runs any more, the picture cuts, or the next one is about to start.
    const [s0, s1] = shot(i), level = avg(run.slice(i, i + w)), next = snaps.slice(k + 1).find((j) => (j - i) * step >= SOONEST || shot(j)[0] !== s0) ?? n, stop = Math.min(s1, i + Math.round(12 / step), next < n ? Math.max(i + 2, next - Math.round(1.5 / step)) : n); let b = i + Math.round(4 / step), quiet = 0;
    for (let q = i + 1; q <= Math.min(b, stop - 1); q++) if (beats[q].cut) { b = q; quiet = 9; }
    while (b < stop - 1 && quiet * step < 1.5 && !beats[b + 1].cut) { b++; quiet = run[b] < level * 0.45 ? quiet + 1 : 0; }
    return { start: Math.max(beats[s0].t, beats[i].t - 1), end: Math.max(beats[i].t + 1, beats[Math.max(0, Math.min(b, stop - 1))].t + step), strength: rise[i] / top, burst: rise[i], from: beats[s0].t, to: Math.min(s1 < n ? beats[s1].t : Infinity, next < n ? Math.max(beats[shot(next)[0]].t, beats[next].t - 1) : Infinity) };
  });
}
/** Teams need longer than this, in seconds, from one snap to the next. A second burst of running before that, with no cut in between,
 *  is the same play going on, such as a run after the catch, so the play before is not cut short for it. */
const SOONEST = 10;
/** A try from close to the goal line is over in two seconds, and only some of them run. When a shot starts with that, it is taken as well. */
const FEW = 1.8;
/** Ten players, and some for referees. */
const MOST = 12;

/** A long video is worked through in stretches of this many seconds, so the first replays are there long before the last picture has been looked at. */
export const STRETCH = 180;
/** What follows within this time, in seconds, can still change how long a play lasts, or whether it is one. */
const SETTLED = 20;
/** Where to pause the search, in seconds, to build the replays found so far. The last one is the end of the video. A short rest is not worth a pause of its own. */
export function pauses(duration: number, from = 0): number[] {
  const l: number[] = []; for (let t = from + STRETCH; t + STRETCH / 2 < duration; t += STRETCH) l.push(t); return [...l, duration];
}
/** The search went on to `seen`. Up to here nothing that comes later changes the plays any more. */
export const settledBy = (seen: number, duration: number) => (seen >= duration ? duration : Math.max(0, seen - SETTLED));
/** Two snaps in one shot are never closer than this, in seconds, so anything closer is the same one. */
const APART = 5;
/**
 * The plays that start between two moments, going by everything seen so far. With more of the video seen, the same snap can be put a little
 * earlier or later. So it also looks a little further back, and nothing is taken twice that was `had` before.
 */
export function playsIn(beats: Beat[], from: number, until: number, had: { start: number; end: number }[]): ReturnType<typeof findPlays> {
  return findPlays(beats).filter((p) => p.start >= from - APART && p.start < until && !had.some((q) => Math.abs(q.start - p.start) < APART && Math.min(q.end, p.end) - Math.max(q.start, p.start) > 0.5 * Math.min(q.end - q.start, p.end - p.start)));
}
/** Has anything been seen that is as clear as a snap? Before that, during a warm-up for instance, every bit of running would pass for one, because all is measured against the strongest burst so far. */
export const underWay = (beats: Beat[]) => findPlays(beats).some((p) => p.burst >= CLEAR);
/** In seven recordings the strongest burst of the first three minutes was between 5.2 and 8.9 people. */
const CLEAR = 4;
