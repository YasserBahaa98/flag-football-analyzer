import { at } from './motion';
import type { PlayInfo } from './analyze';
import type { Field, Pt } from './types';

const G = 10.7; // gravity in yards per second squared

/** `by` is who holds the ball. `k` runs 0 to 1 while a pass is in the air. */
export type Ball = Pt & { z: number; by?: string; k?: number };

/** Where the ball probably is. Only the tagged moments are known, so this is always an estimate. */
export function ballAt(i: PlayInfo, t: number, f: Field): Ball | null {
  const { play: p, los } = i, m = p.moments;
  const pos = (id: string | undefined, time: number) => { const q = i.players.find((k) => k.id === id); return q ? at(q.path, time, 0.6) : null; };
  if (los === null || m.snap === undefined) return null;
  if (t < m.snap) return { x: los, y: f.width / 2, z: 0.12 };
  const held = (id: string | undefined, z = 1.1): Ball | null => { const s = pos(id, t); return s && { x: s.x, y: s.y, z, by: id }; };
  const passer = held(p.passerId, 1.3), SNAP = 0.35;
  if (passer && t < m.snap + SNAP) { const k = (t - m.snap) / SNAP; return { x: los + (passer.x - los) * k, y: f.width / 2 + (passer.y - f.width / 2) * k, z: 0.3 + k + 0.5 * k * (1 - k) }; }
  if (p.result === 'run' || m.throw === undefined) return t < m.snap + 0.7 && passer ? passer : held(p.targetId) ?? passer;
  if (t < m.throw) return passer;
  const land = m.catch ?? m.throw + 0.9, taker = p.result === 'interception' ? nearestOpponent(i, p.targetId, land) ?? p.targetId : p.targetId;
  const from = pos(p.passerId, m.throw), to = pos(taker, land);
  if (!from || !to) return m.catch !== undefined && t > m.catch ? held(taker) : null;
  if (t < land) {
    const T = land - m.throw, k = (t - m.throw) / T, end = m.catch !== undefined || p.result === 'interception' ? 1.5 : 0.3;
    return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: 2 + (end - 2) * k + 0.5 * G * T * T * k * (1 - k), k };
  }
  if (p.result === 'interception' || m.catch !== undefined) return held(taker);
  // An incomplete pass skips on a little and stops.
  const s = t - land, d = Math.hypot(to.x - from.x, to.y - from.y) || 1, roll = 1.6 * (1 - Math.exp(-2.2 * s));
  return { x: to.x + ((to.x - from.x) / d) * roll, y: to.y + ((to.y - from.y) / d) * roll, z: 0.12 + 0.45 * Math.abs(Math.sin(s * 6)) * Math.exp(-3 * s) };
}

export function nearestOpponent(i: PlayInfo, id: string | undefined, t: number): string | undefined {
  const me = i.players.find((p) => p.id === id), a = me && at(me.path, t);
  if (!a) return undefined;
  let best: string | undefined, gap = Infinity;
  for (const q of i.players) { const b = q.side !== me!.side && at(q.path, t); if (b && Math.hypot(b.x - a.x, b.y - a.y) < gap) { gap = Math.hypot(b.x - a.x, b.y - a.y); best = q.id; } }
  return best;
}

/** Each receiver's nearest defender right now. `placed` holds players the coach has moved by hand. Empty when too few defenders were followed to be fair. */
export function spaceAt(i: PlayInfo, t: number, placed?: Map<string, Pt>): { id: string; near: string; yards: number }[] {
  const here = i.players.map((p) => ({ p, s: placed?.get(p.id) ?? at(p.path, t) })).filter((q) => q.s);
  const rec = here.filter((q) => q.p.side === i.play.offense && q.p.id !== i.play.passerId), def = here.filter((q) => q.p.side !== i.play.offense);
  if (!rec.length || def.length < rec.length) return [];
  return rec.map(({ p, s }) => {
    const near = def.map((d) => ({ id: d.p.id, g: Math.hypot(d.s!.x - s!.x, d.s!.y - s!.y) })).sort((a, b) => a.g - b.g)[0];
    return { id: p.id, near: near.id, yards: near.g };
  });
}
