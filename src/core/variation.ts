// "What if?" versions of a play, like trying another line in a chess game. The
// result is an ordinary PlayInfo, so the replay can show it like any other play.
// The real play is never changed.
import type { PlayInfo, PlayerInPlay } from './analyze';
import { ballAt, ballGone } from './ball';
import { at, between, YPS_TO_MPH, type Sample } from './motion';
import type { Field, Pt } from './types';
import { everywhere, standIn } from './unseen';

/** `real`: as it happened. `hold`: whoever has it keeps it. Otherwise a pass to that player. */
export type BallPlan = 'real' | 'hold' | { to: string };
export type Change = {
  base: PlayInfo;
  /** The moment the play branches off. */ at: number;
  /** Where the coach dragged each player. */ moves: Record<string, Pt[]>;
  /** What everybody else does. */ others: 'real' | 'stay';
  ball: BallPlan;
};

const DT = 0.05, SPEEDUP = 7, BRAKE = 8, THROW_SPEED = 19;
export const forkTime = (c: Change) => Math.max(c.at, Math.min(c.base.play.end, c.base.play.moments.snap ?? c.at));
/** What can be decided about the ball at this moment: nothing once it is in the air or dead. */
export function ballChoice(base: PlayInfo, t0: number, field: Field): { holder?: string; canPass: boolean } {
  const { play } = base, m = play.moments, b = ballAt(base, t0 + 1e-3, field);
  if (b?.k !== undefined || (m.pull !== undefined && t0 >= m.pull)) return { canPass: false };
  // No throw was marked: for trying things out, the quarterback still has it.
  const thrown = m.throw !== undefined ? t0 >= m.throw : m.catch !== undefined && t0 >= m.catch; if (!b && ballGone(base, t0 + 1e-3, field) !== 'throw') return { canPass: false };
  const holder = b?.by ?? (thrown ? undefined : play.passerId);
  return { holder, canPass: !!holder && holder === play.passerId && !thrown };
}
const gone = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Evenly spaced points along a drawn line, with the shake of the hand taken out. */
export function tidy(from: Pt, pts: Pt[], step = 0.25): Pt[] {
  const raw = [from, ...pts], even: Pt[] = [from]; let carry = 0;
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1], b = raw[i], d = gone(a, b); let s = step - carry;
    while (s <= d) { even.push({ x: a.x + ((b.x - a.x) * s) / d, y: a.y + ((b.y - a.y) * s) / d }); s += step; }
    carry = d - (s - step);
  }
  const end = raw[raw.length - 1]; if (gone(even[even.length - 1], end) > 0.05) even.push(end);
  return even.map((p, i) => {
    const r = Math.min(2, i, even.length - 1 - i); let x = 0, y = 0;
    for (let k = -r; k <= r; k++) { x += even[i + k].x; y += even[i + k].y; }
    return { x: x / (2 * r + 1), y: y / (2 * r + 1) };
  });
}

const withSpeed = (p: { t: number; x: number; y: number }[]): Sample[] => p.map((q, i) => {
  const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], dt = b.t - a.t || 1, vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
  return { ...q, vx, vy, speed: Math.hypot(vx, vy) };
});

/** Run a line with believable speeding up and slowing down. */
export function runLine(line: Pt[], t0: number, v0: number, top: number): { t: number; x: number; y: number }[] {
  const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1] + gone(line[i], line[i - 1]));
  const total = s[s.length - 1], out = [{ t: t0, ...line[0] }]; let d = 0, v = Math.min(v0, top), t = t0, i = 0;
  while (d < total - 0.02 && t < t0 + 14) {
    v = Math.max(0.6, Math.min(top, v + SPEEDUP * DT, Math.sqrt(2 * BRAKE * Math.max(0, total - d)))); d = Math.min(total, d + v * DT); t += DT;
    while (i < s.length - 2 && s[i + 1] < d) i++;
    const k = (d - s[i]) / (s[i + 1] - s[i] || 1); out.push({ t, x: line[i].x + (line[i + 1].x - line[i].x) * k, y: line[i].y + (line[i + 1].y - line[i].y) * k });
  }
  return out;
}

const pace = (p: PlayerInPlay) => Math.max(5, Math.min(8.5, (p.top / YPS_TO_MPH) * 0.95));

export function whatIf(c: Change, field: Field): PlayInfo {
  const { base } = c, { play } = base, t0 = forkTime(c), m = play.moments, { holder, canPass } = ballChoice(base, t0, field);
  const moved = new Set(Object.keys(c.moves).filter((id) => c.moves[id].length)), done = new Map<string, number>();
  // They start from where the replay shows them, also when nobody saw them.
  const players = base.players.map((q) => ({ ...q, shown: undefined, path: everywhere(base, q, field).filter((s) => s.t > (q.path[0]?.t ?? 0) - 0.01) })).map((p): PlayerInPlay => {
    const past = between(p.path, -Infinity, t0 - DT / 2), s = at(everywhere(base, base.players.find((q) => q.id === p.id)!, field), t0, 99)!;
    let next: { t: number; x: number; y: number }[];
    if (moved.has(p.id)) next = runLine(tidy(s, c.moves[p.id]), t0, s.speed, pace(p));
    else if (c.others === 'stay') { const v = s.speed, stop = (v * v) / (2 * BRAKE); next = v > 0.8 ? runLine([s, { x: s.x + (s.vx / v) * stop, y: s.y + (s.vy / v) * stop }], t0, v, v) : [{ t: t0, x: s.x, y: s.y }]; }
    else return { ...p };
    if (moved.has(p.id)) done.set(p.id, next[next.length - 1].t);
    const last = next[next.length - 1]; for (let k = 1; k <= 3; k++) next.push({ ...last, t: last.t + k * DT });
    return { ...p, path: [...past, ...withSpeed(next)], unseen: p.unseen?.filter(([a]) => a < t0).map(([a, b]) => [a, Math.min(b, t0)]) };
  });
  const find = (id?: string) => players.find((p) => p.id === id), moments = { ...m }, next = { ...play, moments };

  if (typeof c.ball === 'object' && canPass && holder !== c.ball.to && find(c.ball.to)) {
    // The pass is timed to arrive where the receiver's line ends.
    const from = find(holder)!, to = find(c.ball.to)!, soonest = Math.max(t0 + 0.35, (m.snap ?? play.start) + 0.8);
    const fly = (arrive: number) => { const a = at(from.path, Math.max(t0, arrive - 1), 99)!, b = at(to.path, arrive, 99)!; return 0.35 + gone(a, b) / THROW_SPEED; };
    let arrive = Math.max(done.get(to.id) ?? 0, soonest + 0.5); for (let k = 0; k < 6; k++) arrive = Math.max(done.get(to.id) ?? 0, soonest + fly(arrive));
    Object.assign(next, { passerId: holder, targetId: to.id, result: 'complete', pullerId: undefined, touchdown: undefined }); Object.assign(moments, { throw: arrive - fly(arrive), catch: arrive, pull: undefined });
  } else if (c.ball === 'hold' && holder) {
    const caught = m.throw !== undefined && t0 >= m.throw;
    if (!caught) { Object.assign(next, { result: 'run', targetId: holder }); Object.assign(moments, { throw: undefined, catch: undefined }); }
    Object.assign(next, { pullerId: undefined }); moments.pull = undefined;
  } else if (m.pull !== undefined && t0 < m.pull && (c.others === 'stay' || [play.targetId, play.pullerId].some((id) => id && moved.has(id)))) { moments.pull = undefined; next.pullerId = undefined; }

  const keepsReal = c.others === 'real' && c.ball === 'real', last = Math.max(t0 + 1, ...[...done.values()].map((t) => t + 0.6), (moments.catch ?? (moments.throw !== undefined ? moments.throw + 0.9 : 0)) + 0.9);
  next.end = Math.min(t0 + 15, keepsReal ? Math.max(play.end, last) : last);
  // Nobody disappears: players wait where they are once their path runs out.
  for (const p of players) p.path = standIn(p.path, p.path[0]?.t ?? 0, next.end, field);
  return { ...base, look: undefined, play: next, players, open: undefined, throwAt: undefined, yac: undefined };
}

/** How far a drawn line is and roughly how long this player needs for it. */
export function effort(c: Change, id: string, field: Field): { yards: number; seconds: number } | null {
  const p = c.base.players.find((q) => q.id === id), s = p && at(everywhere(c.base, p, field), forkTime(c), 99); if (!p || !s || !c.moves[id]?.length) return null;
  const line = tidy(s, c.moves[id]), run = runLine(line, 0, s.speed, pace(p));
  return { yards: line.reduce((n, q, i) => (i ? n + gone(q, line[i - 1]) : 0), 0), seconds: run[run.length - 1].t };
}
