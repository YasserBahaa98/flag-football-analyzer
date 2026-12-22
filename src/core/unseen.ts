// When a player was not seen in the video, and what the replay shows then: something calm, and marked as not seen.
import type { Sample } from './motion';
import type { Field, Track } from './types';

/** From when until when, in seconds. */
export type Span = [number, number];
/** A moment without a sighting is normal; only longer ones are worth telling. */
const SHORT = 0.4, EDGE = 0.3, STOP = 0.5;

/**
 * The stretches in which nobody saw this player: before the first sighting, after the last one, and gaps the app filled in.
 * `line` holds the same points on the field. Plays made before fillings were marked (`old`) are recognised by their
 * places: a filling ran in a perfectly straight line at one speed, which a real sighting never does.
 */
export function unseenSpans(points: Track['points'], line: { t: number; x: number; y: number }[], old: boolean): Span[] {
  if (!points.length) return [];
  const guess = new Set(points.filter((q) => q.by === 'guess').map((q) => q.t));
  if (old && !guess.size && points.every((q) => q.by === 'ai')) for (let i = 1; i < line.length - 1; i++) {
    const [a, b, c] = [line[i - 1], line[i], line[i + 1]], k = (b.t - a.t) / (c.t - a.t);
    if (c.t - a.t < 0.6 && Math.hypot(a.x + (c.x - a.x) * k - b.x, a.y + (c.y - a.y) * k - b.y) < 0.006) guess.add(b.t);
  }
  const seen = points.map((q) => q.t).filter((t) => !guess.has(t)); if (!seen.length) return [[-Infinity, Infinity]];
  const out: Span[] = [[-Infinity, seen[0] - EDGE]];
  for (let i = 1; i < seen.length; i++) if (seen[i] - seen[i - 1] > SHORT && points.some((q) => guess.has(q.t) && q.t > seen[i - 1] && q.t < seen[i])) out.push([seen[i - 1], seen[i]]);
  return [...out, [seen[seen.length - 1] + EDGE, Infinity]];
}
export const isUnseen = (p: { unseen?: Span[] }, t: number) => !!p.unseen?.some(([a, b]) => t > a && t < b);
/** Was there a moment in this stretch when the player was not seen? */
export const missed = (p: { unseen?: Span[] }, from: number, to: number) => !!p.unseen?.some(([a, b]) => Math.min(b, to) - Math.max(a, from) > 0.05);
/** A line cut into the parts where the player was seen and the parts where they were not. */
export function parts<P extends { t: number }>(line: P[], p: { unseen?: Span[] }): { lost: boolean; line: P[] }[] {
  const out: { lost: boolean; line: P[] }[] = []; for (const q of line) { const lost = isUnseen(p, q.t), l = out[out.length - 1]; if (l?.lost === lost) l.line.push(q); else out.push({ lost, line: l ? [l.line[l.line.length - 1], q] : [q] }); } return out;
}

/**
 * Someone who runs out of the picture does not freeze in mid-stride: they slow down within half a second and wait there,
 * and start off the same way when they first appear. Nothing is made up about where they went; `isUnseen` says it is not a sighting.
 */
export function standIn(path: Sample[], from: number, to: number, field: Field): Sample[] {
  if (!path.length) return path;
  const side = (e: Sample, way: 1 | -1, until: number): Sample[] => {
    const out: Sample[] = [], keep = (v: number, max: number, now: number) => Math.max(Math.min(0, now), Math.min(Math.max(max, now), v)); if ((until - e.t) * way < 0.05) return out;
    for (let s = 0.05; s < STOP - 1e-6; s += 0.05) { const k = 1 - s / STOP, d = way * (s - (s * s) / (2 * STOP)); out.push({ t: e.t + way * s, x: keep(e.x + e.vx * d, field.length, e.x), y: keep(e.y + e.vy * d, field.width, e.y), vx: e.vx * k, vy: e.vy * k, speed: e.speed * k }); }
    const l = out[out.length - 1], rest = { x: l.x, y: l.y, vx: 0, vy: 0, speed: 0 }; out.push({ ...rest, t: e.t + way * STOP }); if ((until - e.t) * way > STOP) out.push({ ...rest, t: until }); return out;
  };
  return [...side(path[0], -1, from).reverse(), ...path, ...side(path[path.length - 1], 1, to)];
}
