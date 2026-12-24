import { describe, expect, it } from 'vitest';
import { comeback, type Judge } from '../src/auto/comeback';
import { flights, moving, type Look, type Spot } from '../src/auto/flight';
import { toPicture } from '../src/auto/ground';
import type { Path } from '../src/auto/people';
import { inOrder } from '../src/auto/run';
import { readBall, type Hand } from '../src/auto/throws';
import { smooth } from '../src/core/motion';
import type { Pt } from '../src/core/types';
import { ballSize } from '../src/ball/client';
import { bend, back, grown, plane, STILL } from '../src/ball/plane';
import { lay, peaks } from '../src/ball/spots';
import { ASPECT, boxes, draw, ground, people, poseOf, rng, SNAP, type World } from './world';
import { pyramid } from '../src/auto/flow';
import { between } from '../src/ball/plane';

const w: World = { height: 4.2, lens: 1.5, lines: false, angle: 0.06, pitch: -0.13, look: (t) => ({ yaw: 0.03 + 0.05 * Math.max(0, t - 3), zoom: 1 + 0.02 * t }) }, crew = people(1), QB = 0, CENTRE = 1;
type Toss = { by: number; to: number; at: number; land: number; from?: number; high?: number };
const place = (who: number, t: number) => ground(w, crew[who].at(t));
/** Where a thrown ball is, as nature has it. */
const fly = (q: Toss, t: number) => { const a = place(q.by, q.at), b = place(q.to, q.land), T = q.land - q.at, s = t - q.at, k = s / T, z0 = q.from ?? 1.9, z1 = q.high ?? 1.4; return { g: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, z: z0 + (z1 - z0) * k + (10.7 / 2) * s * (T - s) }; };
/** What the ball AI would report at 25 pictures a second: the ball most of the time, and a dozen things that are no ball. */
function film(tosses: Toss[], seed = 5, seen = 0.8): Look[] {
  const r = rng(seed), l: Look[] = [];
  for (let t = 0.02; t < 6.6; t += 0.04) {
    const pose = poseOf(w, t), men = boxes(w, crew, t, r), spots: Spot[] = [{ x: 0.08, y: 0.06, s: 0.7 }];
    for (const q of tosses) if (t > q.at && t < q.land && r() < seen) { const { g, z } = fly(q, t), p = toPicture(g, z, pose, w.height, ASPECT); if (p) spots.push({ x: p.x + (r() - 0.5) * 0.002, y: p.y + (r() - 0.5) * 0.003, s: 0.4 + r() * 0.5 }); }
    for (const b of men) if (r() < 0.6) spots.push({ x: b.x + b.w * r(), y: b.y + b.h * (0.5 + 0.5 * r()), s: 0.2 + r() * 0.5 });
    for (let i = 0; i < 5; i++) spots.push({ x: r(), y: r(), s: 0.15 + r() * 0.4 });
    l.push({ t, pose, spots, boxes: men.map((b) => ({ x: b.x + b.w / 2, top: b.y, low: b.y + b.h, half: b.w / 2 })) });
  }
  return l;
}
const hands: Hand[] = crew.slice(0, 10).map((p, who) => ({ offence: p.role !== 'def', line: smooth(Array.from({ length: 67 }, (_, i) => ({ t: i / 10, ...place(who, i / 10) }))) }));
const read = (l: Look[]) => readBall(flights(moving(l), ASPECT), hands, { snap: SNAP + 0.15, end: 6.4, height: w.height, down: { x: Math.cos(w.angle), y: Math.sin(w.angle) } });
const SNAPPED: Toss = { by: CENTRE, to: QB, at: SNAP, land: SNAP + 0.4, from: 0.5, high: 1.2 };

describe('reading the ball', () => {
  it('finds the snap, the throw, the catch and both people among a dozen wrong spots in every picture', () => {
    for (const [to, land, seed] of [[2, 5.3, 5], [3, 5.1, 6], [4, 5.2, 7]] as const) {
      const b = read(film([SNAPPED, { by: QB, to, at: 4.1, land }], seed)); expect(b).toMatchObject({ saw: true, passer: QB, target: to, result: 'complete' });
      expect(Math.abs(b.snap! - SNAP)).toBeLessThan(0.15); expect(Math.abs(b.throw! - 4.1)).toBeLessThan(0.15); expect(Math.abs(b.catch! - land)).toBeLessThan(0.15);
    }
  });
  it('sees no throw when there is none', () => { for (const seed of [1, 2, 3, 4]) { const b = read(film([SNAPPED], seed)); expect(b.throw).toBeUndefined(); expect(b.passer).toBe(QB); } });
  it('says nothing at all without a ball', () => { expect(read(film([], 9))).toEqual({ saw: false, snap: undefined, passer: undefined }); });
  it('names the receiver an intercepted pass was meant for', () => {
    // The first defender stays next to receiver 2 all the way.
    const b = read(film([SNAPPED, { by: QB, to: 5, at: 4.1, land: 5.3, high: 2.2 }], 8, 1)); if (b.result === 'interception') expect(b.target).toBe(2); else expect(b).toMatchObject({ result: 'complete', target: 2 });
  });
  it('drops what stays at one place of the picture, such as a logo', () => { const l = film([], 3); expect(l.every((q) => q.spots.some((s) => s.x === 0.08))).toBe(true); expect(moving(l).some((q) => q.spots.some((s) => s.x === 0.08))).toBe(false); });
});

describe('lining pictures up', () => {
  it('finds how the camera turned and zoomed', () => {
    const v: World = { ...w, look: (t) => ({ yaw: t * 0.25, zoom: 1 + t * 0.1 }) }, a = draw(v, 1, 270), b = draw(v, 1.04, 270), m = between(pyramid(a), pyramid(b))!; expect(m).not.toBeNull();
    for (const g of [{ x: -6, y: 20 }, { x: 1, y: 30 }, { x: 9, y: 24 }]) { const p = toPicture(g, 0, poseOf(v, 1), v.height, ASPECT)!, q = toPicture(g, 0, poseOf(v, 1.04), v.height, ASPECT)!, o = bend(m, p.x * a.w - 0.5, p.y * a.h - 0.5); expect(Math.hypot(o.x + 0.5 - q.x * a.w, o.y + 0.5 - q.y * a.h)).toBeLessThan(0.35); }
  });
  it('is not misled by a third of the details moving on their own', () => {
    const r = rng(4), M = [1.02, 0.01, 6, -0.008, 1.015, -3, 0.00001, 0.00002, 1], from: Pt[] = Array.from({ length: 200 }, () => ({ x: r() * 480, y: r() * 270 })), to = from.map((p, i) => { const q = bend(M, p.x, p.y); return i % 3 ? q : { x: q.x + 4 + r() * 5, y: q.y - r() * 6 }; }), m = plane(from, to, 480)!;
    for (const p of from.slice(0, 20)) { const a = bend(M, p.x, p.y), b = bend(m, p.x, p.y); expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.1); } expect(plane(from.slice(0, 8), to.slice(0, 8), 480)).toBeNull();
    const i = back(M)!, p = bend(i, 100, 50), q = bend(M, p.x, p.y); expect(q.x).toBeCloseTo(100, 6); expect(q.y).toBeCloseTo(50, 6);
    const big = grown(M, 4), a = bend(M, 20, 30), b = bend(big, 20 * 4 + 1.5, 30 * 4 + 1.5); expect(b.x).toBeCloseTo(a.x * 4 + 1.5, 6); expect(b.y).toBeCloseTo(a.y * 4 + 1.5, 6);
  });
  it('moves a picture by whole and half points and keeps its colours', () => {
    const W = 64, H = 32, px = Int32Array.from({ length: W * H }, (_, i) => (255 << 24) | ((i % W) * 3 << 16) | (Math.floor(i / W) * 7 << 8) | 200), out = new Int32Array(W * H); lay(px, W, H, STILL, out, 0); expect(out[5 * W + 9]).toBe(px[5 * W + 9]);
    lay(px, W, H, [1, 0, 3, 0, 1, 2, 0, 0, 1], out, 0); expect(out[5 * W + 9]).toBe(px[7 * W + 12]); lay(px, W, H, [1, 0, 2 / 3, 0, 1, 0, 0, 0, 1], out, 0); const c = out[5 * W + 9]; expect(c & 255).toBeGreaterThan(197); expect((c >> 8) & 255).toBe(35); expect(Math.abs(((c >> 16) & 255) - 29)).toBeLessThan(2);
  });
  it('reads the strongest places off the map', () => {
    const z = new Float32Array(40 * 20); z[5 * 40 + 10] = 0.9; z[5 * 40 + 11] = 0.5; z[15 * 40 + 30] = 0.4; const l = peaks(z, 40, 20); expect(l.map((q) => q.s)).toEqual([expect.closeTo(0.9, 5), expect.closeTo(0.4, 5)]); expect(l[0].x * 40).toBeCloseTo(10.5 + 0.357, 2); expect(l[0].y * 20).toBeCloseTo(5.5, 5);
  });
  it('picks a size the AI can take, for wide and for upright videos', () => { expect(ballSize(16 / 9)).toEqual([1280, 720]); expect(ballSize(9 / 16)).toEqual([720, 1280]); for (const a of [4 / 3, 2.1, 0.5]) for (const v of ballSize(a)) expect(v % 16).toBe(0); });
  it('mixes the pictures for the ball with those for the players, and closes a stretch with a player picture', () => { const l = inOrder([{ t: 0, k: 'p' }, { t: 1, k: 'p' }, { t: 2, k: 'p' }], [{ t: 0.5, k: 'b' }, { t: 1.5, k: 'b' }, { t: 2.1, k: 'b' }]); expect(l.map((q) => q.k + q.t).join()).toBe('p0,b0.5,p1,b1.5,p2'); });
});

describe('players who leave the picture and come back', () => {
  let id = 0; const path = (from: number, to: number, at: (t: number) => Pt, color: [number, number, number]): Path => ({ id: id++, color, pts: Array.from({ length: Math.round((to - from) * 12) + 1 }, (_, i) => { const t = from + i / 12; return { t, img: { x: 0.5, y: 0.5 }, g: at(t), h: 0.1, score: 0.8, color }; }) });
  const RED: [number, number, number] = [200, 40, 40], BLUE: [number, number, number] = [40, 60, 180], GREY: [number, number, number] = [128, 128, 128];
  const judge: Judge = { team: (p) => (p.color![0] === 200 ? 0 : p.color![0] === 40 ? 1 : undefined), gap: () => 0, inView: () => false }, run = (x: number, y: number, vx: number, vy = 0) => (t: number): Pt => ({ x: x + vx * t, y: y + vy * t });
  it('gives two receivers back their own run, though the second to leave is the first to return', () => {
    const near = run(0, 15, 5), deep = run(1, 32, 5), a = path(0, 2, near, RED), b = path(0, 2.4, deep, RED), b2 = path(3.4, 5, deep, RED), a2 = path(3.8, 5, near, RED), r = comeback([{ path: a, team: 0 }, { path: b, team: 0 }], [b2, a2], 2, judge);
    expect(r.paths[0].pts.at(-1)!.g.y).toBe(15); expect(r.paths[1].pts.at(-1)!.g.y).toBe(32); expect(r.added).toHaveLength(0); expect(r.taken.size).toBe(2);
  });
  it('gives nobody the run of the other team, of a referee or of someone too far away', () => {
    const a = path(0, 2, run(0, 15, 4), RED), l = [path(2.6, 5, run(0, 15, 4), BLUE), path(2.6, 5, run(0, 15, 4), GREY), path(2.6, 5, run(40, 15, 1), RED)], other = path(0, 5, run(0, 40, 1), BLUE), r = comeback([{ path: a, team: 0 }, { path: other, team: 1 }], l, 1, judge); expect(r.paths).toEqual([a, other]); expect(r.taken.size).toBe(0);
  });
  it('takes in a teammate who was not in the picture at first, but never more than a full side', () => {
    const a = path(0, 5, run(0, 15, 2), RED), late = path(1, 5, run(9, 24, 1), RED), more = path(1.5, 5, run(-20, 30, 0.2), RED); expect(comeback([{ path: a, team: 0 }], [late], 2, judge).added).toHaveLength(1); expect(comeback([{ path: a, team: 0 }], [late, more], 2, judge).added).toHaveLength(1); expect(comeback([{ path: a, team: 0 }], [late], 1, judge).added).toHaveLength(0);
  });
});

describe('a pass nobody catches', () => {
  it('is read as incomplete, with the place where it came down and the receiver nearest to it', () => {
    // Thrown 9 yards past receiver 3, away from everybody.
    let ok = 0; for (const seed of [11, 12, 13, 14]) {
      const l = film([SNAPPED], seed), r = rng(seed + 50), a = place(QB, 4.1), c = place(3, 5.4), b = { x: c.x + 5, y: c.y - 7 }, T = 1.35;
      for (const q of l) { const s = q.t - 4.1; if (s <= 0 || s >= T || r() > 0.85) continue; const k = s / T, p = toPicture({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, 1.9 - 1.75 * k + (10.7 / 2) * s * (T - s), q.pose, w.height, ASPECT); if (p && p.x > 0 && p.x < 1) q.spots.push({ ...p, s: 0.45 + r() * 0.5 }); }
      const f = read(l); if (f.result === 'incomplete') { ok++; expect(f.passer).toBe(QB); expect(f.target).toBe(3); expect(Math.abs(f.throw! - 4.1)).toBeLessThan(0.2); expect(Math.abs(f.catch! - 5.45)).toBeLessThan(0.3); } else console.log(seed, JSON.stringify(f));
    }
    expect(ok).toBeGreaterThanOrEqual(3);
  });
});

it('tells a dropped ball from a caught one', () => {
  for (const seed of [21, 22, 23]) {
    const l = film([SNAPPED, { by: QB, to: 2, at: 4.1, land: 5.2 }], seed), r = rng(seed), a = place(2, 5.25); expect(read(film([SNAPPED, { by: QB, to: 2, at: 4.1, land: 5.2 }], seed)).result).toBe('complete');
    for (const q of l) { const s = q.t - 5.25, z = 1.4 + 1.5 * s - (10.7 / 2) * s * s; if (s <= 0 || z < 0.1 || r() > 0.9) continue; const p = toPicture({ x: a.x - 5 * s, y: a.y - 3 * s }, z, q.pose, w.height, ASPECT); if (p) q.spots.push({ ...p, s: 0.5 + r() * 0.45 }); }
    expect(read(l)).toMatchObject({ result: 'incomplete', passer: QB, target: 2 });
  }
});

it('believes in an interception when the defender runs the ball back, not when he goes after the receiver', () => {
  // The ball comes down between the two, so its path alone cannot tell who has it.
  const l = film([SNAPPED, { by: QB, to: 2, at: 4.1, land: 5.2 }], 21), down = { x: Math.cos(w.angle), y: Math.sin(w.angle) }, look = flights(moving(l), ASPECT), o = { snap: SNAP + 0.15, end: 6.4, height: w.height, down };
  const back = (v: number) => hands.map((h, i) => (i !== 5 ? h : { ...h, line: h.line.map((q) => (q.t < 5.4 ? q : { ...q, x: q.x - down.x * v * (q.t - 5.4), y: q.y - down.y * v * (q.t - 5.4) })) }));
  expect(readBall(look, hands, o)).toMatchObject({ result: 'complete', target: 2 }); expect(readBall(look, back(12), o)).toMatchObject({ result: 'interception', taker: 5 });
  // He charges, misses and runs past, while the receiver goes on with the ball.
  const goes = back(12).map((h, i) => (i !== 2 ? h : { ...h, line: h.line.map((q) => (q.t < 5.4 ? q : { ...q, x: q.x + down.x * 3 * (q.t - 5.4), y: q.y + down.y * 3 * (q.t - 5.4) })) })); expect(readBall(look, goes, o)).toMatchObject({ result: 'complete', target: 2 });
});

it('takes the pass from behind the line for the throw, not what the ball does after the catch, and says which readings are sure', () => {
  const at = place(CENTRE, SNAP), way = { x: Math.cos(w.angle), y: Math.sin(w.angle) }, see = (t: Toss[], seed: number) => readBall(flights(moving(film(t, seed)), ASPECT), hands, { snap: SNAP + 0.15, end: 6.4, height: w.height, down: way, line: at });
  for (const seed of [31, 32, 33]) {
    const pass: Toss = { by: QB, to: 2, at: 3.6, land: 4.6 }; expect(see([SNAPPED, pass], seed)).toMatchObject({ passer: QB, target: 2, sure: true, known: true });
    const more = see([SNAPPED, pass, { by: 2, to: 3, at: 5, land: 6.2 }], seed); expect(more).toMatchObject({ passer: QB, target: 2, sure: false }); expect(Math.abs(more.throw! - 3.6)).toBeLessThan(0.15);
    // Without the snap, who threw is less certain.
    expect(see([pass], seed)).toMatchObject({ known: false, sure: false });
  }
});
it('puts very many loose ends together quickly', () => {
  const r = rng(9), piece = (from: number, to: number) => { const x = (r() - 0.5) * 14, y = 20 + r() * 10; return { color: [200, 40, 40], pts: Array.from({ length: Math.round((to - from) * 12) }, (_, i) => ({ t: from + i / 12, g: { x, y }, img: { x: 0.5, y: 0.5 }, score: 0.9 })) } as never; };
  const began = performance.now(), l = Array.from({ length: 10 }, () => { const s = 4 + r() * 5; return piece(s, s + 1 + r()); }), out = comeback(Array.from({ length: 7 }, () => ({ path: piece(0, 3 + r()), team: 0 as const })), l, 7, { team: () => 0, gap: () => 0.1, inView: () => false });
  expect(out.paths).toHaveLength(7); expect(performance.now() - began).toBeLessThan(5000);
});
