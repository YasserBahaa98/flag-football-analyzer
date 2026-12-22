// Lays the whole pitch on the paint: where the two sidelines are, and which yard line is which.
import type { Field, Pt } from '../core/types';
import { toGround, toPicture } from './ground';
import type { Rect } from './flow';
import type { Segment } from './lines';
import { lateral } from './polish';
import type { Pose } from './view';

/** One painted piece on the ground: `at` is its place across, `a` to `b` how far it reaches. */
type Piece = { i: number; at: number; a: number; b: number; w: number; far: number };
export type Laid = {
  /** Unit vector on the ground towards the far sideline. */
  across: Pt;
  /** Distance from the camera to the near sideline, along `across`. */
  near: number; far: number; share: number; lead: number;
  /** Where x = 0 (the end line on the left) is, measured from the camera along the field, and whether the paint really shows it. */
  end: number; sureEnd: boolean;
  /** How many of the 5-yard lines really show. */
  good: number;
};

export function layPitch(frames: { lines: Segment[]; people: Rect[] }[], poses: Pose[], H: number, aspect: number, angle: number, offset: number, field: Field): Laid | null {
  const v = lateral(angle), u = { x: v.y, y: -v.x }, W = field.width;
  // The grid's own normal is (-sin, cos); u is its opposite or the same, so the offset turns with it.
  const off = (offset * (-Math.sin(angle) * u.x + Math.cos(angle) * u.y));
  const yard: Piece[] = [], side: Piece[] = [];
  frames.forEach(({ lines: l, people }, i) => { if (poses[i].ok) for (const s of l) {
    if (s.len < 0.05) continue; const a = toGround(s.a, poses[i], H, aspect), b = toGround(s.b, poses[i], H, aspect); if (!a || !b) continue; const far = Math.max(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)); if (far > 75) continue;
    const X = [a, b].map((p) => p.x * u.x + p.y * u.y - off), V = [a, b].map((p) => p.x * v.x + p.y * v.y), dx = Math.abs(X[0] - X[1]), dv = Math.abs(V[0] - V[1]), w = Math.min(0.6, s.len);
    if (dv > 1 && dx < 0.09 * dv + 0.25) yard.push({ i, at: (X[0] + X[1]) / 2, a: Math.min(...V), b: Math.max(...V), w, far }); else if (dx > 1 && dv < 0.09 * dx + 0.25) side.push({ i, at: (V[0] + V[1]) / 2, a: Math.min(...X), b: Math.max(...X), w, far });
  } });
  const grid = yard.filter((p) => Math.abs(p.at - 5 * Math.round(p.at / 5)) < 0.45 + p.far * 0.006), total = grid.reduce((a, p) => a + p.w, 0); if (grid.length < 8) return null;
  const close = (d: number, far: number) => Math.max(0, 1 - Math.abs(d) / (0.5 + far * 0.02));
  // A sideline half hidden behind the bench still counts for something.
  const line = (q: number) => Math.min(q, 1) + 0.2 * Math.min(1, q / 0.1);
  const judge = (y: number, slack: number) => {
    const z = y + W + slack;
    let near = 0, far = 0, out = 0, ends = 0, stray = 0;
    for (const p of side) { near += p.w * close(p.at - y, p.far); far += p.w * close(p.at - z, p.far); if (p.b - p.a > 5 && p.at > y + 2 && p.at < z - 2) stray += p.w; }
    for (const p of grid) { const o = Math.max(0, y - 0.8 - p.a) + Math.max(0, p.b - (z + 0.8 + p.far * 0.01)); out += p.w * Math.min(1, (o / (p.b - p.a)) * 2); ends += p.w * (close(p.a - y, p.far) + close(p.b - z, p.far)); }
    return { y, z, near: near / total, far: far / total, out: out / total, ends: ends / total, stray: stray / total, score: (line(near / total) + line(far / total)) + (ends * 0.5 - out * 1.5 - stray * 1.5) / total - 0.03 * slack * slack };
  };
  const lo = Math.min(...grid.map((p) => p.a)) - W, hi = Math.max(...grid.map((p) => p.b)), all: ReturnType<typeof judge>[] = []; for (let y = lo; y < hi; y += 0.1) for (let k = -4; k <= 4; k += 0.5) all.push(judge(y, k));
  const best = all.reduce((a, b) => (b.score > a.score ? b : a)), next = all.filter((q) => Math.abs(q.y - best.y) > 2.2 && Math.abs(q.z - best.z) > 2.2).reduce((a, b) => (b.score > a.score ? b : a), { ...best, score: -9 });
  /** How much of a stretch of paint is there, out of what could be seen of it: in the picture, near enough, with nobody in front. */
  const check = (spots: Pt[], got: (i: number) => Piece[], along: (p: Pt) => number) => {
    let seen = 0, looked = 0; frames.forEach(({ lines: l, people }, i) => { if (!l.length || !poses[i].ok) return; const own = got(i);
      for (const s of spots) { const X = s.x + off, g = { x: X * u.x + s.y * v.x, y: X * u.y + s.y * v.y }; if (Math.hypot(g.x, g.y) > 60) continue; const p = toPicture(g, 0, poses[i], H, aspect); if (!p || p.x < 0.03 || p.x > 0.97 || p.y < 0.03 || p.y > 0.97 || people.some((b) => p.x > b.x - 0.01 && p.x < b.x + b.w + 0.01 && p.y > b.y - 0.01 && p.y < b.y + b.h + 0.02)) continue; looked++; if (own.some((q) => along(s) > q.a - 0.5 && along(s) < q.b + 0.5)) seen++; } });
    return { seen: looked ? seen / looked : 0, looked };
  };
  const rows = Array.from({ length: Math.floor(W) - 1 }, (_, i) => best.y + 1 + i), slots = Array.from({ length: 33 }, (_, i) => i - 16).map((k) => ({ k, ...check(rows.map((y) => ({ x: 5 * k, y })), (i) => yard.filter((p) => p.i === i && Math.abs(p.at - 5 * k) < 0.5 + p.far * 0.008), (p) => p.y) }));
  // The sidelines stop at the end lines. Each stretch between two yard lines is looked at on both sides.
  const rails = slots.flatMap(({ k }) => [best.y, best.z].map((y) => ({ k, ...check([1, 2, 3, 4].map((d) => ({ x: 5 * k + d, y })), (i) => side.filter((p) => p.i === i && Math.abs(p.at - y) < 0.6 + p.far * 0.012), (p) => p.x) })));
  const good = slots.filter((s) => s.looked > 20 && s.seen > 0.45).length;
  // Which yard line is which: every 5 yards from goal to goal, nothing inside an end zone, and an end line behind it.
  // The two lines 5 yards from the goals are often dashed or left out, and any line can be too faint to see.
  const fit = (k0: number) => slots.reduce((a, { k, seen, looked }) => {
    if (looked < 30) return a; const x = 5 * (k - k0), z = field.endzone, inner = x >= z && x <= field.length - z, edge = x === 0 || x === field.length;
    if (x === z + 5 || x === field.length - z - 5) return a; return a - (inner || edge ? (seen < 0.25 ? 1.5 : seen < 0.45 ? 0.5 : 0) : seen > 0.6 ? 4 : seen > 0.3 ? 1.2 : 0);
  }, 0) + rails.reduce((a, { k, seen, looked }) => (looked < 12 ? a : a - (k >= k0 && k < k0 + field.length / 5 ? (seen < 0.1 ? 1 : seen < 0.3 ? 0.4 : 0) : seen > 0.5 ? 2.5 : seen > 0.25 ? 0.8 : 0)), 0);
  const n = field.length / 5, ends = Array.from({ length: 2 * n + 9 }, (_, i) => i - n - 4 - (n >> 1)).map((k0) => ({ k0, c: fit(k0) - 0.1 * Math.abs(k0 * 5 + field.length / 2) / 5 })).sort((a, b) => b.c - a.c);
  // Only a sideline seen to stop, with clear grass after it, settles which yard line is which.
  const stops = (k: number, d: 1 | -1) => rails.some((a) => a.k === (d > 0 ? k - 1 : k) && a.looked > 11 && a.seen > 0.6 && rails.some((b) => b.k === (d > 0 ? k : k - 1) && b.looked > 15 && b.seen < 0.12)), { k0 } = ends[0];
  return { across: v, good, end: 5 * ends[0].k0 + off, sureEnd: good >= 3 && ends[0].c - ends[1].c > 1.5 && (stops(k0, -1) || stops(k0 + field.length / 5, 1)), near: best.y, far: best.z, share: best.score, lead: best.score - next.score };
}
