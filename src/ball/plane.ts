// How a picture has to be bent so that its background lies on the next one: the camera turns and zooms, the grass stands still.
import { corners, follow, type Pyramid } from '../auto/flow';
import { solveN } from '../auto/view';
import type { Pt } from '../core/types';

/** Row by row; takes (x, y, 1) in one picture to the other one. */
export type Bend = number[];
export const STILL: Bend = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const bend = (m: Bend, x: number, y: number): Pt => { const w = m[6] * x + m[7] * y + m[8]; return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w }; };
export function back(m: Bend): Bend | null {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; if (Math.abs(D) < 1e-12) return null;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / D);
}
const middle = (v: number[]) => { const s = [...v].sort((p, q) => p - q); return s[s.length >> 1]; };

/** The bend most of the details agree on. People, who move on their own, are outvoted. Null when nothing fits. */
export function plane(from: Pt[], to: Pt[], size: number): Bend | null {
  const n = from.length; if (n < 12) return null;
  // Numbers around zero and one keep the sums exact.
  const u = from.map((p) => ({ x: p.x / size - 0.5, y: p.y / size - 0.3 })), v = to.map((p) => ({ x: p.x / size - 0.5, y: p.y / size - 0.3 })), dx = middle(v.map((q, i) => q.x - u[i].x)), dy = middle(v.map((q, i) => q.y - u[i].y));
  let m: Bend = [1, 0, dx, 0, 1, dy, 0, 0, 1];
  // First only a shift with a stretch and a turn, then the full bend; each round believes the details that already fit, and more and more strictly.
  for (const [params, tol] of [[6, 12], [6, 6], [6, 3], [8, 2], [8, 1.2], [8, 0.8], [8, 0.6], [8, 0.6]] as const) {
    const A = Array.from({ length: params }, () => new Array(params).fill(0)), b = new Array(params).fill(0), t = tol / size; let used = 0;
    for (let i = 0; i < n; i++) {
      const { x, y } = u[i], q = bend(m, x, y), r = Math.hypot(q.x - v[i].x, q.y - v[i].y) / t; if (r >= 1) continue; const w = (1 - r * r) ** 2; used++;
      for (const [row, z] of [[[x, y, 1, 0, 0, 0, -x * v[i].x, -y * v[i].x], v[i].x], [[0, 0, 0, x, y, 1, -x * v[i].y, -y * v[i].y], v[i].y]] as const) for (let a = 0; a < params; a++) { b[a] += w * row[a] * z; for (let c = 0; c < params; c++) A[a][c] += w * row[a] * row[c]; }
    }
    if (used < Math.max(10, n * 0.2)) return null; for (let a = 0; a < params; a++) A[a][a] += 1e-9; const s = solveN(A, b); if (!s) return null; m = params === 6 ? [...s, 0, 0, 1] : [...s, 1];
  }
  // Back to picture points.
  const T = [size, 0, 0.5 * size, 0, size, 0.3 * size, 0, 0, 1], I = [1 / size, 0, -0.5, 0, 1 / size, -0.3, 0, 0, 1], mul = (p: number[], q: number[]) => Array.from({ length: 9 }, (_, i) => { const r = Math.floor(i / 3), c = i % 3; return p[r * 3] * q[c] + p[r * 3 + 1] * q[c + 3] + p[r * 3 + 2] * q[c + 6]; });
  const o = mul(mul(T, m), I); return o.map((k) => k / o[8]);
}
/** The bend from one picture to the next, in points of the sharpest level. */
export function between(a: Pyramid, b: Pyramid): Bend | null {
  const pts = corners(a[0], [], 16, 2), to = follow(a, b, pts), A: Pt[] = [], B: Pt[] = []; to.forEach((q, i) => { if (q) { A.push(pts[i]); B.push(q); } }); return plane(A, B, a[0].w);
}
/** The same bend for pictures `k` times as large. The middle of a dot, not its corner, is what counts. */
export function grown(m: Bend, k: number): Bend { const c = (k - 1) / 2, T = [k, 0, c, 0, k, c, 0, 0, 1], I = [1 / k, 0, -c / k, 0, 1 / k, -c / k, 0, 0, 1], mul = (p: number[], q: number[]) => Array.from({ length: 9 }, (_, i) => { const r = Math.floor(i / 3), j = i % 3; return p[r * 3] * q[j] + p[r * 3 + 1] * q[j + 3] + p[r * 3 + 2] * q[j + 6]; }), o = mul(mul(T, m), I); return o.map((v) => v / o[8]); }
