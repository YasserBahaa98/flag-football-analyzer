import { describe, expect, it } from 'vitest';
import { pyramid } from '../src/auto/flow';
import type { Path } from '../src/auto/people';
import { findPlays, shotStarts, type Beat } from '../src/auto/plays';
import { readPlay } from '../src/auto/reading';
import { onPicture, stride } from '../src/auto/run';
import { CameraFollower, flip, mul, replay, turn, type Pose } from '../src/auto/view';
import type { Gray } from '../src/core/camera';
import { draw, poseOf, rng, type World } from './world';

/** A camera zoomed in far, which starts to race to the right at 0.5 s, as after a long throw: 0.9 radians a second at most. */
const yaw = (t: number) => { const s = Math.max(0, t - 0.5); return s < 0.4 ? 1.125 * s * s : 0.18 + 0.9 * (s - 0.4); };
const w: World = { height: 9, lens: 3.6, lines: true, angle: 0.3, pitch: -0.24, look: (t) => ({ yaw: -0.5 + yaw(t), zoom: 1 }) };
/** What it films: each picture is the mean of what passed while the shutter was open. */
const film = (t: number): Gray => { const l = [0, 1, 2, 3, 4, 5].map((k) => draw(w, t - (k / 5) * 0.012, 270)); return { ...l[0], d: l[0].d.map((_, i) => Math.round(l.reduce((a, q) => a + q.d[i], 0) / l.length)) }; };
/** How far apart, in rows of a 720-row picture, two cameras put what lies in the middle of `a`, seen from the first pose. */
const off = (a: Pose[], b: Pose[], i: number, j: number) => { const go = (l: Pose[]) => { const m = mul(flip(l[j].r), l[i].r), d = turn(m, [0, 0, 1]); return [(d[0] / d[2]) * l[j].f, (d[1] / d[2]) * l[j].f]; }, p = go(a), q = go(b); return Math.hypot(p[0] - q[0], p[1] - q[1]) * 720; };
const times = Array.from({ length: 16 }, (_, i) => i / 12), pictures = times.map(film), real = times.map((t) => poseOf(w, t));

describe('a camera that races after the ball', () => {
  it('is followed through smeared pictures, without knowing how far it is zoomed in', () => {
    const c = new CameraFollower(1.2); pictures.forEach((g, i) => c.add(times[i], pyramid(g), [])); expect(c.poses.map((p) => p.ok)).toEqual(times.map(() => true));
    // Worked out again with the right lens, the path is right as well.
    const { poses } = replay(c.poses, c.links, 3.6, 1.1 / 270); for (let i = 1; i < poses.length; i++) expect(off(real, poses, i - 1, i)).toBeLessThan(12);
  });
  it('goes on over a picture that shows nothing at all', () => {
    const r = rng(3), c = new CameraFollower(3.6), bad = 8; pictures.forEach((g, i) => c.add(times[i], pyramid(i === bad ? { ...g, d: g.d.map(() => Math.floor(r() * 255)) } : g), []));
    expect(c.poses.every((p) => p.ok)).toBe(true); const { poses } = replay(c.poses, c.links, 3.6, 1.1 / 270); // The camera moved about 390 rows in between.
    expect(off(real, poses, bad - 1, bad + 1)).toBeLessThan(20); expect(off(real, poses, bad - 1, bad)).toBeLessThan(20);
  });
  it('is not made up when the video cuts to another place', () => {
    const other: World = { ...w, angle: 1.1, height: 4, lens: 1.6, pitch: -0.1 }, c = new CameraFollower(3.6); pictures.slice(0, 5).forEach((g, i) => c.add(times[i], pyramid(g), [])); expect(c.add(times[5], pyramid(draw(other, 3, 270)), []).ok).toBe(false);
  });
  it('means the play is still on, though hardly anybody can be seen', () => {
    // Whoever turns up again is somebody new for the tracker.
    const person = (id: number, x: number, y: number, vx: number, late: boolean): Path => ({ id, color: id < 6 ? [150, 80, 80] : [60, 60, 110], pts: Array.from({ length: 80 }, (_, i) => { const t = i / 10, s = Math.max(0, Math.min(t, 6.8) - 2); return { t, img: { x: 0.5, y: 0.5 }, g: { x: x + vx * s, y }, h: 0.1, score: 0.9, color: id < 6 ? [150, 80, 80] : [60, 60, 110] }; }).filter((p) => (late ? p.t > 5.6 : p.t < 3.4)) }) as Path;
    const l = [false, true].flatMap((late) => [0, 1, 2, 3, 4].flatMap((i) => [person(i + 1, i ? 0 : -7, 22 + i * 4, i ? 5 : 0.3, late), person(i + 6, 6, 23 + i * 4, 4, late)])), read = (turn?: (t: number) => number) => readPlay(l, 0, 7.9, { across: Math.PI / 2, size: 5, width: 25, height: 5.5, lens: 1.2, turn })!;
const whole = (r: { snap: number; end: number }) => r.snap < 2.4 && r.end > 6.4;
    // Without the camera, it looks like two short plays.
    expect(whole(read())).toBe(false); expect(whole(read((t) => (t > 3.4 && t < 5.7 ? 0.7 : 0)))).toBe(true);
  });
  it('does not make the play longer when it only looks around, or when two people jog on', () => {
    // Pictures taken 8 times a second, from a video with 30, are not evenly spaced.
    const T = Array.from({ length: 112 }, (_, i) => Math.round((i / 8) * 30) / 30), person = (id: number, x: number, y: number, vx: number, jog: number): Path => { const color: [number, number, number] = id < 6 ? [150, 80, 80] : [60, 60, 110]; return { id, color, pts: T.map((t) => ({ t, img: { x: 0.5, y: 0.5 }, g: { x: x + vx * Math.max(0, Math.min(t, 6) - 2) + jog * Math.max(0, Math.min(t, 12) - 6), y }, h: 0.1, score: 0.9, color })) } as Path; };
    const end = (jog: number, turn?: (t: number) => number) => readPlay([0, 1, 2, 3, 4].flatMap((i) => [person(i + 1, i ? 0 : -7, 22 + i * 4, i ? 5 : 0.3, i === 1 ? jog : 0), person(i + 6, 6, 23 + i * 4, 4, i === 1 ? jog : 0)]), 0, 13.8, { across: Math.PI / 2, size: 5, width: 25, height: 5.5, lens: 1.2, turn })!.end;
    expect(end(0)).toBeLessThan(6.8); expect(end(-3)).toBeLessThan(6.8); expect(end(0, (t) => (t > 6 && t < 10 ? 0.5 : 0))).toBeLessThan(6.8);
  });
});

describe('which pictures of a video are taken', () => {
  it('keeps the time between two looks true when every picture is there twice', () => {
    const beat = { first: 0, rate: 60 }; expect(stride(60)).toBeCloseTo(1 / 30); expect(stride(25)).toBeCloseTo(1 / 25); expect(stride(30)).toBeCloseTo(1 / 30); expect(stride(120)).toBeCloseTo(1 / 30);
    for (let i = 0; i < 200; i++) { const n = (onPicture(10 + i / 12, beat) - 0.2 / 60) * 60; expect(Math.abs(n / 2 - Math.round(n / 2))).toBeLessThan(1e-6); expect(Math.abs(n / 60 - 10 - i / 12)).toBeLessThan(1 / 59); }
  });
  it('takes the same picture for the same moment, however it was worked out', () => { for (const rate of [24, 25, 29.97, 50, 60]) for (let k = 1; k < 60; k++) expect(onPicture(k * 0.5, { first: 0.02, rate })).toBeCloseTo(onPicture(k * 0.5 - 7 + 84 / 12, { first: 0.02, rate }), 6); });
  it('leaves the time alone when nothing is known about the video', () => { expect(onPicture(3.21)).toBe(3.21); expect(onPicture(3.21, { first: 0, rate: 5 })).toBe(3.21); });
});

describe('the search for plays', () => {
  // Shots of a highlight film from 0, 20, 40 and 60 s. A shot starts with a look that has nothing in common with the one before.
  const film = (run: (t: number) => number, people = 20, extra: (t: number) => Partial<Beat> = () => ({})): Beat[] => Array.from({ length: 160 }, (_, i) => { const t = i / 2; return { t, run: run(t), people, cut: false, link: i && i % 40 === 0 ? 0.05 : 0.7, ...extra(t) }; }), big = (t: number) => (t > 4 && t < 9) || (t > 45 && t < 51);
  it('takes a short try at the goal line with which a shot starts', () => {
    const run = (t: number) => (big(t) ? 11 : t >= 20 && t < 22.5 ? 3 : 0.2); expect(findPlays(film(run)).map((p) => Math.round(p.start))).toEqual([4, 20, 45]);
    // Not when people only stroll about, and not in a close-up.
    expect(findPlays(film((t) => Math.min(run(t), big(t) ? 11 : 1.2)))).toHaveLength(2); expect(findPlays(film(run, 4))).toHaveLength(2);
  });
  it('does not take a fast swing of the camera for a new shot', () => {
    const swung = (pan: number) => shotStarts(film((t) => (big(t) ? 11 : 0.2), 20, (t) => (t === 47 ? { link: 0.1, pan } : {}))).map((i) => i / 2); expect(swung(0.1)).toContain(47); expect(swung(0.9)).toEqual([0, 20, 40, 60]);
    // Unless the picture really changed at once.
    expect(shotStarts(film((t) => (big(t) ? 11 : 0.2), 20, (t) => (t === 47 ? { link: 0.1, pan: 0.9, cut: true } : {}))).map((i) => i / 2)).toContain(47);
  });
});
