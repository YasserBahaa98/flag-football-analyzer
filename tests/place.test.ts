import { describe, expect, it } from 'vitest';
import { foot, placePlays } from '../src/core/place';
import type { Play, Pt, View } from '../src/core/types';
import { viewMap } from '../src/core/view';
import { mul, spin, tilt } from '../src/auto/view';

const field = { length: 70, width: 25, endzone: 10 }, CAM = { x: 35, y: -12 };
/** A play filmed from CAM. The app is told the ball lay at `at`, whatever the truth is. */
function make(id: number, ball: Pt, runs: [Pt, Pt][], at: Pt, known?: View['known'], height = 5): Play {
  const view = (to: Pt): View => ({ method: 'lines', aspect: 16 / 9, height, poses: [0, 6].map((t) => ({ t: id * 10 + t, r: mul(spin(0, Math.atan2(ball.x - CAM.x, ball.y - CAM.y), 0), tilt(-0.2, 0)), f: 0.7 })), from: { x: ball.x - CAM.x, y: ball.y - CAM.y }, at: to, along: { x: 1, y: 0 }, known }), real = viewMap(view(ball));
  const tracks = runs.map(([a, b], i) => ({ id: `${id}-${i}`, side: i % 2 ? ('them' as const) : ('us' as const), points: Array.from({ length: 21 }, (_, k) => { const t = id * 10 + 1 + k / 5, q = real.toImage({ x: a.x + ((b.x - a.x) * k) / 20, y: a.y + ((b.y - a.y) * k) / 20 }, t)!; return { t, x: q.x, y: q.y, by: 'ai' as const }; }) }));
  return { id: `${id}`, gameId: 'g', start: id * 10, end: id * 10 + 6, offense: 'us', dir: 1, moments: { snap: id * 10 + 1 }, losX: at.x, view: view(at), auto: { doubts: ['yards'] }, tracks, drawings: [], comments: [] };
}
const place = (p: Play, i: number, t: number) => viewMap(p.view!).toField(p.tracks[i].points[Math.round((t - p.start - 1) * 5)], t)!;
const wide = (x: number): [Pt, Pt][] => [[{ x, y: 1 }, { x: x + 8, y: 1.5 }], [{ x: x + 2, y: 24 }, { x: x + 9, y: 23.5 }], [{ x, y: 12 }, { x: x + 4, y: 14 }]];

describe('where plays lie on the pitch', () => {
  it('moves a play on its own as a whole and no further than needed, and says it is assumed', () => {
    const p = make(1, { x: 30, y: 20 }, wide(30), { x: 35, y: 12.5 }), gap = () => { const a = place(p, 0, 13), b = place(p, 1, 13); return { x: b.x - a.x, y: b.y - a.y }; }, was = gap();
    expect(place(p, 0, 13).y).toBeLessThan(-5); expect(placePlays([p], field)).toHaveLength(1); const now = gap();
    expect(now.x).toBeCloseTo(was.x, 2); expect(now.y).toBeCloseTo(was.y, 2); expect(Math.abs(place(p, 0, 13).y - 1.2)).toBeLessThan(1.8); expect(p.auto!.doubts).toContain('yards'); expect(p.losX).toBe(p.view!.at.x); expect(placePlays([p], field)).toHaveLength(0);
  });
  it('keeps someone who runs out of bounds out of bounds', () => {
    const runs = wide(30); runs[1] = [{ x: 32, y: 20 }, { x: 40, y: 28 }]; const p = make(1, { x: 30, y: 12.5 }, runs, { x: 30, y: 12.5 }, { x: 'paint', y: 'paint' }); placePlays([p], field);
    expect(place(p, 1, 15).y).toBeCloseTo(28, 1); expect(p.tracks[1].side).toBe('them'); expect(p.auto!.doubts).not.toContain('yards');
  });
  it('takes the place from other plays filmed from the same spot, and corrects a single misreading', () => {
    const at = [{ x: 20, y: 12 }, { x: 28, y: 12 }, { x: 40, y: 11 }, { x: 33, y: 13 }, { x: 45, y: 12 }, { x: 50, y: 12 }], plays = at.map((b, i) => make(i, b, wide(b.x), b, { x: 'paint', y: 'paint', grid: true }));
    plays[2] = make(2, at[2], wide(40), { x: 40, y: 16 }, { x: 'paint', y: 'paint', grid: true }); plays.push(make(6, { x: 25, y: 4 }, wide(25), { x: 35, y: 12.5 }), make(7, { x: 25, y: 12.5 }, wide(25), { x: 30, y: 12.5 }, { grid: true })); placePlays(plays, field);
    for (const p of plays) { expect(foot(p.view!).x).toBeCloseTo(35, 1); expect(foot(p.view!).y).toBeCloseTo(-12, 1); expect(p.auto!.doubts).toEqual([]); }
    expect(plays[2].view!.known!.y).toBe('camera'); expect(plays[0].view!.known!.y).toBe('paint'); expect(placePlays(plays, field)).toHaveLength(0);
  });
  it('leaves out someone who stood beside the pitch, unless a person says otherwise', () => {
    const b = { x: 30, y: 12.5 }, p = make(1, b, [...wide(30), [{ x: 33, y: 29 }, { x: 34, y: 29 }]], b, { x: 'paint', y: 'paint' }); placePlays([p], field);
    expect(p.tracks[3].side).toBeUndefined(); expect(p.tracks[3].off).toBe('them'); expect(p.tracks.slice(0, 3).every((t) => t.side)).toBe(true);
    p.tracks[3].side = 'them'; placePlays([p], field); expect(p.tracks[3].side).toBe('them');
  });
});
