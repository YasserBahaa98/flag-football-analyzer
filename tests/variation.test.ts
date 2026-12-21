import { describe, expect, it } from 'vitest';
import { playInfo } from '../src/core/analyze';
import { ballAt } from '../src/core/ball';
import { at } from '../src/core/motion';
import { forkTime, whatIf, type Change } from '../src/core/variation';
import { demoProject } from '../src/demo/demo';

const proj = demoProject(), infos = proj.plays.map((p) => playInfo(proj, p)), f = proj.field;
const pass = infos.find((i) => i.play.result === 'complete')!, m = pass.play.moments;
const spot = (id: string, t: number, i = pass) => at(i.players.find((p) => p.id === id)!.path, t, 99)!;
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const mate = pass.players.find((p) => p.side === pass.play.offense && p.id !== pass.play.passerId && p.id !== pass.play.targetId)!;
const change = (o: Partial<Change> = {}): Change => { const t = (m.snap! + m.throw!) / 2, s = spot(mate.id, t); return { base: pass, at: t, moves: { [mate.id]: [{ x: s.x + 3 * pass.play.dir, y: s.y }, { x: s.x + 8 * pass.play.dir, y: 12 }] }, others: 'real', ball: 'real', ...o }; };

describe('What if?', () => {
  it('never changes the real play', () => {
    const before = JSON.stringify(pass); for (const others of ['real', 'stay'] as const) for (const ball of ['real', 'hold', { to: mate.id }] as const) whatIf(change({ others, ball }), f);
    expect(JSON.stringify(pass)).toBe(before);
  });
  it('is the same as the real play until the moment it was paused', () => {
    const c = change({ others: 'stay', ball: { to: mate.id } }), w = whatIf(c, f);
    for (let t = pass.play.start; t < c.at - 0.05; t += 0.05) { for (const p of pass.players) expect(near(spot(p.id, t, w), spot(p.id, t))).toBeLessThan(0.01); const a = ballAt(pass, t, f), b = ballAt(w, t, f); if (a && b) expect(near(a, b)).toBeLessThan(0.01); }
  });
  it('runs a dragged player along the line at a believable speed, to where they were dropped', () => {
    const c = change(), w = whatIf(c, f), p = w.players.find((q) => q.id === mate.id)!, end = c.moves[mate.id][1];
    expect(near(spot(mate.id, w.play.end, w), end)).toBeLessThan(0.3);
    expect(Math.max(...p.path.map((s) => s.speed))).toBeLessThan(10);
    for (const q of pass.players) if (q.id !== mate.id) expect(near(spot(q.id, m.catch!, w), spot(q.id, m.catch!))).toBeLessThan(0.01);
  });
  it('stops everybody else when asked', () => {
    const c = change({ others: 'stay' }), w = whatIf(c, f);
    for (const q of pass.players) if (q.id !== mate.id) expect(near(spot(q.id, w.play.end, w), spot(q.id, c.at))).toBeLessThan(6);
  });
  it('passes to the chosen player where the line ends', () => {
    const w = whatIf(change({ ball: { to: mate.id } }), f), n = w.play.moments;
    expect(n.throw!).toBeGreaterThan(change().at); expect(n.catch!).toBeGreaterThan(n.throw!);
    expect(ballAt(w, n.catch! + 0.1, f)!.by).toBe(mate.id); expect(ballAt(w, w.play.end, f)!.by).toBe(mate.id);
  });
  it('works from any moment of every demo play without gaps or ball jumps', () => {
    let n = 0, worst = 0, broken = 0;
    for (const i of infos) for (let k = 0; k <= 5; k++) for (const others of ['real', 'stay'] as const) for (const q of [i.players[1], i.players[i.players.length - 1]]) for (const ball of ['real', 'hold', { to: i.players.find((p) => p.side === i.play.offense && p.id !== i.play.passerId)!.id }] as const) {
      const t = i.play.start + ((i.play.end - i.play.start) * k) / 5, base = { base: i, at: t, moves: {}, others, ball } as Change, s = spot(q.id, forkTime(base), i), c = { ...base, moves: { [q.id]: [{ x: s.x + 4, y: s.y + 2 }] } }, w = whatIf(c, f), fork = forkTime(c);
      expect(w.play.end).toBeGreaterThan(fork); expect(w.play.end).toBeLessThan(fork + 15.1);
      let last = ballAt(w, fork - 0.1, f);
      for (let u = fork - 0.08; u < w.play.end; u += 0.02) { const b = ballAt(w, u, f); for (const p of w.players) if (!Number.isFinite(at(p.path, u, 99)?.x)) broken++; if (!b && last) broken++; if (b && last && !(w.play.result === 'run' && b.by !== last.by)) { const d = near(b, last); if (d > worst) { worst = d; } } last = b; }
      n++;
    }
    console.log(`what if: ${n} versions, largest ball move in 0.02 s is ${worst.toFixed(2)} yd`);
    expect(broken).toBe(0); expect(worst).toBeLessThan(1.3);
  });
  it('can branch again from inside a version', () => {
    const one = whatIf(change(), f), t = change().at + 0.6, s = spot(mate.id, t, one), two = whatIf({ base: one, at: t, moves: { [mate.id]: [{ x: s.x, y: s.y + 5 }] }, others: 'real', ball: 'real' }, f);
    expect(near(spot(mate.id, t - 0.1, two), spot(mate.id, t - 0.1, one))).toBeLessThan(0.05); expect(near(spot(mate.id, two.play.end, two), { x: s.x, y: s.y + 5 })).toBeLessThan(0.3);
  });
});
