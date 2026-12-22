// Finds painted lines in a frame: thin bright strips with darker grass on both sides.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';
import type { Rect } from './flow';

/** A straight piece of paint, in picture fractions, with its length as a share of picture height. */
export type Segment = { a: Pt; b: Pt; len: number };

export function segments(g: Gray, skip: Rect[], top = 0): Segment[] {
  const { w, h, d } = g, skipMask = new Uint8Array(w * h), y0 = Math.max(10, Math.floor(top * h));
  for (const b of skip) for (let y = Math.max(0, Math.floor((b.y - 0.01) * h)); y < Math.min(h, (b.y + b.h + 0.01) * h); y++) skipMask.fill(1, y * w + Math.max(0, Math.floor((b.x - 0.006) * w)), y * w + Math.min(w, Math.max(0, Math.ceil((b.x + b.w + 0.006) * w))));
  // Paint is brighter than the grass on both sides, straight across or straight down.
  const ridge = new Uint8Array(w * h);
  for (let y = y0; y < h - 10; y++) for (let x = 10; x < w - 10; x++) {
    const i = y * w + x, v = d[i]; if (skipMask[i]) continue; let best = 0;
    for (const s of [3, 5, 9]) {
      const l = d[i - s], r = d[i + s], u = d[i - s * w], q = d[i + s * w];
      if (Math.abs(l - r) < 45) best = Math.max(best, v - Math.max(l, r)); if (Math.abs(u - q) < 45) best = Math.max(best, v - Math.max(u, q));
    }
    ridge[i] = best > 14 ? Math.min(255, best) : 0;
  }
  const used = new Uint8Array(w * h), out: Segment[] = [], R = 4;
  const local = (x: number, y: number) => {
    let n = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const px = x + i, py = y + j; if (px < 0 || py < 0 || px >= w || py >= h) continue; const v = ridge[py * w + px]; if (!v) continue; n += v; mx += v * i; my += v * j; xx += v * i * i; yy += v * j * j; xy += v * i * j; }
    if (n < 100) return null; mx /= n; my /= n; xx = xx / n - mx * mx; yy = yy / n - my * my; xy = xy / n - mx * my;
    const big = (xx + yy) / 2 + Math.hypot((xx - yy) / 2, xy), small = xx + yy - big; return small < big * 0.3 ? 0.5 * Math.atan2(2 * xy, xx - yy) : null;
  };
  const gap = (a: number, b: number) => { let q = Math.abs(a - b) % Math.PI; return q > Math.PI / 2 ? Math.PI - q : q; };
  for (let sy = y0; sy < h - 10; sy += 3) for (let sx = 10; sx < w - 10; sx += 3) {
    const i0 = sy * w + sx; if (!ridge[i0] || used[i0]) continue; const th = local(sx, sy); if (th === null) continue;
    // Walk both ways along the strip, re-fitting the line as it grows and hopping over small gaps.
    let cx = sx, cy = sy, ux = Math.cos(th), uy = Math.sin(th); const pts: number[][] = [];
    const fit = () => {
      let n = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0; for (const [x, y, v] of pts) { n += v; mx += v * x; my += v * y; } mx /= n; my /= n; for (const [x, y, v] of pts) { xx += v * (x - mx) ** 2; yy += v * (y - my) ** 2; xy += v * (x - mx) * (y - my); }
      const q = 0.5 * Math.atan2(2 * xy, xx - yy); let nx = Math.cos(q), ny = Math.sin(q); if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; } cx = mx; cy = my; ux = nx; uy = ny;
      return Math.sqrt(Math.max(0, (xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy)) / n);
    };
    let lo = 0, hi = 0;
    for (const dir of [1, -1]) {
      let miss = 0, s = dir > 0 ? 0 : -1;
      for (; miss < 9; s += dir) {
        const bx = cx + ux * s, by = cy + uy * s; let bv = 0, bp: number[] | null = null;
        for (let o = -2; o <= 2; o++) { const x = Math.round(bx - uy * o), y = Math.round(by + ux * o); if (x < 5 || y < 5 || x >= w - 5 || y >= h - 5) continue; const v = ridge[y * w + x]; if (v > bv && !used[y * w + x]) { bv = v; bp = [x, y, v]; } }
        if (!bp) miss++; else { miss = 0; pts.push(bp); if (dir > 0) hi = s; else lo = s; }
        if (pts.length === 14 || (pts.length > 14 && pts.length % 40 === 0)) { const ox = cx + ux * s, oy = cy + uy * s; fit(); s = Math.round((ox - cx) * ux + (oy - cy) * uy); if (dir > 0) hi = s; }
      }
      if (dir > 0 && pts.length > 5) { fit(); const p = pts.map(([x, y]) => (x - cx) * ux + (y - cy) * uy); hi = Math.max(...p); const b = Math.floor(Math.min(...p)); if (b < 0) { cx += ux * b; cy += uy * b; hi -= b; } }
    }
    for (const [x, y] of pts) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) used[(y + j) * w + x + i] = 1;
    if (pts.length < 24) continue; const err = fit(), p = pts.map(([x, y]) => (x - cx) * ux + (y - cy) * uy); lo = Math.min(...p); hi = Math.max(...p);
    if (err > 1.3 || pts.length < (hi - lo) * 0.7 || hi - lo < h * 0.045 || gap(th, Math.atan2(uy, ux)) > 0.35) continue;
    out.push({ a: { x: (cx + ux * lo + 0.5) / w, y: (cy + uy * lo + 0.5) / h }, b: { x: (cx + ux * hi + 0.5) / w, y: (cy + uy * hi + 0.5) / h }, len: (hi - lo) / h });
  }
  return out;
}
