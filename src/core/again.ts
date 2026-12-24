// Going through a video a second time: which plays the app may replace, and which are someone's work.
import type { Play, Track } from './types';

/** Is everything about the throw still as the app read it? */
export const sameBall = (p: Play) => { const s = p.auto?.saw; return p.result === s?.result && p.targetId === s?.targetId && p.moments.throw === s?.throw && p.moments.catch === s?.catch && (!p.takerId || p.takerId === s?.takerId); };
/** Is the result only what the app read, and has nobody looked at it yet? Then it is shown, but it does not count in any statistics. */
export const unchecked = (p: Play) => !!p.auto?.saw?.result && !p.auto.agreed && sameBall(p) && p.gain === undefined && !p.touchdown && !p.pullerId && p.moments.pull === undefined;
/** Has someone put work into this play? Then the app never replaces or removes it by itself. */
export const byHand = (p: Play) => { const s = p.auto?.saw; return !p.auto || !!p.auto.told || !!p.auto.agreed || (s?.snap !== undefined && p.moments.snap !== s.snap) || !sameBall(p) || !!((p.down && p.down !== p.auto?.board?.down) || p.toGo || p.formation || p.call || p.look || p.gain !== undefined || p.touchdown || p.pullerId || p.missedPullIds?.length || p.moments.pull !== undefined || p.drawings.length || p.comments.length) || p.tracks.some((k) => k.playerId || k.points.some((q) => q.by === 'hand')); };
/** Says who a followed player is, or takes the name off again. Whatever they did in the play stays theirs. */
export function giveName(p: Play, k: Track, playerId?: string) {
  if (playerId) for (const q of p.tracks) if (q !== k && q.playerId === playerId) { nowIs(p, playerId, q.id); q.playerId = undefined; }
  const had = k.playerId ?? k.id; k.playerId = playerId; nowIs(p, had, playerId ?? k.id);
}
/** Whatever this play says about `from` is about `id` now. */
function nowIs(p: Play, from: string, id: string) {
  if (from === id) return; const s = p.auto?.saw, swap = (v?: string) => (v === from ? id : v);
  if (p.passerId === from) p.passerId = id; if (p.targetId === from) p.targetId = id; if (p.takerId === from) p.takerId = id; if (p.pullerId === from) p.pullerId = id; if (s?.targetId === from) s.targetId = id; if (s?.takerId === from) s.takerId = id; if (s?.pullerId === from) s.pullerId = id;
  if (p.missedPullIds?.includes(from)) p.missedPullIds = [...new Set(p.missedPullIds.map((v) => swap(v)!))];
}
/** The play was read again and everybody in it is new. Whoever a person said had the ball is found back by where they were in the picture. */
export function findAgain(p: Play, before: Track[], keep: Track[], made: Track[], /** Whose ball it was before and is now. */ sides: { was: Play['offense']; now: Play['offense'] }, /** Somebody whose side was only guessed this time. */ guessed?: string) {
  const t0 = p.moments.catch ?? p.moments.throw ?? p.moments.snap ?? p.start, spot = (k: Track, t: number) => k.points.reduce<Track['points'][number] | undefined>((b, q) => (Math.abs(q.t - t) < Math.abs((b?.t ?? -9) - t) ? q : b), undefined);
  for (const key of ['targetId', 'takerId', 'pullerId'] as const) {
    const id = p[key], old = id && !keep.some((k) => (k.playerId ?? k.id) === id) ? before.find((k) => (k.playerId ?? k.id) === id) : undefined; if (!old) continue; const at = key === 'pullerId' ? p.moments.pull ?? t0 : t0; let best: string | undefined, near = 0.05;
    for (const k of made) { if (key === 'takerId' && k.id === p.targetId) continue; if (k.id !== guessed && old.side && k.side && (old.side === sides.was) !== (k.side === sides.now)) continue; const l = [-0.6, -0.3, 0, 0.3, 0.6].flatMap((u) => { const a = spot(old, at + u), b = spot(k, at + u); return a && b && Math.abs(a.t - at - u) < 0.2 && Math.abs(b.t - at - u) < 0.2 ? [Math.hypot(a.x - b.x, a.y - b.y)] : []; }), d = l.length ? l.reduce((a, b) => a + b, 0) / l.length : Infinity; if (d < near) { near = d; best = k.id; } }
    p[key] = best;
  }
}
/** `o` turned out to be the same person as `k`. */
export function join(p: Play, k: Track, o: Track) {
  const mine = k.points, name = k.playerId ?? o.playerId; k.points = [...mine, ...o.points.filter((q) => !mine.some((m) => Math.abs(m.t - q.t) < 0.1))].sort((a, b) => a.t - b.t); k.side ??= o.side;
  p.tracks = p.tracks.filter((q) => q !== o); nowIs(p, o.playerId ?? o.id, k.playerId ?? k.id); giveName(p, k, name);
}
/** From `t` on, `k` was somebody else, who gets the new `id`. What the app saw this somebody do goes along. */
export function split(p: Play, k: Track, t: number, id: string) {
  p.tracks.push({ id, side: k.side, color: k.color, points: k.points.filter((q) => q.t > t) }); k.points = k.points.filter((q) => q.t <= t);
  const s = p.auto?.saw, had = k.playerId ?? k.id, after = s?.catch !== undefined && s.catch > t; if (!s || !after) return;
  if (s.takerId === had) s.takerId = id; if (!k.playerId && p.takerId === had) p.takerId = id; if (!k.playerId && s.targetId === had) { if (p.targetId === had) p.targetId = id; s.targetId = id; }
}
const overlap = (a: Play, b: Play) => a.gameId === b.gameId && Math.min(a.end, b.end) - Math.max(a.start, b.start) > 0.5 * Math.min(a.end - a.start, b.end - b.start);

/** The plays with a newly found one added in place of the `old` ones it covers. Null when it covers a play that has to stay. */
export function takeIn(plays: Play[], made: Play, old: Set<string>): Play[] | null {
  const rest = plays.filter((q) => !(overlap(q, made) && old.has(q.id) && !byHand(q))); return rest.some((q) => overlap(q, made)) ? null : [...rest, made];
}
