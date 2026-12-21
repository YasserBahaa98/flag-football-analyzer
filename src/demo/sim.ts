// Simulates made-up flag football plays with exactly known positions. It feeds
// the demo game and lets the tests compare our measurements with the truth.
import type { Route } from '../core/routes';
import type { Field, Result, Side } from '../core/types';

export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export type Truth = { t: number; x: number; y: number; speed: number };
export type Agent = { playerId: string; side: Side; role: string; route?: Route; path: Truth[] };
export type SimPlay = {
  start: number; end: number; offense: Side; dir: 1 | -1; losX: number; down: number; toGo: number;
  formation: string; call: string; look: string; result: Result; gain: number; touchdown: boolean;
  passerId: string; targetId: string; pullerId?: string; missedPullIds: string[];
  moments: { snap: number; throw?: number; catch?: number; pull?: number };
  agents: Agent[];
};

type Step = [depth: number, inside: number];
const SHAPES: Partial<Record<Route, Step[]>> = {
  Go: [[24, 0]], Slant: [[3, 0], [11, 9]], Post: [[9, 0], [21, 7]], Corner: [[9, 0], [18, -6]],
  In: [[9, 0], [9.4, 10]], Out: [[8, 0], [8.2, -7]], Curl: [[8, 0], [5, 0.8]], Drag: [[2, 1], [2.8, 15]], Flat: [[1, -1.5], [1.8, -9]],
};
type Slot = 'L' | 'R' | 'S' | 'C';
export const CALLS: Record<string, Record<Slot, Route>> = {
  Mesh: { L: 'Drag', R: 'Drag', S: 'Corner', C: 'Curl' },
  Smash: { L: 'Curl', R: 'Go', S: 'Corner', C: 'Flat' },
  Verticals: { L: 'Go', R: 'Go', S: 'Post', C: 'Curl' },
  Slants: { L: 'Slant', R: 'Slant', S: 'Flat', C: 'Curl' },
  Flood: { L: 'Go', R: 'In', S: 'Out', C: 'Flat' },
  Levels: { L: 'In', R: 'Post', S: 'Drag', C: 'Curl' },
};
const START: Record<string, Record<Slot, number>> = {
  Spread: { L: 10, R: -10.5, S: -5, C: 0 },
  Trips: { L: 10.5, R: -8, S: -4, C: 0 },
};

type Body = { id: string; side: Side; role: string; d: number; l: number; vd: number; vl: number; max: number; route?: Route; steps: Step[]; path: Truth[] };
export type Roster = { QB: string; C: string; L: string; R: string; S: string };
export type Defence = { rush: string; cb1: string; cb2: string; lb: string; fs: string };

const DT = 0.02;

export function simPlay(o: {
  rand: () => number; field: Field; t0: number; offense: Side; dir: 1 | -1; losX: number; down: number; toGo: number;
  call: string; formation: string; off: Roster; def: Defence; speed: (id: string) => number; craft: (id: string) => number;
}): SimPlay {
  const { rand, field, dir } = o;
  const defSide: Side = o.offense === 'us' ? 'them' : 'us';
  const run = o.call === 'Jet sweep';
  const goal = dir > 0 ? field.length - field.endzone - o.losX : o.losX - field.endzone;
  const half = field.width / 2 - 0.7;
  const body = (id: string, side: Side, role: string, d: number, l: number): Body => ({ id, side, role, d, l, vd: 0, vl: 0, max: o.speed(id), steps: [], path: [] });
  const lats = START[o.formation];
  const qb = body(o.off.QB, o.offense, 'QB', -5, 0);
  const slots = (['L', 'R', 'S', 'C'] as Slot[]).map((s) => {
    const b = body(o.off[s], o.offense, s === 'C' ? 'Center' : 'Receiver', -0.4, lats[s] + (rand() - 0.5) * 0.6);
    if (run) b.steps = s === 'S' ? [[-3, 3], [-2.5, 9], [30, 10]] : [[s === 'C' ? 2 : 6, 0]];
    else {
      b.route = CALLS[o.call][s];
      const wobble = 1 + (rand() - 0.5) * 0.12;
      const inside = b.l > 0.5 ? -1 : b.l < -0.5 ? 1 : 1;
      b.steps = SHAPES[b.route]!.map(([d, i]) => [Math.min(d * wobble, goal + field.endzone - 1.5), Math.max(-half, Math.min(half, b.l + i * inside))] as Step);
    }
    return b;
  });
  if (run) slots[2].steps = [[-3, 2], [-2, 8], [40, 9.5]];
  const [wl, wr, ws, ctr] = slots;
  const rush = body(o.def.rush, defSide, 'Rusher', 7, 2.5);
  const cbs = [body(o.def.cb1, defSide, 'Corner', 4.5, wl.l - 0.6), body(o.def.cb2, defSide, 'Corner', 4.5, wr.l + 0.6), body(o.def.lb, defSide, 'Linebacker', 5, ws.l + 0.5)];
  const cover = [wl, wr, ws];
  const deep = rand() < 0.65;
  const fs = body(o.def.fs, defSide, 'Safety', deep ? 13 : 6, 0.5);
  const all = [qb, ...slots, rush, ...cbs, fs];

  const pre = 1, snap = o.t0 + pre;
  let t = o.t0;
  const throwAt = snap + 1.9 + rand() * 1.1;
  const record = () => all.forEach((b) => b.path.push({
    t, x: o.losX + b.d * dir, y: field.width / 2 + b.l * dir, speed: Math.hypot(b.vd, b.vl),
  }));
  const steer = (b: Body, d: number, l: number, pace = 1, stop = false) => {
    const gd = d - b.d, gl = l - b.l, dist = Math.hypot(gd, gl) || 1e-6;
    let v = b.max * pace;
    if (stop) v = Math.min(v, Math.sqrt(2 * 6 * dist));
    const ad = (gd / dist) * v - b.vd, al = (gl / dist) * v - b.vl, a = Math.hypot(ad, al), lim = 9 * DT;
    const k = a > lim ? lim / a : 1;
    b.vd += ad * k; b.vl += al * k; b.d += b.vd * DT; b.l += b.vl * DT;
    b.l = Math.max(-half - 0.6, Math.min(half + 0.6, b.l));
  };
  const follow = (b: Body, pace = 0.92) => {
    if (!b.steps.length) return steer(b, b.d, b.l, 0.05, true);
    const [d, l] = b.steps[0], left = Math.hypot(d - b.d, l - b.l);
    if (left < 0.9 && b.steps.length > 1) b.steps.shift();
    steer(b, d, l, pace, b.steps.length === 1);
  };
  const history: Map<Body, { d: number; l: number }[]> = new Map(slots.map((s) => [s, []]));
  const gap = (a: Body, b: Body) => Math.hypot(a.d - b.d, a.l - b.l);
  const defenders = [rush, ...cbs, fs];
  const nearest = (b: Body) => defenders.reduce((m, q) => (gap(q, b) < gap(m, b) ? q : m));

  for (; t < snap - 1e-9; t += DT) record();
  let target = run ? ws : ctr, ballT: number | undefined, arrive: number | undefined, caught: number | undefined, pull: number | undefined;
  let result: Result = run ? 'run' : 'incomplete', touchdown = false, puller: Body | undefined, over = Infinity;
  const missed: Body[] = [], slowed = new Map<Body, number>();
  if (run) caught = snap + 0.7;

  for (; t < Math.min(over, snap + 11); t += DT) {
    record();
    const carrying = caught !== undefined && t >= caught && pull === undefined && !touchdown;
    steer(qb, run ? -5 : -6.5, 0.4, 0.45, true);
    for (const s of slots) {
      history.get(s)!.push({ d: s.d, l: s.l });
      if (pull !== undefined || touchdown) steer(s, s.d, s.l, 0.05, true);
      else if (carrying && s === target) { if (run && t < snap + 1.9) follow(s, 1); else steer(s, goal + 6, s.l * 0.96, 1); }
      else if (ballT && arrive && s === target && !carrying && t < arrive) follow(s, 0.95);
      else follow(s, s === target || !ballT ? 0.92 : 0.4);
    }
    if (carrying) {
      for (const q of defenders) {
        const slow = (slowed.get(q) ?? 0) > t ? 0.25 : t < caught! + 0.45 ? 0.55 : 0.97, lead = Math.min(0.8, gap(q, target) / 9);
        steer(q, target.d + target.vd * lead, target.l + target.vl * lead, slow);
        if (gap(q, target) < 0.7 && t > caught! + 0.45 && !missed.includes(q)) {
          if (rand() > 0.55 + o.craft(q.id) * 0.4) { missed.push(q); slowed.set(q, t + 1.2); }
          else if (pull === undefined) { pull = t; puller = q; over = t + 0.8; }
        }
      }
      if (pull === undefined && target.d >= goal) { touchdown = true; over = t + 0.8; }
    } else {
      steer(rush, qb.d + 1.6, qb.l + 1.2, 0.62, true);
      cbs.forEach((q, i) => {
        const h = history.get(cover[i])!, lag = Math.round((0.02 + o.craft(cover[i].id) * 0.4 - o.craft(q.id) * 0.12) / DT);
        const g = h[Math.max(0, h.length - 1 - lag)];
        if (t < snap + 0.6) steer(q, q.d + 0.6, q.l, 0.35); else steer(q, g.d + 0.5, g.l * 0.97, 1, true);
      });
      if (ballT) steer(fs, target.d + 4, target.l, 0.6, true); else steer(fs, deep ? 15 : 7, 0.5, 0.4, true);
    }
    if (!run && !ballT && t >= throwAt) {
      ballT = t;
      const pick = slots.map((s) => ({ s, v: gap(s, nearest(s)) + s.d * 0.12 + rand() * 3 })).sort((a, b) => b.v - a.v);
      target = pick[0].s;
      arrive = t + 0.35 + Math.hypot(target.d + 6.5, target.l) / 19;
    }
    if (arrive && caught === undefined && t >= arrive) {
      const sep = gap(target, nearest(target));
      const hands = 0.62 + o.craft(target.id) * 0.33;
      if (sep < 0.7 && rand() < 0.12) { result = 'interception'; over = t + 0.8; arrive = undefined; }
      else if (rand() < (sep < 1 ? 0.4 : hands)) { result = 'complete'; caught = t; }
      else { over = t + 0.8; arrive = undefined; }
    }
  }
  const spot = pull !== undefined || touchdown ? Math.min(target.d, goal) : 0;
  return {
    start: o.t0, end: t, offense: o.offense, dir, losX: o.losX, down: o.down, toGo: o.toGo, formation: o.formation, call: o.call,
    look: deep ? 'One deep' : 'No deep', result, gain: result === 'incomplete' || result === 'interception' ? 0 : Math.round(spot), touchdown,
    passerId: qb.id, targetId: target.id, pullerId: puller?.id, missedPullIds: missed.map((m) => m.id),
    moments: { snap, ...(run ? {} : { throw: ballT, catch: caught }), pull },
    agents: all.map((b) => ({ playerId: b.id, side: b.side, role: b.role, route: b.route, path: b.path })),
  };
}
