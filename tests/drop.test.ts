import { describe, expect, it } from 'vitest';
import { flights, type Look, type Spot } from '../src/auto/flight';
import { toPicture } from '../src/auto/ground';
import { overBefore } from '../src/auto/sack';
import { spill, SPILT, SPILT_DEAD } from '../src/auto/spill';
import { readBall, slips, type Hand } from '../src/auto/throws';
import { smooth, type Sample } from '../src/core/motion';
import type { Pt } from '../src/core/types';
import { ASPECT, poseOf, rng, type World } from './world';

const w: World = { height: 4.2, lens: 1.5, lines: false, angle: 0.06, pitch: -0.13, look: (t) => ({ yaw: 0.03 + 0.05 * Math.max(0, t - 3), zoom: 1 + 0.02 * t }) };
/** Somebody who goes through these places (time, x, y). */
const line = (...k: [number, number, number][]): Sample[] => { const l: ({ t: number } & Pt)[] = []; for (let t = k[0][0]; t <= k[k.length - 1][0] + 1e-6; t += 0.1) { const i = Math.max(1, k.findIndex((q) => q[0] >= t - 1e-6)), a = k[i - 1], b = k[i], u = (t - a[0]) / (b[0] - a[0]); l.push({ t, x: a[1] + (b[1] - a[1]) * u, y: a[2] + (b[2] - a[2]) * u }); } return smooth(l); };
/** What the ball AI sees from 3 to 7 s: a ball where `ball` says, wrong spots all over, and a cone that stands still. */
function film(ball: (t: number) => { g: Pt; z: number } | null, seed: number): Look[] {
  const r = rng(seed), l: Look[] = [];
  for (let t = 3; t < 7; t += 0.04) {
    const pose = poseOf(w, t), spots: Spot[] = [], put = (g: Pt, z: number, s: number) => { const p = toPicture(g, z, pose, w.height, ASPECT); if (p) spots.push({ x: p.x + (r() - 0.5) * 0.002, y: p.y + (r() - 0.5) * 0.003, s }); };
    const b = ball(t); if (b && r() < 0.8) put(b.g, b.z, 0.5 + r() * 0.4); put({ x: 6, y: 25.5 }, 0.5, 0.7); for (let i = 0; i < 6; i++) spots.push({ x: r(), y: r(), s: 0.15 + r() * 0.4 }); l.push({ t, pose, spots, boxes: [] });
  }
  return l;
}
const catcher = line([0, -5, 25], [4, 5, 25], [8, 6, 25]), G = 10.7;

describe('a ball that is dropped', () => {
  it('flies off from the hands of the catcher, all alone', () => {
    for (const seed of [1, 2, 3, 4]) { const w0 = spill(film((t) => { const s = t - 4.1, z = 1.4 + 2 * s - (G / 2) * s * s; return s > 0 && z > 0 ? { g: { x: 5 + 3 * s, y: 25 }, z } : null; }, seed), catcher, 4, w.height, ASPECT); expect(w0).toBeGreaterThan(SPILT_DEAD); }
    // Off the ground again in a high bounce, it is seen for longer.
    const high = spill(film((t) => { const s = t - 4.3, z = 0.2 + 5 * s - (G / 2) * s * s; return s > 0 && z > 0 ? { g: { x: 5 + 3 * s, y: 25 }, z } : null; }, 5), catcher, 4, w.height, ASPECT); expect(high).toBeGreaterThan(SPILT);
  });
  it('is not seen when the ball stays in the hands, or when only a cone and wrong spots are there', () => {
    for (const seed of [1, 2, 3, 4]) { expect(spill(film(() => null, seed), catcher, 4, w.height, ASPECT)).toBeLessThan(SPILT_DEAD); expect(spill(film((t) => (t > 4 ? { g: { x: 5 + 0.25 * (t - 4), y: 25 }, z: 1.3 } : null), seed), catcher, 4, w.height, ASPECT)).toBeLessThan(SPILT); }
  });
  it('is not one that is carried on, though the catcher is found in half of the pictures only', () => {
    for (const run of [3, 6]) for (const seed of [1, 2, 3, 4]) { const r = rng(seed), who = line([3, -run, 40], [8, 4 * run, 40]), l = film((t) => (t > 4 ? { g: { x: run * (t - 4) + 0.3, y: 40 }, z: 1.1 + 0.08 * Math.sin(t * 16) } : null), seed).map((q) => { const top = toPicture({ x: run * (q.t - 4), y: 40 }, 2, q.pose, w.height, ASPECT), low = toPicture({ x: run * (q.t - 4), y: 40 }, 0, q.pose, w.height, ASPECT); return { ...q, boxes: top && low && r() < 0.5 ? [{ x: top.x, top: top.y, low: low.y, half: ((low.y - top.y) * 0.4) / ASPECT / 2 }] : [] }; }); expect(spill(l, who, 4, w.height, ASPECT)).toBeLessThan(SPILT_DEAD); }
  });
  it('counts sooner right after the catch than later, when it may have been thrown away', () => {
    // Seen for a short while only, and not very clearly.
    const brief = (from: number, seed: number) => spill(film((t) => { const s = t - from, z = 1.5 + 1.5 * s - (G / 2) * s * s; return s > 0 && s < 0.28 ? { g: { x: 5 + 7 * s, y: 25 }, z } : null; }, seed), catcher, 4, w.height, ASPECT), seeds = [1, 2, 3, 4, 5, 6];
    const soon = seeds.map((s) => brief(4.1, s)), late = seeds.map((s) => brief(4.9, s)); expect(soon.filter((v) => v > SPILT).length).toBeGreaterThan(late.filter((v) => v > SPILT).length); expect(late.filter((v) => v > SPILT)).toHaveLength(0);
  });
  it('is not the end of the pass itself, when the catch is put a little too early', () => { for (const early of [0.1, 0.2, 0.3]) expect(spill(film((t) => { const s = t - 3.3; return s > 0 && s < 0.7 ? { g: { x: 5 - 10 * (0.7 - s), y: 25 }, z: 1.6 + (G / 2) * s * (0.7 - s) } : null; }, 7), line([3, 5, 25], [8, 5, 25]), 4 - early, w.height, ASPECT)).toBeLessThan(SPILT_DEAD); });
  it('is not claimed for somebody else’s ball', () => { expect(spill(film((t) => { const s = t - 4.1, z = 1.4 + 3 * s - (G / 2) * s * s; return s > 0 && z > 0 ? { g: { x: 12 + 3 * s, y: 25 }, z } : null; }, 6), catcher, 4, w.height, ASPECT)).toBeLessThan(SPILT_DEAD); });
});
describe('a throw that does not count', () => {
  const passer = line([0, 0, 25], [8, 0.5, 25]), man = (i: number, stops: boolean, offence: boolean) => ({ offence, line: line([0, 5, 14 + i * 3], [4, 20, 14 + i * 3], [8, stops ? 21 : 36, 14 + i * 3]) });
  const play = (at: number, stops: boolean) => [{ line: passer, offence: true }, { line: line([0, 12, 25], [at, 0.7, 25.3], [8, 1.5, 26]), offence: false }, ...[0, 1, 2, 3, 4].map((i) => man(i, stops, i < 3))];
  it('comes long after the passer was reached, when everybody has stopped', () => { expect(overBefore(play(3.8, true), 0, 1, 5.3)).toBe(true); });
  it('is a real one while people run, or when the passer is only reached at the throw', () => { expect(overBefore(play(3.8, false), 0, 1, 5.3)).toBe(false); expect(overBefore(play(5.2, true), 0, 1, 5.3)).toBe(false); });
  it('is a real one when a defender only ran past the passer', () => { expect(overBefore([{ line: passer, offence: true }, { line: line([0, 7, 24], [1, 7, 24], [2, 0, 24], [3, -7, 24], [8, -7, 24]), offence: false }, ...[0, 1, 2, 3, 4].map((i) => man(i, true, i < 3))], 0, 1, 5.3)).toBe(false); });
  const hand: Hand = { line: passer, offence: true }, dots = (v: Pt, up: number, T: number) => ({ from: 0, to: 0, score: 0, speed: 0, dots: Array.from({ length: Math.round(T / 0.04) }, (_, i) => { const s = i * 0.04, x = 0.3 + v.x * s, y = 25 + v.y * s, z = 1.9 + up * s - (G / 2) * s * s; return { t: 4 + s, img: { x: 0, y: 0 }, a: Math.atan2(x, y), e: Math.atan2(z - w.height, Math.hypot(x, y)), s: 1, free: true }; }) });
  it('only slips out of the hand', () => { expect(slips(dots({ x: 0.5, y: -0.5 }, 0, 0.6), hand, 4, w.height)).toBe(true); });
  it('is a pass when somebody catches it, also flat and straight at a high camera', () => {
    for (const height of [4.2, 6]) for (const [far, v] of [[10, 18], [14, 20]]) {
      const T = far / v, up = (1.4 - 1.9 + (G / 2) * T * T) / T, c: World = { height, lens: 1.3, lines: false, angle: 0, pitch: -0.13, look: () => ({ yaw: 0, zoom: 1 }) }, r = rng(5), looks: Look[] = [];
      for (let t = 2; t < 7; t += 1 / 30) { const pose = poseOf(c, t), s = t - 4, spots: Spot[] = Array.from({ length: 4 }, () => ({ x: r(), y: r(), s: 0.15 + r() * 0.3 })); if (s > 0.03 && s < T - 0.03) { const p = toPicture({ x: (0.8 * s) / T, y: 28 - v * s }, 1.9 + up * s - (G / 2) * s * s, pose, height, ASPECT); if (p) spots.push({ ...p, s: 0.75 }); } looks.push({ t, pose, spots, boxes: [] }); }
      const go = (x: number, y: number, vx: number, vy: number) => line([2, x - vx * (2 + T), y - vy * (2 + T)], [7, x + vx * (3 - T), y + vy * (3 - T)]), people = [{ line: go(0, 28, 0, 0), offence: true }, { line: go(0.8, 28 - far, 1, -4), offence: true }, { line: go(-8, 15, 0, -5), offence: true }, { line: go(4, 30 - far, 1, -4), offence: false }];
      const b = readBall(flights(looks, ASPECT), people, { snap: 2.5, end: 6.5, height, down: { x: 0, y: -1 }, passer: 0 }); expect(b.result).toBe('complete'); expect(b.target).toBe(1); expect(b.slipped).toBeFalsy();
    }
  });
  it('is not mixed up with a pass to the side or towards the camera', () => { expect(slips(dots({ x: 12, y: 0 }, 3, 0.6), hand, 4, w.height)).toBe(false); expect(slips(dots({ x: 0.5, y: -15 }, 4.5, 0.7), hand, 4, w.height)).toBe(false); });
});
describe('a short pass to somebody near', () => {
  // Five yards to the side in 0.55 s: hardly faster across the picture than a sign when the camera turns.
  const toss = (t: number) => { const T = 0.8, s = t - 4; return s > 0 && s < T ? { g: { x: 0 + (2.6 * s) / T, y: 30 + (3 * s) / T }, z: 1.9 - (0.5 * s) / T + (G / 2) * s * (T - s) } : null; };
  it('is found by the second look only, as something that falls', () => {
    const l = film(toss, 3), on = (slow: boolean) => flights(l, ASPECT, 12, slow).filter((f) => f.from > 3.9 && f.to < 4.9 && f.dots.length >= 9 && f.dots.every((d) => { const b = toss(d.t), p = b && toPicture(b.g, b.z, poseOf(w, d.t), w.height, ASPECT); return !!p && Math.hypot(p.x - d.img.x, p.y - d.img.y) < 0.02; }));
    expect(on(false)).toHaveLength(0); expect(on(true)).toHaveLength(1);
  });
  it('is not made up from a cone', () => { for (const seed of [1, 2, 3]) expect(flights(film(() => null, seed), ASPECT, 12, true).filter((f) => f.speed < 0.2)).toHaveLength(0); });
});
