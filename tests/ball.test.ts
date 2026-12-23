import { describe, expect, it } from 'vitest';
import { playInfo } from '../src/core/analyze';
import { ballAt, ballGone, course, HOLD, mendPassers } from '../src/core/ball';
import { readSnap, type Stand } from '../src/core/snap';
import type { Play, Project } from '../src/core/types';
import { demoProject } from '../src/demo/demo';

const off = (d: number, r: number, go = 5, more: Partial<Stand> = {}): Stand => ({ d, r, go, side: 'offence', ...more }), def = (d: number, r: number): Stand => ({ d, r, go: 1, side: 'defence' });
const wall = [def(6, -8), def(7, 0), def(6, 8), def(12, -3), def(12, 4)];

describe('who takes the snap', () => {
  it('finds the quarterback behind the centre, with receivers out wide', () => {
    const s = readSnap([off(-0.3, -9), off(-0.4, 0.2, 3), off(-0.2, 9), off(-1, 6), off(-7, 0, 0.1), ...wall], 0); expect(s).toEqual({ centre: 1, taker: 4, sure: true });
  });
  it('does not take a referee or a spectator for the quarterback', () => {
    const line = [off(-0.3, -9), off(-0.4, 0.2, 3), off(-0.2, 9), off(-1, 6), off(-7, 0, 0.1)];
    expect(readSnap([...line, ...wall, { d: -9, r: 1, go: 0, odd: 3 }, { d: -8, r: 16, go: 0, odd: 0.5 }], 0).taker).toBe(4);
    expect(readSnap([...line.slice(0, 4), ...wall, { d: -8, r: 18, go: 0, odd: 0.5 }], 0).taker).toBeUndefined();
  });
  it('gives a short snap to the closer of two players behind the line, and says it is not sure', () => {
    const s = readSnap([off(-0.4, 0, 3), off(-0.5, 7), off(-3.2, 1.5, 0.2), off(-9, 0.2, 0), ...wall], 0); expect(s.taker).toBe(2); expect(s.sure).toBe(false);
  });
  it('names nobody when all of them are already running', () => { expect(readSnap([off(-0.4, 0), off(-1, 7), off(0, -6), off(1, 3), ...wall], 0).taker).toBeUndefined(); });
});

const demo = demoProject(), pass = demo.plays.find((p) => p.result === 'complete' && p.moments.throw !== undefined && p.moments.catch !== undefined && p.passerId && p.targetId)!;
const make = (fn: (p: Play) => void) => { const play = structuredClone(pass); fn(play); return playInfo(demo, play); }, f = demo.field, snap = pass.moments.snap!;
/** A play as the app makes it by itself: only the snap is known. */
const bare = (p: Play) => { p.moments = { snap }; delete p.result; delete p.targetId; };

describe('where the ball is shown', () => {
  it('lies in front of a teammate at the line until the snap', () => {
    const i = make(() => {}), c = course(i, f)!; expect(c.centre).toBeDefined(); expect(i.players.find((p) => p.id === c.centre)!.side).toBe(pass.offense); expect(ballAt(i, snap - 0.2, f)).toMatchObject(c.spot);
  });
  it('is not kept in the quarterback\'s hands when no throw was marked', () => {
    const i = make(bare); expect(ballAt(i, snap + HOLD - 0.1, f)!.by).toBe(pass.passerId); expect(ballAt(i, snap + HOLD + 0.1, f)).toBeNull(); expect(ballGone(i, snap + HOLD + 0.1, f)).toBe('throw');
  });
  it('stays with the quarterback when the app looked for a throw and saw none', () => {
    const i = make((p) => { bare(p); p.auto = { doubts: ['ball'], saw: { snap } }; }); expect(ballAt(i, snap + HOLD + 0.3, f)!.by).toBe(pass.passerId); expect(ballGone(i, snap + HOLD + 0.3, f)).toBeNull();
  });
  it('flies to nobody when it is not known who took the snap', () => {
    const i = make((p) => { bare(p); delete p.passerId; }); expect(ballAt(i, snap - 0.1, f)).not.toBeNull(); expect(ballAt(i, snap + 0.1, f)).toBeNull(); expect(ballGone(i, snap + 0.1, f)).toBe('snap');
  });
  it('does not follow someone who has left the picture', () => {
    const i = make((p) => { bare(p); const k = p.tracks.find((q) => q.playerId === p.passerId || q.id === p.passerId)!; k.points = k.points.filter((q) => q.t < snap + 1); }); expect(ballAt(i, snap + 0.8, f)).not.toBeNull(); expect(ballAt(i, snap + 2, f)).toBeNull(); expect(ballGone(i, snap + 2, f)).toBe('away');
  });
  it('flies to the catch when only the catch was marked', () => {
    const land = pass.moments.catch!, i = make((p) => { p.moments = { snap, catch: land }; }), c = course(i, f)!; expect(c.thrown).toBeLessThan(land); expect(c.thrown).toBeGreaterThan(c.got); expect(ballAt(i, land - 0.05, f)!.k).toBeGreaterThan(0.7); expect(ballAt(i, land + 0.1, f)!.by).toBe(pass.targetId);
  });
});

describe('plays stored before the snap was read this way', () => {
  const stored = (fn: (p: Play) => void): Project => { const p = structuredClone(demo), play = p.plays.find((q) => q.id === pass.id)!; bare(play); play.auto = { doubts: [] }; fn(play); p.plays = [play]; return p; };
  it('leaves a passer alone who was named by hand, and never looks twice', () => {
    const p = stored(() => {}), who = p.plays[0].passerId; mendPassers(p); expect(p.plays[0].passerId).toBe(who); expect(p.plays[0].auto!.ball).toBe(1); const again = JSON.stringify(p); mendPassers(p); expect(JSON.stringify(p)).toBe(again);
  });
  it('replaces a wrong guess, and marks it when the people at the snap leave it open', () => {
    const strip = (p: Play) => { const qb = p.tracks.find((q) => q.playerId === p.passerId || q.id === p.passerId)!; for (const k of p.tracks) delete k.playerId; p.passerId = p.tracks.find((k) => k.side === p.offense && k !== qb)!.id; return qb.id; };
    let qb = ''; const p = stored((q) => { qb = strip(q); }); mendPassers(p); expect(p.plays[0].passerId).toBe(qb);
    const gone = stored((q) => { const id = strip(q); q.tracks = q.tracks.filter((k) => k.id !== id); }); mendPassers(gone); expect(gone.plays[0].passerId).toBeUndefined(); expect(gone.plays[0].auto!.doubts).toContain('passer');
  });
  it('keeps a throw that was marked by hand', () => { const p = stored((q) => { q.moments.throw = snap + 2; }), who = p.plays[0].passerId; mendPassers(p); expect(p.plays[0].passerId).toBe(who); });
});
