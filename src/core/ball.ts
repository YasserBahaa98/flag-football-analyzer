import { pathsOf, type PlayInfo } from './analyze';
import { at } from './motion';
import { centreFor, readSnap, type Snap, type Stand } from './snap';
import type { Field, Project, Pt } from './types';

const G = 10.7; // gravity in yards per second squared

/** `by` is who holds the ball. `k` runs 0 to 1 while a pass is in the air. */
export type Ball = Pt & { z: number; by?: string; k?: number };

/** The app does not see throws. Most have left the quarterback's hand about this long after the snap, so without a marked throw the ball is not shown any longer than this. */
export const HOLD = 2.5;
const TOSS = 19; // how fast a snap or an ordinary pass flies, in yards per second
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), far = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
/** Where a player is. Someone who comes into the picture a moment later stands where they were first seen; after leaving it they are not followed any further. */
const pos = (i: PlayInfo, id: string | undefined, t: number, before = 1.2, after = 0.35) => { const p = i.players.find((k) => k.id === id), q = p?.shown ?? p?.path; return q?.length && t > q[0].t - before && t < q[q.length - 1].t + after ? at(q, t, Math.max(before, after)) : null; };

/** The moments the ball follows. A catch that was marked without its throw gets a throw at an ordinary speed (`thrown` is then a guess). */
export type Course = { spot: Pt; centre?: string; got: number; thrown?: number; land?: number; /** When and until when the ball is handed over in a run. */ hand?: [number, number] };
const courses = new WeakMap<PlayInfo, Course | null>();
export function course(i: PlayInfo, f: Field): Course | null {
  const hit = courses.get(i); if (hit !== undefined) return hit;
  const c = work(i, f); courses.set(i, c); return c;
}
function work(i: PlayInfo, f: Field): Course | null {
  const { play: p, los } = i, m = p.moments, snap = m.snap; if (los === null || snap === undefined) return null;
  // The ball lies in front of the centre: whoever of the offence stands at the line, right in front of the player who takes the snap.
  const stands = i.players.map((q): Stand & { id: string; at: Pt | null } => { const a = at(q.path, snap, 0.7), r = a ? i.rel(a) : { depth: 99, right: 99 }; return { id: q.id, at: a, d: r.depth, r: r.right, go: 0, side: q.side === p.offense ? 'offence' : 'defence' }; }), taker = pos(i, p.passerId, snap);
  const who = taker ? stands.findIndex((q) => q.id === p.passerId) : -1; if (who >= 0 && !stands[who].at) Object.assign(stands[who], { d: i.rel(taker!).depth, r: i.rel(taker!).right });
  const over = stands[(who < 0 ? readSnap(stands, 0).centre : centreFor(stands, who, 0)) ?? -1];
  const middle = { x: los, y: p.view?.at.y ?? f.width / 2 }, spot = !over ? middle : far(over.at!, middle) < 1.3 ? middle : { x: over.at!.x + p.dir * 0.5, y: over.at!.y };
  const early = taker && pos(i, p.passerId, snap + 0.5), got = snap + (early ? clamp(far(early, spot) / TOSS, 0.2, 0.8) : 0.35), c: Course = { spot, centre: over?.id, got };
  if (p.result === 'run') {
    // Handed over where the two come closest to each other. If they never meet, it was a short toss.
    if (p.targetId && p.targetId !== p.passerId && taker) { let best = got + 0.1, gap = Infinity; for (let t = got + 0.1; t < Math.min(got + 2, p.end); t += 0.05) { const a = pos(i, p.passerId, t), b = pos(i, p.targetId, t), d = a && b ? far(a, b) + (t - got) * 0.4 : Infinity; if (d < gap) { gap = d; best = t; } } c.hand = [best, best + clamp(gap / TOSS, 0.12, 0.8)]; }
  } else if (m.throw !== undefined) c.thrown = m.throw;
  else if (m.catch !== undefined && p.targetId) { const a = pos(i, p.passerId, m.catch - 1), b = pos(i, p.targetId, m.catch, 1.2, 1); if (a && b) c.thrown = Math.max(got + 0.1, m.catch - 0.35 - far(a, b) / TOSS); if (c.thrown! >= m.catch) c.thrown = undefined; }
  if (c.thrown !== undefined) c.land = m.catch ?? c.thrown + 0.9;
  return c;
}

/** Where the ball probably is. Only the marked moments are known, so this is always an estimate. Null when there is nothing to go by; `ballGone` says why. */
export function ballAt(i: PlayInfo, t: number, f: Field): Ball | null {
  const { play: p } = i, m = p.moments, c = course(i, f); if (!c) return null;
  if (t < m.snap!) return { ...c.spot, z: 0.12 };
  const held = (id: string | undefined, z = 1.1): Ball | null => { const s = pos(i, id, t); return s && { x: s.x, y: s.y, z, by: id }; };
  const passer = held(p.passerId, 1.3);
  if (t < c.got) { if (!passer) return null; const k = (t - m.snap!) / (c.got - m.snap!); return { x: c.spot.x + (passer.x - c.spot.x) * k, y: c.spot.y + (passer.y - c.spot.y) * k, z: 0.3 + k + 0.5 * k * (1 - k) }; }
  if (p.result === 'run') {
    if (!c.hand) return p.targetId ? held(p.targetId) : passer; if (t < c.hand[0]) return passer; const to = held(p.targetId); if (t >= c.hand[1] || !passer || !to) return to;
    const k = (t - c.hand[0]) / (c.hand[1] - c.hand[0]); return { x: passer.x + (to.x - passer.x) * k, y: passer.y + (to.y - passer.y) * k, z: 1.3 - 0.2 * k + 0.4 * k * (1 - k) };
  }
  if (c.thrown === undefined) {
    if (m.catch !== undefined && t >= m.catch) return held(p.targetId);
    // Once the ball was looked for and no throw was seen, it most likely never left the passer's hands.
    return p.result === 'sack' || p.auto?.saw || t < m.snap! + HOLD ? passer : null;
  }
  if (t < c.thrown) return passer;
  const land = c.land!, taker = p.result === 'interception' ? interceptor(i, land) ?? p.targetId : p.targetId, caught = p.result !== 'incomplete' && (m.catch !== undefined || p.result === 'interception' || p.result === 'complete');
  const from = pos(i, p.passerId, c.thrown, 1.2, 1.5), to = pos(i, taker, land, 1.2, 1);
  if (!from || !to) return caught && t >= land ? held(taker) : null;
  if (t < land) {
    const T = land - c.thrown, k = (t - c.thrown) / T, end = caught ? 1.5 : 0.3;
    return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: 2 + (end - 2) * k + 0.5 * G * T * T * k * (1 - k), k };
  }
  if (caught) return held(taker);
  // An incomplete pass skips on a little and stops.
  const s = t - land, d = far(to, from) || 1, roll = 1.6 * (1 - Math.exp(-2.2 * s));
  return { x: to.x + ((to.x - from.x) / d) * roll, y: to.y + ((to.y - from.y) / d) * roll, z: 0.12 + 0.45 * Math.abs(Math.sin(s * 6)) * Math.exp(-3 * s) };
}

/** Why the ball is not shown at this moment: nobody known to take the snap, no throw marked, nobody known to be thrown to, or its holder out of the picture. */
export type Gone = 'snap' | 'throw' | 'target' | 'away';
export function ballGone(i: PlayInfo, t: number, f: Field): Gone | null {
  const { play: p } = i, m = p.moments, c = course(i, f); if (!c || t < m.snap! || ballAt(i, t, f)) return null;
  if (!i.players.some((q) => q.id === p.passerId) && !(m.catch !== undefined && t >= m.catch)) return 'snap';
  if (c.thrown === undefined && p.result !== 'run' && p.result !== 'sack' && !p.auto?.saw && t >= m.snap! + HOLD) return 'throw';
  return c.thrown !== undefined && t >= c.thrown && !i.players.some((q) => q.id === p.targetId) ? 'target' : 'away';
}

/** Who intercepted the pass: the one the app saw the ball fly to, or else the defender next to the receiver it was meant for. */
export function interceptor(i: PlayInfo, land: number): string | undefined {
  const p = i.play, s = p.auto?.saw, id = p.takerId ?? s?.takerId, same = !!p.takerId || (p.result === s?.result && p.moments.throw === s?.throw && p.moments.catch === s?.catch);
  // Whoever the pass was meant for says nothing about who caught it. But it has to be somebody of the other team who is there.
  return id && same && i.players.some((q) => q.id === id && id !== p.passerId && q.side !== p.offense && at(q.path, land)) ? id : nearestOpponent(i, p.targetId, land);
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

/** Plays made before the snap was read this way get their passer looked at again, from the stored paths alone. A passer who was named, or a play whose throw was marked, is left as it is. */
export function mendPassers(proj: Project) {
  for (const play of proj.plays) {
    if (!play.auto || play.auto.ball) continue; play.auto.ball = 1;
    const m = play.moments, own = play.tracks.find((k) => k.id === play.passerId); if (m.snap === undefined || m.throw !== undefined || m.catch !== undefined || play.targetId || (play.passerId && (!own || own.playerId))) continue;
    const l = (pathsOf(proj, play) ?? []).filter((q) => q.track.side), first = Math.min(...l.map((q) => q.path[0].t)), fast = l.map((q) => at(q.path, m.snap!, 0.7)?.speed ?? 0).sort((a, b) => a - b)[l.length >> 1];
    const seen = l.flatMap(({ track, path }) => { const a = at(path, m.snap!, 0.7), b = at(path, m.snap! + 1, 0.7) ?? a; return a && b ? [{ track, stand: { d: a.x * play.dir, r: a.y, go: (b.x - a.x) * play.dir, drift: Math.abs(b.y - a.y), side: track.side === play.offense ? 'offence' as const : 'defence' as const } }] : []; });
    const front = seen.filter((q) => q.stand.side === 'offence').map((q) => q.stand.d).sort((a, b) => b - a).slice(0, 3); if (front.length < 3) continue;
    const both = play.auto.doubts.includes('teams') && play.auto.doubts.includes('way'), r = first > m.snap - 0.25 && fast > 2 ? { sure: false } as Snap : readSnap(seen.map((q) => q.stand), front.reduce((a, b) => a + b, 0) / 3 + 0.3), who = r.taker === undefined ? undefined : seen[r.taker].track;
    play.passerId = who?.id; if (who && !who.playerId) who.side = play.offense; if (!r.sure || both) play.auto.doubts = [...new Set([...play.auto.doubts, 'passer' as const])];
  }
}
