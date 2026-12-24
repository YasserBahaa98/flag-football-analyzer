import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findPlays, pauses, playsIn, settledBy, STRETCH, type Beat } from '../src/auto/plays';

// A made-up film of eleven minutes. Every 40 seconds the ball is snapped and ten people run for five seconds.
let warm = 0;
const LONG = 660, SNAPS = Array.from({ length: 16 }, (_, i) => 20 + i * 40), running = (t: number) => SNAPS.some((s) => t >= s && t < s + 5), beat = (t: number): Beat => ({ t, run: t < warm ? (Math.floor(t / 7) % 3 ? 0.5 : 2.5) : running(t) ? 8 : 0.4, people: 12, cut: false, link: 0.9, pan: 0 });
const seen = { looks: [] as number[], ids: [] as number[], order: [] as string[], slow: 0 };
vi.mock('../src/detect/client', () => ({ getEngine: () => ({ engine: 'gpu' }), hold: () => () => undefined, ready: async () => undefined, place: (_: unknown, p: unknown[]) => p, lookAt: async () => ({ people: [[], []], ms: 1 }) }));
vi.mock('../src/ball/client', () => ({ ballSize: () => [16, 16], BallEye: { open: async () => ({ works: false, log: {}, close: () => undefined }) } }));
vi.mock('../src/auto/reader', () => {
  const g = (t: number) => ({ w: 1, h: 1, d: new Uint8Array(1), t });
  return { jumpReader: () => null, openReader: async () => ({ how: 'test', close: () => undefined, read: async function* (wants: { t: number; big?: boolean; small?: boolean; ai?: boolean }[]) { for (const w of wants) yield { t: w.t, small: w.small && g(w.t), big: w.big && g(w.t), ai: w.ai && [new ArrayBuffer(1), new ArrayBuffer(1)], wait: 0, draw: 0 }; } }) };
});
vi.mock('../src/auto/crew', () => {
  const at = new Map<number, number[]>(), ask = async (q: any) => {
    if (q.type === 'beat') { seen.looks.push(q.t); seen.order.push('look'); return { type: 'beat', ms: 1, beat: beat(q.t) }; }
    if (q.type === 'begin') { seen.ids.push(q.id); at.set(q.id, []); return { type: 'ok' }; } if (q.type === 'frame') { at.get(q.id)!.push(q.t); return { type: 'done', ms: 1 }; }
    const l = at.get(q.id)!, snap = SNAPS.find((s) => s >= l[0] && s <= l[l.length - 1]); if (q.type === 'when') return { type: 'when', ms: 1, at: { from: l[0], to: l[l.length - 1] } };
    seen.order.push('play'); return { type: 'made', ms: 1, out: snap === undefined ? { why: 'calm' } : { made: { start: snap - 2, end: snap + 6, snap, tracks: [], doubts: [] } } };
  };
  return { crewSize: () => 1, Crew: class { size = 1; next() { return { ask }; } close() { /* nothing to close */ } } };
});
const { AutoRun } = await import('../src/auto/run');
beforeEach(() => { seen.looks = []; seen.ids = []; seen.order = []; });
const go = async (duration: number, on?: { from: number; had: { start: number; end: number }[] }, until = Infinity, take: (snap: number) => Promise<void> = async () => undefined) => {
  const made: number[] = [], done: number[] = [], steps: any[] = [], source: any = { aspect: 16 / 9, duration, size: () => [1280, 720], pause: () => undefined };
  const run: InstanceType<typeof AutoRun> = new AutoRun({ source, field: { length: 70, width: 25, endzone: 10 }, size: 5, onStep: (s) => steps.push(s), onPlay: async (m) => { await take(m.snap); made.push(m.snap); }, onDone: async (t) => { done.push(t); if (t >= until) run.cancel(); } });
  const out = await run.run(undefined, on).catch((e: Error) => e.name); return { made, done, steps, out, log: run.log };
};

describe('a long video is worked through in stretches', () => {
  it('finds every play once and in order, and has the first ones long before the end', async () => {
    const r = await go(LONG); expect(r.made).toEqual(SNAPS); expect(r.done.at(-1)).toBe(LONG); expect(r.done.length).toBeGreaterThan(2); expect(new Set(seen.ids).size).toBe(seen.ids.length);
    const before = seen.order.slice(0, seen.order.indexOf('play')).length; expect(before).toBeLessThanOrEqual(STRETCH * 2 + 1); expect(r.log.beats).toHaveLength(LONG * 2); expect(r.log.results).toHaveLength(16);
  });
  it('looks at every moment once and leaves none out', async () => { await go(LONG); const l = seen.looks; expect(l).toHaveLength(LONG * 2); l.forEach((t, i) => expect(t).toBeCloseTo(i / 2, 6)); });
  it('says how far it is without ever going back, and how long it takes once that is known', async () => {
    const { steps } = await go(LONG), all = steps.filter((s) => s.all !== undefined); expect(all.length).toBeGreaterThan(100); for (let i = 1; i < all.length; i++) expect(all[i].all).toBeGreaterThanOrEqual(all[i - 1].all); expect(all.at(-1).all).toBeCloseTo(1, 2); expect(all.at(-1).upTo).toBe(LONG);
    for (const s of all) if (s.upTo <= STRETCH) expect(s.left).toBeUndefined(); else expect(s.left).toBeGreaterThanOrEqual(0);
  });
  it('goes on where it was broken off, and nothing is missing or there twice', async () => {
    const a = await go(LONG, undefined, 1); expect(a.out).toBe('AbortError'); expect(a.done).toHaveLength(1); expect(a.made.length).toBeGreaterThan(2); expect(a.made.length).toBeLessThan(8);
    seen.looks = []; const b = await go(LONG, { from: a.done[0], had: a.made.map((s) => ({ start: s - 2, end: s + 6 })) }); expect([...a.made, ...b.made]).toEqual(SNAPS); expect(Math.min(...seen.looks)).toBeGreaterThan(a.done[0] - 11);
  });
  it('works on while a finished play waits to be taken, and still tells them in order', async () => {
    // Somebody looks at the demo season: the first play is only taken once the whole video has been looked at.
    let open = () => {}; const back = new Promise<void>((r) => { open = r; }), all = go(LONG, undefined, Infinity, async (s) => { if (s === SNAPS[0]) await back; }); while (seen.looks.length < LONG * 2) await new Promise((r) => setTimeout(r, 5)); expect(seen.order.filter((k) => k === 'play').length).toBeGreaterThan(10); open(); const r = await all; expect(r.made).toEqual(SNAPS); expect(r.done.at(-1)).toBe(LONG);
  });
  it('stops when a play cannot be stored, instead of losing it silently', async () => { const r = await go(LONG, undefined, Infinity, async (s) => { if (s === SNAPS[2]) throw new Error('disk full'); }); expect(r.out).toBe('Error'); expect(r.made).toEqual(SNAPS.slice(0, 2)); expect(seen.looks.length).toBeLessThan(LONG * 2); });
  it('builds nothing during a warm-up, and loses nothing by waiting', async () => {
    warm = 400; const r = await go(LONG); warm = 0; expect(r.made).toEqual(SNAPS.filter((s) => s >= 400)); expect(r.log.windows.every((w) => w.start > 380)).toBe(true);
  });
  it('does a short video in one go, as before', async () => { const r = await go(200); expect(r.made).toEqual([20, 60, 100, 140, 180]); expect(r.done).toEqual([200]); expect(r.steps.every((s) => s.all === undefined)).toBe(true); });
});
describe('where to pause', () => {
  it('never leaves a tiny rest at the end', () => { for (const d of [5, 180, 269, 271, 567, 3600, 5000.4]) { const l = pauses(d); expect(l.at(-1)).toBe(d); for (let i = 0; i < l.length; i++) expect(l[i] - (l[i - 1] ?? 0)).toBeGreaterThanOrEqual(Math.min(d, STRETCH / 2) - 1e-9); } expect(pauses(567, 400)).toEqual([567]); });
  it('waits with a play that has only just begun', () => {
    const all = Array.from({ length: 800 }, (_, i) => beat(i / 2)), part = all.filter((b) => b.t < 183), until = settledBy(183, 400); expect(until).toBeLessThan(180); expect(playsIn(part, 0, until, []).every((p) => p.start < until)).toBe(true);
    const whole = findPlays(all).map((p) => p.start), first = playsIn(part, 0, until, []), rest = playsIn(all, until, Infinity, first); expect([...first, ...rest].map((p) => p.start)).toEqual(whole); expect(settledBy(400, 400)).toBe(400);
  });
  it('keeps a second snap that starts while the first stretch of running still lasts', () => {
    // Players run to line up, stand for a moment, and then the ball is snapped, just where the search pauses. The one before may turn out to be nothing.
    const all = Array.from({ length: 800 }, (_, i): Beat => { const t = i / 2, r = (t >= 160.5 && t < 163) || (t >= 166 && t < 171) ? 7 : running(t) && t < 150 ? 8 : 0.4; return { t, run: r, people: 12, cut: false, link: 0.9, pan: 0 }; }), whole = findPlays(all).map((p) => p.start), first = playsIn(all.filter((b) => b.t < 180), 0, 160, []), rest = playsIn(all, 160, Infinity, first); expect(whole.filter((s) => s > 155 && s < 170)).toHaveLength(2); expect([...first, ...rest].map((p) => p.start)).toEqual(whole);
  });
  it('finds a play that moves back over the border once more has been seen', () => {
    const all = Array.from({ length: 700 }, (_, i): Beat => { const t = i / 2, r = t >= 157 && t < 168 ? (t < 161.5 ? 2 : 5.5) : t >= 300 && t < 305 ? 12 : t >= 60 && t < 65 ? 6 : 0.2; return { t, run: r, people: 12, cut: t === 157 || t === 200, link: t === 157 || t === 200 ? 0.02 : 0.95, pan: 0 }; }), whole = findPlays(all).map((p) => p.start), first = playsIn(all.filter((b) => b.t < 180), 0, 160, []), rest = playsIn(all, 160, Infinity, first); expect(whole).toContain(157); expect([...first, ...rest].map((p) => p.start).sort((a, b) => a - b)).toEqual(whole);
  });
  it('never cuts a play short, wherever the search pauses', () => {
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, all: Beat[] = []; let next = 8, over = 0, hard = 10;
    // Plays of 3 to 11 seconds, 4 to 25 seconds apart, some of them in a new shot. The first one is the strongest, as everything is measured against it.
    for (let i = 0; i < 1600; i++) { const t = i / 2, cut = rnd() < 0.02 && t > over; if (t >= next) { over = t + 3 + rnd() * 8; next = over + 4 + rnd() * 21; if (i > 60) hard = 5 + rnd() * 4; } all.push({ t, run: t < over ? hard : rnd() * 0.8, people: 12, cut, link: cut ? 0.05 : 0.9, pan: 0 }); }
    const whole = findPlays(all); expect(whole.length).toBeGreaterThan(20); let seen = 0;
    for (let end = 60; end < 780; end += 1.5) { const until = settledBy(end, 800), got = playsIn(all.filter((b) => b.t < end), 0, until, []); expect(got.map((p) => [p.start, p.end])).toEqual(whole.filter((p) => p.start < until).map((p) => [p.start, p.end])); seen += got.length; }
    expect(seen).toBeGreaterThan(1000);
  });
  it('does not take a play again that moved over the border', () => { const all = Array.from({ length: 400 }, (_, i) => beat(i / 2)), [p] = findPlays(all); expect(playsIn(all, 0, 50, [])).toHaveLength(1); expect(playsIn(all, 0, 50, [{ start: p.start - 1, end: p.end }])).toHaveLength(0); });
});
