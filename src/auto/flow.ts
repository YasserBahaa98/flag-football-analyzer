// Follows small background details from one frame to the next, which shows how the camera turned and zoomed.
import type { Gray } from '../core/camera';
import type { Pt } from '../core/types';

export type Rect = { x: number; y: number; w: number; h: number };
export type Pyramid = Gray[];

export function pyramid(g: Gray, levels = 4): Pyramid {
  const out = [g];
  for (let l = 1; l < levels; l++) {
    const { w: pw, h: ph, d: from } = out[l - 1], w = pw >> 1, h = ph >> 1, d = new Uint8Array(w * h);
    for (let y = 0, q = 0; y < h; y++) for (let x = 0, i = y * 2 * pw, j = i + pw; x < w; x++, i += 2, j += 2) d[q++] = (from[i] + from[i + 1] + from[j] + from[j + 1] + 2) >> 2;
    out.push({ w, h, d });
  }
  return out;
}

// Working space that is used again for every picture, so no memory has to be cleaned up afterwards.
let room = { mask: new Uint8Array(0), whole: [0, 1, 2].map(() => new Int32Array(0)), row: [0, 1, 2].map(() => new Int32Array(0)) };
const bx = new Int32Array(1024), by = new Int32Array(1024), bs = new Float64Array(1024);
/** Distinct details spread over the picture, leaving out the given boxes (people move on their own). */
export function corners(g: Gray, skip: Rect[], cell = 20, per = 2): Pt[] {
  const { w, h, d } = g, n = w * h, out: Pt[] = [], M = 8; if (w < 2 * M + cell || h < 2 * M + cell) return out;
  if (room.mask.length < n || room.row[0].length < w) room = { mask: new Uint8Array(n), whole: room.whole.map(() => new Int32Array(n)), row: room.row.map(() => new Int32Array(w)) }; else room.mask.fill(0, 0, n);
  const { mask, whole: [xx, yy, xy], row: [sx, sy, sxy] } = room;
  for (const b of skip) for (let y = Math.max(0, Math.floor((b.y - b.h * 0.08) * h)); y < Math.min(h, (b.y + b.h * 1.08) * h); y++) mask.fill(1, y * w + Math.max(0, Math.min(w, Math.floor((b.x - b.w * 0.2) * w))), y * w + Math.max(0, Math.min(w, Math.ceil((b.x + b.w * 1.2) * w))));
  // Slopes are kept as whole numbers, twice as steep as they are, so all sums over 5 x 5 pixels are exact and can be rolled along.
  const y1 = h - M, x1 = w - M;
  for (let y = M - 2; y < y1 + 2; y++) for (let i = y * w + M - 2, e = y * w + x1 + 2; i < e; i++) { const gx = d[i + 1] - d[i - 1], gy = d[i + w] - d[i - w]; xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy; }
  const cols = Math.floor((w - 2 * M) / cell), rows = Math.floor((h - 2 * M) / cell), half = Math.ceil(cell / 2), S = new Float64Array(half * w);
  for (let r = 0; r < rows; r++) {
    const cy = M + r * cell;
    for (let k = 0; k < half; k++) {
      const y = cy + k * 2, o = (y - 2) * w, end = M + cols * cell + 2;
      for (let x = M - 2; x < end; x++) { const i = o + x, j = i + w, q = j + w, t = q + w, u = t + w; sx[x] = xx[i] + xx[j] + xx[q] + xx[t] + xx[u]; sy[x] = yy[i] + yy[j] + yy[q] + yy[t] + yy[u]; sxy[x] = xy[i] + xy[j] + xy[q] + xy[t] + xy[u]; }
      for (let c = 0; c < cols; c++) for (let x = M + c * cell, e = x + cell; x < e; x += 2) {
        S[k * w + x] = 0; if (mask[y * w + x]) continue;
        // The score is never more than the smaller of these two, so most plain places need no further sums.
        const A = sx[x - 2] + sx[x - 1] + sx[x] + sx[x + 1] + sx[x + 2]; if (A < 1396) continue; const B = sy[x - 2] + sy[x - 1] + sy[x] + sy[x + 1] + sy[x + 2]; if (B < 1396) continue;
        const a = A / 4, b = B / 4, v = (sxy[x - 2] + sxy[x - 1] + sxy[x] + sxy[x + 1] + sxy[x + 2]) / 4; S[k * w + x] = (a + b - Math.sqrt((a - b) * (a - b) + 4 * v * v)) / 2;
      }
    }
    for (let c = 0; c < cols; c++) {
      let m = 0; const cx = M + c * cell;
      for (let k = 0; k < half; k++) for (let x = cx, y = cy + k * 2; x < cx + cell; x += 2) {
        const s = S[k * w + x]; if (s < 350) continue;
        let near = 0; while (near < m && Math.abs(bx[near] - x) + Math.abs(by[near] - y) >= 8) near++;
        if (near === m) m++; else if (bs[near] >= s) continue; bx[near] = x; by[near] = y; bs[near] = s;
      }
      for (let k = 0; k < per && k < m; k++) { let t = 0; for (let q = 1; q < m; q++) if (bs[q] > bs[t]) t = q; out.push({ x: bx[t], y: by[t] }); bs[t] = -1; }
    }
  }
  return out;
}

const R = 7, SIDE = 2 * R + 1, AREA = SIDE * SIDE, WIDE = SIDE + 2, patch = new Float64Array(WIDE * WIDE), T = new Float64Array(AREA), GX = new Float64Array(AREA), GY = new Float64Array(AREA);
/** What the details of one picture look like, kept for when the same details are looked for in many pictures. */
export class Looks {
  readonly state: Uint8Array; readonly sums: Float64Array; readonly look: Float32Array;
  constructor(count: number, readonly levels: number) { this.state = new Uint8Array(count * levels); this.sums = new Float64Array(count * levels * 5); this.look = new Float32Array(count * levels * AREA * 3); }
}
type Bytes = Gray['d'];
// The four steps below run millions of times. Browsers speed up small separate functions best.
/** g11, g12, g22 (how much the brightness changes across a detail), then brightness times slope across and down. */
const own = new Float64Array(5);
/** Learns what the detail around (x, y) looks like: brightness and slopes. */
function learn(d: Bytes, w: number, x: number, y: number) {
  const p = patch, t = T, gx = GX, gy = GY, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy; let g11 = 0, g12 = 0, g22 = 0, tx = 0, ty = 0;
  if (w00 === 1) for (let j = 0, q = 0; j < WIDE; j++) for (let i = 0, o = (y0 - R - 1 + j) * w + x0 - R - 1; i < WIDE; i++) p[q++] = d[o++];
  else for (let j = 0, q = 0; j < WIDE; j++) { let o = (y0 - R - 1 + j) * w + x0 - R - 1, c = d[o], f = d[o + w]; for (let i = 0; i < WIDE; i++) { o++; const c1 = d[o], f1 = d[o + w]; p[q++] = c * w00 + c1 * w10 + f * w01 + f1 * w11; c = c1; f = f1; } }
  for (let j = 0, q = 0; j < SIDE; j++) {
    let o = (j + 1) * WIDE + 1, l = p[o - 1], m = p[o];
    for (let i = 0; i < SIDE; i++, q++, o++) { const r = p[o + 1], u = (r - l) / 2, v = (p[o + WIDE] - p[o - WIDE]) / 2; t[q] = m; gx[q] = u; gy[q] = v; g11 += u * u; g12 += u * v; g22 += v * v; tx += m * u; ty += m * v; l = m; m = r; }
  }
  own[0] = g11; own[1] = g12; own[2] = g22; own[3] = tx; own[4] = ty;
}
/** Second picture times slope across and down, for the places right below and to the right as well. All tiny shifts in between follow from these, so
 *  the pixels are only looked at again when a detail moves on to the next pixel. */
const cell = new Float64Array(8);
function weigh(d: Bytes, w: number, from: number) {
  const gx = GX, gy = GY; let a = 0, b = 0, c = 0, e = 0, a2 = 0, b2 = 0, c2 = 0, e2 = 0;
  for (let j = 0, q = 0; j < SIDE; j++) {
    let o = from + j * w, p = d[o], r = d[o + w];
    for (const end = q + SIDE; q < end; q++) { o++; const p1 = d[o], r1 = d[o + w], u = gx[q], v = gy[q]; a += p * u; b += p1 * u; c += r * u; e += r1 * u; a2 += p * v; b2 += p1 * v; c2 += r * v; e2 += r1 * v; p = p1; r = r1; }
  }
  cell[0] = a; cell[1] = b; cell[2] = c; cell[3] = e; cell[4] = a2; cell[5] = b2; cell[6] = c2; cell[7] = e2;
}
/** How different a detail looks in the second picture, over all its pixels. */
function gap(d: Bytes, w: number, from: number, w00: number, w10: number, w01: number, w11: number): number {
  const t = T; let sum = 0;
  for (let j = 0, q = 0; j < SIDE; j++) {
    let o = from + j * w, c = d[o], f = d[o + w];
    for (const end = q + SIDE; q < end; q++) { o++; const c1 = d[o], f1 = d[o + w]; sum += Math.abs(t[q] - (c * w00 + c1 * w10 + f * w01 + f1 * w11)); c = c1; f = f1; }
  }
  return sum;
}
/** Lucas-Kanade: where each point went. Null when it could not be followed. Coordinates are pixels of the largest picture. */
export function follow(a: Pyramid, b: Pyramid, pts: Pt[], guess?: (Pt | null)[], keep?: Looks): (Pt | null)[] {
  const top = a.length - 1, out: (Pt | null)[] = []; for (let n = 0; n < pts.length; n++) { const start = guess ? guess[n] : pts[n]; out.push(start && track(a, b, top, pts[n], start, n * (top + 1), keep)); } return out;
}
function track(a: Pyramid, b: Pyramid, top: number, p: Pt, start: Pt, slots: number, keep?: Looks): Pt | null {
  let dx = (start.x - p.x) / 2 ** top, dy = (start.y - p.y) / 2 ** top, err = 0;
  for (let l = top; l >= 0; l--) {
    const A = a[l], B = b[l], k = 2 ** l, px = p.x / k, py = p.y / k, w = B.w;
    if (px < R + 2 || py < R + 2 || px > A.w - R - 3 || py > A.h - R - 3) { if (l === 0) return null; dx *= 2; dy *= 2; continue; }
    const slot = slots + l, at = slot * AREA * 3;
    if (keep?.state[slot]) { own.set(keep.sums.subarray(slot * 5, slot * 5 + 5)); T.set(keep.look.subarray(at, at + AREA)); GX.set(keep.look.subarray(at + AREA, at + 2 * AREA)); GY.set(keep.look.subarray(at + 2 * AREA, at + 3 * AREA)); }
    else { learn(A.d, A.w, px, py); if (keep) { keep.state[slot] = 1; keep.sums.set(own, slot * 5); keep.look.set(T, at); keep.look.set(GX, at + AREA); keep.look.set(GY, at + 2 * AREA); } }
    const g11 = own[0], g12 = own[1], g22 = own[2], tx = own[3], ty = own[4], det = g11 * g22 - g12 * g12; if (det < 1e2) { if (l === 0) return null; dx *= 2; dy *= 2; continue; }
    let from = -1, w00 = 0, w10 = 0, w01 = 0, w11 = 0;
    for (let it = 0; it < 12; it++) {
      const qx = px + dx, qy = py + dy; if (!(qx >= R + 1 && qy >= R + 1 && qx <= w - R - 2 && qy <= B.h - R - 2)) { if (l === 0) return null; break; }
      const u0 = Math.floor(qx), v0 = Math.floor(qy), gx = qx - u0, gy = qy - v0, o = (v0 - R) * w + u0 - R; w00 = (1 - gx) * (1 - gy); w10 = gx * (1 - gy); w01 = (1 - gx) * gy; w11 = gx * gy;
      if (o !== from) { weigh(B.d, w, o); from = o; }
      const b1 = tx - (cell[0] * w00 + cell[1] * w10 + cell[2] * w01 + cell[3] * w11), b2 = ty - (cell[4] * w00 + cell[5] * w10 + cell[6] * w01 + cell[7] * w11), sx = (g22 * b1 - g12 * b2) / det, sy = (g11 * b2 - g12 * b1) / det; dx += sx; dy += sy;
      if (sx * sx + sy * sy < 4e-4) break;
    }
    if (l > 0) { dx *= 2; dy *= 2; } else err = gap(B.d, w, from, w00, w10, w01, w11);
  }
  return err / AREA < 14 ? { x: p.x + dx, y: p.y + dy } : null;
}
