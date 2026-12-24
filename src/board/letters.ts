// The sums before and after the two small AIs that find and read writing (PP-OCRv5 by PaddlePaddle, Apache 2.0).
export type Pic = { w: number; h: number; d: Uint8ClampedArray };
export type Box = { x: number; y: number; w: number; h: number };
/** The letters the reader knows, in its own order. What comes after them is accents and signs no board needs. */
const LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!"#$%&\'()*+,-./:;<=>?@[\\]_`{|}^~';
const SPACE = 437, TALL = 48;

/** A part of the picture in another size, blue first, as both AIs learned it. `to` turns 0 to 255 into what the AI wants, per colour. */
function cut(p: Pic, b: Box, w: number, h: number, wide: number, to: (v: number, c: number) => number): Float32Array {
  const o = new Float32Array(3 * h * wide), kx = b.w / w, ky = b.h / h, lim = (v: number, m: number) => Math.max(0, Math.min(m, v));
  for (let y = 0; y < h; y++) {
    const fy = lim(b.y + (y + 0.5) * ky - 0.5, p.h - 1), y0 = Math.floor(fy), y1 = Math.min(p.h - 1, y0 + 1), v = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = lim(b.x + (x + 0.5) * kx - 0.5, p.w - 1), x0 = Math.floor(fx), x1 = Math.min(p.w - 1, x0 + 1), u = fx - x0, a = (y0 * p.w + x0) * 4, q = (y0 * p.w + x1) * 4, r = (y1 * p.w + x0) * 4, s = (y1 * p.w + x1) * 4;
      for (let c = 0; c < 3; c++) { const i = 2 - c; o[c * h * wide + y * wide + x] = to((p.d[a + i] * (1 - u) + p.d[q + i] * u) * (1 - v) + (p.d[r + i] * (1 - u) + p.d[s + i] * u) * v, c); }
    }
  }
  return o;
}
const MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];
/** The whole picture for the finder. It wants sides in steps of 32. */
export function forFinder(p: Pic, longest: number): { px: Float32Array; w: number; h: number } {
  const k = Math.min(1, longest / Math.max(p.w, p.h)), r = (v: number) => Math.max(32, Math.round((v * k) / 32) * 32), w = r(p.w), h = r(p.h);
  return { px: cut(p, { x: 0, y: 0, w: p.w, h: p.h }, w, h, w, (v, c) => (v / 255 - MEAN[c]) / SPREAD[c]), w, h };
}
/** The pieces of writing on the finder's map, in points of the picture. */
export function boxes(map: Float32Array, w: number, h: number, p: Pic): Box[] {
  const seen = new Uint8Array(w * h), out: Box[] = [], stack: number[] = [], kx = p.w / w, ky = p.h / h;
  for (let i = 0; i < map.length; i++) {
    if (seen[i] || map[i] <= 0.3) continue; let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; seen[i] = 1; stack.push(i);
    while (stack.length) {
      const j = stack.pop()!, x = j % w, y = (j - x) / w; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { const k = b * w + a; if (!seen[k] && map[k] > 0.3) { seen[k] = 1; stack.push(k); } }
    }
    if (n < 12) continue;
    // The map only marks the heart of the letters.
    const e = 0.4 * Math.min(x1 - x0 + 1, y1 - y0 + 1) + 2, l = Math.max(0, x0 - e) * kx, t = Math.max(0, y0 - e) * ky; out.push({ x: l, y: t, w: Math.min(p.w, (x1 + 1 + e) * kx) - l, h: Math.min(p.h, (y1 + 1 + e) * ky) - t });
  }
  return out;
}
/** One piece of writing for the reader. */
export function forReader(p: Pic, b: Box): { px: Float32Array; w: number; h: number } { const w = Math.max(TALL, Math.min(1600, Math.floor((TALL * b.w) / b.h))), wide = Math.max(160, w); return { px: cut(p, b, w, TALL, wide, (v) => v / 127.5 - 1), w: wide, h: TALL }; }
/** The reader says for every few points across which letter it sees. The same one twice in a row is one letter. */
export function letters(p: Float32Array, steps: number, kinds: number): { s: string; sure: number } {
  let s = '', sum = 0, n = 0, was = 0;
  for (let i = 0; i < steps; i++) { let k = 0; for (let j = 1; j < kinds; j++) if (p[i * kinds + j] > p[i * kinds + k]) k = j; if (k && k !== was) { s += k === SPACE ? ' ' : LETTERS[k - 1] ?? '·'; sum += p[i * kinds + k]; n++; } was = k; }
  return { s: s.trim(), sure: n ? sum / n : 0 };
}
