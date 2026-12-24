// One stretch of video in, one finished play out. No browser parts in here, so it can be tested and measured on its own.
import type { Gray } from '../core/camera';
import type { Doubt, Field, Pt, TrackPoint, View } from '../core/types';
import { solveShot, type Frame } from './field';
import { pyramid } from './flow';
import { toPicture } from './ground';
import { flights, moving, type Look, type Spot } from './flight';
import { segments } from './lines';
import { fill, followPeople, type Seen } from './people';
import { readPull, type Pull } from './pull';
import { readPlay, shirtGap } from './reading';
import { runsOn, wentDead } from './runner';
import { overBefore } from './sack';
import { interceptor } from './swing';
import { spill, SPILT, SPILT_DEAD } from './spill';
import { readBall } from './throws';
import { BETWEEN, CameraFollower, type Pose } from './view';
import { at as spotAt, smooth } from '../core/motion';

type Color = [number, number, number];
export type Made = {
  start: number; end: number; snap: number; dir: 1 | -1; view: View; doubts: Doubt[];
  /** Whose shirts are whose is not known here, only who had the ball. */
  tracks: { offence: boolean; passer: boolean; /** Who the ball was thrown to. */ target?: boolean; /** Who seems to have pulled the flag. */ puller?: boolean; /** The defender who caught an intercepted pass. */ taker?: boolean; color?: Color; points: TrackPoint[] }[];
  colors?: { offence: Color; defence: Color };
  /** Set when the ball was looked for. Without a throw, none was seen. */
  ball?: { throw?: number; catch?: number; result?: 'complete' | 'interception' | 'incomplete'; /** Everybody stopped right after the catch. */ dead?: boolean; /** Whoever intercepted was first taken for one of the offence. */ turned?: boolean; /** When a defender seems to have pulled the runner's flag; `by` is a number in the list of players. */ pull?: Pull };
};
export type Outcome = { made: Made } | { why: 'short' | 'ground' | 'people' | 'calm' };

type Opt = { size: number; field: Field; noLines?: boolean; /** Set when a person marked this play, so it is not second-guessed. */ trust?: boolean };
/** The ball is looked for from this long before the snap, as people show it, until this long after the end, in seconds. */
const BEFORE = 1, UNSURE = 2.5, AFTER = 1.5;
/** The first moment the ball is needed. When it is not certain when the snap was, it may have been earlier. */
const early = (r: { snap: number; sure: { snap: boolean } }) => r.snap - (r.sure.snap ? BEFORE : UNSURE);

/** The snap is read from people starting to run, and they need a moment for that. In five plays marked by hand it came out 0.18 to 0.28 s late. */
const REACT = 0.25;

const quiet = <T,>(f: () => T): T | null => { try { return f(); } catch (e) { console.warn(e); return null; } };

/** How fast the camera turns at a moment, in radians a second. */
function turning(poses: Pose[], t: number): number {
  const i = poses.findIndex((p) => p.t >= t); if (i < 1) return 0; const a = poses[i - 1], b = poses[i], [p, q] = [a, b].map(({ r }) => [r[2], r[5], r[8]]);
  return Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) / Math.max(0.01, b.t - a.t);
}

/** People do not grow or shrink this much while the camera is lost for a moment. */
const JUMP = 1.9;

export class Shot {
  private frames: Frame[] = []; private seen: Seen[][] = []; private camera = new CameraFollower(1.2);
  constructor(private aspect: number) {}
  /** `small` is 270 rows high; `big` (540 rows) is only needed every third frame, to look for painted lines. */
  add(t: number, small: Gray, people: Seen[], big?: Gray) {
    // A video that leaves pictures out gives the same one twice.
    if (this.frames.length && t <= this.frames[this.frames.length - 1].pose.t) return;
    const pose = this.camera.add(t, pyramid(small), people);
    this.seen.push(people); this.frames.push({ pose, people: this.frames.length % 3 ? [] : people, lines: big ? segments(big, people) : [] });
  }
  /**
   * When one shot fades into another, both are in the picture for a moment, and the camera seems to go from one to the other. But a
   * camera that only raced for a moment still shows people about as big as before. Zooming that was followed is taken out first.
   */
  private fades() {
    const tall = (from: number, to: number, at: number) => { const f = (k: number) => this.frames[k].pose.f, a = Math.max(0, from), h = this.seen.slice(a, to).flatMap((l, k) => l.filter((p) => p.score > 0.4).map((p) => (p.h * f(at)) / f(a + k))).sort((a, b) => a - b); return h.length < 4 ? 0 : h[h.length >> 1]; };
    const { links } = this.camera; links.forEach((l, i) => {
      if (l.from !== BETWEEN || links[i - 1]?.from === BETWEEN) return; let on = i; while (links[on]?.from === BETWEEN) on++; if (!i || on >= links.length) return; const a = tall(i - 8, i, i - 1), b = tall(on + 5, on + 13, on);
      if (a && b && (b > a * JUMP || a > b * JUMP)) this.frames[i].pose.ok = this.frames[on].pose.ok = false;
    });
  }
  /** The camera and the people, without the ball. */
  private follow(opt: Opt) {
    // A cut in the video breaks the camera path, so only the longest unbroken part is used.
    this.fades();
    let a = 0, best = [0, 0]; for (let i = 1; i <= this.frames.length; i++) if (i === this.frames.length || !this.frames[i].pose.ok) { if (i - a > best[1] - best[0]) best = [a, i]; a = i; }
    const [from, to] = best, still = this.camera.graphics(), clear = (p: Pt) => !still.some((g) => p.x > g.x - 0.005 && p.x < g.x + g.w + 0.005 && p.y > g.y - 0.01 && p.y < g.y + g.h + 0.01);
    const frames = this.frames.slice(from, to).map((f, i) => ({ ...f, pose: i ? f.pose : { ...f.pose, ok: true }, lines: f.lines.filter((l) => clear(l.a) && clear(l.b)) })), links = this.camera.links.slice(from, to).map((l) => ({ ...l, from: l.from < 0 ? l.from : l.from < from ? -1 : l.from - from })), seen = this.seen.slice(from, to);
    if (frames.length < 20 || frames[frames.length - 1].pose.t - frames[0].pose.t < 3) return { why: 'short' as const };
    const shot = solveShot(frames, links, this.aspect, 1.1 / 270, { noLines: opt.noLines, field: opt.field }); if (!shot) return { why: 'ground' as const };
    const t0 = frames[0].pose.t, t1 = frames[frames.length - 1].pose.t, grid = shot.paint?.grid, laid = shot.paint?.laid, paths = followPeople(shot.poses.map((pose, i) => ({ pose, seen: seen[i] })), shot.height, this.aspect);
    const posed = shot.poses.map((pose) => ({ pose })), inView = (g: Pt, t: number) => { const { pose } = posed.reduce((a, b) => (Math.abs(b.pose.t - t) < Math.abs(a.pose.t - t) ? b : a)), p = toPicture(g, 0, pose, shot.height, this.aspect); return !!p && p.x > 0.02 && p.x < 0.98 && p.y > 0.05 && p.y < 0.98; };
    const r = readPlay(paths, t0, t1, { across: grid ? shot.paint!.angle + (grid.across * Math.PI) / 2 : undefined, square: shot.paint?.angle, pitch: laid, size: opt.size, width: opt.field.width, height: shot.height, lens: shot.poses[0].f, inView, turn: (t) => turning(shot.poses, t), bridge: (p) => fill(p, posed, shot.height, this.aspect) });
    if (!r) return { why: 'people' as const };
    if (!opt.trust && (r.reach < 3 || (r.burst ? r.burst < 2.2 || r.pace < 3 : r.pace < 4.2))) return { why: 'calm' as const };
    return { seen, clear, shot, t0, t1, grid, laid, paths, posed, r };
  }
  private done: ReturnType<Shot['follow']> | null = null;
  /** Is this a play, and when does it need the ball? Looking for the ball is slow, so it is only done from a little before the snap until everybody has stopped. */
  when(opt: Opt): { from: number; to: number } | Extract<Outcome, { why: unknown }> { const d = this.done = this.follow(opt); return d.r === undefined ? d : { from: Math.max(d.t0, early(d.r)), to: Math.min(d.t1, d.r.end + AFTER) }; }
  finish(opt: Opt & { /** What the ball finder saw. */ ball?: { t: number; spots: Spot[] }[] }): Outcome {
    const d = this.done ?? this.follow(opt); this.done = null; if (d.r === undefined) return d; const { seen, clear, shot, t0, t1, grid, laid, paths, posed, r } = d;
    let ball: Made['ball'], fell = 0, certain = false, passer = r.passer, target: number | undefined, got: number | undefined, seenSnap: number | undefined;
    if (opt.ball) {
      const near = (t: number) => { let i = posed.findIndex((q) => q.pose.t >= t); if (i < 0) i = posed.length - 1; return Math.max(1, i); };
      const looks = opt.ball.filter(({ t }) => t > Math.max(t0, early(r)) - 0.03 && t < Math.min(t1, r.end + AFTER) + 0.03).map(({ t, spots }): Look => { const i = near(t), a = shot.poses[i - 1], b = shot.poses[i], k = (t - a.t) / (b.t - a.t); return { t, spots: spots.filter(clear), pose: { t, ok: true, r: a.r.map((v, n) => v + (b.r[n] - v) * k), f: a.f + (b.f - a.f) * k }, boxes: seen[k < 0.5 ? i - 1 : i].filter((q) => q.score > 0.4).map((q) => ({ x: q.x + q.w / 2, top: q.y, low: q.y + q.h, half: q.w / 2 })) }; });
      // Should anything go wrong with the ball, there is still a replay without it.
      const real = moving(looks), read = (slow: boolean, cut = false) => quiet(() => readBall(flights(real, this.aspect, 12, slow), r.actors.map((q) => ({ line: q.line, offence: q.team === r.offence, lost: (t: number) => { const l = q.path.pts.filter((p) => Math.abs(p.t - t) < 0.25); return l.some((p) => p.score > 0) ? 0 as const : l.some((p) => p.img.x > 0 && p.img.x < 1 && p.img.y < 1) ? 1 as const : 2 as const; } })), { snap: r.snap, end: r.end, height: shot.height, down: r.down, line: r.ball, passer: r.passer, cut }));
      let b = read(false) ?? { saw: false }; if (b.throw === undefined) { const again = [() => read(true), () => read(false, true)]; for (const go of again) { const q = go(); if (q?.throw !== undefined) { b = q; break; } } } ball = {}; certain = !!b.sure;
      passer = b.passer ?? passer; target = b.target; got = b.taker; seenSnap = b.snap; if (b.throw !== undefined && b.catch! < t1) ball = { throw: b.throw, catch: b.catch, result: b.result };
      // Not a pass: the ball fell out of the passer's hand, or it was thrown after the flag was pulled.
      if (b.slipped) ball = {};
      if (ball.throw !== undefined && passer !== undefined && quiet(() => overBefore(r.actors.map((q) => ({ line: q.line, offence: q.team === r.offence })), passer!, seenSnap ?? r.snap, ball!.throw!))) ball = {};
      if (ball.throw === undefined) target = got = undefined;
      if (b.passer !== undefined) r.sure.passer = !!b.known || (r.sure.passer && b.passer === r.passer); if (b.snap !== undefined && b.saw) r.sure.snap = true;
      if (ball.result === 'complete' && target !== undefined) fell = quiet(() => spill(real, r.actors[target!].line, ball!.catch!, shot.height, this.aspect)) ?? 0;
    }
    const stopped = () => ball?.result === 'complete' && target !== undefined && wentDead(r.actors.map((q) => q.line), target, ball.catch!);
    if (ball?.result === 'complete' && target !== undefined && fell < SPILT && !stopped()) {
      const land = ball!.catch!, seen = (k: number) => r.actors[k].path.pts.some((p) => p.score > 0 && Math.abs(p.t - land) < 0.2), who = quiet(() => interceptor(r.actors.map((q, k) => ({ line: q.line, offence: q.team === r.offence, seen: seen(k) })), target!, r.down, land, shot.poses, this.aspect, r.sure.teams));
      if (who !== null) {
        ball = { ...ball, result: 'interception' }; got = who;
        // Lost in the jump, but now it is known where they were.
        const q = r.actors[who], g = spotAt(r.actors[target].line, land, 0.4), pose = posed.reduce((a, b) => (Math.abs(b.pose.t - land) < Math.abs(a.pose.t - land) ? b : a)).pose, img = g && toPicture(g, 0, pose, shot.height, this.aspect);
        if (who !== target && g && img && !seen(who)) { const own = q.path.pts.filter((p) => p.score > 0), path = fill({ ...q.path, pts: [...own, { t: land, img, g: { x: g.x, y: g.y }, h: own[0].h, score: 0 }].sort((a, b) => a.t - b.t) }, posed, shot.height, this.aspect); r.actors[who] = { ...q, path, line: smooth(path.pts.map((z) => ({ t: z.t, ...z.g }))) }; }
        if (who === target) { target = undefined; ball.turned = true; }
      }
    }
    if (ball?.result === 'complete' && target !== undefined && r.sure.teams) {
      const mine = r.actors[target].team, ours = r.colors[mine], theirs = r.colors[1 - mine], late = ours && theirs ? quiet(() => runsOn(r.actors, target!, ball!.catch!, paths, (p) => !!p.color && shirtGap(p.color, ours) < shirtGap(p.color, theirs))) : null;
      if (late) for (const [i, p] of [[target, late.runner], [late.mate, late.other]] as const) { const path = fill(p, posed, shot.height, this.aspect); r.actors[i] = { ...r.actors[i], path, line: smooth(path.pts.map((z) => ({ t: z.t, ...z.g }))) }; }
    }
    if (stopped()) ball = { ...ball, dead: true };
    if (fell > (ball?.dead ? SPILT_DEAD : SPILT)) ball = { ...ball, result: 'incomplete', dead: undefined };
    // Who runs with the ball when it is over? Whoever caught it, or the passer when no throw was seen.
    let pull: Pull | undefined; const people = r.actors.map((q, i) => ({ line: q.line, offence: q.team === r.offence && i !== got }));
    if (ball && ball.result !== 'incomplete') {
      const taker = ball.result === 'interception' ? got : ball.result === 'complete' ? target : passer;
      if (taker !== undefined) pull = quiet(() => readPull(people, taker, ball!.catch ?? (seenSnap ?? r.snap) + 1, r.end)) ?? undefined;
    }
    const dir: 1 | -1 = r.down.x >= 0 ? 1 : -1, snap = Math.max(t0, seenSnap ?? r.snap - REACT), start = Math.max(t0, snap - 2), end = Math.min(t1, Math.max(r.end + 0.7, (ball?.catch ?? 0) + 0.5, (pull?.t ?? 0) + 1)), n = (v: number, d = 5) => Number(v.toFixed(d)), doubts: Doubt[] = [];
    if (!r.sure.snap) doubts.push('snap'); if (!r.sure.passer) doubts.push('passer'); if (!r.sure.teams) doubts.push('teams'); if (!r.sure.way) doubts.push('way'); if (!r.sure.people) doubts.push('people'); if (ball && (ball.throw === undefined || !certain)) doubts.push('ball');
    // Where the ball lies on the pitch, as far as the paint shows it. The rest is filled in later from the other plays (see core/place.ts).
    const along = { x: r.down.x * dir, y: r.down.y * dir }, bx = r.ball.x * along.x + r.ball.y * along.y, by = -r.ball.x * along.y + r.ball.y * along.x, { length: L, width: W } = opt.field, known: View['known'] = {}, at = { x: L / 2, y: W / 2 };
    if (laid) { at.y = by - (laid.near + laid.far - W) / 2; known.y = 'paint'; }
    if (grid) { const turned = shot.paint!.angle + (grid.across * Math.PI) / 2, step = bx - grid.offset * (Math.cos(turned) * along.y - Math.sin(turned) * along.x), phase = ((step % 5) + 5) % 5; known.grid = true; at.x = laid ? bx - laid.end : phase + 5 * Math.round((L / 2 - phase) / 5); if (laid?.sureEnd) known.x = 'paint'; }
    // A play starts on the pitch. A crowd beside it does not make one.
    if (!opt.trust && laid && Math.abs(at.y - W / 2) > W / 2 + 1) return { why: 'people' };
    if (!known.x || !known.y) doubts.push('yards');
    const view: View = {
      method: grid ? 'lines' : 'people', aspect: this.aspect, height: n(shot.height, 3),
      poses: shot.poses.filter((p) => p.t > start - 0.5 && p.t < end + 0.5).map((p) => ({ t: n(p.t, 3), r: p.r.map((v) => n(v, 6)), f: n(p.f) })),
      from: { x: n(r.ball.x, 3), y: n(r.ball.y, 3) }, at: { x: n(at.x, 3), y: n(at.y, 3) }, along: { x: n(along.x), y: n(along.y) }, known,
    };
    const tracks = r.actors.map((q, i) => ({ offence: q.team === r.offence && i !== got, passer: i === passer, target: i === target, puller: i === pull?.by, taker: i === got, color: q.color?.map((v) => Math.round(v)) as Color | undefined, points: q.path.pts.filter((p) => p.t >= start - 0.3 && p.t <= end + 0.3).map((p) => ({ t: n(p.t, 3), x: n(p.img.x), y: n(p.img.y), by: p.score ? 'ai' as const : 'guess' as const })) })).filter((q) => q.points.length > 3);
    if (ball?.throw !== undefined) { ball = { ...ball, throw: n(ball.throw, 3), catch: n(ball.catch!, 3) }; if (!tracks.some((q) => q.target || q.taker)) { ball = {}; pull = undefined; } }
    if (ball && pull && tracks.some((q) => q.puller)) ball = { ...ball, pull: { ...pull, t: n(pull.t, 3) } };
    return { made: { ball, start: n(start, 3), end: n(end, 3), snap: n(snap, 3), dir, view, doubts, tracks, colors: r.sure.teams ? { offence: r.colors[r.offence]!, defence: r.colors[1 - r.offence]! } : undefined } };
  }
}
