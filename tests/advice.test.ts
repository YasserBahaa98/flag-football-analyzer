import { describe, expect, it } from 'vitest';
import { advice, inPicture } from '../src/core/advice';
import type { Doubt, Play } from '../src/core/types';

/** A play of six seconds in which `seen` of ten players are in the picture. The rest is filled in by the app. */
const play = (seen: number, doubts: Doubt[] = []): Play => ({ id: String(Math.random()), gameId: 'g', start: 0, end: 8, offense: 'us', dir: 1, moments: { snap: 2 }, view: {}, auto: { doubts }, drawings: [], comments: [],
  tracks: Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, side: i % 2 ? 'them' : 'us', points: Array.from({ length: 81 }, (_, k) => ({ t: k / 10, x: 0.5, y: 0.5, by: i < seen ? 'ai' : 'guess' })) })) }) as unknown as Play;
const game = (n: number, seen: number, doubts?: Doubt[]) => Array.from({ length: n }, () => play(seen, doubts));

describe('what to film differently next time', () => {
  it('says nothing about a video that was filmed well', () => { expect(inPicture(play(9), 5)).toBeCloseTo(0.9); expect(advice(game(10, 9), 5)).toEqual([]); });
  it('says when players were out of the picture, and how many', () => { expect(advice(game(8, 5), 5)).toEqual([{ kind: 'cut off', seen: 5, of: 10 }]); });
  it('says when the shirts look alike in many plays, not in a few', () => { expect(advice([...game(5, 9, ['teams']), ...game(5, 9)], 5)).toEqual([{ kind: 'shirts' }]); expect(advice([...game(2, 9, ['teams']), ...game(8, 9)], 5)).toEqual([]); });
  it('does not judge a video by a few plays, or by plays that were made by hand', () => { expect(advice(game(4, 3), 5)).toEqual([]); expect(advice(game(9, 3).map((p) => ({ ...p, auto: undefined })), 5)).toEqual([]); });
  it('only looks at the first seconds after the snap', () => { const p = play(10); for (const k of p.tracks) k.points = k.points.filter((q) => q.t < 7.05); expect(inPicture(p, 5)).toBeCloseTo(1, 1); });
});
