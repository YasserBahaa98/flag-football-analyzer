// Who tried for the ball carrier's flag, when, and how it ended. This is what makes a crossing of two players readable in the replay.
import type { PlayInfo } from './analyze';
import { ballAt, course } from './ball';
import { at, type Sample } from './motion';
import type { Field } from './types';
import { isUnseen } from './unseen';

/** `past`: the defender was within reach and the runner went on with the ball. `side` is where the defender was, from the runner's view: 1 is right. */
export type Duel = { t: number; by: string; on: string; kind: 'pull' | 'past'; side: 1 | -1 };
/** Within reach, in yards. Places in the video are good to about half a yard. */
const REACH = 1.6, AFTER = 0.9;
const far = (a: Sample, b: Sample) => Math.hypot(a.x - b.x, a.y - b.y);
/** Who has the ball at the very moment the flag comes off. */
export const runnerAt = (i: PlayInfo, t: number, f: Field) => ballAt(i, t - 1e-3, f)?.by ?? (i.play.result === 'interception' ? undefined : i.play.targetId ?? i.play.passerId);

const known = new WeakMap<PlayInfo, Duel[]>();
export function duels(i: PlayInfo, f: Field): Duel[] {
  const hit = known.get(i); if (hit) return hit;
  const { play: p } = i, m = p.moments, out: Duel[] = [], from = course(i, f)?.got, stop = Math.min(p.end, m.pull ?? Infinity);
  const who = (id: string) => i.players.find((q) => q.id === id)!, spot = (id: string, t: number) => { const q = who(id); return isUnseen(q, t) ? null : at(q.path, t, 0.3); };
  const side = (on: string, by: string, t: number): 1 | -1 => { const a = at(who(on).path, t, 1), b = at(who(by).path, t, 1); if (!a || !b) return 1; const v = a.speed > 0.8 ? a : { vx: p.dir, vy: 0 }; return v.vx * (b.y - a.y) - v.vy * (b.x - a.x) > 0 ? -1 : 1; };
  if (from !== undefined) {
    const near = new Map<string, { t: number; gap: number; on: string }[]>();
    for (let t = from + 0.1; t <= stop + 1e-6; t += 0.05) {
      const on = ballAt(i, t, f)?.by, a = on && spot(on, t); if (!on || !a) continue;
      for (const q of i.players) { const b = q.side !== who(on).side && spot(q.id, t); if (b) near.set(q.id, [...(near.get(q.id) ?? []), { t, gap: far(a, b), on }]); }
    }
    const later = (c: { t: number; gap: number; on: string }, by: string) => { const a = spot(c.on, c.t), b = spot(c.on, c.t + AFTER), d = spot(by, c.t + AFTER); return !!a && !!b && !!d && c.t + AFTER < stop && ballAt(i, c.t + AFTER, f)?.by === c.on && far(a, b) >= 3 && far(b, d) >= c.gap + 0.8; };
    for (const [by, l] of near) {
      const mine: { t: number; gap: number; on: string }[] = [];
      for (const [n, c] of l.entries()) if (c.gap < REACH && l.slice(Math.max(0, n - 10), n + 11).every((q) => q.gap >= c.gap - 1e-9) && later(c, by) && !mine.some((q) => c.t - q.t < 1.2)) mine.push(c);
      // Someone the coach says missed gets it at the closest moment, whatever the places say.
      if (p.missedPullIds?.includes(by) && !mine.length) { const c = l.reduce((a, b) => (b.gap < a.gap ? b : a)); mine.push(c); }
      for (const c of mine) if (!(by === p.pullerId && m.pull !== undefined && m.pull - c.t < 0.8)) out.push({ t: c.t, by, on: c.on, kind: 'past', side: side(c.on, by, c.t) });
    }
  }
  if (m.pull !== undefined) { const on = runnerAt(i, m.pull, f); if (on && i.players.some((q) => q.id === on) && p.pullerId && i.players.some((q) => q.id === p.pullerId)) out.push({ t: m.pull, by: p.pullerId, on, kind: 'pull', side: side(on, p.pullerId, m.pull) }); }
  out.sort((a, b) => a.t - b.t); known.set(i, out); return out;
}

export type Shift = { x: number; y: number };
/** Two people cannot stand in the same place. Where the video's places overlap, both are drawn a little aside, coming and going smoothly. Never more than about half a yard. */
export function apart(paths: Sample[][], from: number, to: number, room = 0.95): (k: number, t: number) => Shift {
  const step = 0.1, n = Math.max(2, Math.ceil((to - from) / step) + 1), off = paths.map(() => Array.from({ length: n }, () => ({ x: 0, y: 0 })));
  for (let i = 0; i < n; i++) {
    const t = from + i * step, p = paths.map((l) => { const s = at(l, t, 99); return s && { x: s.x, y: s.y, vx: s.vx, vy: s.vy }; });
    for (let r = 0; r < 4; r++) for (let a = 0; a < p.length; a++) for (let b = a + 1; b < p.length; b++) {
      const A = p[a], B = p[b]; if (!A || !B) continue; let dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy); if (d >= room * 1.4) continue;
      // Two who run past each other step aside to the left and right of their way. Otherwise they are simply moved apart.
      const vx = B.vx - A.vx, vy = B.vy - A.vy, v = Math.hypot(vx, vy); if (v > 2) { const nx = -vy / v, ny = vx / v, off = dx * nx + dy * ny, k = ((off < 0 ? -room : room) - off) / 2; if (Math.abs(off) < room) { A.x -= nx * k; A.y -= ny * k; B.x += nx * k; B.y += ny * k; } continue; }
      if (d >= room) continue; if (d < 0.05) { dx = 0; dy = 1; d = 1; const k = room / 2; A.y -= k; B.y += k; continue; }
      const k = (room - d) / 2 / d; A.x -= dx * k; A.y -= dy * k; B.x += dx * k; B.y += dy * k;
    }
    p.forEach((q, k) => { const s = q && at(paths[k], t, 99); if (q && s) { const x = q.x - s.x, y = q.y - s.y, l = Math.hypot(x, y), w = l > 0.6 ? 0.6 / l : 1; off[k][i] = { x: x * w, y: y * w }; } });
  }
  const w = [0.06, 0.24, 0.4, 0.24, 0.06], calm = off.map((l) => l.map((_, i) => { const o = { x: 0, y: 0 }; w.forEach((v, j) => { const q = l[Math.max(0, Math.min(n - 1, i + j - 2))]; o.x += q.x * v; o.y += q.y * v; }); return o; }));
  return (k, t) => { const f = Math.max(0, Math.min(n - 1.001, (t - from) / step)), i = Math.floor(f), u = f - i, a = calm[k][i], b = calm[k][i + 1]; return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }; };
}
