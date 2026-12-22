// Finds the plays in a whole recording: people stand set, then many of them run at once.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';
import { corners, follow, type Pyramid, type Rect } from './flow';
import { fitTurn, turn } from './view';

export type Beat = { t: number; run: number; people: number; cut: boolean };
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
/** How many people are running, from two pictures a moment apart. Each person's movement is compared with
 *  the background and with their own size, so a turning or zooming camera does not count. */
export function stir(A2: Pyramid, B2: Pyramid, dt: number, people: Rect[], before?: Pyramid): Omit<Beat, 't'> {
  // The sharpest level is for people, who may be small; the background is followed one level down.
  const a = A2.slice(1), b = B2.slice(1), { w, h } = a[0], H = A2[0].h, c = (p: Pt): Pt => ({ x: (p.x - w / 2) / h, y: (h / 2 - p.y) / h }), f0 = 1.5;
  let cut = false; if (before) { let d = 0; const x = before[before.length - 1], y = a[a.length - 1]; for (let i = 0; i < x.d.length; i++) d += Math.abs(x.d[i] - y.d[i]); cut = d / x.d.length > 38; }
  const pts = corners(a[0], people), to = follow(a, b, pts), A: Pt[] = [], B: Pt[] = []; to.forEach((q, i) => { if (q) { A.push(c(pts[i])); B.push(c(q)); } });
  const fit = fitTurn(A, B, f0, undefined, 1.2 / h); if (!fit || fit.share < 0.25) return { run: NaN, people: people.length, cut };
  // The turn is not exact everywhere, so each person is compared with the background details nearest to them.
  const rest = A.map((p, i) => { const d = turn(fit.r, [p.x / f0, p.y / f0, 1]); return { p, x: B[i].x - (d[0] / d[2]) * f0 * fit.zoom, y: B[i].y - (d[1] / d[2]) * f0 * fit.zoom }; }).filter((q) => Math.hypot(q.x, q.y) < 4 / h), med = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1] ?? 0;
  let run = 0;
  for (const b0 of people) {
    if (b0.h < 0.035 || b0.h > 0.6) continue;
    const at = c({ x: (b0.x + b0.w / 2) * w, y: (b0.y + b0.h / 2) * h }), d = turn(fit.r, [at.x / f0, at.y / f0, 1]), gx = (d[0] / d[2]) * f0 * fit.zoom - at.x, gy = (d[1] / d[2]) * f0 * fit.zoom - at.y, near = [...rest].sort((p, q) => Math.hypot(p.p.x - at.x, p.p.y - at.y) - Math.hypot(q.p.x - at.x, q.p.y - at.y)).slice(0, 9), bx = gx + med(near.map((q) => q.x)), by = gy + med(near.map((q) => q.y));
    const m = shift(A2[0], B2[0], b0, bx * H, -by * H); if (m === null) continue;
    run += Math.max(0, Math.min(1, (m / (b0.h * H) / dt - 0.7) / 0.9));
  }
  return { run, people: people.length, cut };
}
/** Looks for snaps: moments when far more people run just after than just before. It lets doubtful ones through,
 *  because the detailed pass can tell a snap from people walking about, but it can never bring back a missed play. */
export function findPlays(beats: Beat[]): { start: number; end: number; strength: number }[] {
  if (beats.length < 6) return []; const step = beats[1].t - beats[0].t, w = Math.max(2, Math.round(2.5 / step)), run = beats.map((b, i) => (Number.isFinite(b.run) ? b.run : beats[i - 1]?.run || 0)), avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  const rise = run.map((_, i) => { const a = run.slice(Math.max(0, i - w), i), b = run.slice(i, i + w); return a.length < 2 || b.length < 2 || beats.slice(Math.max(1, i - 1), i + 3).some((q) => q.cut) ? 0 : avg(b) - avg(a); }), top = Math.max(...rise); if (top < 0.8) return [];
  const snaps: number[] = []; for (const i of rise.map((_, i) => i).sort((a, b) => rise[b] - rise[a])) { if (rise[i] < top * 0.4 || rise[i] < 0.8) break; if (snaps.every((k) => Math.abs(k - i) * step >= 5)) snaps.push(i); }
  return snaps.sort((a, b) => a - b).map((i, n) => {
    // It lasts until hardly anyone runs any more, the picture cuts, or the next one is about to start.
    const level = avg(run.slice(i, i + w)), stop = Math.min(beats.length, i + Math.round(12 / step), n + 1 < snaps.length ? snaps[n + 1] - Math.round(1.5 / step) : beats.length); let b = i + Math.round(4 / step), quiet = 0;
    for (let k = i + 1; k <= Math.min(b, stop - 1); k++) if (beats[k].cut) { b = k; quiet = 9; }
    while (b < stop - 1 && quiet * step < 1.5 && !beats[b + 1].cut) { b++; quiet = run[b] < level * 0.45 ? quiet + 1 : 0; }
    return { start: Math.max(beats[0].t, beats[i].t - 1), end: Math.max(beats[i].t + 1, beats[Math.max(0, Math.min(b, stop - 1))].t + step), strength: rise[i] / top };
  });
}
