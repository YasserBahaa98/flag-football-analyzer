// The sums around the ball AI: laying three pictures on top of each other, and reading the places it names.
import type { Spot } from '../auto/flight';
import type { Trio } from './finder';
import { back, STILL, type Bend } from './plane';

/** Copies `src` into `out` so that what `m` says lies at (x, y) of the source ends up there. Whole colour points, mixed from the four around each place. */
export function lay(src: Int32Array, w: number, h: number, m: Bend, out: Int32Array, from: number) {
  const STEP = 16, X = w - 1.001, Y = h - 1.001;
  for (let y = 0, o = from; y < h; y++) {
    let q = m[6] * 0 + m[7] * y + m[8], sx = (m[1] * y + m[2]) / q, sy = (m[4] * y + m[5]) / q;
    for (let x = 0; x < w; x += STEP) {
      // Exact at every sixteenth point and straight in between, which is right to a hundredth of a point.
      const x1 = x + STEP; q = m[6] * x1 + m[7] * y + m[8]; const ex = (m[0] * x1 + m[1] * y + m[2]) / q, ey = (m[3] * x1 + m[4] * y + m[5]) / q, dx = (ex - sx) / STEP, dy = (ey - sy) / STEP, end = Math.min(w, x1);
      for (let i = x, px = sx, py = sy; i < end; i++, px += dx, py += dy) {
        const a = px < 0 ? 0 : px > X ? X : px, b = py < 0 ? 0 : py > Y ? Y : py, ix = a | 0, iy = b | 0, fx = ((a - ix) * 16) | 0, fy = ((b - iy) * 16) | 0, k = iy * w + ix, p = src[k], q0 = src[k + 1], r = src[k + w], s = src[k + w + 1], wd = fx * fy, wc = 16 * fy - wd, wb = 16 * fx - wd, wa = 256 - 16 * fx - 16 * fy + wd;
        const rb = ((Math.imul(p & 0xff00ff, wa) + Math.imul(q0 & 0xff00ff, wb) + Math.imul(r & 0xff00ff, wc) + Math.imul(s & 0xff00ff, wd)) >>> 8) & 0xff00ff, g = (((p >>> 8) & 255) * wa + ((q0 >>> 8) & 255) * wb + ((r >>> 8) & 255) * wc + ((s >>> 8) & 255) * wd) & 0xff00;
        out[o++] = rb | g | 0xff000000;
      }
      sx = ex; sy = ey;
    }
  }
}
export type Picture = { t: number; px: Int32Array };
/** From the middle picture to the one before and to the one after. */
export const bends = (q: Trio): [Bend, Bend] => [(q.before && q.on.before && back(q.on.before)) || STILL, (q.after && q.on.after) || STILL];
/** The picture before and the one after, laid on the one in the middle, one after the other. `on` takes each picture to the one after it. */
export function pile(q: Trio, w: number, h: number): Int32Array {
  const n = w * h, out = new Int32Array(3 * n), [a, b] = bends(q); lay((q.before ?? q.now).px, w, h, a, out, 0); out.set(q.now.px, n); lay((q.after ?? q.now).px, w, h, b, out, 2 * n); return out;
}
/** The most likely places in the map the AI draws, which is half as wide and high as the picture. */
export function peaks(z: Float32Array, w: number, h: number, least = 0.04, most = 20): Spot[] {
  const l: { x: number; y: number; s: number }[] = [];
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const v = z[i]; if (v <= least) continue; let top = true; const x0 = Math.max(0, x - 3), x1 = Math.min(w - 1, x + 3);
    for (let b = Math.max(0, y - 3); top && b <= Math.min(h - 1, y + 3); b++) for (let a = x0; a <= x1; a++) { const q = z[b * w + a]; if (q > v || (q === v && (b < y || (b === y && a < x)))) { top = false; break; } }
    if (top) l.push({ x, y, s: v });
  }
  return l.sort((a, b) => b.s - a.s).slice(0, most).map(({ x, y, s }) => {
    let sum = 0, sx = 0, sy = 0; for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { const q = z[b * w + a]; sum += q; sx += q * a; sy += q * b; }
    return { x: (sx / sum + 0.5) / w, y: (sy / sum + 0.5) / h, s };
  });
}
/** A made-up scene with a ball in the middle, moving against the grass. The answer to it is known, so an engine that gets sums wrong is found out. */
export function sample(w: number, h: number): Int32Array {
  const out = new Int32Array(3 * w * h);
  for (let k = 0, i = 0; k < 3; k++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const n = (x * 7349 + y * 9151 + ((x * y) % 97) * 13) % 24, dx = (x - (w / 2 + (k - 1) * 14)) / 9, dy = (y - h / 2) / 6, ball = dx * dx + dy * dy < 1; out[i] = ball ? (255 << 24) | (48 << 16) | (74 << 8) | 118 : (255 << 24) | ((52 + n) << 16) | ((118 + n) << 8) | (86 + n); }
  return out;
}
