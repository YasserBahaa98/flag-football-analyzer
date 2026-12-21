import { at } from './motion';
import type { PlayInfo } from './analyze';
import type { Field, Pt } from './types';

const G = 10.7; // gravity in yards per second squared

/** Where the ball probably is. Only the tagged moments are known, so this is always an estimate. */
export function ballAt(i: PlayInfo, t: number, f: Field): (Pt & { z: number }) | null {
  const { play: p, los } = i, m = p.moments;
  const pos = (id: string | undefined, time: number) => { const q = i.players.find((k) => k.id === id); return q ? at(q.path, time, 0.6) : null; };
  if (los === null || m.snap === undefined) return null;
  if (t < m.snap) return { x: los, y: f.width / 2, z: 0.2 };
  const passer = pos(p.passerId, t), target = pos(p.targetId, t);
  if (p.result === 'run' || m.throw === undefined) {
    const h = t < m.snap + 0.7 && passer ? passer : target ?? passer;
    return h && { x: h.x, y: h.y, z: 1.1 };
  }
  if (t < m.throw) return passer && { x: passer.x, y: passer.y, z: 1.6 };
  const land = m.catch ?? m.throw + 0.9, from = pos(p.passerId, m.throw), to = pos(p.targetId, land);
  if (!from || !to) return target && m.catch !== undefined && t > m.catch ? { x: target.x, y: target.y, z: 1.1 } : null;
  if (t < land) {
    const T = land - m.throw, k = (t - m.throw) / T, end = m.catch !== undefined ? 1.4 : 0.3;
    return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: 2 + (end - 2) * k + 0.5 * G * T * T * k * (1 - k) };
  }
  if (m.catch === undefined) return { x: to.x, y: to.y, z: 0.15 };
  return target && { x: target.x, y: target.y, z: 1.1 };
}
