// Finds the plays in a whole recording: people stand set, then many of them run at once.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';
import { corners, follow, type Pyramid, type Rect } from './flow';
import { fitTurn, swing, turn } from './view';

/** `link` is the share of background details that can still be found since the look before: near 1 for a steady camera, near 0 after a cut. */
export type Beat = { t: number; run: number; people: number; cut: boolean; link?: number };
/** How far a person's chest moved, in pixels, beyond the background's own movement (gx, gy). The whole chest is matched at once:
 *  following a few spots on a shirt loses them in a sprint, which is exactly when it matters. */
function shift(a: Gray, b: Gray, p: Rect, gx: number, gy: number): number | null {
  const h = p.h * a.h, k = Math.max(1, Math.round(h / 60)), x0 = Math.round((p.x + p.w * 0.25) * a.w), y0 = Math.round((p.y + p.h * 0.14) * a.h), nx = Math.floor((p.w * 0.5 * a.w) / k), ny = Math.floor((h * 0.34) / k), n = nx * ny;
  if (n < 30 || x0 < 0 || y0 < 0 || x0 + nx * k >= a.w || y0 + ny * k >= a.h) return null;
  const T = new Float32Array(n); let mean = 0; for (let j = 0, q = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) mean += T[q] = a.d[(y0 + j * k) * a.w + x0 + i * k]; mean /= n; let var0 = 0; for (let q = 0; q < n; q++) { T[q] -= mean; var0 += T[q] * T[q]; } if (var0 / n < 30) return null;
  const rx = Math.ceil((h * 0.7) / k), ry = Math.ceil((h * 0.3) / k); let best = -1, far = 0;
  for (let v = -ry; v <= ry; v++) for (let u = -rx; u <= rx; u++) {
    const X = Math.round(x0 + gx + u * k), Y = Math.round(y0 + gy + v * k); if (X < 0 || Y < 0 || X + nx * k >= b.w || Y + ny * k >= b.h) continue;
    let s = 0, ss = 0, st = 0; for (let j = 0, q = 0; j < ny; j++) for (let i = 0, o = (Y + j * k) * b.w + X; i < nx; i++, q++, o += k) { const e = b.d[o]; s += e; ss += e * e; st += e * T[q]; }
    const d = Math.hypot(u, v) * k, like = st / Math.sqrt(var0 * Math.max(1, ss - (s * s) / n)) - (d / h) * 0.12; if (like > best) { best = like; far = d; }
  }
  return best > 0.5 ? far : null;
}
const middle = (w: number, h: number) => (p: Pt): Pt => ({ x: (p.x - w / 2) / h, y: (h / 2 - p.y) / h });
function link(a: Pyramid, b: Pyramid): number {
  const { w, h } = a[0], c = middle(w, h), pts = corners(a[0], []), share = (jump?: Pt) => {
    const to = follow(a, b, pts, jump && pts.map((p) => ({ x: p.x + jump.x, y: p.y + jump.y }))), A: Pt[] = [], B: Pt[] = []; to.forEach((q, i) => { if (q) { A.push(c(pts[i])); B.push(c(q)); } });
    return (fitTurn(A, B, 1.5, undefined, 1.5 / h)?.kept ?? 0) / Math.max(1, pts.length);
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
  let run = 0;
  for (const b0 of people) {
    if (b0.h < 0.035 || b0.h > 0.6) continue;
    const at = c({ x: (b0.x + b0.w / 2) * w, y: (b0.y + b0.h / 2) * h }), d = turn(fit.r, [at.x / f0, at.y / f0, 1]), gx = (d[0] / d[2]) * f0 * fit.zoom - at.x, gy = (d[1] / d[2]) * f0 * fit.zoom - at.y, near = [...rest].sort((p, q) => Math.hypot(p.p.x - at.x, p.p.y - at.y) - Math.hypot(q.p.x - at.x, q.p.y - at.y)).slice(0, 9), bx = gx + med(near.map((q) => q.x)), by = gy + med(near.map((q) => q.y));
    const m = shift(A2[0], B2[0], b0, bx * H, -by * H); if (m === null) continue;
    run += Math.max(0, Math.min(1, (m / (b0.h * H) / dt - 0.7) / 0.9));
  }
  return { run, people: people.length, cut, link: joined };
}
/** Where a new shot starts: nothing matches the picture before, and right after that the camera is steady. A fast swing of the
 *  camera also loses the background, but needs longer to settle. Soft fades between two shots are found as well. */
export function shotStarts(beats: Beat[]): number[] {
  const l = beats.map((b) => b.link ?? 1), all: number[] = []; for (let i = 1; i < l.length; i++) { const next = Math.max(l[i + 1] ?? 0, l[i + 2] ?? 0); if (l[i] < 0.35 && next >= 0.45 && next - l[i] >= 0.35) all.push(i); }
  return [0, ...all.filter((i) => !all.includes(i + 1))];
}
/** Looks for snaps: moments when far more people run just after than just before. It lets doubtful ones through,
 *  because the detailed pass can tell a snap from people walking about, but it can never bring back a missed play.
 *  In edited videos a shot often starts just before the snap, so there is no standing still to compare with. */
export function findPlays(beats: Beat[]): { start: number; end: number; strength: number; from: number; to: number }[] {
  if (beats.length < 6) return []; const step = beats[1].t - beats[0].t, w = Math.max(2, Math.round(2.5 / step)), shots = shotStarts(beats), n = beats.length, avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  // A fade between two shots can look like a crowd sprinting, so there is a limit to what one look can say.
  const run = beats.map((b, i) => Math.min(MOST, Number.isFinite(b.run) ? b.run : beats[i - 1]?.run || 0)), shot = (i: number) => { let k = 0; while (k + 1 < shots.length && shots[k + 1] <= i) k++; return [shots[k], shots.find((q) => q > i && (beats[q].link ?? 1) < 0.15) ?? n]; };
  // Only a very clear cut ends a play here. After a fast swing of the camera it is the same play, and the detailed pass can tell.
  const rise = run.map((_, i) => {
    const [s0, s1] = shot(i), a = run.slice(Math.max(s0, i - w), i), b = run.slice(i, Math.min(s1, i + w)), fresh = s0 > 0 && a.length < 2;
    return (a.length < 2 && !fresh) || b.length < 2 || beats.slice(Math.max(1, i - 1), i + 3).some((q, k) => q.cut && !(fresh && Math.max(1, i - 1) + k <= i)) ? 0 : avg(b) - (fresh ? 0 : avg(a));
  });
  const peaks: number[] = []; for (const i of rise.map((_, i) => i).sort((a, b) => rise[b] - rise[a])) { if (rise[i] < 0.8) break; if (peaks.every((k) => Math.abs(k - i) * step >= 5 || shot(k)[0] !== shot(i)[0])) peaks.push(i); }
  if (!peaks.length) return []; const top = rise[peaks[0]], snaps = peaks.filter((i) => rise[i] >= top * 0.4);
  return snaps.sort((a, b) => a - b).map((i, k) => {
    // It lasts until hardly anyone runs any more, the picture cuts, or the next one is about to start.
    const [s0, s1] = shot(i), level = avg(run.slice(i, i + w)), stop = Math.min(s1, i + Math.round(12 / step), k + 1 < snaps.length ? Math.max(i + 2, snaps[k + 1] - Math.round(1.5 / step)) : n); let b = i + Math.round(4 / step), quiet = 0;
    for (let q = i + 1; q <= Math.min(b, stop - 1); q++) if (beats[q].cut) { b = q; quiet = 9; }
    while (b < stop - 1 && quiet * step < 1.5 && !beats[b + 1].cut) { b++; quiet = run[b] < level * 0.45 ? quiet + 1 : 0; }
    return { start: Math.max(beats[s0].t, beats[i].t - 1), end: Math.max(beats[i].t + 1, beats[Math.max(0, Math.min(b, stop - 1))].t + step), strength: rise[i] / top, from: beats[s0].t, to: s1 < n ? beats[s1].t : Infinity };
  });
}
/** Ten players, and some for referees. */
const MOST = 12;
