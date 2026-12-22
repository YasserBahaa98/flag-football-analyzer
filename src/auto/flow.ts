// Follows small background details from one frame to the next, which shows how the camera turned and zoomed.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';

export type Rect = { x: number; y: number; w: number; h: number };
export type Pyramid = Gray[];

export function pyramid(g: Gray, levels = 4): Pyramid {
  const out = [g];
  for (let l = 1; l < levels; l++) {
    const p = out[l - 1], w = p.w >> 1, h = p.h >> 1, d = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * 2 * p.w + x * 2; d[y * w + x] = (p.d[i] + p.d[i + 1] + p.d[i + p.w] + p.d[i + p.w + 1] + 2) >> 2; }
    out.push({ w, h, d });
  }
  return out;
}

/** Distinct details spread over the picture, leaving out the given boxes (people move on their own). */
export function corners(g: Gray, skip: Rect[], cell = 20, per = 2): Pt[] {
  const { w, h, d } = g, mask = new Uint8Array(w * h);
  for (const b of skip) for (let y = Math.max(0, Math.floor((b.y - b.h * 0.08) * h)); y < Math.min(h, (b.y + b.h * 1.08) * h); y++) mask.fill(1, y * w + Math.max(0, Math.min(w, Math.floor((b.x - b.w * 0.2) * w))), y * w + Math.max(0, Math.min(w, Math.ceil((b.x + b.w * 1.2) * w))));
  const xx = new Float32Array(w * h), yy = new Float32Array(w * h), xy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, gx = (d[i + 1] - d[i - 1]) / 2, gy = (d[i + w] - d[i - w]) / 2; xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy; }
  const score = (x: number, y: number) => {
    let a = 0, b = 0, c = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const k = (y + j) * w + x + i; a += xx[k]; b += yy[k]; c += xy[k]; }
    return (a + b - Math.sqrt((a - b) ** 2 + 4 * c * c)) / 2;
  };
  const out: Pt[] = [];
  for (let cy = 8; cy + cell <= h - 8; cy += cell) for (let cx = 8; cx + cell <= w - 8; cx += cell) {
    const best: { x: number; y: number; s: number }[] = [];
    for (let y = cy; y < cy + cell; y += 2) for (let x = cx; x < cx + cell; x += 2) {
      if (mask[y * w + x]) continue;
      const s = score(x, y); if (s < 350) continue;
      const near = best.findIndex((b) => Math.abs(b.x - x) + Math.abs(b.y - y) < 8);
      if (near >= 0) { if (best[near].s < s) best[near] = { x, y, s }; } else best.push({ x, y, s });
    }
    best.sort((a, b) => b.s - a.s); out.push(...best.slice(0, per).map(({ x, y }) => ({ x, y })));
  }
  return out;
}

const R = 7, SIDE = 2 * R + 1;
/** Lucas-Kanade: where each point went. Null when it could not be followed. Coordinates are pixels of the largest picture. */
export function follow(a: Pyramid, b: Pyramid, pts: Pt[], guess?: (Pt | null)[]): (Pt | null)[] {
  const T = new Float32Array(SIDE * SIDE), GX = new Float32Array(SIDE * SIDE), GY = new Float32Array(SIDE * SIDE);
  return pts.map((p, n) => {
    const start = guess ? guess[n] : p; if (!start) return null;
    const top = a.length - 1; let dx = (start.x - p.x) / 2 ** top, dy = (start.y - p.y) / 2 ** top, err = 0;
    for (let l = top; l >= 0; l--) {
      const A = a[l], B = b[l], k = 2 ** l, px = p.x / k, py = p.y / k, w = A.w;
      if (px < R + 2 || py < R + 2 || px > A.w - R - 3 || py > A.h - R - 3) { if (l === 0) return null; dx *= 2; dy *= 2; continue; }
      const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0, at = (i: number) => A.d[i] * (1 - fx) * (1 - fy) + A.d[i + 1] * fx * (1 - fy) + A.d[i + w] * (1 - fx) * fy + A.d[i + w + 1] * fx * fy;
      let g11 = 0, g12 = 0, g22 = 0, q = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, q++) { const o = (y0 + j) * w + x0 + i; T[q] = at(o); const gx = (at(o + 1) - at(o - 1)) / 2, gy = (at(o + w) - at(o - w)) / 2; GX[q] = gx; GY[q] = gy; g11 += gx * gx; g12 += gx * gy; g22 += gy * gy; }
      const det = g11 * g22 - g12 * g12; if (det < 1e2) { if (l === 0) return null; dx *= 2; dy *= 2; continue; }
      for (let it = 0; it < 12; it++) {
        const qx = px + dx, qy = py + dy; if (!(qx >= R + 1 && qy >= R + 1 && qx <= B.w - R - 2 && qy <= B.h - R - 2)) { if (l === 0) return null; break; }
        const u0 = Math.floor(qx), v0 = Math.floor(qy), gx = qx - u0, gy = qy - v0, w00 = (1 - gx) * (1 - gy), w10 = gx * (1 - gy), w01 = (1 - gx) * gy, w11 = gx * gy;
        let b1 = 0, b2 = 0; err = 0; q = 0;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++, q++) { const o = (v0 + j) * B.w + u0 + i, e = T[q] - (B.d[o] * w00 + B.d[o + 1] * w10 + B.d[o + B.w] * w01 + B.d[o + B.w + 1] * w11); b1 += e * GX[q]; b2 += e * GY[q]; err += Math.abs(e); }
        const sx = (g22 * b1 - g12 * b2) / det, sy = (g11 * b2 - g12 * b1) / det; dx += sx; dy += sy;
        if (sx * sx + sy * sy < 4e-4) break;
      }
      if (l > 0) { dx *= 2; dy *= 2; }
    }
    return err / (SIDE * SIDE) < 14 ? { x: p.x + dx, y: p.y + dy } : null;
  });
}
