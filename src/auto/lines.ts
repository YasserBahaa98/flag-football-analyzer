// Finds painted lines in a frame: thin bright strips with darker grass on both sides.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';
import type { Rect } from './flow';
import { size } from './size';

/** A straight piece of paint, in picture fractions, with its length as a share of picture height. */
export type Segment = { a: Pt; b: Pt; len: number };

/** Paint is brighter than the grass on both sides, straight across or straight down: by how much, for every pixel, or 0. */
function ridges(d: Gray['d'], w: number, h: number, y0: number, skip: Uint8Array): Uint8Array {
  const out = new Uint8Array(w * h), w3 = 3 * w, w5 = 5 * w, w9 = 9 * w;
  // A pixel counts only if it beats both neighbours by more than 14, so for most of them one look to each side is enough.
  for (let y = y0; y < h - 10; y++) for (let i = y * w + 10, end = y * w + w - 10; i < end; i++) {
    const t = d[i] - 14; if (t <= 0 || skip[i]) continue; let low = t, l = 0, r = 0;
    l = d[i - 3]; if (l < low) { r = d[i + 3]; if (r < low && l - r < 45 && r - l < 45) low = l > r ? l : r; }
    l = d[i - w3]; if (l < low) { r = d[i + w3]; if (r < low && l - r < 45 && r - l < 45) low = l > r ? l : r; }
    l = d[i - 5]; if (l < low) { r = d[i + 5]; if (r < low && l - r < 45 && r - l < 45) low = l > r ? l : r; }
    l = d[i - w5]; if (l < low) { r = d[i + w5]; if (r < low && l - r < 45 && r - l < 45) low = l > r ? l : r; }
    l = d[i - 9]; if (l < low) { r = d[i + 9]; if (r < low && l - r < 45 && r - l < 45) low = l > r ? l : r; }
    l = d[i - w9]; if (l < low) { r = d[i + w9]; if (r < low && l - r < 45 && r - l < 45) low = l > r ? l : r; }
    if (low < t) out[i] = d[i] - low;
  }
  return out;
}
export function segments(g: Gray, skip: Rect[], top = 0): Segment[] {
  const { w, h, d } = g, skipMask = new Uint8Array(w * h), y0 = Math.max(10, Math.floor(top * h));
  for (const b of skip) for (let y = Math.max(0, Math.floor((b.y - 0.01) * h)); y < Math.min(h, (b.y + b.h + 0.01) * h); y++) skipMask.fill(1, y * w + Math.max(0, Math.floor((b.x - 0.006) * w)), y * w + Math.min(w, Math.max(0, Math.ceil((b.x + b.w + 0.006) * w))));
  const ridge = ridges(d, w, h, y0, skipMask);
  const used = new Uint8Array(w * h), out: Segment[] = [], R = 4;
  const local = (x: number, y: number) => {
    let n = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (let j = -R; j <= R; j++) for (let i = -R, o = (y + j) * w + x - R; i <= R; i++, o++) { const v = ridge[o]; if (!v) continue; n += v; mx += v * i; my += v * j; xx += v * i * i; yy += v * j * j; xy += v * i * j; }
    if (n < 100) return null; mx /= n; my /= n; xx = xx / n - mx * mx; yy = yy / n - my * my; xy = xy / n - mx * my;
    const big = (xx + yy) / 2 + size((xx - yy) / 2, xy), small = xx + yy - big; return small < big * 0.3 ? 0.5 * Math.atan2(2 * xy, xx - yy) : null;
  };
  const gap = (a: number, b: number) => { let q = Math.abs(a - b) % Math.PI; return q > Math.PI / 2 ? Math.PI - q : q; };
  // The strip being walked: `count` pixels with place and brightness, and the line through them.
  const px = new Int32Array(4 * (w + h)), py = new Int32Array(4 * (w + h)), pv = new Int32Array(4 * (w + h)); let count = 0, cx = 0, cy = 0, ux = 0, uy = 0;
  const fit = () => {
    let n = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0; for (let i = 0; i < count; i++) { const v = pv[i]; n += v; mx += v * px[i]; my += v * py[i]; } mx /= n; my /= n; for (let i = 0; i < count; i++) { const v = pv[i], x = px[i] - mx, y = py[i] - my; xx += v * (x * x); yy += v * (y * y); xy += v * x * y; }
    const q = 0.5 * Math.atan2(2 * xy, xx - yy); let nx = Math.cos(q), ny = Math.sin(q); if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; } cx = mx; cy = my; ux = nx; uy = ny;
    return Math.sqrt(Math.max(0, (xx + yy) / 2 - size((xx - yy) / 2, xy)) / n);
  };
  /** Both ends of the strip, measured along its line. */
  const reach = () => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < count; i++) { const p = (px[i] - cx) * ux + (py[i] - cy) * uy; if (p < lo) lo = p; if (p > hi) hi = p; } return [lo, hi]; };
  for (let sy = y0; sy < h - 10; sy += 3) for (let sx = 10; sx < w - 10; sx += 3) {
    const i0 = sy * w + sx; if (!ridge[i0] || used[i0]) continue; const th = local(sx, sy); if (th === null) continue;
    // Walk both ways along the strip, re-fitting the line as it grows and hopping over small gaps.
    cx = sx; cy = sy; ux = Math.cos(th); uy = Math.sin(th); count = 0;
    for (const dir of [1, -1]) {
      let miss = 0, s = dir > 0 ? 0 : -1;
      for (; miss < 9 && count < px.length; s += dir) {
        const bx = cx + ux * s, by = cy + uy * s; let bv = 0, x1 = 0, y1 = 0;
        for (let o = -2; o <= 2; o++) { const x = Math.round(bx - uy * o), y = Math.round(by + ux * o); if (x < 5 || y < 5 || x >= w - 5 || y >= h - 5) continue; const v = ridge[y * w + x]; if (v > bv && !used[y * w + x]) { bv = v; x1 = x; y1 = y; } }
        if (!bv) miss++; else { miss = 0; px[count] = x1; py[count] = y1; pv[count++] = bv; }
        if (count === 14 || (count > 14 && count % 40 === 0)) { const ox = cx + ux * s, oy = cy + uy * s; fit(); s = Math.round((ox - cx) * ux + (oy - cy) * uy); }
      }
      if (dir > 0 && count > 5) { fit(); const b = Math.floor(reach()[0]); if (b < 0) { cx += ux * b; cy += uy * b; } }
    }
    for (let k = 0; k < count; k++) for (let j = -2; j <= 2; j++) { const o = (py[k] + j) * w + px[k]; used[o - 2] = used[o - 1] = used[o] = used[o + 1] = used[o + 2] = 1; }
    if (count < 24) continue; const err = fit(), [lo, hi] = reach();
    if (err > 1.3 || count < (hi - lo) * 0.7 || hi - lo < h * 0.045 || gap(th, Math.atan2(uy, ux)) > 0.35) continue;
    out.push({ a: { x: (cx + ux * lo + 0.5) / w, y: (cy + uy * lo + 0.5) / h }, b: { x: (cx + ux * hi + 0.5) / w, y: (cy + uy * hi + 0.5) / h }, len: (hi - lo) / h });
  }
  return out;
}
