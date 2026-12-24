import { describe, expect, it, test } from 'vitest';
import { byHand, doneTo, redo, sofar, takeIn, unchecked, waiting } from '../src/core/again';
import { invalidate, playerStats, success, teamStats } from '../src/core/analyze';
import { allInfos } from '../src/core/export';
import { emptyProject, type Result } from '../src/core/types';
import { trailAt, viewMap } from '../src/core/view';
import type { Play, Project, View } from '../src/core/types';

const play = (id: string, start: number, end: number, more: Partial<Play> = {}): Play => ({ id, gameId: 'g', start, end, offense: 'us', dir: 1, moments: { snap: start + 1 }, auto: { doubts: [] }, tracks: [], drawings: [], comments: [], ...more });

test('a second pass replaces the old replay of a play, but never one somebody worked on', () => {
  const a = play('a', 0, 8), b = play('b', 10, 18, { result: 'run' }), c = play('c', 20, 28), cut = play('cut', 40, 48, { auto: undefined }), old = new Set(['a', 'c']);
  expect([a, b, c, cut].map(byHand)).toEqual([false, true, false, true]);
  expect(takeIn([a, b, c], play('new', 0.5, 8.5), old)!.map((p) => p.id)).toEqual(['b', 'c', 'new']);
  expect(takeIn([a, b, c], play('new', 10.2, 18), old)).toBeNull();
  expect(takeIn([a, cut], play('new', 41, 47), old)).toBeNull();
  // A tag set while the second pass is still running protects the play too.
  expect(takeIn([{ ...a, comments: [{ id: 'x', t: 1, text: 'good cut' }] }], play('new', 0, 8), old)).toBeNull();
  // Two new plays in one stretch do not push each other out, and another game is left alone.
  const one = takeIn([a], play('n1', 0, 8), old)!; expect(takeIn(one, play('n2', 1, 8), old)).toBeNull();
  expect(takeIn([{ ...a, gameId: 'other' }], play('new', 0, 8), old)!.length).toBe(2);
});

test('a running line on the video stays on the grass while the camera turns', () => {
  const turn = (a: number) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], down = [1, 0, 0, 0, 0.98, 0.2, 0, -0.2, 0.98], mul = (p: number[], q: number[]) => p.map((_, i) => [0, 1, 2].reduce((s, k) => s + p[3 * Math.floor(i / 3) + k] * q[3 * k + (i % 3)], 0));
  const tilt = (s: number) => mul(s > 0 ? down : [1, 0, 0, 0, 0.98, -0.2, 0, 0.2, 0.98], turn(0)), poses = (s: number) => [0, 1, 2].map((t) => ({ t, r: mul(tilt(s), turn(t * 0.15)), f: 1.2 }));
  const base = { method: 'lines' as const, aspect: 16 / 9, height: 6, from: { x: 0, y: 20 }, at: { x: 35, y: 12 }, along: { x: 1, y: 0 } };
  const view: View = [1, -1].map((s) => ({ ...base, poses: poses(s) })).find((v) => viewMap(v).toImage({ x: 35, y: 12 }, 0))!, m = viewMap(view);
  // Somebody stands still for two seconds: the line must stay one spot, wherever the camera looks.
  const points = [0.9, 1.2, 1.5, 1.8, 2].flatMap((t) => { const p = m.toImage({ x: 36, y: 12 }, t); return p ? [{ t, ...p }] : []; }), line = trailAt(points, view, true, 2);
  expect(points.length).toBe(5); expect(Math.hypot(points[0].x - points[4].x, points[0].y - points[4].y)).toBeGreaterThan(0.05);
  for (const p of line) expect(Math.hypot(p.x - points[4].x, p.y - points[4].y)).toBeLessThan(0.002);
  // Nothing is drawn when the camera moved and nobody knows how; with a camera that stood still the spots are used as they are.
  expect(trailAt(points, undefined, true, 2)).toEqual([]); expect(trailAt(points, undefined, false, 2)).toEqual(points);
});

test('tells what the app read about the ball from what a person said', () => {
  const saw = { snap: 1, throw: 3, catch: 4, targetId: 'r', result: 'complete' as const }, read = (more: Partial<Play> = {}) => play('r', 0, 8, { moments: { snap: 1, throw: 3, catch: 4 }, targetId: 'r', result: 'complete', auto: { doubts: [], ball: 1, saw }, ...more });
  expect(byHand(read())).toBe(false); expect(byHand(read({ result: 'incomplete' }))).toBe(true); expect(byHand(read({ targetId: 'x' }))).toBe(true); expect(byHand(read({ moments: { snap: 1, throw: 3.1, catch: 4 } }))).toBe(true); expect(byHand(read({ moments: { snap: 1.2, throw: 3, catch: 4 } }))).toBe(true); expect(byHand(read({ moments: { snap: 1, throw: 3, catch: 4, pull: 6 } }))).toBe(true);
  // Throw and catch cleared by a person: the app must not bring them back.
  expect(byHand(read({ moments: { snap: 1 }, targetId: undefined, result: undefined }))).toBe(true);
  // Saving and opening again must not change the answer.
  expect(byHand(JSON.parse(JSON.stringify(read())))).toBe(false); expect(byHand(JSON.parse(JSON.stringify(play('n', 0, 8, { auto: { doubts: ['ball'], saw: { snap: 1, throw: undefined } } }))))).toBe(false);
});
test('a result only the app has read is shown, but counts in no statistics until a person agrees', () => {
  const read = (id: string, result: Result, more: Partial<Play> = {}) => play(id, 0, 8, { moments: { snap: 1, throw: 3, catch: 4 }, targetId: 'r', passerId: 'q', result, auto: { doubts: [], ball: 1, saw: { snap: 1, throw: 3, catch: 4, targetId: 'r', result } }, ...more }), all = [read('a', 'complete'), read('b', 'incomplete'), read('c', 'interception')];
  const numbers = (plays: Play[]) => { const proj = { ...emptyProject(), plays }, infos = allInfos(proj), s = teamStats(proj, infos, 'us'); return [s.judged, s.passes.length, s.interceptions, playerStats(proj, infos, 'q').passes.length, playerStats(proj, infos, 'r').targets.length]; };
  expect(all.map(unchecked)).toEqual([true, true, true]); expect(all.map(success)).toEqual([undefined, undefined, undefined]); expect(numbers(all)).toEqual([0, 0, 0, 0, 0]);
  for (const p of all) { p.auto!.agreed = true; invalidate(p); } expect(all.map(unchecked)).toEqual([false, false, false]); expect(numbers(all)).toEqual([2, 3, 1, 3, 3]); expect(all.map(byHand)).toEqual([true, true, true]);
  // Correcting it, or saying how far it went, is agreeing too. What a person set by hand always counts.
  expect(unchecked(read('d', 'complete', { gain: 5 }))).toBe(false); expect(unchecked({ ...read('e', 'complete'), result: 'incomplete' })).toBe(false); expect(unchecked(play('f', 0, 8, { result: 'incomplete' }))).toBe(false);
});

describe('going through a video again, with a break in the middle', () => {
  const season = (): Project => ({ id: 'p', games: [{ id: 'g' }], plays: [play('a', 10, 18), play('b', 150, 158), play('c', 158, 166), play('d', 300, 308)], players: [] }) as unknown as Project, ids = (p: Project) => p.plays.map((q) => q.id), add = (p: Project, m: Play) => { const l = takeIn(p.plays, m, waiting(p, 'g')); if (l) p.plays = l; return !!l; };
  it('replaces the old replays bit by bit, and goes on where it was', () => {
    const p = season(); redo(p, 'g'); expect(p.games[0].redo).toBe(true); expect(waiting(p, 'g').size).toBe(4);
    expect(add(p, play('a2', 10.4, 18))).toBe(true); expect(add(p, play('b2', 150.2, 158))).toBe(true); doneTo(p, 'g', 160); expect(ids(p).sort()).toEqual(['a2', 'b2', 'c', 'd']); expect(p.games[0].searchedTo).toBe(160); // `c` may still get a new one in the next stretch
    const s = sofar(p, 'g', 160); expect(s.had).toEqual([{ start: 10.4, end: 18 }, { start: 150.2, end: 158 }]); expect(s.prior!.end).toBe(158);
    // The next day.
    expect(add(p, play('c2', 161, 167))).toBe(true); doneTo(p, 'g'); expect(ids(p).sort()).toEqual(['a2', 'b2', 'c2']); expect(p.games[0]).toMatchObject({ searched: true }); expect(p.games[0].searchedTo).toBeUndefined(); expect(p.games[0].redo).toBeUndefined(); expect(waiting(p, 'g').size).toBe(0);
  });
  it('never removes a new replay just after the border', () => { const p = season(); redo(p, 'g'); add(p, play('c2', 161, 167)); doneTo(p, 'g', 160); doneTo(p, 'g', 340); expect(ids(p)).toContain('c2'); });
  it('leaves alone what somebody has worked on, also when they do so meanwhile', () => { const p = season(); redo(p, 'g'); p.plays[3].gain = 7; add(p, play('a2', 10.4, 18)); expect(add(p, play('d2', 300, 308))).toBe(false); doneTo(p, 'g'); expect(ids(p).sort()).toEqual(['a2', 'd']); });
  it('keeps the old ones when nothing new was found at all', () => { const p = season(); redo(p, 'g'); doneTo(p, 'g', 160); doneTo(p, 'g'); expect(ids(p)).toEqual(['a', 'b', 'c', 'd']); expect(p.plays.some((q) => q.auto?.old)).toBe(false); });
});
