// Follows people while the camera moves: positions are kept on the ground, and each new frame is
// matched against where everyone should appear in that frame.
import { assign, colorGap } from '../core/tracker';
import type { Pt } from '../core/types';
import { TALL, toGround, toPicture } from './ground';
import type { Pose } from './view';

export type Seen = { x: number; y: number; w: number; h: number; score: number; color?: [number, number, number] };
export type Path = { id: number; pts: { t: number; img: Pt; g: Pt; h: number; score: number; color?: [number, number, number] }[]; color?: [number, number, number] };
type Live = Path & { v: Pt; pos: Pt; last: number; hits: number };

const over = (a: Seen, b: Seen) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0; };

/** A box ends below the front foot, but a player stands between both feet. Against 170 places marked by hand the box was too low by 6 % of a person's height in the picture, the same in every play. */
const LIFT = 0.06;
function between(low: Pt, pose: Pose, height: number, aspect: number): Pt | null {
  const g = toGround(low, pose, height, aspect), head = g && toPicture(g, TALL, pose, height, aspect); return head && { x: low.x, y: low.y - LIFT * Math.max(0, low.y - head.y) };
}

/** Links boxes over time. `reach` keeps far-away crowds out (yards from the camera). */
export function followPeople(frames: { pose: Pose; seen: Seen[] }[], height: number, aspect: number, reach = 95): Path[] {
  let live: Live[] = []; const done: Live[] = []; let next = 1; const KEEP = 1.1;
  for (const { pose, seen } of frames) {
    const t = pose.t, dets = seen.filter((d) => d.h > 0.02 && d.y + d.h < 0.99).flatMap((d) => { const low = { x: d.x + d.w / 2, y: d.y + d.h }, img = between(low, pose, height, aspect), g = img && toGround(img, pose, height, aspect); return g && Math.hypot(g.x, g.y) < reach ? [{ d, img, g }] : []; });
    const link = (ls: Live[], ds: typeof dets, limit: number) => {
      if (!ls.length || !ds.length) return { ls, ds };
      const want = ls.map((l) => { const dt = t - l.last, k = Math.exp(-dt * 0.4), g = { x: l.pos.x + l.v.x * dt * k, y: l.pos.y + l.v.y * dt * k }; return { g, img: toPicture(g, 0, pose, height, aspect), dt }; });
      const cost = ls.map((l, i) => ds.map(({ d, img, g }) => {
        const w = want[i], tall = l.pts[l.pts.length - 1].h; if (!w.img) return 9; const size = Math.max(d.h, tall * 0.8), px = Math.hypot((img.x - w.img.x) * aspect, img.y - w.img.y) / size;
        // Nobody covers more than about 11 yards in a second.
        const yd = Math.hypot(g.x - l.pos.x, g.y - l.pos.y); if (yd > 2.2 + 11 * w.dt + Math.hypot(g.x, g.y) * 0.04) return 9;
        return px / (0.7 + w.dt) + Math.abs(Math.log(d.h / tall)) * 0.35 + colorGap(l.color, d.color) * 0.8 + hueGap(l.color, d.color) * 0.4;
      }));
      const pick = assign(cost, limit), used = new Set<number>();
      pick.forEach((j, i) => {
        if (j < 0) return; used.add(j); const l = ls[i], { d, img, g } = ds[j], dt = Math.max(1e-3, t - l.last), w = want[i].g, a = l.hits < 3 ? 0.8 : 0.65, b = 0.5;
        const nx = w.x + a * (g.x - w.x), ny = w.y + a * (g.y - w.y); l.v = { x: l.v.x + (b * (g.x - w.x)) / Math.max(dt, 0.08), y: l.v.y + (b * (g.y - w.y)) / Math.max(dt, 0.08) }; const sp = Math.hypot(l.v.x, l.v.y); if (sp > 10) l.v = { x: (l.v.x * 10) / sp, y: (l.v.y * 10) / sp };
        l.pos = { x: nx, y: ny }; l.last = t; l.hits++; if (l.color && d.color) l.color = l.color.map((c, n) => c * 0.9 + d.color![n] * 0.1) as [number, number, number]; l.pts.push({ t, img, g, h: d.h, score: d.score, color: d.color });
      });
      return { ls: ls.filter((_, i) => pick[i] < 0), ds: ds.filter((_, j) => !used.has(j)) };
    };
    const strong = dets.filter((q) => q.d.score >= 0.42), weak = dets.filter((q) => q.d.score < 0.42), one = link(live, strong, 1.15); link(one.ls, weak, 0.6);
    for (const { d, img, g } of one.ds) if (!live.some((l) => l.last === t && over(d, { ...d, x: l.pts[l.pts.length - 1].img.x - d.w / 2, y: l.pts[l.pts.length - 1].img.y - d.h }) > 0.75)) live.push({ id: next++, pts: [{ t, img, g, h: d.h, score: d.score, color: d.color }], color: d.color, v: { x: 0, y: 0 }, pos: g, last: t, hits: 1 });
    done.push(...live.filter((l) => t - l.last > KEEP)); live = live.filter((l) => t - l.last <= KEEP);
  }
  const whole = (l: Path[]) => l.map(tidyPath).flatMap(cutJumps);
  return whole(join(whole([...done, ...live].map((p) => landed(feet(p, frames, height, aspect), frames, height, aspect))).flatMap(cutShirts))).map((p) => fill(ownColor(p), frames, height, aspect));
}

/** A box is cut short when someone stands in front, and too tall when it holds two people. Then the feet are looked for one usual height below the head, if that fits the steps before and after better. */
function feet(p: Path, frames: { pose: Pose }[], height: number, aspect: number): Path {
  return { ...p, pts: p.pts.map((q, i) => {
    const near = p.pts.slice(Math.max(0, i - 4), i + 5).filter((o) => o !== q && Math.abs(o.t - q.t) < 0.7), h = near.length > 4 ? middle(near.map((o) => o.h)) : q.h; if (Math.abs(Math.log(q.h / h)) < 0.12) return q;
    const img = { x: q.img.x, y: q.img.y - q.h + h }, pose = frames.find((f) => f.pose.t === q.t)!.pose, g = toGround(img, pose, height, aspect); if (!g) return q;
    const mid = { x: middle(near.map((o) => o.g.x)), y: middle(near.map((o) => o.g.y)) }; return Math.hypot(g.x - mid.x, g.y - mid.y) < Math.hypot(q.g.x - mid.x, q.g.y - mid.y) ? { ...q, img, g } : q;
  }) };
}
/** Nobody speeds up, stops and comes back harder than this, in yards a second, every second. */
const HARD = 14;
/**
 * With both feet in the air somebody seems to shoot away from the camera and back: at 35 yards, half a yard off the ground looks
 * like three yards further away. Legs cannot do that, so it is a leap for the ball, and the ground below them is used instead.
 * Only looked at where the path would otherwise be cut in two: everywhere else this would bend ordinary running.
 */
export function landed(p: Path, frames: { pose: Pose }[], height: number, aspect: number): Path {
  const parts = cutJumps(tidyPath(p)); if (parts.length < 2) return p; const cuts = parts.slice(1).map((q) => q.pts[0].t);
  let pts = p.pts; const far = (q: { g: Pt }) => Math.hypot(q.g.x, q.g.y);
  for (let round = 0; round < 4; round++) {
    let best = { h: 0, i: 0, j: 0 };
    for (let i = 0; i < pts.length - 4; i++) for (let j = i + 4; j < pts.length && pts[j].t - pts[i].t < 1; j++) {
      const a = far(pts[i]), b = far(pts[j]), T = pts[j].t - pts[i].t; if (T < 0.24 || !cuts.some((t) => t > pts[i].t && t <= pts[j].t + 1e-6) || Math.hypot(pts[i].g.x - pts[j].g.x, pts[i].g.y - pts[j].g.y) > 9 * T + 0.5) continue;
      let h = 0, up = true; for (let k = i + 1; k < j && up; k++) { const e = far(pts[k]) - a - (b - a) * ((pts[k].t - pts[i].t) / T); up = e > 0; h = Math.max(h, e); }
      if (up && h > best.h && h > 0.8 + a * 0.012 && (8 * h) / (T * T) > HARD && (h * height) / a < 1.3) best = { h, i, j };
    }
    if (!best.h) break; const { i, j } = best, a = pts[i], b = pts[j];
    pts = pts.map((q, k) => { if (k <= i || k >= j) return q; const u = (q.t - a.t) / (b.t - a.t), g = { x: a.g.x + (b.g.x - a.g.x) * u, y: a.g.y + (b.g.y - a.g.y) * u }, pose = frames.find((f) => f.pose.t === q.t)!.pose, img = toPicture(g, 0, pose, height, aspect); return img ? { ...q, g, img } : q; });
  }
  const out = { ...p, pts }; return pts !== p.pts && cutJumps(tidyPath(out)).length < parts.length ? out : p;
}
/** Short disappearances are bridged from one sighting to the next, leaving and arriving at about the speed the person had. These places are marked as not seen. */
export function fill(p: Path, frames: { pose: Pose }[], height: number, aspect: number): Path {
  return { ...p, pts: p.pts.flatMap((q, i) => {
    const o = p.pts[i + 1]; if (!o || o.t - q.t < 0.22) return [q];
    const T = o.t - q.t, w = { x: (o.g.x - q.g.x) / T, y: (o.g.y - q.g.y) / T }, near = (v: Pt) => { const x = v.x - w.x, y = v.y - w.y, k = Math.min(0.6, 1.5 / (Math.hypot(x, y) * T + 1e-6)) * Math.min(1, Math.max(0, (8 - Math.hypot(w.x, w.y)) / 3)); return { x: x * k * T, y: y * k * T }; }, a = near(tip(p.pts.slice(0, i + 1), true).v), b = near(tip(p.pts.slice(i + 1), false).v);
    return [q, ...frames.filter((f) => f.pose.t > q.t + 1e-3 && f.pose.t < o.t - 1e-3).flatMap(({ pose }) => {
      const u = (pose.t - q.t) / T, m = u * (1 - u) * (1 - u), n = -u * u * (1 - u), g = { x: q.g.x + w.x * u * T + a.x * m + b.x * n, y: q.g.y + w.y * u * T + a.y * m + b.y * n }, img = toPicture(g, 0, pose, height, aspect); return img ? [{ t: pose.t, img, g, h: q.h, score: 0 }] : [];
    })];
  }) };
}

/** How different two shirts are in hue, whatever the light: grey, black and white are all the same, and so are a pale and a strong red. */
function hueGap(a?: number[], b?: number[]): number {
  if (!a || !b) return 0; const h = (c: number[]) => { const m = (c[0] + c[1] + c[2]) / 3 || 1; return [(c[0] - c[1]) / m, (c[1] - c[2]) / m]; }, [p, q] = [h(a), h(b)], P = Math.hypot(...p), Q = Math.hypot(...q);
  return Math.hypot(p[0] - q[0], p[1] - q[1]) * (Math.min(P, Q) > 0.2 && p[0] * q[0] + p[1] * q[1] > 0.85 * P * Q ? 0.35 : 1);
}
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
/** The shirt colour seen most of the time. Someone passing in front, or a patch of grass, only spoils a few looks. */
export const ownColor = (p: Path): Path => ({ ...p, color: shirt(p.pts) ?? p.color });
/** The usual colour over a stretch of sightings. */
const shirt = (l: Path['pts']): Path['color'] => { const c = l.flatMap((q) => (q.color ? [q.color] : [])); return c.length ? [0, 1, 2].map((k) => middle(c.map((q) => q[k]))) as [number, number, number] : undefined; };
/** Cuts a path where the shirt turns into another colour and stays that way: two people crossed and the line went on with the wrong one. Only the hue counts, because shade changes brightness. */
export function cutShirts(p: Path): Path[] {
  const { pts } = p, N = 8; let best = { clean: -9, i: 0 };
  for (let i = 4; i <= pts.length - 4; i++) {
    const l = pts.slice(Math.max(0, i - N), i), r = pts.slice(i, i + N), a = shirt(l), b = shirt(r); if (!a || !b) continue;
    const la = l.map((q) => hueGap(q.color, a)), rb = r.map((q) => hueGap(q.color, b)), gap = hueGap(a, b), mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length, clean = gap - mean(la) - mean(rb);
    if (gap > 0.22 + Math.max(middle(la), middle(rb)) * 1.2 && clean > best.clean) best = { clean, i };
  }
  if (!best.i) return [ownColor(p)];
  return [...cutShirts({ ...p, pts: pts.slice(0, best.i) }), ...cutShirts({ ...p, id: p.id + 100000, pts: pts.slice(best.i) })];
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
/** Place and speed at one end of a path: a straight line through about half a second of it, so one shaky box matters little. */
export function tip(pts: Path['pts'], end: boolean): { g: Pt; v: Pt } {
  const e = pts[end ? pts.length - 1 : 0], l = (end ? pts.slice(-7) : pts.slice(0, 7)).filter((q) => Math.abs(q.t - e.t) < 0.65), n = l.length, m = l.reduce((a, q) => ({ t: a.t + q.t / n, x: a.x + q.g.x / n, y: a.y + q.g.y / n }), { t: 0, x: 0, y: 0 }), tt = l.reduce((a, q) => a + (q.t - m.t) ** 2, 0);
  if (n < 3 || Math.abs(l[n - 1].t - l[0].t) < 0.2) return { g: e.g, v: { x: 0, y: 0 } }; const x = l.reduce((a, q) => a + (q.t - m.t) * q.g.x, 0) / tt, y = l.reduce((a, q) => a + (q.t - m.t) * q.g.y, 0) / tt;
  return { g: { x: m.x + x * (e.t - m.t), y: m.y + y * (e.t - m.t) }, v: { x, y } };
}
/** How far the start of `b` is from where `a` would have got to by then. */
function apart(a: Path['pts'], b: Path['pts']): number {
  const p = tip(a, true), q = tip(b, false), k = Math.min(b[0].t - a[a.length - 1].t, 0.9); return Math.hypot(p.g.x + (p.v.x + q.v.x) * k * 0.5 - q.g.x, p.g.y + (p.v.y + q.v.y) * k * 0.5 - q.g.y);
}
/** Two pieces that are the same person when they are known to wear the same shirt. Stricter about place and time, because colour cannot help. */
export const follows = (a: Path, b: Path) => { const e = a.pts[a.pts.length - 1], s = b.pts[0], dt = s.t - e.t; return dt > 0 && dt < 1.2 && apart(a.pts, b.pts) < 1 + dt * 1.6 + Math.hypot(e.g.x, e.g.y) * 0.02; };
/** Puts back together one person's path when they were hidden for a moment. Best matches go first. */
export function join(all: Path[]): Path[] {
  let l = all.filter((p) => p.pts.length >= 2).sort((a, b) => a.pts[0].t - b.pts[0].t);
  /** How badly `b` fits as the rest of `a`, or null when it cannot be the same person. */
  const fit = (a: Path, b: Path): number | null => {
    const e = a.pts[a.pts.length - 1], k0 = b.pts.findIndex((q) => q.t > e.t); if (k0 < 0) return null;
    // The end of one path may run along with the start of the next for a moment, when both followed the same person.
    if (k0 > 0) { const both = b.pts.slice(0, k0).flatMap((q) => { const o = a.pts.find((r) => Math.abs(r.t - q.t) < 1e-3); return o ? [Math.hypot(o.g.x - q.g.x, o.g.y - q.g.y)] : []; }); if (e.t - b.pts[0].t > 0.7 || b.pts.length - k0 < 3 || a.pts[0].t >= b.pts[0].t || (both.length && middle(both) > 1.2 + Math.hypot(e.g.x, e.g.y) * 0.015)) return null; }
    const s = b.pts[k0], dt = s.t - e.t; if (dt > 2.4) return null;
    const end = tip(a.pts, true), begin = tip(b.pts.slice(k0), false), off = apart(a.pts, b.pts.slice(k0)), far = Math.hypot(e.g.x, e.g.y), turn = a.pts.length > 3 && b.pts.length - k0 > 3 ? Math.hypot(end.v.x - begin.v.x, end.v.y - begin.v.y) / (5 + 8 * dt) : 0.2;
    if (off > 1.4 + dt * 2.2 + far * 0.02 || Math.hypot(end.g.x - begin.g.x, end.g.y - begin.g.y) > 0.8 + far * 0.012 + dt * 7.5) return null;
    // Sun and shade change a shirt from one step to the next, so brightness is compared close to the gap only, and hardly counts when someone reappears right where they were heading. A change of hue is another shirt.
    const hue = hueGap(a.color, b.color), gap = colorGap(shirt(a.pts.slice(-6)), shirt(b.pts.slice(k0, k0 + 6))) * (dt < 0.4 && off < 0.9 + far * 0.01 ? 0.3 : 1), c = off / (1.4 + dt * 2.2) + gap * 2 + hue * 1.2 + dt * 0.25 + turn * 0.3; return gap < 0.25 && hue < 0.3 && c < 1.35 ? c : null;
  };
  for (;;) {
    const fits: { a: Path; b: Path; c: number }[] = []; for (const a of l) for (const b of l) { if (a === b) continue; const c = fit(a, b); if (c !== null) fits.push({ a, b, c }); }
    // After a longer absence, two people who fit about equally well are left apart rather than guessed.
    const best = fits.sort((p, q) => p.c - q.c).find(({ a, b, c }) => { const dt = b.pts[0].t - a.pts[a.pts.length - 1].t; return dt < 1 || !fits.some((o) => (o.a === a) !== (o.b === b) && o.c < c + 0.15); });
    if (!best) break; const { a, b } = best, e = a.pts[a.pts.length - 1].t; a.pts = [...a.pts, ...b.pts.filter((q) => q.t > e)]; a.color = shirt(a.pts) ?? a.color; l = l.filter((q) => q !== b);
  }
  return l;
}
