import { describe, expect, it } from 'vitest';
import { flights, goesOn, kinked, type Look, type Spot } from '../src/auto/flight';
import { toPicture } from '../src/auto/ground';
import { readBall, type Hand } from '../src/auto/throws';
import { smooth, type Sample } from '../src/core/motion';
import type { Pt } from '../src/core/types';
import { ASPECT, poseOf, rng, type World } from './world';

const w: World = { height: 5.4, lens: 1.4, lines: false, angle: 0, pitch: -0.12, look: () => ({ yaw: 0, zoom: 1 }) }, HALF = 5.35;
type Way = { t: number; g: Pt; z: number };
/** The ball goes freely from each of these places to the next one. */
const ball = (k: Way[]) => (t: number): { g: Pt; z: number } | null => { const i = k.findIndex((q) => q.t > t); if (i < 1) return null; const a = k[i - 1], b = k[i], T = b.t - a.t, s = t - a.t, u = s / T; return { g: { x: a.g.x + (b.g.x - a.g.x) * u, y: a.g.y + (b.g.y - a.g.y) * u }, z: a.z + (b.z - a.z) * u + HALF * s * (T - s) }; };
function film(go: ReturnType<typeof ball>, seed: number): Look[] {
  const r = rng(seed), l: Look[] = []; for (let t = 2; t < 8; t += 0.04) { const pose = poseOf(w, t), spots: Spot[] = Array.from({ length: 5 }, () => ({ x: r(), y: r(), s: 0.15 + r() * 0.35 })), b = go(t), p = b && r() < 0.9 && toPicture(b.g, b.z, pose, w.height, ASPECT); if (p) spots.push({ x: p.x + (r() - 0.5) * 0.0015, y: p.y + (r() - 0.5) * 0.002, s: 0.5 + r() * 0.4 }); l.push({ t, pose, spots, boxes: [] }); } return l;
}
/** Somebody who runs through `g` at time `t` with speed `v`. */
const man = (offence: boolean, t: number, g: Pt, v: Pt = { x: 0, y: 0 }): Hand => ({ offence, line: smooth(Array.from({ length: 71 }, (_, i): { t: number } & Pt => { const s = 1.5 + i * 0.1; return { t: s, x: g.x + v.x * (s - t), y: g.y + v.y * (s - t) }; })) as Sample[] });
const read = (l: Look[], people: Hand[]) => readBall(flights(l, ASPECT), people, { snap: 2.5, end: 7.5, height: w.height, down: { x: 1, y: 0 }, line: { x: -10, y: 32 }, passer: 0 });
const passer = man(true, 4, { x: -15, y: 32 }), far = man(true, 5, { x: -4, y: 45 }, { x: 5, y: 0 });

describe('a ball that changes its course on the way', () => {
  it('is cut in two where it turns, and only then', () => {
    const one = flights(film(ball([{ t: 4, g: { x: -15, y: 32 }, z: 2 }, { t: 5.4, g: { x: 9, y: 38 }, z: 1.5 }]), 1), ASPECT)[0]; expect(one.dots.length).toBeGreaterThan(24); expect(kinked(one)).toBeNull();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const l = flights(film(ball([{ t: 4, g: { x: -15, y: 32 }, z: 2 }, { t: 5.2, g: { x: 5, y: 36 }, z: 0.1 }, { t: 5.9, g: { x: 12, y: 37 }, z: 0.1 }]), seed), ASPECT), k = l.map(kinked).find(Boolean), pair = k ?? l.flatMap((f) => l.filter((g) => goesOn(f, g)).map((g) => [f, g] as const))[0];
      expect(pair).toBeTruthy(); const [a, b] = pair!; // Spots right at the turn fit neither curve, so a few are missing on both sides of it.
      expect(a.to).toBeLessThan(5.2); expect(b.from).toBeGreaterThan(5.2); expect(b.from - a.to).toBeLessThan(0.5);
    }
  });
  it('is incomplete when it bounced, though somebody picks it up', () => {
    for (const seed of [1, 2, 3]) { const b = read(film(ball([{ t: 4, g: { x: -15, y: 32 }, z: 2 }, { t: 5.2, g: { x: 5, y: 36 }, z: 0.1 }, { t: 5.8, g: { x: 8, y: 37 }, z: 1.2 }]), seed), [passer, man(true, 5.2, { x: 1, y: 44 }, { x: 4, y: 0 }), man(false, 5.8, { x: 8.3, y: 37 }, { x: -4, y: 0 }), man(false, 5, { x: -5, y: 25 })]);
      expect(b.result).toBe('incomplete'); expect(b.passer).toBe(0); expect(b.target).toBe(1); expect(Math.abs(b.throw! - 4)).toBeLessThan(0.25); expect(Math.abs(b.catch! - 5.2)).toBeLessThan(0.3); expect(b.sure).toBeFalsy(); }
  });
  it('is incomplete when pass and bounce look like one long flight', () => {
    let ok = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { const b = read(film(ball([{ t: 4, g: { x: -15, y: 32 }, z: 2 }, { t: 5.2, g: { x: 5, y: 36 }, z: 0.1 }, { t: 5.9, g: { x: 12, y: 37 }, z: 0.1 }]), seed), [passer, man(true, 5.2, { x: 1, y: 44 }, { x: 4, y: 0 }), man(false, 5, { x: -5, y: 25 })]); if (b.result === 'incomplete' && b.passer === 0 && b.target === 1 && Math.abs(b.throw! - 4) < 0.25 && Math.abs(b.catch! - 5.2) < 0.3) ok++; }
    expect(ok).toBe(6);
  });
  it('comes down on the grass or in other hands after a tip', () => {
    // A defender jumps five yards in front of the passer and tips it up.
    const tip = man(false, 4.35, { x: -8.5, y: 33.5 }, { x: 1, y: 0 }), other = man(false, 5.6, { x: 5, y: 40 }, { x: 0, y: 0 }), people = [passer, far, tip, other], start: Way[] = [{ t: 4, g: { x: -15, y: 32 }, z: 2 }, { t: 4.36, g: { x: -8.5, y: 33.5 }, z: 2.7 }];
    for (const seed of [1, 2, 3]) {
      const down = read(film(ball([...start, { t: 5.5, g: { x: -4, y: 35 }, z: 0.1 }]), seed), people); expect(down.result).toBe('incomplete'); expect(down.passer).toBe(0); expect(Math.abs(down.throw! - 4)).toBeLessThan(0.25); expect(Math.abs(down.catch! - 5.5)).toBeLessThan(0.35);
      const taken = read(film(ball([...start, { t: 5.6, g: { x: 5, y: 40 }, z: 1.5 }]), seed), people); expect(taken.result).toBe('interception'); expect(taken.taker).toBe(3); expect(taken.passer).toBe(0); expect(Math.abs(taken.catch! - 5.6)).toBeLessThan(0.3);
    }
  });
  it('is an ordinary catch when it flies on one curve', () => {
    for (const seed of [1, 2, 3]) { const b = read(film(ball([{ t: 4, g: { x: -15, y: 32 }, z: 2 }, { t: 5.4, g: { x: 9, y: 38 }, z: 1.5 }]), seed), [passer, man(true, 5.4, { x: 9, y: 38 }, { x: 5, y: 1 }), man(false, 5.4, { x: 10, y: 40 }, { x: 5, y: 0 })]); expect(b.result).toBe('complete'); expect(b.target).toBe(1); expect(b.taker).toBeUndefined(); }
  });
});
