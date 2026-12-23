// Going through a video a second time: which plays the app may replace, and which are someone's work.
import type { Play } from './types';

/** Is everything about the throw still as the app read it? */
export const sameBall = (p: Play) => { const s = p.auto?.saw; return p.result === s?.result && p.targetId === s?.targetId && p.moments.throw === s?.throw && p.moments.catch === s?.catch; };
/** Is the result only what the app read, and has nobody looked at it yet? Then it is shown, but it does not count in any statistics. */
export const unchecked = (p: Play) => !!p.auto?.saw?.result && !p.auto.agreed && sameBall(p) && p.gain === undefined && !p.touchdown && !p.pullerId && p.moments.pull === undefined;
/** Has someone put work into this play? Then the app never replaces or removes it by itself. */
export const byHand = (p: Play) => { const s = p.auto?.saw; return !p.auto || !!p.auto.told || !!p.auto.agreed || (s?.snap !== undefined && p.moments.snap !== s.snap) || !sameBall(p) || !!(p.down || p.toGo || p.formation || p.call || p.look || p.gain !== undefined || p.touchdown || p.pullerId || p.missedPullIds?.length || p.moments.pull !== undefined || p.drawings.length || p.comments.length) || p.tracks.some((k) => k.playerId || k.points.some((q) => q.by === 'hand')); };
const overlap = (a: Play, b: Play) => a.gameId === b.gameId && Math.min(a.end, b.end) - Math.max(a.start, b.start) > 0.5 * Math.min(a.end - a.start, b.end - b.start);

/** The plays with a newly found one added in place of the `old` ones it covers. Null when it covers a play that has to stay. */
export function takeIn(plays: Play[], made: Play, old: Set<string>): Play[] | null {
  const rest = plays.filter((q) => !(overlap(q, made) && old.has(q.id) && !byHand(q))); return rest.some((q) => overlap(q, made)) ? null : [...rest, made];
}
