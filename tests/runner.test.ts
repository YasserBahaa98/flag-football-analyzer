import { describe, expect, it } from 'vitest';
import type { Path } from '../src/auto/people';
import { runsOn, wentDead } from '../src/auto/runner';

/** Someone who goes through these places (time, x, y), seen 12 times a second. */
const path = (id: number, ...k: [number, number, number][]): Path => { const pts: Path['pts'] = []; for (let t = k[0][0]; t <= k[k.length - 1][0] + 1e-6; t += 1 / 12) { const i = Math.max(1, k.findIndex((q) => q[0] >= t - 1e-6)), a = k[i - 1], b = k[i], u = (t - a[0]) / (b[0] - a[0]); pts.push({ t, img: { x: 0.5, y: 0.5 }, g: { x: a[1] + (b[1] - a[1]) * u, y: a[2] + (b[2] - a[2]) * u }, h: 2, score: 0.9 }); } return { id, pts }; };
const lines = (l: Path[]) => l.map((p) => p.pts.map((q) => ({ t: q.t, ...q.g, speed: 0, vx: 0, vy: 0 }) as never));

describe('who runs on after the catch', () => {
  // Caught at 4 s. The tracker goes on with the teammate, who stands at (30, 12); the real catcher turns up again at 5.5 s, running.
  const mixed = path(1, [0, 10, 5], [4, 26, 8], [5, 30, 12], [8, 30.5, 12]), mate = path(2, [0, 12, 18], [3, 30, 12.5], [4.3, 30, 12.5]), away = path(9, [5.5, 31, 7], [8, 45, 4]);
  const who = [{ path: mixed, team: 0 as const }, { path: mate, team: 0 as const }];
  it('gives the runner back to the catcher, and the one who stands to the teammate', () => {
    const r = runsOn(who, 0, 4, [mixed, mate, away], () => true)!; expect(r.mate).toBe(1); expect(r.runner.pts[r.runner.pts.length - 1].g.x).toBeCloseTo(45, 0); expect(r.other.pts[r.other.pts.length - 1].g.x).toBeCloseTo(30.5, 0);
    for (const p of [r.runner, r.other]) expect(p.pts.every((q, i) => !i || q.t > p.pts[i - 1].t)).toBe(true);
  });
  it('changes nothing for another shirt, a slow walk, or a catcher who runs on', () => {
    expect(runsOn(who, 0, 4, [mixed, mate, away], () => false)).toBeNull(); expect(runsOn(who, 0, 4, [mixed, mate, path(9, [5.5, 31, 7], [8, 34, 7])], () => true)).toBeNull();
    const going = path(1, [0, 10, 5], [4, 26, 8], [5, 30, 12], [8, 44, 12]); expect(runsOn([{ path: going, team: 0 }, who[1]], 0, 4, [going, mate, away], () => true)).toBeNull();
  });
});
describe('a play that is over at once', () => {
  const catcher = path(0, [0, 5, 5], [8, 40, 5]), run = (i: number, stops: boolean) => path(i, [0, 10, i * 3], [4.4, 30, i * 3], [8, stops ? 31 : 50, i * 3]);
  it('is told from one that goes on', () => { const l = (s: boolean) => lines([catcher, ...[1, 2, 3, 4, 5].map((i) => run(i, s))]); expect(wentDead(l(true), 0, 4)).toBe(true); expect(wentDead(l(false), 0, 4)).toBe(false); });
  it('is not claimed when hardly anybody is seen', () => { expect(wentDead(lines([catcher, run(1, true), run(2, true)]), 0, 4)).toBe(false); });
});
