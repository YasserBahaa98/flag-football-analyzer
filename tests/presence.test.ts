import { describe, expect, it } from 'vitest';
import { followPeople, type Path } from '../src/auto/people';
import { cutShirts } from '../src/auto/people';
import { pyramid } from '../src/auto/flow';
import { CameraFollower } from '../src/auto/view';
import { smooth } from '../src/core/motion';
import { around, isUnseen, missed, parts, standIn, unseenSpans } from '../src/core/unseen';
import { ASPECT, ground, poseOf, rng, type World } from './world';
import { toPicture } from '../src/auto/ground';

const RED: [number, number, number] = [150, 90, 92], NAVY: [number, number, number] = [96, 98, 110], w: World = { height: 5, lens: 1.2, lines: false, angle: 0, pitch: -0.13, look: () => ({ yaw: 0, zoom: 1 }) };
/** Pictures of people at given places; `hidden` says when somebody cannot be seen. */
function film(who: { at: (t: number) => { x: number; y: number }; color: [number, number, number]; hidden?: (t: number) => boolean }[], hz = 12, T = 5) {
  const r = rng(7); return Array.from({ length: T * hz + 1 }, (_, i) => { const t = i / hz, pose = poseOf(w, t); return { pose, seen: who.flatMap((p) => { if (p.hidden?.(t)) return []; const g = ground(w, p.at(t)), a = toPicture(g, 0, pose, w.height, ASPECT)!, b = toPicture(g, 1.88, pose, w.height, ASPECT)!, h = a.y - b.y, j = () => (r() - 0.5) * h * 0.03; return [{ x: a.x - (h * 0.2) / ASPECT + j(), y: b.y + j(), w: (h * 0.4) / ASPECT, h, score: 0.8, color: p.color.map((c) => c + (r() - 0.5) * 16) as [number, number, number] }]; }) }; });
}
const place = (p: Path, t: number) => p.pts.find((q) => Math.abs(q.t - t) < 0.02)?.g;

describe('following one person all the way', () => {
  it('does not swap two people who cross, and keeps one who was hidden for a moment', () => {
    const a = (t: number) => ({ x: -10 + 4.5 * t, y: 2 }), b = (t: number) => ({ x: 10 - 4.5 * t, y: 2.8 }), hidden = (t: number) => t > 2 && t < 2.6;
    const paths = followPeople(film([{ at: a, color: NAVY }, { at: b, color: RED, hidden }]), w.height, ASPECT).filter((p) => p.pts.length > 40); expect(paths).toHaveLength(2);
    const [navy, red] = paths[0].color![0] < 120 ? paths : [paths[1], paths[0]];
    for (const [p, at] of [[navy, a], [red, b]] as const) for (const t of [0.5, 1.5, 2.25, 3, 4.5]) { const g = place(p, t)!, real = ground(w, at(t)); expect(Math.hypot(g.x - real.x, g.y - real.y)).toBeLessThan(1); }
    // What was filled in is marked, and nothing else is.
    expect(red.pts.filter((q) => !q.score).every((q) => hidden(q.t))).toBe(true); expect(red.pts.filter((q) => !q.score).length).toBeGreaterThan(4); expect(navy.pts.every((q) => q.score)).toBe(true);
  });
  it('does not join two people in different shirts', () => {
    const paths = followPeople(film([{ at: (t) => ({ x: -8 + 3 * t, y: 2 }), color: NAVY, hidden: (t) => t > 2 }, { at: (t) => ({ x: -8 + 3 * t, y: 2 }), color: RED, hidden: (t) => t < 2.5 }]), w.height, ASPECT); expect(paths).toHaveLength(2);
  });
  it('cuts a line that went on with somebody in another shirt, but not one in the shade', () => {
    const line = (color: (i: number) => [number, number, number]): Path => ({ id: 1, pts: Array.from({ length: 30 }, (_, i) => ({ t: i / 10, img: { x: 0, y: 0 }, g: { x: i / 5, y: 20 }, h: 0.1, score: 0.8, color: color(i) })) });
    expect(cutShirts(line((i) => (i < 14 ? RED : NAVY))).map((p) => p.pts.length)).toEqual([14, 16]); expect(cutShirts(line((i) => (i < 14 ? RED : [75, 45, 46])))).toHaveLength(1);
  });
});

it('notices a cut to another camera even when a scoreboard stays in place', () => {
  const picture = (seed: number) => { const W = 480, h = 270, d = new Uint8Array(W * h), n = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }; for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) d[y * W + x] = 40 + 170 * (y > 12 && y < 60 && x > 150 && x < 330 ? n(x >> 2, y >> 2, 1) : n(x >> 2, y >> 2, seed)); return pyramid({ w: W, h, d }); };
  const c = new CameraFollower(1.2); expect([c.add(0, picture(2), []), c.add(0.1, picture(2), []), c.add(0.2, picture(9), [])].map((p) => p.ok)).toEqual([true, true, false]);
});

describe('what the replay shows while nobody sees a player', () => {
  const field = { length: 70, width: 25, endzone: 10 }, pts = (by: (t: number) => 'ai' | 'guess', x = (t: number) => 20 + 5 * t) => Array.from({ length: 31 }, (_, i) => ({ t: i / 10, x: x(i / 10), y: 10, by: by(i / 10) }));
  it('knows when somebody was not seen', () => {
    const l = pts((t) => (t > 0.95 && t < 1.85 ? 'guess' : 'ai')), p = { unseen: unseenSpans(l, l, false) }; expect([-1, 0.5, 1.4, 2.5, 3.2, 4].map((t) => isUnseen(p, t))).toEqual([true, false, true, false, false, true]);
    expect(missed(p, 2, 3)).toBe(false); expect(missed(p, 2, 5)).toBe(true); expect(parts(l, p).map((q) => q.lost)).toEqual([false, true, false]);
  });
  it('recognises fillings in plays made before they were marked', () => {
    const r = rng(3), l = pts(() => 'ai').map((q) => (q.t > 0.95 && q.t < 1.85 ? q : { ...q, x: q.x + (r() - 0.5) * 0.3 })), at = (old: boolean) => isUnseen({ unseen: unseenSpans(l, l, old) }, 1.4); expect(at(true)).toBe(true); expect(at(false)).toBe(false);
  });
  it('lets them slow down and wait instead of freezing in mid-stride, and never sends them off the pitch', () => {
    const path = smooth(pts(() => 'ai')), s = standIn(path, -2, 6, field), end = s[s.length - 1]; expect([s[0].t, end.t]).toEqual([-2, 6]); expect(end.speed).toBe(0); expect(end.x - path[path.length - 1].x).toBeCloseTo(1.25, 1);
    for (let i = 1; i < s.length; i++) expect(s[i].t).toBeGreaterThan(s[i - 1].t);
    const out = standIn(smooth(pts(() => 'ai', (t) => 54.8 + 5 * t)), 0, 6, field); expect(out[out.length - 1].x).toBeLessThanOrEqual(70);
  });
});

describe('Nobody stands where the camera sees no one', () => {
  // The picture shows 30 yards. It stays put for two seconds and then moves on at 6 yards a second.
  const field = { length: 70, width: 25, endzone: 10 }, left = (t: number) => 10 + 6 * Math.max(0, t - 2), look = (p: { x: number; y: number }, t: number) => ({ x: (p.x - left(t)) / 30, y: 0.6 }), line = (from: number, to: number, x: (t: number) => number) => smooth(Array.from({ length: Math.round((to - from) * 10) + 1 }, (_, i) => ({ t: from + i / 10, x: x(from + i / 10), y: 10 })));
  const seen = (l: { t: number; x: number; y: number }[], from: number) => l.filter((q) => q.t > from && look(q, q.t).x > 0.01 && look(q, q.t).x < 0.99);
  it('keeps somebody who ran out ahead of the camera ahead of it', () => {
    const path = line(0, 1.5, (t) => 33 + 5 * t), old = standIn(path, 0, 6, field), now = standIn(path, 0, 6, field, look); expect(seen(old, 2.6).length + (look(old[old.length - 1], 4).x < 0.99 ? 1 : 0)).toBeGreaterThan(0);
    expect(seen(now, 2.6)).toEqual([]); expect(Math.max(...now.map((q) => q.speed))).toBeLessThan(10); expect(now[now.length - 1].x).toBeLessThanOrEqual(field.length); for (let i = 1; i < now.length; i++) expect(now[i].t).toBeGreaterThan(now[i - 1].t);
  });
  it('never pushes anybody off the pitch', () => { const wide = (p: { x: number; y: number }, t: number) => ({ x: (p.x - 9 * Math.max(0, t - 2) - 20) / 42, y: 0.6 }), out = standIn(line(0, 1.5, (t) => 56 + 4 * t), 0, 6, field, wide); expect(Math.max(...out.map((q) => q.x))).toBeLessThanOrEqual(70); });
  it('leaves somebody alone who was lost in the middle of the picture', () => { const path = line(0, 1.5, () => 25); expect(standIn(path, 0, 2.5, field, look)).toEqual(standIn(path, 0, 2.5, field)); });
  it('goes round what the camera shows between two sightings, and meets both of them', () => {
    const path = line(0, 6, (t) => 41 + 6.5 * Math.max(0, t - 2.5)), out = around(path, [[0.5, 5.5]], look, field), at = (t: number) => out.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)); expect(at(0.5).x).toBeCloseTo(41, 1); expect(at(5.5).x).toBeCloseTo(60.5, 1); expect(seen(path.filter((q) => q.t < 5), 2.6).length).toBeGreaterThan(5); expect(seen(out.filter((q) => q.t < 5), 2.6)).toEqual([]);
  });
});
