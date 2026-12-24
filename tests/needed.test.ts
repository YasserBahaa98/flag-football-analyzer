import { describe, expect, it } from 'vitest';
import { Shot } from '../src/auto/make';
import { back, bend, STILL, type Bend } from '../src/ball/plane';
import { bends, lay, pile, type Picture } from '../src/ball/spots';
import { ASPECT, boxes, draw, END, people, rng, SNAP, type World } from './world';

const w: World = { height: 5, lens: 1.2, lines: true, angle: 0.12, pitch: -0.17, look: (t) => ({ yaw: -0.12 + 0.05 * Math.max(0, t - 2), zoom: 1 + 0.02 * Math.max(0, t - 3) }) }, opt = { size: 5, field: { length: 70, width: 25, endzone: 10 } };
function shot(until = 7.6) { const who = people(1), r = rng(3), s = new Shot(ASPECT); for (let i = 0; i <= until * 10; i++) { const t = i / 10; s.add(t, draw(w, t, 270), boxes(w, who, t, r), i % 3 ? undefined : draw(w, t, 540)); } return s; }

describe('when a play needs the ball', () => {
  it('is from just before the snap until just after the end, and asking first changes nothing', () => {
    const a = shot(), when = a.when(opt); if (!('from' in when)) throw new Error(when.why);
    expect(when.from).toBeGreaterThan(0.2); expect(when.from).toBeLessThan(SNAP - 0.5); expect(when.to).toBeGreaterThan(END); expect(when.to).toBeLessThanOrEqual(7.6);
    expect(a.finish(opt)).toEqual(shot().finish(opt));
  }, 60000);
  it('is never for something too short to be a play', () => { const s = shot(2); expect(s.when(opt)).toEqual({ why: 'short' }); expect(s.finish(opt)).toEqual({ why: 'short' }); }, 60000);
});

describe('three pictures for the ball AI', () => {
  const W = 64, H = 32, pic = (t: number): Picture => { const px = new Int32Array(W * H), r = rng(t + 1); for (let i = 0; i < px.length; i++) px[i] = 0xff000000 | (r() * 0xffffff); return { t, px }; }, right: Bend = [1, 0, 5, 0, 1, 0, 0, 0, 1];
  it('takes the way from the middle picture to each of the others', () => {
    const q = { before: pic(0), now: pic(1), after: pic(2), on: { before: right, after: right } }, [a, b] = bends(q);
    expect(bend(a, 20, 10).x).toBeCloseTo(15); expect(bend(b, 20, 10).x).toBeCloseTo(25); expect(bend(back(a)!, 15, 10).x).toBeCloseTo(20);
    const out = pile(q, W, H), n = W * H, own = new Int32Array(n); expect(out.length).toBe(3 * n); expect(out.slice(n, 2 * n)).toEqual(q.now.px); lay(q.before.px, W, H, a, own, 0); expect(out.slice(0, n)).toEqual(own); lay(q.after.px, W, H, b, own, 0); expect(out.slice(2 * n)).toEqual(own);
  });
  it('uses the middle picture itself where there is no other, or no way to it', () => {
    const q = { before: null, now: pic(1), after: pic(2), on: { before: right, after: null } }; expect(bends(q)).toEqual([STILL, STILL]);
    const out = pile(q, W, H), one = new Int32Array(W * H); lay(q.now.px, W, H, STILL, one, 0); expect(out.slice(0, W * H)).toEqual(one);
  });
});
