// What about the way a game was filmed made it hard for the app, and what to do differently next time.
import type { Play } from './types';

/** So many plays are needed before anything is said about a whole video. */
const ENOUGH = 5;
/** From the snap on, in seconds. After that players leave the picture in every video. */
const EARLY = 5;
export type Advice = { kind: 'cut off' | 'shirts'; /** How many players of those on the field were in the picture, most of the time. */ seen?: number; of?: number };
const middle = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];

/** The share of all players the app saw in the first seconds of a play. What it filled in does not count. */
export function inPicture(p: Play, size: number): number {
  const snap = p.moments.snap ?? p.start, end = Math.min(p.end, snap + EARLY), l: number[] = [];
  for (let t = snap; t < end; t += 0.25) l.push(p.tracks.filter((k) => (k.side || k.off) && k.points.some((q) => q.by === 'ai' && Math.abs(q.t - t) < 0.15)).length); return l.length ? Math.min(1, l.reduce((a, b) => a + b, 0) / l.length / (2 * size)) : 0;
}
/**
 * In videos the app reads well, 87 of 100 players are in the picture in the first seconds and it can nearly always tell the teams apart.
 * In one where it failed, 48 of 100 were, and the teams looked alike in nine plays of ten.
 */
export function advice(plays: Play[], size: number): Advice[] {
  const l = plays.filter((p) => p.auto && p.view && p.tracks.length); if (l.length < ENOUGH) return []; const seen = middle(l.map((p) => inPicture(p, size))), out: Advice[] = [];
  if (seen < 0.7) out.push({ kind: 'cut off', seen: Math.round(seen * 2 * size), of: 2 * size });
  if (l.filter((p) => p.auto!.doubts.includes('teams')).length > l.length * 0.4) out.push({ kind: 'shirts' });
  return out;
}
