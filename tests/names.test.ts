import { describe, expect, it } from 'vitest';
import { giveName, sameBall } from '../src/core/again';
import type { Play } from '../src/core/types';

const track = (id: string, playerId?: string) => ({ id, playerId, side: 'us', points: [] });
const play = () => ({ passerId: 'a', targetId: 'b', pullerId: 'c', missedPullIds: ['d', 'c'], result: 'complete', moments: { throw: 1, catch: 2 }, auto: { doubts: [], saw: { targetId: 'b', result: 'complete', throw: 1, catch: 2, pullerId: 'c' } }, tracks: ['a', 'b', 'c', 'd'].map((i) => track(i)) }) as unknown as Play;

describe('naming a player that was followed', () => {
  it('keeps what they did in the play', () => {
    const p = play(); giveName(p, p.tracks[1], 'Sam'); giveName(p, p.tracks[2], 'Kim'); giveName(p, p.tracks[0], 'Lee');
    expect([p.passerId, p.targetId, p.pullerId, p.missedPullIds]).toEqual(['Lee', 'Sam', 'Kim', ['d', 'Kim']]); expect(sameBall(p)).toBe(true);
  });
  it('gives everything back when the name is taken off', () => {
    const p = play(); giveName(p, p.tracks[2], 'Kim'); giveName(p, p.tracks[2]); expect(p).toEqual(play());
  });
  it('moves a name from one followed player to another without moving the pull', () => {
    const p = play(); giveName(p, p.tracks[2], 'Kim'); giveName(p, p.tracks[3], 'Kim'); expect(p.pullerId).toBe('c'); expect(p.missedPullIds).toEqual(['Kim', 'c']); expect(p.tracks[2].playerId).toBeUndefined();
  });
});
