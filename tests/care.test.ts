import { describe, expect, it } from 'vitest';
import { Card, failures, gaveUp, mayUseCard, POINTS, sharpness, strike } from '../src/core/care';

/** A clock that only moves when something works or rests. */
const bench = () => { let t = 0, busy = 0, most = 0; const line: Promise<unknown>[] = []; let last: Promise<unknown> = Promise.resolve();
  const rests: number[] = [], locks = { request: (_: string, f: () => Promise<void>) => { const p = last.then(f); last = p.catch(() => undefined); line.push(p); return p; } };
  return { rests, locks, now: () => t, wait: async (ms: number) => { rests.push(ms); t += ms; }, job: (ms: number) => async () => { busy++; most = Math.max(most, busy); await null; t += ms; await null; busy--; return ms; }, most: () => most }; };
const settle = () => new Promise((r) => setTimeout(r, 5));

describe('care for the graphics card', () => {
  it('gives it one piece of work at a time, with a rest after each, whoever asks', async () => {
    const b = bench(), one = new Card(0.25, b), two = new Card(1, b);
    expect(await Promise.all([one.use(b.job(40)), two.use(b.job(60)), one.use(b.job(20))])).toEqual([40, 60, 20]); await settle();
    expect(b.most()).toBe(1); expect(b.rests).toEqual([10, 60, 5]);
  });
  it('rests longer when the card gets much slower, and less again when it recovers', async () => {
    const b = bench(), c = new Card(0.25, b), many = async (ms: number, n: number) => { for (let i = 0; i < n; i++) await c.use(b.job(ms)); await settle(); };
    await many(20, 24); expect(c.ease).toBe(1); await many(60, 48); expect(c.ease).toBe(4); expect(b.rests[b.rests.length - 1]).toBeGreaterThanOrEqual(30); await many(20, 72); expect(c.ease).toBe(1);
  });
  it('does not take a bigger piece of work for a slower card', async () => {
    const b = bench(), c = new Card(0.25, b); for (let i = 0; i < 30; i++) await c.use(b.job(68)); for (let i = 0; i < 90; i++) await c.use(b.job(188), 60000, () => 3); await settle(); expect([c.ease, c.eased]).toEqual([1, 0]);
  });
  it('gives up on a card that does not answer, or was taken away, and sends it nothing more', async () => {
    const b = bench(), c = new Card(0, b); await expect(c.use(() => new Promise(() => undefined), 10)).rejects.toThrow('did not answer');
    let gone!: (i: { reason: string }) => void, sent = 0; c.watch({ lost: new Promise((r) => { gone = r; }) }); const stuck = c.use(() => new Promise(() => undefined)); gone({ reason: 'driver' }); await expect(stuck).rejects.toThrow('taken away'); await expect(c.use(async () => { sent++; })).rejects.toThrow('taken away'); expect(sent).toBe(0);
  });
  it('works without the shared line too, and one failure does not block the next', async () => {
    const b = bench(), c = new Card(0.25, { now: b.now, wait: b.wait, locks: undefined }); await expect(c.use(async () => { throw new Error('no'); })).rejects.toThrow('no'); expect(await c.use(b.job(5))).toBe(5);
  });
  it('limits how many points the replay draws', () => {
    expect(sharpness(800, 450, 2)).toBe(2); expect(sharpness(3840, 2160, 2) ** 2 * 3840 * 2160).toBeLessThanOrEqual(POINTS * 1.001); expect(sharpness(1200, 700, 1)).toBe(1);
  });
  it('counts one driver restart once, and leaves the card alone after the second', () => {
    expect(mayUseCard()).toBe(true); strike(1e6); strike(1e6 + 300); expect(failures()).toBe(1); expect(mayUseCard()).toBe(true); strike(1e6 + 60000); expect(failures()).toBe(2); expect(mayUseCard()).toBe(false);
  });
  it('tells a card that gave up from an AI that does not suit it', async () => {
    const b = bench(), c = new Card(0, b), stuck = await c.use(() => new Promise(() => undefined), 10).catch((e) => e); expect(gaveUp(stuck)).toBe(true);
    c.watch({ lost: Promise.resolve({ reason: 'destroyed' }) }); await settle(); expect(await c.use(b.job(1))).toBe(1); c.watch({ lost: Promise.resolve({ reason: 'driver' }) }); await settle(); expect(gaveUp(await c.use(b.job(1)).catch((e) => e))).toBe(true); expect(gaveUp(new Error('shader-f16 is not supported'))).toBe(false);
  });
});
