// Works out what happened from positions on the ground: when the ball was snapped, who is playing,
// which way the offence is going, the two teams, and who took the snap.
import { at, smooth, type Sample } from '../core/motion';
import { readSnap } from '../core/snap';
import type { Pt } from '../core/types';
import { comeback } from './comeback';
import { follows, ownColor, tip, type Path } from './people';

export type Actor = { path: Path; line: Sample[]; team: 0 | 1; sure: number; color?: [number, number, number] };
export type Reading = {
  snap: number; end: number; actors: Actor[]; offence: 0 | 1; passer?: number;
  /** Unit vector on the ground pointing the way the offence is going, and the point the ball was snapped from. */
  down: Pt; ball: Pt; colors: ([number, number, number] | undefined)[];
  sure: { snap: boolean; passer: boolean; teams: boolean; way: boolean; people: boolean };
  /** How much faster people move after the snap than before it. A real play starts from a standstill; walking to a huddle does not. */
  burst: number; pace: number; reach: number;
};
const med = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const mid = (l: Pt[]): Pt => ({ x: med(l.map((p) => p.x)), y: med(l.map((p) => p.y)) });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;

/** Difference in hue alone. Grey, black and white all count as the same, and so does a paler version of one colour:
 *  sleeves and grass behind a small, far-away player water it down. */
const hueGap = (a?: number[], b?: number[]) => {
  if (!a || !b) return 0; const h = (c: number[]) => { const m = (c[0] + c[1] + c[2]) / 3 || 1; return [(c[0] - c[1]) / m, (c[1] - c[2]) / m]; }, [p, q] = [h(a), h(b)];
  const pale = (u: number[], v: number[]) => { const k = Math.min(1, Math.max(0.5, (u[0] * v[0] + u[1] * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1))); return Math.hypot(u[0] - v[0] * k, u[1] - v[1] * k); }; return Math.min(pale(p, q), pale(q, p));
};
/** How different two shirts are, on the scale of colorGap. Brightness counts for a third: one shirt gets lighter and darker with
 *  shade, white sleeves and numbers, while its colour stays. Black against white is still far apart. */
export const shirtGap = (a: number[], b: number[]) => { const l = (a[0] + a[1] + a[2] - b[0] - b[1] - b[2]) / 3; return Math.hypot(...[0, 1, 2].map((k) => a[k] - b[k] - l * (2 / 3))) / 255; };

/** Which of two shirts this is: 0, 1, or undefined when it lies between them or is something else. Hue and brightness-free colour both count, so a washed-out shirt far away still tells. */
function whose(c: number[], c0: number[], c1: number[]): 0 | 1 | undefined {
  const flat = (q: number[]) => { const l = ((q[0] + q[1] + q[2]) / 3) * (2 / 3); return q.map((v) => (v - l) / 255); }, hue = (q: number[]) => { const m = (q[0] + q[1] + q[2]) / 3 || 1; return [(q[0] - q[1]) / m, (q[1] - q[2]) / m]; };
  const along = (p: number[], a: number[], b: number[]) => { let n = 0, d = 0; p.forEach((v, k) => { n += (v - a[k]) * (b[k] - a[k]); d += (b[k] - a[k]) ** 2; }); return { u: d ? n / d : 0.5, d: Math.sqrt(d) }; };
  const x = along(flat(c), flat(c0), flat(c1)), y = along(hue(c), hue(c0), hue(c1)), u = y.d > 0.2 ? (x.u + y.u) / 2 : x.u;
  // In the sun or close to the camera a shirt has more of its colour than it usually shows: further out in the same direction, not off to the side.
  const over = Math.max(-x.u, x.u - 1, 0), near = Math.min(shirtGap(c, c0), shirtGap(c, c1)), strong = y.d > 0.2 && over > 0 && over < 1.5 && near ** 2 - (over * x.d) ** 2 < (0.6 * x.d) ** 2;
  return Math.abs(u - 0.5) < 0.06 || (near > x.d && !strong) ? undefined : u < 0.5 ? 0 : 1;
}

/** The shirt someone wore around the snap. Later on, two people who cross may swap places in what was followed. */
const shirtAt = (p: Path, t: number): [number, number, number] | undefined => { const l = p.pts.filter((q) => q.color && q.t > t - 1 && q.t < t + 1.5).map((q) => q.color!); return l.length > 3 ? [med(l.map((c) => c[0])), med(l.map((c) => c[1])), med(l.map((c) => c[2]))] : p.color; };

/** When the running is really over, in steps. Around a catch most people slow down for a moment, and then one runs on with a few
 *  after him. A replay that stops there misses the best part, so the play goes on while at least two people still sprint. */
function lastRun(speeds: number[][], b: number): number {
  const n = speeds[0].length, fast = (i: number) => speeds.filter((s) => s[i] > 3.4).length >= 2; let end = b;
  for (let i = b; i < n && i - end < 20; i++) { let k = 0; for (let j = i; j < Math.min(n, i + 6); j++) if (fast(j)) k++; if (k >= 5) end = i + 5; }
  return Math.min(n, end);
}

/** A camera that turns faster than this, in radians a second, follows a ball in the air. */
const RACES = 0.35;
/** And no ball is in the air for longer than this, in steps of a tenth of a second. */
const ALOFT = 35;
/** `across` is the direction of the yard lines when paint shows it; `size` is the most players a side. */
export function readPlay(paths: Path[], from: number, to: number, opt: { across?: number; /** Paint runs this way or square to it, but which is not known. */ square?: number; /** The sidelines, as distances from the camera along `across`. */ pitch?: { across: Pt; near: number; far: number }; size: number; width: number; height: number; lens: number; /** Was this place on the ground in the picture then? */ inView?: (g: Pt, t: number) => boolean; /** How fast the camera turns then, in radians a second. */ turn?: (t: number) => number; /** Fills the time someone was away. */ bridge?: (p: Path) => Path }): Reading | null {
  const all = paths.filter((p) => p.pts[p.pts.length - 1].t - p.pts[0].t > 1).map((path) => ({ path, line: smooth(path.pts.map((q) => ({ t: q.t, ...q.g }))) }));
  /** How shaky a place that far from a camera that low is, in yards. */
  const shaky = (q: Pt) => ((q.x * q.x + q.y * q.y) / (opt.lens * opt.height)) * 0.0035;
  // Coaches, substitutes and spectators stand past the sidelines. Whoever is nearly always out there is not in the play.
  if (opt.pitch) { const { across: a, near, far } = opt.pitch, off = (q: Pt) => { const v = q.x * a.x + q.y * a.y; return Math.max(near - v, v - far); }; for (let i = all.length; i-- > 0;) { const l = all[i].line, m = l[l.length >> 1]; if (l.filter((q) => off(q) > 0.4 + Math.min(1.2, shaky(m) * 0.5)).length > l.length * 0.8) all.splice(i, 1); } }
  if (all.length < 6) return null;
  // How many people are running at each moment, leaving out jitter.
  const step = 0.1, n = Math.floor((to - from) / step), speeds = all.map((a) => Array.from({ length: n }, (_, i) => at(a.line, from + i * step, 0.05)?.speed ?? 0).map((v) => (v < 1.2 + shaky(a.line[a.line.length >> 1]) * 1.5 ? 0 : v)));
  const runs = speeds.map((s) => s.filter((v) => v > 2.6).length * step), movers = all.map((_, i) => i).filter((i) => runs[i] > 0.5); if (movers.length < 4) return null;
  const busy = Array.from({ length: n }, (_, i) => movers.filter((m) => speeds[m][i] > 2.6).length), smoothBusy = busy.map((_, i) => { const l = busy.slice(Math.max(0, i - 2), i + 3); return l.reduce((a, b) => a + b, 0) / l.length; });
  // The play is the stretch with the most running in its first three seconds. After a long pass a few people can jog about for longer than the play took.
  // A camera that zooms in on the passer leaves most people out, so then it counts how many of those left still run. And while it races after a
  // long throw hardly anybody can be seen, but the ball is in the air: the play is on, and goes on for a moment, because then comes the catch.
  const sees = Array.from({ length: n }, (_, i) => { const t = from + i * step; return all.filter((a) => a.path.pts.some((p) => p.score > 0 && Math.abs(p.t - t) < 0.1)).length; }), most = Math.max(...sees);
  const races = Array.from({ length: n }, (_, i) => !!opt.turn && sees[i] < most * 0.75 && [-2, -1, 0, 1, 2].reduce((a, k) => a + opt.turn!(from + (i + k) * step), 0) / 5 > RACES), few = (i: number) => (sees[i] < most * 0.6 && smoothBusy[i] >= 1.6 && smoothBusy[i] >= sees[i] * 0.35);
  const peak = Math.max(...smoothBusy), level = Math.max(2, peak * 0.4); let best = { a: 0, b: 0, s: 0 };
  for (let i = 0; i < n;) { if (smoothBusy[i] < level) { i++; continue; } let j = i, s = 0, gap = 0, air = 0; for (; j < n && gap < (sees[j] < most * 0.5 ? 14 : 8); j++) { if (smoothBusy[j] >= level) { gap = air = 0; if (j - i < 30) s += smoothBusy[j]; } else if (races[j] && air++ < ALOFT) gap = -5; else if (few(j)) gap = 0; else gap++; } if (s > best.s) best = { a: i, b: Math.min(n - 1, j - Math.max(0, gap)), s }; i = j + 1; }
  // The snap is when that stretch began: walk back to where people were last standing.
  let i = best.a; while (i > 0 && movers.filter((m) => speeds[m][i] > 1.5).length > Math.max(2, movers.length * 0.22)) i--;
  const calm = Array.from({ length: Math.min(8, i) }, (_, k) => smoothBusy[i - 1 - k]).every((v) => v < level * 0.6), snap = from + i * step, end = Math.min(to, from + lastRun(movers.map((m) => speeds[m]), best.b) * step + 0.3), t1 = Math.min(end, snap + 1.8);
  // Centre of the action, then who is close enough to it to be a player.
  const here = (l: Sample[], t: number) => at(l, t, 0.7), core = movers.map((m) => here(all[m].line, snap + 0.2)).filter((q): q is Sample => !!q); if (core.length < 3) return null;
  let ball: Pt = mid(core);
  // Which way? Yard lines tell us the axis; otherwise everyone's first steps do, because receivers and defenders both go downfield.
  const steps = movers.map((m) => { const a = here(all[m].line, snap), b = here(all[m].line, t1); return a && b ? { x: b.x - a.x, y: b.y - a.y } : null; }).filter((q): q is Pt => !!q && Math.hypot(q.x, q.y) > 2);
  let axis: Pt; if (opt.across !== undefined) axis = { x: -Math.sin(opt.across), y: Math.cos(opt.across) };
  else { let c = 0, s = 0; for (const q of steps) { const a = 2 * Math.atan2(q.y, q.x), w = Math.min(6, Math.hypot(q.x, q.y)); c += w * Math.cos(a); s += w * Math.sin(a); } /* a side view means the field usually runs left to right */ const W = steps.reduce((a, q) => a + Math.min(6, Math.hypot(q.x, q.y)), 0); c += 6 + W * 0.7; const a = Math.atan2(s, c) / 2; axis = { x: Math.cos(a), y: Math.sin(a) };
    if (opt.square !== undefined) { const q = opt.square + Math.round((a - opt.square) / (Math.PI / 2)) * (Math.PI / 2); axis = { x: Math.cos(q), y: Math.sin(q) }; } }
  const push = steps.reduce((a, q) => a + Math.sign(dot(q, axis)) * Math.min(5, Math.abs(dot(q, axis))), 0), total = steps.reduce((a, q) => a + Math.min(5, Math.abs(dot(q, axis))), 0), way = push >= 0 ? 1 : -1, down = { x: axis.x * way, y: axis.y * way }, side = { x: -down.y, y: down.x };
  // The camera leaves people behind in a long play. Whoever stood there at the snap and was seen for a while after it took part.
  const long = Math.max(1, Math.min(4, end - snap));
  const placed = all.map((a, k) => { const s = here(a.line, snap + 0.1), p = s && { d: (s.x - ball.x) * down.x + (s.y - ball.y) * down.y, r: (s.x - ball.x) * side.x + (s.y - ball.y) * side.y }; const live = a.line.filter((q) => q.t >= snap - 0.3 && q.t <= end), moved = live.length ? Math.max(...live.map((q) => Math.hypot(q.x - live[0].x, q.y - live[0].y))) : 0, share = live.length * step / long; return { ...a, k, p, color: shirtAt(a.path, snap), moved, share, noise: s ? shaky(s) : 9 }; }), cand = placed.filter((a) => a.p && Math.abs(a.p.d) < 22 && Math.abs(a.p.r) < opt.width * 0.75 && a.share > 0.3
    // Someone who hardly moves only counts near the ball: a quarterback or centre. Out wide it is a coach, a referee or a substitute.
    && (a.moved > 3 + a.noise * 1.6 || (a.moved > 1 + a.noise * 1.6 && Math.abs(a.p.r) < 7 && Math.abs(a.p.d) < 9) || (a.share > 0.6 && Math.abs(a.p.r) < 4.5 && a.p.d < 1 && a.p.d > -15)));
  // Referees and coaches wear something few others here do, and rarely run far. Only the hue counts, because shade changes brightness.
  const alike = (a: (typeof cand)[0]) => cand.filter((b) => b !== a && hueGap(a.color, b.color) < 0.2).length, odd = new Map(cand.map((a) => [a, cand.length >= 8 && ((alike(a) < 2 && a.moved < 3 + a.noise) || (!alike(a) && a.moved < 9)) ? 1.6 : 0]));
  for (let i = cand.length; i-- > 0 && cand.length > 8;) if (odd.get(cand[i])) cand.splice(i, 1);
  // A referee walks along the sideline and never sets foot inside; a receiver out wide does within a step or two.
  const outside = (a: (typeof placed)[0]) => { if (!opt.pitch) return false; const { across: c, near, far } = opt.pitch, l = a.line.filter((q) => q.t < snap + 4), inn = l.map((q) => { const v = q.x * c.x + q.y * c.y; return Math.min(v - near, far - v); }).sort((x, y) => x - y); return inn.length > 5 && inn[inn.length >> 1] < 0 && inn[Math.floor(inn.length * 0.95)] < 0.6; };
  // Too many? Keep those nearest the action who were there throughout. A quarterback may hardly move, so running counts only a little.
  const worth = (a: (typeof cand)[0]) => Math.min(a.moved - a.noise, 4) * 0.45 + Math.min(1, a.share) * 3 - Math.max(0, Math.hypot(a.p!.d * (a.p!.d < 0 && Math.abs(a.p!.r) < 5 ? 0.35 : 0.75), a.p!.r) - 4) * 0.42 - (odd.get(a) ?? 0) - (outside(a) ? 2.5 : 0); let players = cand.sort((a, b) => worth(b) - worth(a)).slice(0, opt.size * 2); if (players.length < Math.max(6, opt.size)) return null;
  ball = { x: ball.x, y: ball.y };
  // Two teams by shirt colour, unless both wear nearly the same.
  // Every pair of players is tried as the two examples to start from, so one odd shirt cannot spoil it.
  let cols = players.map((p) => p.color ?? [128, 128, 128]), c0 = cols[0], c1 = cols[0], least = Infinity;
  for (let a = 0; a < cols.length; a++) for (let b = a + 1; b < cols.length; b++) {
    let p = cols[a], q = cols[b], g: boolean[] = []; for (let it = 0; it < 6; it++) { g = cols.map((c) => shirtGap(c, p) <= shirtGap(c, q)); const mean = (w: boolean, was: typeof p) => { const l = cols.filter((_, i) => g[i] === w); return l.length ? [0, 1, 2].map((k) => l.reduce((s, c) => s + c[k], 0) / l.length) as typeof p : was; }; p = mean(true, p); q = mean(false, q); }
    const n = g.filter(Boolean).length, off = cols.reduce((s, c) => s + Math.min(shirtGap(c, p), shirtGap(c, q)) ** 2, 0) * (Math.min(n, cols.length - n) < cols.length * 0.33 ? 4 : 1); if (off < least) { least = off; c0 = p; c1 = q; }
  }
  const count = (w: boolean) => cols.filter((c) => (shirtGap(c, c0) <= shirtGap(c, c1)) === w).length, apart = shirtGap(c0, c1), within = cols.reduce((a, c) => a + Math.min(shirtGap(c, c0), shirtGap(c, c1)), 0) / cols.length, clear = apart > 0.11 && within < apart * 0.42 && Math.min(count(true), count(false)) >= cols.length * 0.33;
  let deep = players.map((p) => p.p!.d), team: (0 | 1)[], cut = 0, sureTeams = clear, shirts: (0 | 1)[] = []; const likely = new Map<(typeof cand)[0], number>(); let close = false;
  // Best line of scrimmage: the split along the field that puts even numbers, and the same shirts, on each side.
  const order = [...deep].sort((a, b) => a - b); let bestCut = { s: -1e9, x: 0, agree: 0 };
  for (let k = 1; k < order.length; k++) { const x = (order[k - 1] + order[k]) / 2, back = deep.filter((d) => d < x).length, even = -Math.abs(back - (order.length - back)) * 0.9, room = Math.min(2.5, order[k] - order[k - 1]); let same = 0, agree = 0; if (clear) { const m = players.reduce((a, _, i) => a + ((deep[i] < x) === (shirtGap(cols[i], c0) <= shirtGap(cols[i], c1)) ? 1 : -1), 0); same = Math.abs(m) * 0.9; agree = Math.abs(m) / players.length; } const s = even + room + same; if (s > bestCut.s) bestCut = { s, x, agree }; }
  // The defence has to stand beyond the ball, so shirts are only believed when they fit that.
  cut = bestCut.x; if (clear && bestCut.agree < 0.75) sureTeams = false;
  // Known shirts tell more: nobody has more than so many players, so a referee makes room for whoever was passed over for standing
  // still, such as a quarterback or a deep defender. They must stand on their own side of the line and no wider than the play itself.
  if (sureTeams) {
    const wears = (c?: number[]) => { if (!c) return undefined; const p = shirtGap(c, c0) ** 2, q = shirtGap(c, c1) ** 2, u = (p - q) / apart ** 2; /* -1 is one shirt, 1 the other */ return Math.abs(u) < 0.25 || Math.min(p, q) > apart ** 2 ? undefined : u < 0; }, wide = players.filter((p) => p.moved > 3 + p.noise).map((p) => p.p!.r), lo = Math.min(...wide), hi = Math.max(...wide);
    const back = players.reduce((n, _, i) => n + ((deep[i] < cut) === (shirtGap(cols[i], c0) <= shirtGap(cols[i], c1)) ? 1 : -1), 0) > 0;
    // A washed-out shirt between the two counts for the side they line up on. Being on the wrong side makes a player less likely,
    // and so does turning up only after the snap: that is often somebody already counted, lost and found again.
    const past = (a: (typeof placed)[0]) => (back ? 1 : -1) * (wears(a.color) ? 1 : -1) * (a.p!.d - cut), own = new Map(placed.flatMap((a) => (a.p ? [[a, wears(a.color) ?? a.p.d < cut === back] as const] : []))), late = (a: (typeof placed)[0]) => a.path.pts[0].t > snap + 0.2, fits = (a: (typeof placed)[0]) => worth(a) - (late(a) ? 3 : 0) - (outside(a) ? 2 : 0) - (wears(a.color) === undefined ? 1 : Math.min(3, Math.max(0, past(a) - 1) * 0.5));
    const pool = placed.filter((a) => a.p && (cand.includes(a) || (a.share > 0.15 && !late(a) && a.p.r > lo && a.p.r < hi && Math.abs(a.p.d - cut) < 16 && a.p.d < cut === (own.get(a) === back))));
    players = [true, false].flatMap((w) => pool.filter((a) => own.get(a) === w).sort((a, b) => fits(b) - fits(a)).slice(0, opt.size));
    // One person lost and found again is still one player.
    players = players.map((p) => { let q = p; for (;;) { const next = placed.filter((b) => !players.includes(b) && wears(b.color) === wears(p.color) && follows(q.path, b.path)).sort((a, b) => a.path.pts[0].t - b.path.pts[0].t)[0]; if (!next) return q; const path = { ...q.path, pts: [...q.path.pts, ...next.path.pts] }; own.set(q = { ...q, path, line: smooth(path.pts.map((z) => ({ t: z.t, ...z.g }))) }, own.get(p)!); } }); cols = players.map((p) => p.color ?? [128, 128, 128]); deep = players.map((p) => p.p!.d); shirts = players.map((p) => (own.get(p) ? 0 : 1)); players.forEach((p) => likely.set(p, fits(p)));
    // Somebody left out who fits a team nearly as well as its weakest player? Then the choice between them was a guess.
    const used = new Set(players.flatMap((p) => p.path.pts)); close = [true, false].some((w) => { const least = Math.min(...players.filter((p) => own.get(p) === w).map(fits)); return placed.some((a) => a.p && own.get(a) === w && a.share > 0.15 && Math.abs(a.p.d - cut) < 16 && Math.abs(a.p.r) < opt.width * 0.75 && !a.path.pts.some((q) => used.has(q)) && fits(a) > least - 1.5); });
  }
  else close = cand.length > opt.size * 2 && worth(cand[opt.size * 2]) > worth(cand[opt.size * 2 - 1]) - 1.5;
  if (sureTeams) team = shirts;
  // Bunched up at the goal line the two teams overlap. Very clear shirts still tell them apart, but who attacks stays a doubt.
  else team = clear && within < apart * 0.33 ? cols.map((c) => (shirtGap(c, c0) <= shirtGap(c, c1) ? 0 : 1)) : deep.map((d) => (d < cut ? 0 : 1));
  // The offence starts on the side of the line the play moves away from.
  const start = (g: 0 | 1) => { const l = deep.filter((_, i) => team[i] === g); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0; }, offence: 0 | 1 = start(0) <= start(1) ? 0 : 1; if (Math.abs(start(0) - start(1)) < 1.5) sureTeams = false;
  if (players.filter((_, i) => team[i] === 0).length < 2 || players.filter((_, i) => team[i] === 1).length < 2) return null;
  const off = players.map((_, i) => i).filter((i) => team[i] === offence), front = off.map((i) => deep[i]).sort((a, b) => b - a), los = front.length >= 3 ? (front[0] + front[1] + front[2]) / 3 + 0.3 : cut;
  // The ball starts in front of whoever stands deepest behind the middle: usually the quarterback.
  const near = off.filter((i) => deep[i] > los - 2.2), r = med(near.map((i) => players[i].p!.r)), behind = (d: number, x: number) => d < los - 1.2 && d > los - 12 && Math.abs(x - r) < 9;
  // Nobody there? Look again for someone standing still right behind the line, who was passed over for hardly moving.
  if (near.length > 1 && players.length < opt.size * 2 && !off.some((i) => behind(deep[i], players[i].p!.r) && !odd.get(players[i]))) {
    const still = all.map((a, k) => { const s = here(a.line, snap + 0.1); return { ...a, k, s, d: s ? (s.x - ball.x) * down.x + (s.y - ball.y) * down.y : 0, r: s ? (s.x - ball.x) * side.x + (s.y - ball.y) * side.y : 99, color: shirtAt(a.path, snap), share: a.line.filter((q) => q.t >= snap - 0.3 && q.t <= end).length * step / long }; })
      .filter((a) => a.s && a.share > 0.3 && Math.abs(a.r - r) < 5 && behind(a.d, a.r) && !players.some((p) => p.k === a.k) && players.filter((p) => hueGap(p.color, a.color) < 0.2).length > 1).sort((a, b) => Math.abs(a.r - r) - Math.abs(b.r - r))[0];
    if (still) { players.push({ path: still.path, line: still.line, k: still.k, color: still.color, p: { d: still.d, r: still.r }, moved: 0, share: still.share, noise: shaky(still.s!) }); deep.push(still.d); team.push(offence); off.push(players.length - 1); odd.set(players[players.length - 1], 0); }
  }
  // Better no quarterback than a referee.
  const back = off.filter((i) => behind(deep[i], players[i].p!.r) && !odd.get(players[i])).sort((a, b) => (deep[a] + Math.abs(players[a].p!.r - r) * 0.35) - (deep[b] + Math.abs(players[b].p!.r - r) * 0.35)); let qb: number | undefined = back[0];
  // Two people behind the line? The ball goes to the nearer one, as long as somebody stands well in front of them to snap it.
  for (const i of back) if (deep[i] > deep[qb] + 1.5 && deep[i] < los - 2.1 && off.some((j) => deep[j] > deep[i] + 2.1 && Math.abs(players[j].p!.r - players[i].p!.r) < 5)) qb = i;
  // A second look from where everyone stands: only when it clearly names the same person is the passer more than a guess.
  const later = players.map((p) => { const s = here(p.line, snap + 1); return s ? { d: (s.x - ball.x) * down.x + (s.y - ball.y) * down.y, r: (s.x - ball.x) * side.x + (s.y - ball.y) * side.y } : p.p!; }), took = readSnap(players.map((p, i) => ({ d: deep[i], r: p.p!.r, go: later[i].d - p.p!.d, drift: Math.abs(later[i].r - p.p!.r), side: team[i] === offence ? 'offence' : 'defence', odd: odd.get(p) })), los);
  // Everybody already running when the picture starts: the snap itself was not filmed, so nobody is named.
  const filmed = i > 2 || med(players.map((p) => here(p.line, from)?.speed ?? 0)) < 2;
  if (!filmed) qb = undefined;
  const br = qb !== undefined ? players[qb].p!.r : r;
  ball = { x: ball.x + down.x * los + side.x * br, y: ball.y + down.y * los + side.y * br };
  const during = (l: Sample[], a: number, b: number) => l.filter((q) => q.t >= a && q.t <= b).map((q) => q.speed), avg = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
  const after = players.map((p) => during(p.line, snap, snap + 3)).filter((v) => v.length > 5), before = players.map((p) => during(p.line, snap - 1.5, snap - 0.1)).filter((v) => v.length > 5).map(avg), pace = med(after.map((v) => [...v].sort((x, y) => x - y)[Math.floor(v.length * 0.9)])), burst = before.length >= 3 ? avg(after.map(avg)) / Math.max(0.3, med(before)) : 0;
  // An offence lines up in a row, with one person well behind whoever snaps the ball. Seen on one side only, that says who attacks.
  const row = (g: 0 | 1, to: 1 | -1) => {
    const l = players.map((p, i) => ({ d: deep[i] * to, r: p.p!.r, i })).filter((p) => team[p.i] === g).sort((a, b) => b.d - a.d);
    return l.some((_, i) => i + 2 < l.length && l[i].d - l[i + 2].d < 1.5 && l.some((q) => q.d < l[i + 2].d - 4 && l.slice(i, i + 3).some((p) => Math.abs(p.r - q.r) < 2)));
  }, lined = sureTeams && row(offence, 1), against = sureTeams && row(offence ? 0 : 1, -1), sided = total > 0 ? Math.abs(push) / total : 0;
  // How far the middle player gets from their starting place in three seconds.
  const reach = med(players.map((p) => { const l = p.line.filter((q) => q.t >= snap - 0.2 && q.t <= Math.min(end, snap + 3)); return l.length > 5 ? Math.hypot(l[l.length - 1].x - l[0].x, l[l.length - 1].y - l[0].y) : 0; }));
  let actors: Actor[] = players.map((p, i) => ({ path: p.path, line: p.line, team: team[i], sure: p.share, color: p.color }));
  // The camera turned away from some of them. Whoever turns up later is put back together with who left.
  if (sureTeams && opt.inView) {
    const has = new Set(actors.flatMap((p) => p.path.pts)), wears = (p: Path) => p.color && whose(p.color, c0, c1);
    const near = new Set(all.map((a) => a.path)); let spare = paths.filter((p) => !p.pts.some((q) => has.has(q)));
    // Somebody nobody counted walks past a player, and what was followed goes on with the wrong one of the two. Where a player is
    // lost in plain sight, whoever is followed from that very spot may well be that player, so that path is cut in two there.
    for (const a of actors) {
      const e = a.path.pts[a.path.pts.length - 1]; if (e.t > end - 0.4 || !opt.inView(e.g, e.t)) continue; const g = tip(a.path.pts, true);
      spare = spare.flatMap((p) => {
        const k = p.pts.findIndex((q) => q.t > e.t); if (k < 3 || p.pts.length - k < 6) return [p];
        const s = tip(p.pts.slice(k), false), dt = p.pts[k].t - e.t; if (dt > 0.5 || Math.hypot(g.g.x + g.v.x * dt - s.g.x, g.g.y + g.v.y * dt - s.g.y) > 0.8 + Math.hypot(e.g.x, e.g.y) * 0.025) return [p];
        const rest = ownColor({ ...p, id: p.id + 500000, pts: p.pts.slice(k) }); near.add(rest); const front = ownColor({ ...p, pts: p.pts.slice(0, k) }); if (near.has(p)) near.add(front); return [front, rest];
      });
    }
    const loose = spare.filter((p) => (near.has(p) || p.pts[p.pts.length - 1].t - p.pts[0].t <= 1) && p.pts.length > 3 && p.pts[0].t > snap + 0.2 && p.pts[0].t < end - 0.5 && !p.pts.some((q) => has.has(q)));
    const back = comeback(actors, loose, opt.size, { team: wears, gap: (a, b) => (a.color && b.color ? shirtGap(a.color, b.color) : 0.2), inView: opt.inView });
    const whole = (p: Path) => { const path = opt.bridge ? opt.bridge(p) : p; return { path, line: smooth(path.pts.map((z) => ({ t: z.t, ...z.g }))) }; };
    actors = [...actors.map((a, i) => (back.paths[i] === a.path ? a : { ...a, ...whole(back.paths[i]) })), ...back.added.map((n) => ({ ...whole(n.path), team: n.team, sure: 0.3, color: n.path.color }))];
  }
  return { snap, end, offence, burst, pace, reach, passer: qb, down, ball, actors, colors: [c0 as [number, number, number], c1 as [number, number, number]], sure: { snap: calm && filmed, passer: filmed && sureTeams && took.sure && took.taker === qb, teams: sureTeams, way: lined === against ? sided > 0.45 : lined && sided > 0.2, people: [0, 1].every((g) => team.filter((t) => t === g).length === opt.size) && !close && (!sureTeams || players.every((p) => (likely.get(p) ?? 9) > 1)) } };
}
