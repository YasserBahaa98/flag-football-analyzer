// Last step on a marked field: nudges the camera, frame by frame, until the 5-yard grid lies on the paint.
import type { Pt } from '../core/types';
import { toGround, toPicture } from './ground';
import type { Segment } from './lines';
import { mul, part, solveN, spin, type M3, type Pose } from './view';

export type Grid = { angle: number; offset: number; height: number };
type Bit = { i: number; e: Pt; mid: Pt; dir: Pt; w: number };

export function polish(poses: Pose[], lines: Segment[][], grid: Grid, aspect: number): { poses: Pose[]; grid: Grid; error: number; share: number; weight: number; lines: number[] } | null {
  const bits: Bit[] = lines.flatMap((l, i) => (poses[i].ok ? l.filter((s) => s.len > 0.12).flatMap((s) => { const x = (s.b.x - s.a.x) * aspect, y = s.b.y - s.a.y, n = Math.hypot(x, y); return [s.a, s.b].map((e): Bit => ({ i, e, mid: { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, dir: { x: x / n, y: y / n }, w: Math.min(0.6, s.len) })); }) : []));
  if (bits.length < 20) return null; let cur = poses.map((p) => ({ ...p })), g = { ...grid };
  /** Sidelines run square to the grid lines, which pins down the lens. Checks direction only. */
  const square = (b: Bit, pose: Pose, q: Grid): number | null => {
    const m = toGround(b.mid, pose, q.height, aspect); if (!m) return null; const far = Math.hypot(m.x, m.y) * 0.02, r = toPicture({ x: m.x - Math.sin(q.angle) * far, y: m.y + Math.cos(q.angle) * far }, 0, pose, q.height, aspect); if (!r) return null;
    const vx = (r.x - b.mid.x) * aspect, vy = r.y - b.mid.y, n = Math.hypot(vx, vy) || 1; if (Math.abs((vx * b.dir.y - vy * b.dir.x) / n) > 0.08) return null; return (((b.mid.x - b.e.x) * aspect) * vy - (b.mid.y - b.e.y) * vx) / n;
  };
  /** How far a piece end is from the nearest grid line, in picture heights, across the piece. */
  const miss = (b: Bit, pose: Pose, q: Grid): number | null => {
    const p = toGround(b.e, pose, q.height, aspect); if (!p || Math.hypot(p.x, p.y) > 110) return null; const nx = -Math.sin(q.angle), ny = Math.cos(q.angle), d = p.x * nx + p.y * ny - q.offset, off = d - Math.round(d / 5) * 5;
    const r = toPicture({ x: p.x - off * nx, y: p.y - off * ny }, 0, pose, q.height, aspect); if (!r) return null; const ex = (r.x - b.e.x) * aspect, ey = r.y - b.e.y, ax = toPicture({ x: p.x - off * nx + Math.cos(q.angle) * 0.5, y: p.y - off * ny + Math.sin(q.angle) * 0.5 }, 0, pose, q.height, aspect); if (!ax) return null;
    // Only pieces that run along the grid lines count; the others belong to sidelines or numbers.
    const vx = (ax.x - r.x) * aspect, vy = ax.y - r.y, n = Math.hypot(vx, vy) || 1; if (Math.abs((vx * b.dir.y - vy * b.dir.x) / n) > 0.12) return null; return (ex * vy - ey * vx) / n;
  };
  const f0 = cur.find((p) => p.ok)!, lens = (p: Pose, k: number): Pose => ({ ...p, f: p.f * k, r: mul(f0.r, part(mul([f0.r[0], f0.r[3], f0.r[6], f0.r[1], f0.r[4], f0.r[7], f0.r[2], f0.r[5], f0.r[8]], p.r), 1 / k)) });
  // 1. One change for the whole shot: tilt, lens, height, direction and where the grid starts.
  const whole = (v: number[]) => { const t: M3 = mul(spin(-v[0], 0, 0), spin(0, 0, v[1])), k = Math.exp(v[2]); return { at: (p: Pose): Pose => { const q = lens(p, k); return { ...q, r: mul(t, q.r) }; }, grid: { angle: g.angle + v[3], offset: g.offset + v[4], height: g.height * Math.exp(v[5]) } }; };
  const descend = (n: number, res: (v: number[]) => { e: number; w: number }[], tight: number[], sig: number, rounds: number) => {
    let v = new Array(n).fill(0), lam = 1e-3; const score = (r: { e: number; w: number }[], u: number[]) => r.reduce((a, q) => a + q.w * (1 - 1 / (1 + (q.e / sig) ** 2)), 0) + u.reduce((a, x, i) => a + (x / tight[i]) ** 2, 0) * 0.5;
    let r = res(v), c = score(r, v);
    for (let it = 0; it < rounds; it++) {
      const eps = 1e-5, J = v.map((_, i) => { const u = [...v]; u[i] += eps; return res(u); }), A = v.map(() => new Array(n).fill(0)), b = new Array(n).fill(0);
      r.forEach((q, j) => { if (q.w === 0 || Math.abs(q.e) > sig * 5) return; const w = q.w / (1 + (q.e / sig) ** 2) ** 2 / sig ** 2, d = J.map((l) => (l[j].e - q.e) / eps); for (let x = 0; x < n; x++) { if (Math.abs(d[x]) > 1e3) return; b[x] -= w * d[x] * q.e; for (let y = 0; y < n; y++) A[x][y] += w * d[x] * d[y]; } });
      for (let x = 0; x < n; x++) { A[x][x] = (A[x][x] + 1 / tight[x] ** 2) * (1 + lam); b[x] -= v[x] / tight[x] ** 2; }
      const s = solveN(A, b); if (!s) break; const u = v.map((x, i) => x + s[i]), q = res(u), k = score(q, u); if (k < c) { const gain = c - k; v = u; r = q; c = k; lam /= 5; if (gain < 1e-6 * c) break; } else { lam *= 8; if (lam > 1e6) break; }
    }
    return v;
  };
  const listed = (l: Bit[], pose: (b: Bit) => Pose, q: Grid) => l.map((b) => { const p = pose(b), e = miss(b, p, q) ?? (b.w > 0.2 ? square(b, p, q) : null); return e === null ? { e: 0, w: 0 } : { e, w: b.w }; });
  const some = bits.filter((_, i) => bits.length < 500 || i % Math.ceil(bits.length / 500) === 0);
  for (const [sig, own] of [[0.02, 0], [0.01, 1], [0.005, 1], [0.0025, 1]] as const) {
    const v = descend(6, (u) => { const w = whole(u), memo = new Map<number, Pose>(); return listed(some, (b) => { let p = memo.get(b.i); if (!p) memo.set(b.i, (p = w.at(cur[b.i]))); return p; }, w.grid); }, [0.06, 0.03, 0.25, 0.1, 2.5, 0.15], sig, 14), w = whole(v);
    cur = cur.map(w.at); g = w.grid; if (!own) continue;
    // 2. A small correction for each frame with enough paint, spread smoothly to the frames in between.
    const fix = new Map<number, number[]>(); for (let i = 0; i < cur.length; i++) { const l = bits.filter((b) => b.i === i); if (l.length < 6) continue; fix.set(i, descend(4, (u) => { const p = { ...cur[i], f: cur[i].f * Math.exp(u[3]), r: mul(spin(-u[0], u[1], u[2]), cur[i].r) }; return listed(l, () => p, g); }, [0.006, 0.006, 0.006, 0.01], sig, 8)); }
    const keys = [...fix.keys()]; if (keys.length < 2) continue; const mid = (k: number) => { const near = keys.slice(Math.max(0, k - 1), k + 2).map((q) => fix.get(q)!); return near[0].map((_, j) => near.reduce((a, q) => a + q[j], 0) / near.length); }, soft = keys.map((_, k) => mid(k));
    cur = cur.map((p, i) => { let k = keys.findIndex((q) => q >= i); if (k < 0) k = keys.length - 1; const a = soft[Math.max(0, k - 1)], b = soft[k], ia = keys[Math.max(0, k - 1)], ib = keys[k], x = ib === ia ? 1 : Math.max(0, Math.min(1, (i - ia) / (ib - ia))), u = a.map((q, j) => q + (b[j] - q) * x); return { ...p, f: p.f * Math.exp(u[3]), r: mul(spin(-u[0], u[1], u[2]), p.r) }; });
  }
  const side = bits.filter((b) => b.w > 0.2 && miss(b, cur[b.i], g) === null).map((b) => ({ b, e: square(b, cur[b.i], g) })).filter((q) => q.e !== null && Math.abs(q.e) < 0.004);
  const got = bits.map((b) => ({ b, e: miss(b, cur[b.i], g) })).filter((q) => q.e !== null), ok = got.filter((q) => Math.abs(q.e!) < 0.006), errs = ok.map((q) => Math.abs(q.e!)).sort((a, b) => a - b), hit = new Map<number, number>();
  for (const { b } of ok) { const p = toGround(b.e, cur[b.i], g.height, aspect)!, n = Math.round((-p.x * Math.sin(g.angle) + p.y * Math.cos(g.angle) - g.offset) / 5); hit.set(n, (hit.get(n) ?? 0) + b.w); }
  return { poses: cur, grid: g, error: errs[errs.length >> 1] ?? 1, share: got.length ? ok.length / got.length : 0, weight: [...ok, ...side].reduce((a, q) => a + q.b.w * (1 - Math.min(1, Math.abs(q.e!) / 0.006) * 0.5), 0) / bits.reduce((a, q) => a + q.w, 0), lines: [...hit].filter(([, w]) => w > 0.8).map(([n]) => n).sort((a, b) => a - b) };
}
