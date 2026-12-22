// Last step on a marked field: nudges the camera, frame by frame, until the 5-yard grid lies on the paint.
import type { Pt } from '../core/types';
import { toGround, toPicture } from './ground';
import type { Segment } from './lines';
import { size } from './size';
import { mul, part, solveN, spin, type M3, type Pose } from './view';

/** `near` is how far the near sideline is from the camera, along the yard lines (away from the camera counts up). */
export type Grid = { angle: number; offset: number; height: number; near?: number };
/** Where the two sidelines seem to be now, and how far apart they really are. */
export type Rails = { near: number; far: number; width: number };
/** Along the yard lines, away from the camera. */
export const lateral = (angle: number): Pt => { const s = Math.sin(angle) < 0 ? -1 : 1; return { x: Math.cos(angle) * s, y: Math.sin(angle) * s }; };
type Bit = { i: number; e: Pt; mid: Pt; dir: Pt; w: number };

export function polish(poses: Pose[], lines: Segment[][], grid: Grid, aspect: number, rails?: Rails): { poses: Pose[]; grid: Grid; error: number; share: number; weight: number; lines: number[] } | null {
  const bits: Bit[] = lines.flatMap((l, i) => (poses[i].ok ? l.filter((s) => s.len > 0.12).flatMap((s) => { const x = (s.b.x - s.a.x) * aspect, y = s.b.y - s.a.y, n = Math.hypot(x, y); return [s.a, s.b].map((e): Bit => ({ i, e, mid: { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, dir: { x: x / n, y: y / n }, w: Math.min(0.6, s.len) })); }) : []));
  if (bits.length < 20) return null; let cur = poses.map((p) => ({ ...p })), g: Grid = { ...grid, near: rails?.near };
  /** Which pieces are sideline paint: 0 for the near one, the width for the far one. */
  const tag = new Map<Bit, number>(); if (rails) { const v = lateral(grid.angle), at = (b: Bit, e: Pt) => { const p = toGround(e, cur[b.i], grid.height, aspect); return p && size(p.x, p.y) < 75 ? p.x * v.x + p.y * v.y : NaN; }; for (const b of bits) { const y = at(b, b.e), m = at(b, b.mid); if (Math.abs(y - m) < 0.6) for (const [e, k] of [[rails.near, 0], [rails.far, rails.width]]) if (Math.abs(y - e) < 0.9 && Math.abs(m - e) < 0.9) tag.set(b, k); } }
  /** A grid with the sine and cosine of its direction, which every piece needs. */
  type Turned = Grid & { sin: number; cos: number }; const ready = (q: Grid): Turned => ({ ...q, sin: Math.sin(q.angle), cos: Math.cos(q.angle) });
  /** Sidelines run square to the grid lines, which pins down the lens. Checks direction only. NaN when the piece says nothing. */
  const square = (b: Bit, pose: Pose, q: Turned): number => {
    const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = pose.r, f = pose.f, up = 0 - q.height, x = ((b.mid.x - 0.5) * aspect) / f, y = (0.5 - b.mid.y) / f, down = r3 * x + r4 * y + r5; if (!(down < -1e-3)) return NaN; const mx = (-(r0 * x + r1 * y + r2) * q.height) / down, my = (-(r6 * x + r7 * y + r8) * q.height) / down, far = size(mx, my) * 0.02;
    const gx = mx - q.sin * far, gy = my + q.cos * far, z = r2 * gx + r5 * up + r8 * gy; if (!(z > 1e-3)) return NaN; const vx = (0.5 + (((r0 * gx + r3 * up + r6 * gy) / z) * f) / aspect - b.mid.x) * aspect, vy = 0.5 - ((r1 * gx + r4 * up + r7 * gy) / z) * f - b.mid.y, n = size(vx, vy) || 1; if (Math.abs((vx * b.dir.y - vy * b.dir.x) / n) > 0.08) return NaN;
    return (((b.mid.x - b.e.x) * aspect) * vy - (b.mid.y - b.e.y) * vx) / n;
  };
  /** How far a piece end is from the sideline it belongs to. The two are a known distance apart, which settles the lens. */
  const rail = (b: Bit, pose: Pose, q: Turned): number => {
    const far = tag.get(b); if (far === undefined || q.near === undefined) return NaN; const p = toGround(b.e, pose, q.height, aspect); if (!p) return NaN;
    const s = q.sin < 0 ? -1 : 1, x = q.cos * s, y = q.sin * s, off = p.x * x + p.y * y - q.near - far, put = (k: number) => toPicture({ x: p.x - off * x + y * k, y: p.y - off * y - x * k }, 0, pose, q.height, aspect), r = put(0), ax = put(0.5); if (!r || !ax) return NaN;
    const ux = (ax.x - r.x) * aspect, uy = ax.y - r.y; return ((r.x - b.e.x) * aspect * uy - (r.y - b.e.y) * ux) / (size(ux, uy) || 1);
  };
  /** How far a piece end is from the nearest grid line, in picture heights, across the piece. NaN when the piece says nothing. */
  const miss = (b: Bit, pose: Pose, q: Turned): number => {
    const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = pose.r, f = pose.f, up = 0 - q.height, x = ((b.e.x - 0.5) * aspect) / f, y = (0.5 - b.e.y) / f, down = r3 * x + r4 * y + r5; if (!(down < -1e-3)) return NaN; const px = (-(r0 * x + r1 * y + r2) * q.height) / down, py = (-(r6 * x + r7 * y + r8) * q.height) / down; if (size(px, py) > 110) return NaN;
    const nx = -q.sin, ny = q.cos, d = px * nx + py * ny - q.offset, off = d - Math.round(d / 5) * 5, gx = px - off * nx, gy = py - off * ny, z = r2 * gx + r5 * up + r8 * gy; if (!(z > 1e-3)) return NaN; const sx = 0.5 + (((r0 * gx + r3 * up + r6 * gy) / z) * f) / aspect, sy = 0.5 - ((r1 * gx + r4 * up + r7 * gy) / z) * f;
    const hx = gx + q.cos * 0.5, hy = gy + q.sin * 0.5, w = r2 * hx + r5 * up + r8 * hy; if (!(w > 1e-3)) return NaN;
    // Only pieces that run along the grid lines count; the others belong to sidelines or numbers.
    const vx = (0.5 + (((r0 * hx + r3 * up + r6 * hy) / w) * f) / aspect - sx) * aspect, vy = 0.5 - ((r1 * hx + r4 * up + r7 * hy) / w) * f - sy, n = size(vx, vy) || 1; if (Math.abs((vx * b.dir.y - vy * b.dir.x) / n) > 0.12) return NaN; return (((sx - b.e.x) * aspect) * vy - (sy - b.e.y) * vx) / n;
  };
  const f0 = cur.find((p) => p.ok)!, undo: M3 = [f0.r[0], f0.r[3], f0.r[6], f0.r[1], f0.r[4], f0.r[7], f0.r[2], f0.r[5], f0.r[8]], lens = (p: Pose, k: number): Pose => ({ ...p, f: p.f * k, r: mul(f0.r, part(mul(undo, p.r), 1 / k)) });
  // 1. One change for the whole shot: tilt, lens, height, direction and where the grid starts.
  const tip = (v: number[]): M3 => mul(spin(-v[0], 0, 0), spin(0, 0, v[1])), moved = (v: number[]): Grid => ({ angle: g.angle + v[3], offset: g.offset + v[4], height: g.height * Math.exp(v[5]), near: g.near === undefined ? undefined : g.near + v[6] });
  /** How far off each piece is (`e`) and how much it counts (`w`). */
  type Off = { e: Float64Array; w: Float64Array };
  const descend = (n: number, m: number, res: (v: number[], into: Off) => void, tight: number[], sig: number, rounds: number) => {
    const spare = (): Off => ({ e: new Float64Array(m), w: new Float64Array(m) }), score = (r: Off, u: number[]) => { let a = 0, t = 0; for (let j = 0; j < m; j++) { const x = r.e[j] / sig; a += r.w[j] * (1 - 1 / (1 + x * x)); } for (let i = 0; i < n; i++) { const x = u[i] / tight[i]; t += x * x; } return a + t * 0.5; };
    let v: number[] = new Array(n).fill(0), lam = 1e-3, r = spare(), q = spare(), A0: number[][] | null = null, b: number[] = []; res(v, r); let c = score(r, v); const J = v.map(spare), d = new Float64Array(n), eps = 1e-5;
    for (let it = 0; it < rounds; it++) {
      // After a step that did not help, only the step size changes, so the sums are still good.
      if (!A0) {
        for (let i = 0; i < n; i++) { const u = [...v]; u[i] += eps; res(u, J[i]); } A0 = v.map(() => new Array(n).fill(0)); b = new Array(n).fill(0);
        for (let j = 0; j < m; j++) { const e = r.e[j]; if (r.w[j] === 0 || Math.abs(e) > sig * 5) continue; const t = 1 + (e / sig) ** 2, w = r.w[j] / t ** 2 / sig ** 2; for (let x = 0; x < n; x++) d[x] = (J[x].e[j] - e) / eps; for (let x = 0; x < n; x++) { if (Math.abs(d[x]) > 1e3) break; const l = A0[x]; b[x] -= w * d[x] * e; for (let y = 0; y < n; y++) l[y] += w * d[x] * d[y]; } }
        for (let x = 0; x < n; x++) b[x] -= v[x] / tight[x] ** 2;
      }
      const A = A0.map((l, x) => { const o = [...l]; o[x] = (o[x] + 1 / tight[x] ** 2) * (1 + lam); return o; });
      const s = solveN(A, b); if (!s) break; const u = v.map((x, i) => x + s[i]); res(u, q); const k = score(q, u); if (k < c) { const gain = c - k; v = u; [r, q] = [q, r]; A0 = null; c = k; lam /= 5; if (gain < 1e-6 * c) break; } else { lam *= 8; if (lam > 1e6) break; }
    }
    return v;
  };
  const rate = (l: Bit[], pose: (b: Bit) => Pose, q: Turned, into: Off) => { for (let j = 0; j < l.length; j++) { const b = l[j], p = pose(b); let e = miss(b, p, q); if (e !== e && rails) e = rail(b, p, q); if (e !== e && b.w > 0.2) e = square(b, p, q); const none = e !== e; into.e[j] = none ? 0 : e; into.w[j] = none ? 0 : b.w; } };
  const some = bits.filter((_, i) => bits.length < 500 || i % Math.ceil(bits.length / 500) === 0), shown = [...new Set(some.map((b) => b.i))], per: Bit[][] = poses.map(() => []); for (const b of bits) per[b.i].push(b);
  for (const [sig, own] of [...(rails ? [[0.05, 0]] as const : []), [0.02, 0], [0.01, 1], [0.005, 1], [0.0025, 1]] as const) {
    // Most tries only change the grid, or only the tilt, so camera poses worked out a moment ago are kept: by lens, and by tilt and lens.
    const zoomed: { k: number; poses: Pose[] }[] = [], placed: { v: number[]; poses: Pose[] }[] = [];
    const bend = (k: number) => { let z = zoomed.find((q) => q.k === k); if (!z) { z = { k, poses: [] }; const e = Math.exp(k); for (const i of shown) z.poses[i] = lens(cur[i], e); if (zoomed.push(z) > 3) zoomed.shift(); } return z.poses; };
    const place = (v: number[]) => { let z = placed.find((q) => q.v[0] === v[0] && q.v[1] === v[1] && q.v[2] === v[2]); if (!z) { z = { v, poses: [] }; const t = tip(v), l = bend(v[2]); for (const i of shown) z.poses[i] = { ...l[i], r: mul(t, l[i].r) }; if (placed.push(z) > 5) placed.shift(); } return z.poses; };
    const v = descend(rails ? 7 : 6, some.length, (u, into) => { const p = place(u); rate(some, (b) => p[b.i], ready(moved(u)), into); }, [0.06, 0.03, 0.25, 0.1, 2.5, 0.15, 1.5], sig, 14), t = tip(v), k = Math.exp(v[2]);
    cur = cur.map((p) => { const q = lens(p, k); return { ...q, r: mul(t, q.r) }; }); g = moved(v); if (!own) continue; const now = ready(g);
    // 2. A small correction for each frame with enough paint, spread smoothly to the frames in between.
    const fix = new Map<number, number[]>(); for (let i = 0; i < cur.length; i++) { const l = per[i]; if (l.length < 6) continue; fix.set(i, descend(4, l.length, (u, into) => { const p = { ...cur[i], f: cur[i].f * Math.exp(u[3]), r: mul(spin(-u[0], u[1], u[2]), cur[i].r) }; rate(l, () => p, now, into); }, [0.006, 0.006, 0.006, 0.01], sig, 8)); }
    const keys = [...fix.keys()]; if (keys.length < 2) continue; const mid = (k: number) => { const near = keys.slice(Math.max(0, k - 1), k + 2).map((q) => fix.get(q)!); return near[0].map((_, j) => near.reduce((a, q) => a + q[j], 0) / near.length); }, soft = keys.map((_, k) => mid(k));
    cur = cur.map((p, i) => { let k = keys.findIndex((q) => q >= i); if (k < 0) k = keys.length - 1; const a = soft[Math.max(0, k - 1)], b = soft[k], ia = keys[Math.max(0, k - 1)], ib = keys[k], x = ib === ia ? 1 : Math.max(0, Math.min(1, (i - ia) / (ib - ia))), u = a.map((q, j) => q + (b[j] - q) * x); return { ...p, f: p.f * Math.exp(u[3]), r: mul(spin(-u[0], u[1], u[2]), p.r) }; });
  }
  const last = ready(g), side = bits.filter((b) => b.w > 0.2 && Number.isNaN(miss(b, cur[b.i], last))).map((b) => ({ b, e: square(b, cur[b.i], last) })).filter((q) => Math.abs(q.e) < 0.004);
  const got = bits.map((b) => ({ b, e: miss(b, cur[b.i], last) })).filter((q) => !Number.isNaN(q.e)), ok = got.filter((q) => Math.abs(q.e) < 0.006), errs = ok.map((q) => Math.abs(q.e)).sort((a, b) => a - b), hit = new Map<number, number>();
  for (const { b } of ok) { const p = toGround(b.e, cur[b.i], g.height, aspect)!, n = Math.round((-p.x * Math.sin(g.angle) + p.y * Math.cos(g.angle) - g.offset) / 5); hit.set(n, (hit.get(n) ?? 0) + b.w); }
  return { poses: cur, grid: g, error: errs[errs.length >> 1] ?? 1, share: got.length ? ok.length / got.length : 0, weight: [...ok, ...side].reduce((a, q) => a + q.b.w * (1 - Math.min(1, Math.abs(q.e) / 0.006) * 0.5), 0) / bits.reduce((a, q) => a + q.w, 0), lines: [...hit].filter(([, w]) => w > 0.8).map(([n]) => n).sort((a, b) => a - b) };
}
