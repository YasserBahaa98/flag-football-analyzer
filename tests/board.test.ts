import { describe, expect, it } from 'vitest';
import { agree, readBoard, type Word } from '../src/board/board';
import { boxes, forFinder, forReader, letters } from '../src/board/letters';
import { byHand } from '../src/core/again';
import { putBoard, settle, steady } from '../src/core/scores';
import { emptyProject, type Board, type Play, type Project } from '../src/core/types';
import { playInfo } from '../src/core/analyze';

const row = (...l: string[]): Word[] => l.map((s, i) => ({ s, x: 0.2 + i * 0.08, y: 0.06, h: 0.03 }));
describe('Reading the score board', () => {
  it('finds the score, the clock, the half and the down however the writing is split up', () => {
    const want = { score: [8, 7], clock: 592, half: 1, down: 1 };
    for (const l of [row('USA', '8', 'ESP', '7', '1st', '09:52', '1st', 'DOWN'), row('USA', '8', 'ESP 71st 09:52', '1st', 'DOWN'), row('USA 8', 'ESP 71st 09:521st DOWN')]) expect(readBoard(l)).toEqual(want);
    expect(readBoard(row('USA 41 :', 'ESP192nd 17:33', '4th [', 'DOWN'))).toEqual({ score: [41, 19], clock: 1053, half: 2, down: 4 }); expect(readBoard(row('USA O', 'BRA O', 'lst', '20:00'))).toEqual({ score: [0, 0], clock: 1200, half: 1 });
  });
  it('reads other kinds of boards too', () => { expect(readBoard(row('HOME', '12', 'AWAY', '6', 'Q2', '5:43', '3RD & 4'))).toMatchObject({ score: [12, 6], clock: 343, down: 3 }); expect(readBoard(row('USA2', '8', 'ESP', '7', '1st 09:52')).score).toEqual([8, 7]); });
  it('does not take other writing for a board', () => { expect(readBoard(row('PUMA', '23', 'EXIT'))).toEqual({}); expect(readBoard(row('OPEN', '10:30')).score).toBeUndefined(); expect(agree([{}, {}])).toBeUndefined(); expect(readBoard([...row('USA 8', 'ESP 7', '1st 09:52'), { s: 'SHIRT 23', x: 0.5, y: 0.6, h: 0.03 }]).score).toEqual([8, 7]); });
  it('goes by what most looks say', () => { expect(agree([{ score: [6, 0], clock: 60, down: 1 }, { score: [6, 0], clock: 58 }, { score: [6, 8], down: 1 }])).toEqual({ score: [6, 0], clock: 60, half: undefined, down: 1 }); });
  it('turns pictures into what the two AIs want and back', () => {
    const p = { w: 64, h: 32, d: new Uint8ClampedArray(64 * 32 * 4).fill(255) }; for (let i = 0; i < 64 * 32; i++) p.d[i * 4 + 2] = 0; const f = forFinder(p, 960); expect([f.w, f.h, f.px.length]).toEqual([64, 32, 64 * 32 * 3]); expect(f.px[0]).toBeCloseTo(-0.485 / 0.229, 3); expect(f.px[64 * 32]).toBeCloseTo((1 - 0.456) / 0.224, 3);
    const r = forReader(p, { x: 0, y: 0, w: 64, h: 32 }); expect([r.w, r.h]).toEqual([160, 48]); expect(r.px[0]).toBe(-1); expect(r.px[2 * 160 * 48]).toBe(1); expect(r.px[159]).toBe(0);
    const m = new Float32Array(64 * 32); for (let y = 10; y < 15; y++) for (let x = 20; x < 40; x++) m[y * 64 + x] = 1; const b = boxes(m, 64, 32, p); expect(b).toHaveLength(1); expect(b[0].x).toBeCloseTo(16); expect(b[0].x + b[0].w).toBeCloseTo(44);
    const say = [0, 3, 3, 0, 3, 11, 0], q = new Float32Array(say.length * 438); say.forEach((k, i) => { q[i * 438 + k] = 0.9; }); const l = letters(q, say.length, 438); expect(l.s).toBe('22A'); expect(l.sure).toBeCloseTo(0.9);
  });
});

/** A play going right that starts on the 40, with the receiver caught at `x` when it ends. Two hand-placed corners of the pitch make it measurable. */
const team = (l: { side: 'us' | 'them'; x: number; board?: Board; more?: Partial<Play>; saw?: object }[]): Project => {
  const p = emptyProject(), at = (x: number, y: number) => ({ x: x / 70, y: y / 25 }); p.games = [{ id: 'g', name: 'G', date: '', opponent: '', mappings: [{ id: 'm', name: 'M', points: [[0, 0], [70, 0], [70, 25], [0, 25]].map(([x, y]) => ({ img: at(x, y), field: { x, y } })) }] }] as unknown as Project['games'];
  p.plays = l.map((k, i) => ({ id: `p${i}`, gameId: 'g', start: i * 20, end: i * 20 + 8, offense: k.side, dir: 1, losX: 40, mappingId: 'm', view: { known: { x: 'paint' } }, moments: { snap: i * 20 + 1, throw: i * 20 + 3, catch: i * 20 + 5 }, passerId: `q${i}`, targetId: `r${i}`, result: 'complete' as const, drawings: [], comments: [], auto: { doubts: [], board: k.board, saw: { snap: i * 20 + 1, throw: i * 20 + 3, catch: i * 20 + 5, targetId: `r${i}`, result: 'complete', ...k.saw } },
    tracks: [[`q${i}`, 34, 34], [`r${i}`, 40, k.x]].map(([id, a, b]) => ({ id, side: k.side, points: Array.from({ length: 81 }, (_, n) => ({ t: i * 20 + n / 10, by: 'ai', ...at(+a + (+b - +a) * Math.min(1, n / 50), 12) })) })), ...k.more })) as unknown as Play[]; return p;
};
describe('What the score says about a catch', () => {
  const same: Board = { score: [6, 0], clock: 300, half: 1, down: 1 }, later: Board = { ...same, clock: 200 };
  it('can measure these plays', () => { const p = team([{ side: 'us', x: 64 }]), i = playInfo(p, p.plays[0]); expect(i.mapped).toBe(true); expect(i.players.find((q) => q.id === 'r0')!.path.at(-1)!.x).toBeCloseTo(64, 0); });
  it('makes a catch in the end zone a drop when nobody scored and the other team has the ball', () => { const p = team([{ side: 'us', x: 64, board: same }, { side: 'them', x: 45, board: later }]); expect(settle(p, 'g').map((q) => q.id)).toEqual(['p0']); expect(p.plays[0].result).toBe('incomplete'); expect(p.plays[0].auto!.saw!.board).toBe(true); expect(byHand(p.plays[0])).toBe(false); expect(settle(p, 'g')).toEqual([]); });
  it('leaves everything else alone', () => {
    const them = { side: 'them' as const, x: 45, board: later };
    for (const l of [[{ side: 'us' as const, x: 64, board: same }, { ...them, board: { ...later, score: [12, 0] as [number, number] } }], [{ side: 'us' as const, x: 50, board: same }, them], [{ side: 'us' as const, x: 64, board: same }, { ...them, side: 'us' as const }], [{ side: 'us' as const, x: 64, board: same }], [{ side: 'us' as const, x: 64 }, them],
      [{ side: 'us' as const, x: 64, board: same, saw: { pull: 5.4, pullerId: 'q1' } }, them], [{ side: 'us' as const, x: 64, board: same, more: { touchdown: true } }, them]]) expect(settle(team(l), 'g')).toEqual([]);
  });
  it('makes a fourth down that would have been good a drop when the other team gets the ball right away', () => {
    const go = (down: number, clock: number) => settle(team([{ side: 'us', x: 50, more: { losX: 30 }, board: { ...same, down } }, { side: 'them', x: 45, board: { ...later, clock } }]), 'g').length; expect(go(4, 290)).toBe(1); expect(go(3, 290)).toBe(0); expect(go(4, 100)).toBe(0);
  });
  it('needs a sure place and a sure next play', () => {
    const us = (x: number, more: object = {}) => ({ side: 'us' as const, x, board: same, ...more }), them = { side: 'them' as const, x: 45, board: later }, n = (...l: Parameters<typeof team>[0]) => settle(team(l), 'g').length;
    expect(n(us(64), them)).toBe(1); expect(n(us(58), them)).toBe(0); expect(n(us(64, { more: { view: { known: {} } } }), them)).toBe(0); expect(n(us(64), { ...them, more: { auto: { doubts: ['teams'], board: later } } as unknown as Partial<Play> })).toBe(0);
    // A fourth down on which the app saw the flag come off, or with a play cut by hand in between, is left alone.
    const fourth = us(50, { more: { losX: 30 }, board: { ...same, down: 4 } }), soon = { ...them, board: { ...later, clock: 290 } }; expect(n(fourth, soon)).toBe(1); expect(n({ ...fourth, saw: { pull: 6, pullerId: 'q1' } }, soon)).toBe(0); expect(n(fourth, { side: 'them', x: 45, more: { auto: undefined } }, soon)).toBe(0);
    // The same team again: the board may only be slow, unless the score is still the same a play later.
    expect(n(us(64), us(50, { board: later }))).toBe(0); expect(n(us(64), us(50, { board: later }), { ...them, board: { ...later, clock: 100 } })).toBe(1); expect(n(us(64), us(50, { board: later }), { ...them, board: { ...later, clock: 100, score: [12, 0] } })).toBe(0);
  });
  it('knows a try after a touchdown, which is no first down', () => {
    const p = team([{ side: 'us', x: 64, board: { score: [0, 0], clock: 320, half: 1 } }, { side: 'us', x: 58, more: { losX: 55, down: 1 }, board: same, saw: { dead: true } }, { side: 'them', x: 45, board: later }]); expect(settle(p, 'g').map((q) => q.id)).toEqual(['p1']); expect(p.plays[1].down).toBeUndefined();
    const q = team([{ side: 'us', x: 64, board: { score: [0, 0], clock: 320, half: 1 } }, { side: 'us', x: 58, more: { losX: 55, down: 2 }, board: { ...same, down: 2 } }, { side: 'them', x: 45, board: later }]); expect(settle(q, 'g')).toEqual([]); expect(q.plays[1].down).toBe(2);
  });
  it('drops a score that was read wrong, and fills in downs without touching what a person wrote', () => {
    const p = team([{ side: 'us', x: 50, board: { score: [6, 0] } }, { side: 'us', x: 50, board: { score: [6, 62] } }, { side: 'us', x: 50, board: { score: [6, 7] } }]); expect([...steady(p.plays).keys()].map((q) => q.id).sort()).toEqual(['p0', 'p2']);
    const q = p.plays[0]; putBoard(q, { down: 2 }); expect([q.down, byHand(q)]).toEqual([2, false]); q.down = 3; putBoard(q, { down: 4 }); expect([q.down, byHand(q)]).toEqual([3, true]);
    // The same number, written by a person before the board was read, is still their work.
    const o = p.plays[2]; o.down = 3; putBoard(o, { down: 3 }); expect(byHand(o)).toBe(true); putBoard(q, { clock: 9 }); expect(q.auto!.board!.score).toEqual([6, 0]);
  });
});
