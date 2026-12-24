// Turns the flights of the ball into football: who snapped, who threw, who caught, and when.
import { at, type Sample } from '../core/motion';
import type { Pt } from '../core/types';
import { goesOn, kinked, pieces, type Flight } from './flight';
import { solveN } from './view';

/** Someone in the play, with where they were on the ground (yards from the camera). */
export type Hand = { line: Sample[]; offence: boolean; /** How well they were seen: 0 is seen, 1 is hidden behind somebody, 2 is outside the picture. Without it, always seen. */ lost?: (t: number) => 0 | 1 | 2 };
/** Yards added for every second the catch comes after the ball was last seen. */
const LATE = 0.2;
/** What it adds, in yards, when somebody who throws or catches was hidden or outside the picture just then. */
const UNSEEN = [0, 0.2, 1];
/** What the ball tells about a play. The people are numbers in the list that was given. */
export type BallRead = { /** The throw fits so well that it need not be checked. */ sure?: boolean; /** The snap was seen flying to the one who threw. */ known?: boolean; snap?: number; /** The snap itself was seen flying. */ saw: boolean; passer?: number; throw?: number; catch?: number; target?: number; /** Who caught an intercepted pass. */ taker?: number; result?: 'complete' | 'interception' | 'incomplete'; /** The "throw" only fell to the ground right beside the passer. */ slipped?: boolean };
/** One flight between two people. `cost` is about how far, in yards, the ball strays from a real throw between them. */
export type Leg = { start: number; land: number; by: number; to: number; cost: number; flight: Flight; /** Who tipped it on the way. */ tip?: number; /** Where and when it came down on the grass. */ fell?: { at: Pt; land: number } };

const G = 10.7;
const here = (h: Hand, t: number) => at(h.line, t, 0.6);

/**
 * How well a flight fits as a throw from `a` at `t0` to `b` at `t1`. Both places are known, so the ball's distance is known all
 * the way, and with it its height at every spot: only the right two people give a curve that falls the way things fall.
 */
function fits(f: Flight, a: Pt, b: Pt, t0: number, t1: number, height: number): { off: number; up: number; down: number } {
  const T = t1 - t0, z: number[][] = []; let side = 0;
  for (const d of f.dots) {
    const u = (d.t - t0) / T, x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, far = Math.hypot(x, y); let w = d.a - Math.atan2(x, y); if (w > Math.PI) w -= 2 * Math.PI; if (w < -Math.PI) w += 2 * Math.PI;
    side += Math.min(4, (w * far) ** 2); z.push([d.t - t0, height + far * Math.tan(d.e) + (G / 2) * (d.t - t0) * (d.t - t1)]);
  }
  // Without its fall the height runs in a straight line from one pair of hands to the other.
  const n = z.length, mt = z.reduce((s, q) => s + q[0], 0) / n, mz = z.reduce((s, q) => s + q[1], 0) / n, tt = z.reduce((s, q) => s + (q[0] - mt) ** 2, 0), k = z.reduce((s, q) => s + (q[0] - mt) * (q[1] - mz), 0) / (tt || 1), up = mz - k * mt, down = mz + k * (T - mt);
  const bend = z.reduce((s, q) => s + Math.min(4, (q[1] - up - k * q[0]) ** 2), 0); return { off: Math.sqrt((side + bend) / n), up, down };
}
/** Hands are between the knees and well above the head. */
const reach = (z: number, low: number, high: number) => (z < low ? low - z : z > high ? z - high : 0);

/** A high pass leaves the picture at the top, or passes behind a score board, and is seen as two halves. How long it may be away, in seconds. */
const AWAY = 3.2;
/** Two halves as one flight. Whether they are one is decided by the curve: a single throw between two people has to fit both. */
export function whole(found: Flight[]): Flight[] {
  const out: Flight[] = [], good = found.filter((f) => f.score > 4.5);
  for (const a of good) for (const b of good) if (a !== b && b.from > a.to + 0.1 && b.from < a.to + AWAY && a.score + b.score > 13 && (b.from < a.to + 0.5 || (a.score > 8 && b.score > 8))) out.push({ from: a.from, to: b.to, dots: [...a.dots, ...b.dots], score: a.score + b.score, speed: (a.speed + b.speed) / 2, halves: [a, b] });
  return out;
}

/** Every pair of people a flight fits, best first. Only the offence throws; but whoever tipped a ball, `from`, may be anybody. */
export function legsOf(f: Flight, people: Hand[], height: number, from?: number): Leg[] {
  // The more of a flight was seen, the further its curve can be trusted beyond both ends.
  const l: Leg[] = [], out = f.score > 14 ? 0.55 : 0.33;
  people.forEach((p, by) => people.forEach((q, to) => {
    if (by === to || (from === undefined ? !p.offence : by !== from)) return; let best: Leg | null = null;
    for (let d0 = 0; d0 <= out; d0 += 0.06) for (let d1 = 0; d1 <= out; d1 += 0.06) {
      const start = f.from - d0, land = f.to + d1, a = here(p, start), b = here(q, land); if (!a || !b) continue; const far = Math.hypot(b.x - a.x, b.y - a.y), v = far / (land - start); if (far < 2 || v > 32 || v < 4) continue;
      const { off, up, down } = fits(f, a, b, start, land, height), cost = off + reach(up, 0.1, 2.6) * 0.7 + reach(down, 0.1, 3) * 0.7 + d0 * 0.5 + d1 * LATE + UNSEEN[p.lost?.(start) ?? 0] + UNSEEN[q.lost?.(land) ?? 0] + Math.max(0, v - 24) * 0.05;
      if (!best || cost < best.cost) best = { start, land, by, to, cost, flight: f };
    }
    if (best && best.cost < 1.3) l.push(best);
  }));
  return l.sort((a, b) => a.cost - b.cost);
}

/** Where a ball goes that `by` lets go at `start`, worked out from its curve alone: `at` is where it comes down and `land` when. */
export type Free = { by: number; start: number; land: number; at: Pt; off: number; speed: number; /** How high it was when it was last seen. */ low: number };
export function freeFall(f: Flight, people: Hand[], by: number, height: number): Free | null {
  let best: Free | null = null;
  for (let d0 = 0; d0 <= 0.25; d0 += 0.05) {
    const start = f.from - d0, a = here(people[by], start); if (!a) continue;
    // Unknown: how high the hand was, and the speed in three directions. Every spot says which line of sight the ball was on.
    const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), b = [0, 0, 0, 0], rows: { r: number[]; z: number }[] = [];
    for (const d of f.dots) {
      const s = d.t - start, sx = Math.sin(d.a), cx = Math.cos(d.a), e = Math.tan(d.e);
      rows.push({ r: [0, cx * s, -sx * s, 0], z: -(a.x * cx - a.y * sx) });
      rows.push({ r: [1, -e * sx * s, -e * cx * s, s], z: height + (G / 2) * s * s + e * (a.x * sx + a.y * cx) });
    }
    // A throw leaves the hand at about this height.
    rows.push({ r: [3, 0, 0, 0], z: 3 * 1.9 });
    for (const { r, z } of rows) for (let i = 0; i < 4; i++) { b[i] += r[i] * z; for (let k = 0; k < 4; k++) A[i][k] += r[i] * r[k]; } for (let i = 0; i < 4; i++) A[i][i] += 1e-6;
    const u = solveN(A, b); if (!u) continue; const [z0, vx, vy, vz] = u, off = Math.sqrt(rows.reduce((n, { r, z }) => n + Math.min(4, (r.reduce((m, q, i) => m + q * u[i], 0) - z) ** 2), 0) / f.dots.length), root = vz * vz + 2 * G * (z0 - 0.15), speed = Math.hypot(vx, vy); if (root < 0) continue;
    const T = (vz + Math.sqrt(root)) / G, s = f.to - start, low = z0 + vz * s - (G / 2) * s * s; if (!best || off < best.off) best = { by, start, land: start + T, at: { x: a.x + vx * T, y: a.y + vy * T }, off, speed, low };
  }
  return best;
}

/** What it costs, in yards, to say that a ball was tipped or bounced: most are not. */
const TURNED = 0.2;
/** How low a ball that comes down on the grass has to be when it is last seen, in yards. */
const LOW = 1.2;
/** A pass that is this far from fitting whoever is there, in yards, was not in their hands. */
const HARDLY = 0.45;
/**
 * Passes that turned sharply on their way. A ball that comes down with nobody there and jumps up again has touched the grass. One that
 * turns beside somebody was tipped: then it comes down in other hands, or on the grass after all.
 */
export function turned(found: Flight[], people: Hand[], height: number): Leg[] {
  const out: Leg[] = [], pairs = found.flatMap((f): [Flight, Flight][] => { const k = kinked(f); return [...(k ? [k] : []), ...found.filter((g) => g !== f && goesOn(f, g)).map((g): [Flight, Flight] => [f, g])]; });
  for (const [f, g] of pairs) {
    // A few spots in the arms of whoever caught it fit any fall.
    if (g.score < 5 || f.score + g.score < 13) continue; const flight: Flight = { from: f.from, to: g.to, dots: [...f.dots, ...g.dots], score: f.score + g.score, speed: (f.speed + g.speed) / 2, halves: [f, g] };
    const near = (at: Pt, t: number, by: number) => { let to = -1, d = Infinity; people.forEach((p, i) => { const a = p.offence && i !== by ? here(p, t) : null, q = a ? Math.hypot(a.x - at.x, a.y - at.y) : Infinity; if (q < d) { d = q; to = i; } }); return { to, d }; };
    const legs = legsOf(f, people, height).filter((l) => l.land < g.from + 0.1);
    for (const l of legs.slice(0, 6)) {
      const q = freeFall(g, people, l.to, height), down = q && q.off < 0.4 && q.speed < 20 && q.low < LOW ? q : null;
      // Whoever has it in their hands and loses it dropped it there and then.
      if (down) { const n = near(down.at, down.land, l.by); if (n.to >= 0) out.push({ ...l, land: people[l.to].offence ? l.land : down.land, to: people[l.to].offence ? l.to : n.to, tip: l.to, cost: l.cost + q!.off * 0.5 + TURNED, flight, fell: { at: down.at, land: down.land } }); }
      for (const c of legsOf(g, people, height, l.to).slice(0, 3)) if (c.to !== l.by) out.push({ ...l, land: c.land, to: c.to, tip: l.to, cost: (l.cost + c.cost) / 2 + TURNED + (down ? 0.3 : 0), flight });
    }
    // Nobody there where it turned, at best somebody whom it hardly fits: it came down on the grass and jumped up again.
    if (!legs.some((l) => l.cost < HARDLY) && f.score > 9) people.forEach((p, by) => {
      if (!p.offence) return; const q = freeFall(f, people, by, height); if (!q || q.off > 0.35 || q.speed < 5 || q.speed > 30 || (q.low > LOW && q.land - f.to > 0.25) || Math.abs(q.land - g.from) > 0.25) return;
      const n = near(q.at, q.land, by); if (n.to >= 0) out.push({ start: q.start, land: q.land, by, to: n.to, cost: q.off + TURNED + UNSEEN[p.lost?.(q.start) ?? 0], flight, fell: { at: q.at, land: q.land } });
    });
  }
  return out;
}

/** A flight this strong is worth nothing either way; and how much every yard off a real throw takes away. */
const EVEN = 5.5, YARD = 5;
/** What it costs to say that the ball changed hands unseen: handed over by two people who met, or somehow else. */
const HANDED = 5, LOST = 8;
/** Nearly every play has a pass, so the first one after the snap needs less to be believed. */
const LIKELY = 3;
/** Defenders stand right beside the receivers but catch only one pass in twenty or so. */
const RARE = 3;
/**
 * Who has just intercepted a pass turns round and runs the other way, this many yards in a second. Somebody who was beaten to the ball
 * goes after the receiver. If he only ran past, the receiver beside him still goes forward.
 */
const BACK = 3.5;
function returns(p: Hand, people: Hand[], land: number, down: Pt): boolean {
  const gone = (q: Hand) => { const a = here(q, land + 0.5), b = here(q, land + 1.5); return a && b ? (b.x - a.x) * down.x + (b.y - a.y) * down.y : 0; }; if (gone(p) >= -BACK) return false;
  const me = here(p, land); let near = 4, rival: Hand | undefined; for (const q of people) { const c = q.offence && me ? here(q, land) : null, d = c ? Math.hypot(c.x - me!.x, c.y - me!.y) : Infinity; if (d < near) { near = d; rival = q; } }
  return !rival || gone(rival) <= 1;
}
/**
 * The course of the ball: the snap flies to whoever throws next, and only who caught the last one can throw. Of all chains of
 * flights that obey this, the one with the most behind it wins. Empty when nothing in the pictures is good enough.
 * The snap and a quick pass right after it are two flights, not one that the passer tipped.
 */
export function course(found: Flight[], people: Hand[], o: { snap: number; end: number; height: number; /** Which way the offence goes. */ down: Pt }): Leg[] {
  const some = found.filter((f) => f.from > o.snap - 0.8 && f.to < o.end + 0.3).slice(0, 8), legs = [...some, ...whole(some)].flatMap((f) => legsOf(f, people, o.height)).concat(turned(some, people, o.height).filter((l) => l.tip === undefined || !people[l.tip].offence || l.start > o.snap + 0.4)).sort((a, b) => a.start - b.start);
  // The snap is expected: right after the start, a few yards back. It is short, so it cannot be as strong as a long pass.
  const worth = (l: Leg) => Math.min(l.flight.score, 24) + (isSnap(l, people, o.snap, o.down) ? 4 : 0) - (people[l.to].offence || returns(people[l.to], people, l.land, o.down) ? 0 : RARE) - EVEN - l.cost * YARD;
  const met = new Map<string, boolean>(), meet = (a: number, b: number, from: number, to: number) => { const k = `${a},${b},${from},${to}`; let m = met.get(k); if (m === undefined) { m = false; for (let t = from; t <= to && !m; t += 0.1) { const p = here(people[a], t), q = here(people[b], t); m = !!p && !!q && Math.hypot(p.x - q.x, p.y - q.y) < 2; } met.set(k, m); } return m; };
  const swap = (a: number, q: Leg, from: number) => (a === q.by ? 0 : meet(a, q.by, from, q.start) ? HANDED : LOST);
  let best: { w: number; l: Leg[] } = { w: 0, l: [] };
  const go = (from: number, holder: number | null, w: number, l: Leg[]) => {
    if (w > best.w) best = { w, l: [...l] }; if (l.length === 4) return;
    for (let i = from; i < legs.length; i++) { const q = legs[i]; const last = l[l.length - 1]; if (last && (q.start < last.land + 0.1 || shares(q.flight, last.flight))) continue; const first = !isSnap(q, people, o.snap, o.down) && q.start > o.snap + 0.4 && !l.some((k) => !isSnap(k, people, o.snap, o.down)), g = worth(q) + (first ? LIKELY : 0) - (holder === null ? 0 : swap(holder, q, last.land)); if (g < -2) continue; l.push(q); if (people[q.to].offence && !q.fell) go(i + 1, q.to, w + g, l); else if (w + g > best.w) best = { w: w + g, l: [...l] }; l.pop(); }
  };
  go(0, null, 0, []); return best.l;
}
const shares = (a: Flight, b: Flight) => a.dots.some((d) => b.dots.includes(d));
const backOf = (l: Leg, people: Hand[], down: Pt) => { const a = here(people[l.by], l.start), b = here(people[l.to], l.land); return a && b ? (a.x - b.x) * down.x + (a.y - b.y) * down.y : 0; };
const isSnap = (l: Leg, people: Hand[], snap: number, down: Pt) => Math.abs(l.start - snap) < 0.7 && l.land - l.start < 1.3 && people[l.to].offence && backOf(l, people, down) > 2;
/** Who an intercepted pass was for: the teammate next to whom the interceptor stood, closer than any other defender. */
function meant(l: Leg, people: Hand[]): number | undefined {
  const c = here(people[l.to], l.land)!, gap = (p: Pt | null, q: Pt | null) => (p && q ? Math.hypot(p.x - q.x, p.y - q.y) : Infinity); let best: number | undefined, near = Infinity;
  people.forEach((p, i) => { if (!p.offence || i === l.by) return; const a = here(p, l.land), d = gap(a, c), other = Math.min(...people.map((q, k) => (q.offence || k === l.to ? Infinity : gap(here(q, l.land), a)))), g = d + (other < d ? 20 : 0); if (g < near) { near = g; best = i; } }); return best;
}
/** The hands let go a moment after the ball leaves the ground. */
const LIFT = 0.05;

/** Does the ball fly off whoever it reached, right away, and come down on the grass? Then nobody caught it. */
function dropped(found: Flight[], people: Hand[], l: Leg, height: number): boolean {
  return found.some((f) => { if (shares(l.flight, f) || f.score < 9 || f.from < l.land - 0.1 || f.from > l.land + 0.45) return false; const q = freeFall(f, people, l.to, height); return !!q && q.off < 0.5 && q.speed < 20 && q.low < 0.9; });
}
/**
 * Did the ball only slip out of the hand? Then it comes down right there: hardly sideways, never rising, and below the hands and knees
 * of the passer when it was last seen. A flat pass straight at a high camera looks much the same, so this is only asked when no teammate caught it.
 */
export function slips(f: Flight, by: Hand, t: number, height: number): boolean {
  const p = here(by, t), l = f.dots, a = l[0], z = l[l.length - 1]; if (!p) return false; const far = Math.hypot(p.x, p.y), up = l.map((d) => height + far * Math.tan(d.e));
  return Math.abs(z.a - a.a) * far < 1.5 && Math.max(...up) < up[0] + 0.3 && up[0] < 3 && up[up.length - 1] < 0.4;
}
/** A flight without anybody at its end has to be stronger to be believed. */
const LOOSE = 10;
/** A throw that strays further than this from a real one, in yards, may be between other people. */
const SHAKY = 0.6;

export function readBall(seen: Flight[], people: Hand[], o: { snap: number; end: number; height: number; down: Pt; /** Where the ball lies before the snap. */ line?: Pt; /** Who seems to have taken the snap, from how people stand. */ passer?: number; /** Also try the parts of a flight that turns more than once, such as a throw that is dropped and rolls away. */ cut?: boolean }): BallRead {
  const found = o.cut ? seen.flatMap((f) => [f, ...pieces(f)]) : seen, legs = course(found, people, o), snap = legs[0] && isSnap(legs[0], people, o.snap, o.down) ? legs[0] : undefined, rest = legs.slice(snap ? 1 : 0);
  // One pass forward is allowed, and it has to leave from behind the line. Whatever the ball does after that is not the pass.
  const past = (l: Leg) => { const a = o.line && here(people[l.by], l.start); return a ? (a.x - o.line!.x) * o.down.x + (a.y - o.line!.y) * o.down.y : 0; }, main = [...rest].reverse().find((l) => past(l) < 1.5) ?? rest[0];
  const known = !!snap && !!main && snap.to === main.by, sure = known && rest.length === 1 && main!.tip === undefined && !main!.fell && main!.cost < SHAKY && !found.some((f) => !shares(main!.flight, f) && !shares(snap!.flight, f) && f.score > main!.flight.score * 0.7 && f.from > snap!.land && f.to < o.end && (f.to < main!.start || f.from > main!.land + 0.5));
  const start = snap ? snap.start - LIFT : legs[0] && legs[0].start < o.snap + 0.2 ? legs[0].start - 0.5 : undefined;
  if (!main) {
    // A strong throw that fits nobody at its end came down where nobody was. Only believed when the ball was seen coming down.
    const passer = snap?.to ?? o.passer, l = passer === undefined ? [] : found.filter((f) => f.score > LOOSE && f.from > (snap?.land ?? o.snap + 0.3) && f.to < o.end + 1).map((f) => freeFall(f, people, passer, o.height)).filter((q): q is Free => !!q && q.off < 0.4 && q.speed > 5 && q.speed < 30 && q.low < 2.2 && q.land - q.start < 4), miss = l[0];
    if (!miss) return { saw: !!snap, known: !!snap || undefined, snap: start, passer: snap?.to };
    let target: number | undefined, near = Infinity; people.forEach((p, i) => { const a = p.offence && i !== passer ? here(p, Math.min(miss.land, o.end)) : null, d = a ? Math.hypot(a.x - miss.at.x, a.y - miss.at.y) : Infinity; if (d < near) { near = d; target = i; } });
    return { saw: !!snap, known: !!snap, sure: false, snap: start, passer, throw: miss.start, catch: miss.land, target, result: 'incomplete' };
  }
  if (main.fell || dropped(found, people, main, o.height)) return { saw: !!snap, known, sure, snap: start, passer: main.by, throw: main.start, catch: main.land, target: people[main.to].offence ? main.to : meant(main, people), result: 'incomplete' };
  return { saw: !!snap, known, sure, snap: start, passer: main.by, throw: main.start, catch: main.land, target: people[main.to].offence ? main.to : meant(main, people), taker: people[main.to].offence ? undefined : main.to, result: people[main.to].offence ? 'complete' : 'interception', slipped: (!people[main.to].offence && slips(main.flight, people[main.by], main.start, o.height)) || undefined };
}
