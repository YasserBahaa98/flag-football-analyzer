// Turns picture positions into field yards while the camera turns and zooms.
import { toGround, toPicture } from '../auto/ground';
import type { Pose } from '../auto/view';
import type { Pt, View } from './types';

export type ViewMap = { toField: (p: Pt, t: number) => Pt | null; toImage: (p: Pt, t: number, up?: number) => Pt | null };
const cache = new WeakMap<View, ViewMap>();

/** Where the camera pointed at a time, blended between the two nearest looks. */
export function poseAt(v: View, t: number): Pose {
  const l = v.poses; let lo = 0, hi = l.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (l[m].t <= t) lo = m; else hi = m; }
  const a = l[lo], b = l[hi], k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
  // Neighbouring looks differ by a degree or two, so blending and squaring up again is as good as a true turn.
  const m = a.r.map((x, i) => x + (b.r[i] - x) * k), unit = (q: number[]) => { const n = Math.hypot(...q) || 1; return q.map((x) => x / n); };
  const z = unit([m[2], m[5], m[8]]), d = m[1] * z[0] + m[4] * z[1] + m[7] * z[2], y = unit([m[1] - d * z[0], m[4] - d * z[1], m[7] - d * z[2]]), x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  return { t, r: [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], f: a.f + (b.f - a.f) * k, ok: true };
}

export function viewMap(v: View): ViewMap {
  const hit = cache.get(v); if (hit) return hit;
  const { along: u, from } = v, map: ViewMap = {
    toField: (p, t) => { const g = toGround(p, poseAt(v, t), v.height, v.aspect); if (!g) return null; const x = g.x - from.x, y = g.y - from.y; return { x: v.at.x + x * u.x + y * u.y, y: v.at.y - x * u.y + y * u.x }; },
    toImage: (p, t, up = 0) => { const x = p.x - v.at.x, y = p.y - v.at.y; return toPicture({ x: from.x + x * u.x - y * u.y, y: from.y + x * u.y + y * u.x }, up, poseAt(v, t), v.height, v.aspect); },
  };
  cache.set(v, map); return map;
}

/** The last bit of a run as it lies on the grass, in the picture of time `t`. The camera may have turned since, so every spot is moved along with the ground. Without a known camera there is no line, unless the camera stood still. */
export function trailAt(points: { t: number; x: number; y: number }[], view: View | undefined, moves: boolean, t: number, secs = 1.2): Pt[] {
  const l = points.filter((q) => q.t <= t && q.t > t - secs); if (!view) return moves ? [] : l; const m = viewMap(view);
  return l.flatMap((q) => { const g = m.toField(q, q.t), p = g && m.toImage(g, t); return p ? [p] : []; });
}
