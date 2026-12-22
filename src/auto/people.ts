// Follows people while the camera moves: positions are kept on the ground, and each new frame is
// matched against where everyone should appear in that frame.
import { assign, colorGap } from '../core/tracker';
import type { Pt } from '../core/types';
import { toGround, toPicture } from './ground';
import type { Pose } from './view';

export type Seen = { x: number; y: number; w: number; h: number; score: number; color?: [number, number, number] };
export type Path = { id: number; pts: { t: number; img: Pt; g: Pt; h: number; score: number; color?: [number, number, number] }[]; color?: [number, number, number] };
type Live = Path & { v: Pt; pos: Pt; last: number; hits: number };

const over = (a: Seen, b: Seen) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0; };

/** Links boxes over time. `reach` keeps far-away crowds out (yards from the camera). */
export function followPeople(frames: { pose: Pose; seen: Seen[] }[], height: number, aspect: number, reach = 95): Path[] {
  let live: Live[] = []; const done: Live[] = []; let next = 1; const KEEP = 1.1;
  for (const { pose, seen } of frames) {
    const t = pose.t, dets = seen.filter((d) => d.h > 0.02 && d.y + d.h < 0.99).flatMap((d) => { const img = { x: d.x + d.w / 2, y: d.y + d.h }, g = toGround(img, pose, height, aspect); return g && Math.hypot(g.x, g.y) < reach ? [{ d, img, g }] : []; });
    const link = (ls: Live[], ds: typeof dets, limit: number) => {
      if (!ls.length || !ds.length) return { ls, ds };
      const want = ls.map((l) => { const dt = t - l.last, k = Math.exp(-dt * 0.8), g = { x: l.pos.x + l.v.x * dt * k, y: l.pos.y + l.v.y * dt * k }; return { g, img: toPicture(g, 0, pose, height, aspect), dt }; });
      const cost = ls.map((l, i) => ds.map(({ d, img, g }) => {
        const w = want[i], tall = l.pts[l.pts.length - 1].h; if (!w.img) return 9; const size = Math.max(d.h, tall * 0.8), px = Math.hypot((img.x - w.img.x) * aspect, img.y - w.img.y) / size;
        // Nobody covers more than about 11 yards in a second.
        const yd = Math.hypot(g.x - l.pos.x, g.y - l.pos.y); if (yd > 2.2 + 11 * w.dt + Math.hypot(g.x, g.y) * 0.04) return 9;
        return px / (0.55 + w.dt) + Math.abs(Math.log(d.h / tall)) * 0.35 + colorGap(l.color, d.color) * 1.1;
      }));
      const pick = assign(cost, limit), used = new Set<number>();
      pick.forEach((j, i) => {
        if (j < 0) return; used.add(j); const l = ls[i], { d, img, g } = ds[j], dt = Math.max(1e-3, t - l.last), w = want[i].g, a = l.hits < 3 ? 0.8 : 0.5, b = l.hits < 3 ? 0.5 : 0.22;
        const nx = w.x + a * (g.x - w.x), ny = w.y + a * (g.y - w.y); l.v = { x: l.v.x + (b * (g.x - w.x)) / Math.max(dt, 0.08), y: l.v.y + (b * (g.y - w.y)) / Math.max(dt, 0.08) }; const sp = Math.hypot(l.v.x, l.v.y); if (sp > 10) l.v = { x: (l.v.x * 10) / sp, y: (l.v.y * 10) / sp };
        l.pos = { x: nx, y: ny }; l.last = t; l.hits++; if (l.color && d.color) l.color = l.color.map((c, n) => c * 0.9 + d.color![n] * 0.1) as [number, number, number]; l.pts.push({ t, img, g, h: d.h, score: d.score, color: d.color });
      });
      return { ls: ls.filter((_, i) => pick[i] < 0), ds: ds.filter((_, j) => !used.has(j)) };
    };
    const strong = dets.filter((q) => q.d.score >= 0.42), weak = dets.filter((q) => q.d.score < 0.42), one = link(live, strong, 0.95); link(one.ls, weak, 0.6);
    for (const { d, img, g } of one.ds) if (!live.some((l) => l.last === t && over(d, { ...d, x: l.pts[l.pts.length - 1].img.x - d.w / 2, y: l.pts[l.pts.length - 1].img.y - d.h }) > 0.75)) live.push({ id: next++, pts: [{ t, img, g, h: d.h, score: d.score, color: d.color }], color: d.color, v: { x: 0, y: 0 }, pos: g, last: t, hits: 1 });
    done.push(...live.filter((l) => t - l.last > KEEP)); live = live.filter((l) => t - l.last <= KEEP);
  }
  // Short disappearances are bridged in a straight line, so later smoothing has nothing to overshoot.
  return join([...done, ...live].map(tidyPath).flatMap(cutJumps)).map(tidyPath).flatMap(cutJumps).map((p) => ({ ...ownColor(p), pts: p.pts.flatMap((q, i) => {
    const o = p.pts[i + 1]; if (!o || o.t - q.t < 0.22) return [q];
    return [q, ...frames.filter((f) => f.pose.t > q.t + 1e-3 && f.pose.t < o.t - 1e-3).flatMap(({ pose }) => { const u = (pose.t - q.t) / (o.t - q.t), g = { x: q.g.x + (o.g.x - q.g.x) * u, y: q.g.y + (o.g.y - q.g.y) * u }, img = toPicture(g, 0, pose, height, aspect); return img ? [{ t: pose.t, img, g, h: q.h, score: 0 }] : []; })];
  }) }));
}

/** The shirt colour seen most of the time. Someone passing in front, or a patch of grass, only spoils a few looks. */
export function ownColor(p: Path): Path {
  const l = p.pts.flatMap((q) => (q.color ? [q.color] : [])), mid = (k: number) => l.map((c) => c[k]).sort((a, b) => a - b)[l.length >> 1]; return l.length ? { ...p, color: [mid(0), mid(1), mid(2)] } : p;
}
/** Drops places a person could not have reached and come back from, such as a box that jumped to a neighbour. */
export function tidyPath(p: Path): Path {
  let pts = p.pts;
  for (let round = 0; round < 3; round++) {
    const keep = pts.filter((q, i) => {
      const near = pts.slice(Math.max(0, i - 3), i + 4).filter((o) => o !== q && Math.abs(o.t - q.t) < 0.45); if (near.length < 3) return true;
      const m = (k: 'x' | 'y') => near.map((o) => o.g[k]).sort((a, b) => a - b)[near.length >> 1]; return Math.hypot(q.g.x - m('x'), q.g.y - m('y')) < 1.6 + Math.hypot(q.g.x, q.g.y) * 0.02;
    });
    if (keep.length === pts.length) break; pts = keep;
  }
  return { ...p, pts };
}
/** Cuts a path where it leaps faster than anyone runs: two people crossed and the line hopped from one to the other. */
export function cutJumps(p: Path): Path[] {
  const out: Path[] = [], mean = (l: Path['pts']) => ({ t: l.reduce((a, q) => a + q.t, 0) / l.length, x: l.reduce((a, q) => a + q.g.x, 0) / l.length, y: l.reduce((a, q) => a + q.g.y, 0) / l.length }); let from = 0;
  for (let i = 1; i <= p.pts.length; i++) {
    let leap = i === p.pts.length;
    if (!leap) { const a = mean(p.pts.slice(Math.max(from, i - 2), i)), b = mean(p.pts.slice(i, i + 2)), far = Math.hypot(a.x, a.y), u = p.pts[i - 1], v = p.pts[i]; leap = Math.hypot(b.x - a.x, b.y - a.y) > 0.5 + far * 0.012 + 9 * (b.t - a.t) || Math.hypot(v.g.x - u.g.x, v.g.y - u.g.y) > 1.2 + far * 0.02 + 9 * (v.t - u.t); }
    if (leap) { if (i - from >= 3) out.push({ ...p, id: p.id + out.length * 1000, pts: p.pts.slice(from, i) }); from = i; }
  }
  return out;
}
/** Speed near one end of a path, from about half a second of it. */
function pace(p: Path, end: boolean): Pt {
  const l = end ? p.pts.slice(-7) : p.pts.slice(0, 7), a = l[0], b = l[l.length - 1], dt = b.t - a.t; return dt < 0.2 ? { x: 0, y: 0 } : { x: (b.g.x - a.g.x) / dt, y: (b.g.y - a.g.y) / dt };
}
/** How far the start of `b` is from where `a` would have got to by then. */
function apart(a: Path, b: Path): number {
  const e = a.pts[a.pts.length - 1], s = b.pts[0], va = pace(a, true), vb = pace(b, false), k = Math.min(s.t - e.t, 0.9); return Math.hypot(e.g.x + (va.x + vb.x) * k * 0.5 - s.g.x, e.g.y + (va.y + vb.y) * k * 0.5 - s.g.y);
}
/** Two pieces that are the same person when they are known to wear the same shirt. Stricter about place and time, because colour cannot help. */
export const follows = (a: Path, b: Path) => { const e = a.pts[a.pts.length - 1], s = b.pts[0], dt = s.t - e.t; return dt > 0 && dt < 1.2 && apart(a, b) < 1 + dt * 1.6 + Math.hypot(e.g.x, e.g.y) * 0.02; };
/** Puts back together one person's path when they were hidden for a moment. Best matches go first. */
export function join(all: Path[]): Path[] {
  let l = all.filter((p) => p.pts.length >= 2).sort((a, b) => a.pts[0].t - b.pts[0].t);
  for (;;) {
    let best: { a: Path; b: Path; c: number } | null = null;
    for (const a of l) for (const b of l) {
      if (a === b) continue; const e = a.pts[a.pts.length - 1], s = b.pts[0], dt = s.t - e.t; if (dt <= 0 || dt > 2.4) continue;
      const off = apart(a, b), far = Math.hypot(e.g.x, e.g.y);
      if (off > 1.4 + dt * 2.2 + far * 0.02 || Math.hypot(e.g.x - s.g.x, e.g.y - s.g.y) > 1.5 + dt * 9) continue; // Shade can change a shirt's colour from one moment to the next, so colour counts for less when someone reappears on the same spot at once.
      const gap = colorGap(a.color, b.color) * (dt < 0.4 && Math.hypot(e.g.x - s.g.x, e.g.y - s.g.y) < 1 + far * 0.01 ? 0.4 : 1), c = off / (1.4 + dt * 2.2) + gap * 2.5 + dt * 0.25; if (gap < 0.25 && c < 1.35 && (!best || c < best.c)) best = { a, b, c };
    }
    if (!best) break; best.a.pts.push(...best.b.pts); l = l.filter((q) => q !== best!.b);
  }
  return l;
}
