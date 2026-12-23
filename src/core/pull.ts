// How a play ended, as far as the app can tell by itself. This is only shown, with a question mark where it is a guess. It is not
// written into the play and never counts in the numbers, until a person has said that it is right.
import { sameBall } from './again';
import type { PlayInfo } from './analyze';
import { ballAt } from './ball';
import { between } from './motion';
import type { Field, Play } from './types';

export type Ending = 'pull' | 'goal';
const seen = new WeakMap<PlayInfo, PlayInfo>();
/** The play with what the app saw of its end filled in: the flag pull, or the runner reaching the end zone first. */
export function withEnding(info: PlayInfo, f: Field): PlayInfo {
  const hit = seen.get(info); if (hit) return hit; const { play: p } = info, s = p.auto?.saw, keep = (v: PlayInfo) => { seen.set(info, v); return v; };
  if (!s || !info.mapped || p.moments.pull !== undefined || p.touchdown || p.pullerId || !sameBall(p) || p.result === 'incomplete') return keep(info);
  const pulled = s.pull !== undefined && s.pullerId ? idOf(p, s.pullerId) : undefined, stop = pulled ? s.pull! : p.end, on = ballAt(info, stop - 1e-3, f)?.by, runner = info.players.find((q) => q.id === on);
  // Where the goal line is has to be known for this.
  if (runner && runner.side === p.offense && p.result === 'complete' && p.moments.catch !== undefined && !p.auto!.doubts.includes('yards')) {
    const goal = p.dir > 0 ? f.length - f.endzone : f.endzone, inside = between(runner.path, p.moments.catch, stop).find((q) => (q.x - goal) * p.dir >= 0.3); if (inside) return keep({ ...info, ending: 'goal', play: { ...p, touchdown: true } });
  }
  if (!pulled || s.dead || !info.players.some((q) => q.id === pulled) || !runner || info.players.find((q) => q.id === pulled)!.side === runner.side) return keep(info);
  return keep({ ...info, ending: 'pull', play: { ...p, pullerId: pulled, moments: { ...p.moments, pull: s.pull } } });
}
const idOf = (p: Play, id: string) => p.tracks.find((k) => k.id === id)?.playerId ?? id;
