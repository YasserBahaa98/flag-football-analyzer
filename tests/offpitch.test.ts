import { describe, expect, it } from 'vitest';
import { smooth } from '../src/core/motion';
import { placePlays } from '../src/core/place';
import type { Play, Pt, View } from '../src/core/types';
import { onPitch } from '../src/core/unseen';
import { viewMap } from '../src/core/view';
import { mul, spin, tilt } from '../src/auto/view';

const field = { length: 70, width: 25, endzone: 10 };
const run = (from: Pt, v: Pt, secs = 4) => smooth(Array.from({ length: secs * 10 + 1 }, (_, i) => ({ t: i / 10, x: from.x + (v.x * i) / 10, y: from.y + (v.y * i) / 10 })));

describe('somebody who runs off the pitch', () => {
  it('stops just past the line in the replay, on every side', () => {
    for (const [p, v] of [[{ x: 30, y: 15 }, { x: 1, y: 7 }], [{ x: 30, y: 10 }, { x: 0, y: -7 }], [{ x: 60, y: 12 }, { x: 7, y: 0 }], [{ x: 8, y: 12 }, { x: -7, y: 0 }]] as [Pt, Pt][]) {
      const l = onPitch(run(p, v), field), e = l[l.length - 1], far = Math.max(-e.x, e.x - 70, -e.y, e.y - 25);
      expect(far).toBeGreaterThan(2.5); expect(far).toBeLessThanOrEqual(3); expect(e.speed).toBeLessThan(1.1);
    }
  });
  it('never jumps, never turns back, and moves as fast as it says', () => {
    const l = onPitch(run({ x: 30, y: 15 }, { x: 0, y: 7 }), field);
    for (let i = 1; i < l.length - 1; i++) { const d = l[i].y - l[i - 1].y; expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(0.75); expect(Math.abs((l[i + 1].y - l[i - 1].y) / (l[i + 1].t - l[i - 1].t) - l[i].vy)).toBeLessThan(0.6); }
  });
  it('is left alone on the pitch and a step beside it', () => { const a = run({ x: 30, y: 5 }, { x: 5, y: 0 }), b = run({ x: 30, y: 25.8 }, { x: 5, y: 0 }); expect(onPitch(a, field)).toBe(a); expect(onPitch(b, field)).toBe(b); });
});

describe('a play without lines whose camera direction came out wrong', () => {
  const CAM = { x: 35, y: -12 };
  /** Filmed from CAM. `slip` is how far away from the camera the app takes everybody to be, compared with the truth. */
  const make = (id: number, method: View['method'], slip: number): Play => {
    const ball = { x: 30, y: 12 }, poses = [0, 6].map((t) => ({ t: id * 10 + t, r: mul(spin(0, Math.atan2(ball.x - CAM.x, ball.y - CAM.y), 0), tilt(-0.2, 0)), f: 0.7 })), view = { method, aspect: 16 / 9, height: 5, poses, from: { x: ball.x - CAM.x, y: ball.y - CAM.y }, at: { ...ball }, along: { x: 1, y: 0 }, ...(method === 'lines' && { known: { x: 'paint', y: 'paint', grid: true } }) } as View, m = viewMap(view);
    const tracks = [[24, 3], [27, 8], [30, 12], [33, 17], [36, 22]].map(([x, y], i) => ({ id: `${id}-${i}`, side: i % 2 ? ('them' as const) : ('us' as const), points: Array.from({ length: 21 }, (_, k) => { const t = id * 10 + 1 + k / 5, q = m.toImage({ x: x + k / 10, y: y + slip }, t)!; return { t, x: q.x, y: q.y, by: 'ai' as const }; }) }));
    return { id: `${id}`, gameId: 'g', start: id * 10, end: id * 10 + 6, offense: 'us', dir: 1, moments: { snap: id * 10 + 1 }, losX: 30, view, auto: { doubts: ['yards'] }, tracks, drawings: [], comments: [] };
  };
  const out = (p: Play) => { const m = viewMap(p.view!); return p.tracks.filter((t) => t.side && t.points.some((q) => { const g = m.toField(q, q.t)!; return g.y < -1 || g.y > 26; })).length; };
  it('is moved back so that the players are on the pitch, and stays marked as unsure', () => {
    const l = [0, 1, 2, 3, 4].map((i) => make(i, 'lines', 0)), bad = make(5, 'people', 9), all = [...l, bad]; placePlays(all, field);
    expect(out(bad)).toBe(0); expect(bad.tracks.every((t) => t.side)).toBe(true); expect(bad.auto!.doubts).toContain('yards'); expect(placePlays(all, field)).toHaveLength(0);
  });
  it('keeps the place the other plays give when only one of them ran out', () => {
    const l = [0, 1, 2, 3, 4].map((i) => make(i, 'lines', 0)), one = make(5, 'people', 0), m = viewMap(one.view!); one.tracks[4].points = one.tracks[4].points.map((q, k) => { const g = m.toImage({ x: 36, y: 22 + k / 3 }, q.t)!; return { ...q, x: g.x, y: g.y }; }); placePlays([...l, one], field);
    expect(one.view!.at.y).toBeCloseTo(12, 1);
  });
});
