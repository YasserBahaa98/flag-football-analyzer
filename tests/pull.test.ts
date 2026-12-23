import { describe, expect, it } from 'vitest';
import { apart, duels } from '../src/core/duel';
import type { PlayInfo } from '../src/core/analyze';
import { at, smooth, type Sample } from '../src/core/motion';
import { withEnding } from '../src/core/pull';
import type { Field, Play } from '../src/core/types';
import { readPull } from '../src/auto/pull';

const field: Field = { length: 70, width: 25, endzone: 10 };
/** A run through these places (time, x, y), sampled 12 times a second. */
const run = (...k: [number, number, number][]): Sample[] => { const l: { t: number; x: number; y: number }[] = []; for (let t = k[0][0]; t <= k[k.length - 1][0] + 1e-6; t += 1 / 12) { const i = Math.max(0, k.findIndex((q, n) => n > 0 && q[0] >= t - 1e-9) - 1), a = k[i], b = k[i + 1], u = (t - a[0]) / (b[0] - a[0]); l.push({ t, x: a[1] + (b[1] - a[1]) * u, y: a[2] + (b[2] - a[2]) * u }); } return smooth(l); };
// The runner goes up the field at 6 yards a second, one defender misses at 3 s, another pulls the flag at 5 s, and the runner jogs out.
const runner = run([0, 20, 12], [1, 20, 12], [5, 44, 12], [6, 46, 12], [8, 47, 12]), miss = run([0, 38, 5], [1.5, 38, 6], [3, 32, 11.3], [4, 31, 11], [8, 31, 10]), pull = run([0, 55, 20], [2, 55, 20], [5, 44.6, 12.6], [6, 47.6, 13], [8, 50, 14]), far = run([0, 30, 22], [8, 32, 22]), qb = run([0, 14, 12], [8, 15, 12]);

describe('Reading the flag pull', () => {
  const people = [{ line: qb, offence: true }, { line: runner, offence: true }, { line: miss, offence: false }, { line: pull, offence: false }, { line: far, offence: false }];
  it('finds the moment and the right defender, not the one who missed', () => { const p = readPull(people, 1, 1, 6.5)!; expect(p.by).toBe(3); expect(Math.abs(p.t - 4.9)).toBeLessThan(0.4); });
  it('says nothing when nobody got near', () => { expect(readPull([people[0], people[1], people[4]], 1, 1, 6.5)).toBeNull(); });
});

const info = (over: Partial<Play> = {}): PlayInfo => {
  const saw = { snap: 0, throw: 0.7, catch: 1, targetId: 'r', result: 'complete' as const, pull: 4.9, pullerId: 'p' };
  const play = { id: 'x', gameId: 'g', start: 0, end: 8, offense: 'us', dir: 1, moments: { snap: 0, throw: 0.7, catch: 1 }, passerId: 'q', targetId: 'r', result: 'complete', tracks: [], drawings: [], comments: [], auto: { doubts: [], saw }, ...over } as unknown as Play;
  const who = (id: string, side: 'us' | 'them', path: Sample[]) => ({ id, side, path, distance: 0, top: 0, burst: 0 }); return { play, mapped: true, los: 20, losGuessed: false, rel: (p: { x: number; y: number }) => ({ depth: p.x - 20, right: 12 - p.y }), players: [who('q', 'us', qb), who('r', 'us', runner), who('m', 'them', miss), who('p', 'them', pull), who('f', 'them', far)] } as unknown as PlayInfo;
};
describe('Showing how the play ended', () => {
  it('shows a pull the app saw, but leaves the stored play alone', () => { const i = info(), w = withEnding(i, field); expect(w.ending).toBe('pull'); expect(w.play.pullerId).toBe('p'); expect(i.play.pullerId).toBeUndefined(); expect(i.play.moments.pull).toBeUndefined(); });
  it('does not guess a pull when the ball was perhaps dropped', () => { const i = info(); i.play.auto!.saw!.dead = true; expect(withEnding(i, field)).toBe(i); });
  it('never overrules what a person said', () => { const i = info({ moments: { snap: 0, throw: 0.7, catch: 1, pull: 3 }, pullerId: 'm' }); expect(withEnding(i, field)).toBe(i); const other = info({ targetId: 'q' }); expect(withEnding(other, field)).toBe(other); });
  it('says the end zone when the runner got there first', () => { const i = info(); const w = withEnding(i, { ...field, length: 50 }); expect(w.ending).toBe('goal'); expect(w.play.moments.pull).toBeUndefined(); });
  it('does not talk about the end zone when nobody knows where it is', () => { const i = info(); i.play.auto!.doubts = ['yards']; expect(withEnding(i, { ...field, length: 50 }).ending).toBe('pull'); });
});
describe('Duels between two players', () => {
  it('tells the miss from the pull', () => { const d = duels(withEnding(info(), field), field); expect(d.map((q) => `${q.kind} ${q.by}`)).toEqual(['past m', 'pull p']); expect(Math.abs(d[0].t - 3)).toBeLessThan(0.4); });
  it('keeps two bodies from standing inside each other, without moving anyone far', () => {
    const a = run([0, 10, 10], [4, 20, 10]), b = run([0, 20, 10.1], [4, 10, 10.1]), off = apart([a, b], 0, 4); let near = 9, most = 0;
    for (let t = 0; t <= 4; t += 0.05) { const p = at(a, t)!, q = at(b, t)!, u = off(0, t), v = off(1, t); near = Math.min(near, Math.hypot(p.x + u.x - q.x - v.x, p.y + u.y - q.y - v.y)); most = Math.max(most, Math.hypot(u.x, u.y)); }
    expect(near).toBeGreaterThan(0.6); expect(most).toBeLessThan(0.61);
  });
});
