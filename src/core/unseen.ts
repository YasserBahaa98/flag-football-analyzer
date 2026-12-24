// When a player was not seen in the video, and what the replay shows then: something calm, and marked as not seen.
import type { Sample } from './motion';
import type { Field, Pt, Track } from './types';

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

/** Where a place on the field is in the picture at that moment, 0 to 1 both ways, or null behind the camera. */
export type Look = (p: Pt, t: number) => Pt | null;
/** This far past the edge nobody would be seen, as a share of the picture. How fast somebody can run ahead of the camera, in yards a second. */
const PAST = 0.04, AHEAD = 7.5, TICK = 0.1;

/**
 * Nobody can stand where the camera looks and sees no one. Whoever has left the picture, and whose place it shows later on, must have
 * gone on ahead of it. Says how far along the field, in yards, for each of the `spots`: the least that keeps them out of the picture
 * without running faster than people do. `fixed` says at which ends of the time they were really seen.
 */
function ahead(spots: (Pt & { t: number })[], look: Look, field: Field, fixed: { start: boolean; end: boolean }): number[] {
  const n = spots.length, none = spots.map(() => 0), pic = spots.map((q) => look(q, q.t)), edge = (i: number) => ((fixed.start && spots[i].t - spots[0].t < 0.45) || (fixed.end && spots[n - 1].t - spots[i].t < 0.45) ? 0.03 : 0), side = pic.map((q, i) => (!q ? 0 : q.x < edge(i) ? -1 : q.x > 1 - edge(i) ? 1 : 0)), first = side.findIndex((v) => v !== 0); if (first < 0) return none;
  // Lost in plain sight means hidden behind somebody. Only who was really out of the picture is known to be somewhere else.
  const last = n - 1 - [...side].reverse().findIndex((v) => v !== 0), way = fixed.start ? side[first] : side[last], shown = (q: Pt | null) => !!q && q.x > -PAST && q.x < 1 + PAST && q.y > 0 && q.y < 1;
  const need = spots.map((q, i) => {
    if (!shown(pic[i]) || (fixed.start && i < first) || (fixed.end && i > last)) return 0;
    const on = look({ x: q.x + 1, y: q.y }, q.t), to = on && on.x > pic[i]!.x ? way : -way; let s = 0, p: Pt | null = pic[i];
    while (shown(p) && s < 40) { s += 0.5; const x = q.x + to * s; if (x < 0 || x > field.length) break; p = look({ x, y: q.y }, q.t); } return to * s;
  });
  const to = Math.sign(need.reduce((a, b) => a + b, 0)); if (!to) return none; const out = need.map((v) => Math.max(0, v * to)), T = spots.map((q) => q.t);
  // They have to be under way in time, forwards and backwards. And whoever does not come back stays there.
  for (let i = n - 2; i >= 0; i--) out[i] = Math.max(out[i], out[i + 1] - AHEAD * (T[i + 1] - T[i])); for (let i = 1; i < n; i++) out[i] = Math.max(out[i], out[i - 1] - (fixed.end ? AHEAD * (T[i] - T[i - 1]) : 0));
  if (!fixed.start) for (let i = n - 2; i >= 0; i--) out[i] = Math.max(out[i], out[i + 1]);
  // What they had run already when they were lost, or run just before they are found, counts as well.
  const room = (i: number, k: number) => Math.max(0, AHEAD * Math.abs(T[i] - T[k]) - Math.max(0, to * (spots[i].x - spots[k].x))); return out.map((v, i) => to * Math.min(v, fixed.start ? room(i, 0) : Infinity, fixed.end ? room(i, n - 1) : Infinity));
}
const paced = (l: (Pt & { t: number })[]): Sample[] => l.map((q, i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], T = b.t - a.t || 1, vx = (b.x - a.x) / T, vy = (b.y - a.y) / T; return { ...q, vx, vy, speed: Math.hypot(vx, vy) }; });
/** Moves evenly instead of in jerks: the mean over a short while. The ends stay where they are. */
const even = (v: number[]) => v.map((_, i) => { const k = Math.min(3, i, v.length - 1 - i), l = v.slice(i - k, i + k + 1); return l.reduce((a, b) => a + b, 0) / l.length; });
const between = (l: Sample[], t: number): Pt => { const i = l.findIndex((q) => q.t >= t); if (i < 0) return l[l.length - 1]; if (!i) return l[0]; const a = l[i - 1], b = l[i], k = (t - a.t) / (b.t - a.t || 1); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
/** Moves a stretch nobody saw out of what the camera shows, or leaves it alone when it is out already. */
function moved(l: Sample[], look: Look, field: Field, fixed: { start: boolean; end: boolean }): Sample[] {
  if (l.length < 2 || l[l.length - 1].t - l[0].t < SHORT) return l; const a = l[0].t, T = l[l.length - 1].t - a, n = Math.ceil(T / TICK), spots = Array.from({ length: n + 1 }, (_, i) => { const t = a + (T * i) / n; return { t, ...between(l, t) }; });
  const s = ahead(spots, look, field, fixed); return s.some((v) => Math.abs(v) > 0.3) ? paced(even(s).map((v, i) => ({ ...spots[i], x: v ? Math.max(Math.min(0, spots[i].x), Math.min(Math.max(field.length, spots[i].x), spots[i].x + v)) : spots[i].x }))) : l;
}
/** The same path, but in the gaps between two sightings nobody runs through a place the camera shows empty. */
export function around(path: Sample[], unseen: Span[], look: Look, field: Field): Sample[] {
  const out: Sample[] = []; let i = 0;
  for (const [a, b] of unseen) { const j = path.findIndex((q) => q.t >= a - 0.01), k = path.findIndex((q) => q.t >= b - 0.01); if (a === -Infinity || j < i || k <= j) continue; const l = path.slice(j, k + 1), m = moved(l, look, field, { start: true, end: true }); out.push(...path.slice(i, j), ...(m === l ? l : [l[0], ...m.slice(1)]).slice(0, -1)); i = k; }
  return i ? [...out, ...path.slice(i)] : path;
}

/**
 * Someone who runs out of the picture does not freeze in mid-stride: they slow down within half a second and wait there,
 * and start off the same way when they first appear. With `look`, they also stay out of every place the camera shows without them.
 * `isUnseen` says it is not a sighting.
 */
export function standIn(path: Sample[], from: number, to: number, field: Field, look?: Look): Sample[] {
  if (!path.length) return path;
  const side = (e: Sample, way: 1 | -1, until: number): Sample[] => {
    const out: Sample[] = [], keep = (v: number, max: number, now: number) => Math.max(Math.min(0, now), Math.min(Math.max(max, now), v)); if ((until - e.t) * way < 0.05) return out;
    for (let s = 0.05; s < STOP - 1e-6; s += 0.05) { const k = 1 - s / STOP, d = way * (s - (s * s) / (2 * STOP)); out.push({ t: e.t + way * s, x: keep(e.x + e.vx * d, field.length, e.x), y: keep(e.y + e.vy * d, field.width, e.y), vx: e.vx * k, vy: e.vy * k, speed: e.speed * k }); }
    const l = out[out.length - 1], rest = { x: l.x, y: l.y, vx: 0, vy: 0, speed: 0 }; out.push({ ...rest, t: e.t + way * STOP }); if ((until - e.t) * way > STOP) out.push({ ...rest, t: until }); return out;
  };
  const before = side(path[0], -1, from).reverse(), after = side(path[path.length - 1], 1, to); if (!look) return [...before, ...path, ...after];
  return [...moved([...before, path[0]], look, field, { start: false, end: true }).slice(0, -1), ...path.slice(0, -1), ...moved([path[path.length - 1], ...after], look, field, { start: true, end: false })];
}
/** Up to this far past the line nothing changes; nobody is drawn further out than this. In yards. */
const STEP_OUT = 1, FURTHEST = 3;
/**
 * Whoever runs off the pitch slows down and stops just past the line in the replay, instead of running on into the crowd. How far they
 * really ran after the play is of no use to anybody, and the further out, the more often it was a bystander. Only for drawing, never for numbers.
 */
export function onPitch(path: Sample[], field: Field): Sample[] {
  const one = (v: number, size: number) => { const d = Math.max(-v, v - size); if (d <= STEP_OUT) return { v, k: 1 }; const room = FURTHEST - STEP_OUT, k = Math.exp((STEP_OUT - d) / room), out = FURTHEST - room * k; return { v: v < 0 ? -out : size + out, k }; };
  let any = false; const l = path.map((q) => { const x = one(q.x, field.length), y = one(q.y, field.width); if (x.k === 1 && y.k === 1) return q; any = true; const vx = q.vx * x.k, vy = q.vy * y.k; return { ...q, x: x.v, y: y.v, vx, vy, speed: Math.hypot(vx, vy) }; }); return any ? l : path;
}
/** Where the replay shows this player from the start to the end of the play, seen or not. The numbers of the play come from `path` alone. */
export const everywhere = (i: { play: { start: number; end: number }; look?: Look }, q: { path: Sample[]; shown?: Sample[] }, field: Field) => standIn(q.shown ?? q.path, i.play.start, i.play.end, field, i.look);
