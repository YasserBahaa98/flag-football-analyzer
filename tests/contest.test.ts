import { describe, expect, it } from 'vitest';
import type { PlayInfo } from '../src/core/analyze';
import { findAgain, sameBall, unchecked } from '../src/core/again';
import { ballAt, interceptor } from '../src/core/ball';
import { cameDown, claims, noThrow, toCheck } from '../src/core/contest';
import { smooth, type Sample } from '../src/core/motion';
import { withEnding } from '../src/core/pull';
import type { Field, Play, Track } from '../src/core/types';

const field: Field = { length: 70, width: 25, endzone: 10 };
const stay = (x: number, y: number): Sample[] => smooth(Array.from({ length: 80 }, (_, i) => ({ t: i / 10, x, y })));
const info = (gap: number, over: Partial<Play> = {}, saw = {}): PlayInfo => {
  const play = { id: 'x', gameId: 'g', start: 0, end: 7, offense: 'us', dir: 1, moments: { snap: 0, throw: 2, catch: 3.5 }, passerId: 'q', targetId: 'r', result: 'complete', tracks: [], drawings: [], comments: [], auto: { doubts: [], saw: { snap: 0, throw: 2, catch: 3.5, targetId: 'r', result: 'complete', ...saw } }, ...over } as unknown as Play;
  const who = (id: string, side: 'us' | 'them', path: Sample[]) => ({ id, side, path, distance: 0, top: 0, burst: 0 });
  return { play, mapped: true, los: 20, losGuessed: false, rel: (p: { x: number; y: number }) => ({ depth: p.x - 20, right: 12 - p.y }), players: [who('q', 'us', stay(14, 12)), who('r', 'us', stay(40, 12)), who('d', 'them', stay(40 + gap, 12)), who('e', 'them', stay(60, 2))] } as unknown as PlayInfo;
};

describe('Who came down with it?', () => {
  it('asks only when somebody else was near the ball', () => {
    expect(claims(info(1)).map((c) => c.id)).toEqual(['r', 'd']); expect(claims(info(6))).toEqual([]); expect(claims(info(6, {}, { dead: true })).map((c) => c.id)).toEqual(['r']);
    expect(claims(info(6, { result: 'incomplete' }, { result: 'incomplete' }))).toEqual([]);
  });
  it('always asks about an interception, and names the one it was meant for', () => { const i = info(6, { result: 'interception' }, { result: 'interception', takerId: 'd' }); expect(claims(i)).toEqual([{ id: 'd', offence: false }, { id: 'r', offence: true }]); });
  it('gives the ball to the defender at once, and never asks again', () => {
    const i = info(1), l = claims(i); expect(ballAt(i, 4.5, field)?.by).toBe('r'); cameDown(i.play, l[1], i); expect(i.play.result).toBe('interception'); expect(interceptor(i, 3.5)).toBe('d'); expect(ballAt(i, 4.5, field)?.by).toBe('d'); expect(claims(i)).toEqual([]); expect(sameBall(i.play)).toBe(false);
  });
  it('takes "nobody" and "you were right" for an answer', () => {
    const i = info(1); cameDown(i.play, null, i); expect(i.play.result).toBe('incomplete'); expect(claims(i)).toEqual([]);
    const j = info(1); cameDown(j.play, claims(j)[0], j); expect(j.play.result).toBe('complete'); expect(unchecked(j.play)).toBe(false); expect(claims(j)).toEqual([]);
  });
  it('gives an interception back to the receiver', () => { const i = info(1, { result: 'interception' }, { result: 'interception', takerId: 'd' }); cameDown(i.play, { id: 'r', offence: true }, i); expect([i.play.result, i.play.targetId, i.play.takerId]).toEqual(['complete', 'r', undefined]); });
  it('can give the ball back to a receiver who was put in the defence', () => {
    const i = info(6, { result: 'interception', targetId: undefined }, { result: 'interception', takerId: 'd', turned: true, targetId: undefined }); i.play.tracks = [{ id: 'd', side: 'them', points: [] }]; const l = claims(i); expect(l.slice(0, 2)).toEqual([{ id: 'd', offence: false }, { id: 'd', offence: true }]);
    cameDown(i.play, l[1], i); expect([i.play.result, i.play.targetId, i.play.takerId, i.play.tracks[0].side]).toEqual(['complete', 'd', undefined, 'us']); expect(claims(i)).toEqual([]);
  });
  it('finds the receiver a person named, also when their side was only guessed this time', () => {
    const line = (id: string, side: 'us' | 'them'): Track => ({ id, side, points: Array.from({ length: 60 }, (_, i) => ({ t: i / 10, x: 0.4, y: 0.5, by: 'ai' as const })) }), again = (guessed?: string) => { const p = info(1).play; findAgain(p, [line('r', 'us')], [], [line('n', 'them')], { was: 'us', now: 'us' }, guessed); return p.targetId; };
    expect(again()).toBeUndefined(); expect(again('n')).toBe('n');
  });
  it('keeps the answer when the play is read again', () => {
    const line = (id: string, x: number, side: 'us' | 'them' = 'us'): Track => ({ id, side, points: Array.from({ length: 60 }, (_, i) => ({ t: i / 10, x: x + i / 1000, y: 0.5, by: 'ai' as const })) }), p = info(1).play; p.takerId = 'd';
    findAgain(p, [line('r', 0.4), line('d', 0.44, 'them')], [], [line('n1', 0.8), line('n2', 0.442, 'them'), line('n3', 0.402)], { was: 'us', now: 'us' }); expect([p.targetId, p.takerId]).toEqual(['n3', 'n2']);
    // Only one of the two was found this time: nobody gets somebody else's part.
    const q = info(1).play; q.takerId = 'd'; findAgain(q, [line('r', 0.4), line('d', 0.42, 'them')], [], [line('m', 0.42, 'them')], { was: 'us', now: 'us' }); expect([q.targetId, q.takerId]).toEqual([undefined, 'm']);
  });
  it('still asks when the app also saw how the play ended', () => {
    const i = info(1, {}, { pull: 6, pullerId: 'd' }), end = withEnding(i, field); expect(end.ending).toBe('pull'); expect(claims(end, i.play).map((c) => c.id)).toEqual(['r', 'd']); cameDown(i.play, claims(end, i.play)[0], end); expect(claims(end, i.play)).toEqual([]);
    const j = info(1, { result: 'interception' }, { result: 'interception', pull: 6, pullerId: 'r' }), k = withEnding(j, field); expect(claims(k, j.play)[0].id).toBe('d'); cameDown(j.play, claims(k, j.play)[0], k); expect(sameBall(j.play)).toBe(true);
  });
});

describe('What should a coach look at?', () => {
  const none = (over: Partial<Play> = {}) => info(6, { result: undefined, targetId: undefined, moments: { snap: 0 }, ...over }, { throw: undefined, catch: undefined, targetId: undefined, result: undefined });
  it('a play without a throw, until somebody has said something about the ball', () => {
    expect(noThrow(none().play)).toBe(true); expect(toCheck(none())).toBe(true);
    for (const said of [{ result: 'sack' }, { targetId: 'r' }, { moments: { snap: 0, throw: 2 } }, { moments: { snap: 0, pull: 3 } }, { touchdown: true }, { gain: 0 }] as Partial<Play>[]) expect(noThrow(none(said).play)).toBe(false);
    const agreed = none(); agreed.play.auto!.agreed = true; expect(toCheck(agreed)).toBe(false);
  });
  it('not a play that was made by hand, or one the app never looked for the ball in', () => { expect(noThrow(none({ auto: undefined }).play)).toBe(false); expect(noThrow(none({ auto: { doubts: [] } }).play)).toBe(false); });
  it('a pass with somebody else near the ball, but not a clear one', () => { expect(toCheck(info(1))).toBe(true); expect(toCheck(info(6))).toBe(false); });
});
