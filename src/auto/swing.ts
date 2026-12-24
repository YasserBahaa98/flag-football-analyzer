// Was the pass intercepted? Whoever holds the camera follows the ball, so after an interception the picture swings back the other way.
import { at, type Sample } from '../core/motion';
import type { Pt } from '../core/types';
import { aim } from './flight';
import type { Pose } from './view';

type Who = { line: Sample[]; offence: boolean; /** Were they in sight at the catch? */ seen: boolean };
/** The picture has to swing back this far, in degrees, within this many seconds, and soon after the catch. Later on, the camera only goes back to the middle. */
const FAR = 12, WITHIN = 1.5, SOON = 0.2, LATE = 3;
/** Somebody has to run back as well, this many yards in a second. */
const RUN = 3.5;
/** Whoever has the ball is often followed badly in the crowd around a catch, so this much is enough for them. */
const SOME = 2;
/** An interceptor stood this close to where the ball came down, in yards. */
const NEAR = 5;
/** Somebody lost in the jump is only guessed to be somewhere, so they may have been this close. */
const LOST = 9;
/** The one who intercepted turns around at once. Players who jog back later only go to their next play. */
const AT_ONCE = 1.2;
/** From behind the end zone the offence comes towards the camera or goes away from it, and a swing says nothing. At least this share of its way has to go across the picture. */
const ACROSS = 0.5;

/** How far the camera turned back, against the way the offence goes, in degrees. */
export function turnedBack(poses: Pose[], spot: Pt, down: Pt, caught: number, aspect: number): number {
  const far = Math.hypot(spot.x, spot.y) || 1; if (Math.abs(down.x * spot.y - down.y * spot.x) / far < ACROSS * Math.hypot(down.x, down.y)) return 0;
  const way = (p: Pt) => Math.atan2(p.x, p.y), sign = Math.sign(Math.sin(way({ x: spot.x + down.x, y: spot.y + down.y }) - way(spot))), l = poses.filter((p) => p.t >= caught + SOON && p.t <= caught + LATE).map((p) => ({ t: p.t, a: aim({ x: 0.5, y: 0.5 }, p, aspect).a * sign })); let most = 0;
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && l[j].t - l[i].t < WITHIN + 0.01; j++) { const d = l[i].a - l[j].a; most = Math.max(most, Math.atan2(Math.sin(d), Math.cos(d))); }
  return (most * 180) / Math.PI;
}
/** The most yards somebody goes back in one second after the catch. */
function runsBack(q: Who, down: Pt, caught: number): number { let most = 0; for (let t = caught; t <= caught + AT_ONCE; t += 0.2) { const a = at(q.line, t, 0.15), b = at(q.line, t + 1, 0.15); if (a && b) most = Math.max(most, (a.x - b.x) * down.x + (a.y - b.y) * down.y); } return most; }

/** Who intercepted a pass that seemed to be caught by player `on`: of the defenders beside them and `on`, whose team may have been read wrongly, the one who runs back the most. Null when it looks like a catch, also when a receiver whose team is certain runs back with the ball. */
export function interceptor(people: Who[], on: number, down: Pt, caught: number, poses: Pose[], aspect: number, /** Are the teams certain? */ sure = false): number | null {
  const spot = at(people[on].line, caught, 0.4); if (!spot || turnedBack(poses, spot, down, caught, aspect) < FAR) return null;
  const back = people.map((q) => runsBack(q, down, caught)); if (Math.max(...back) < RUN) return null;
  const beside = people.flatMap((q, i) => { const p = at(q.line, caught, 0.3); return i === on || (!q.offence && p && Math.hypot(p.x - spot.x, p.y - spot.y) < (q.seen ? NEAR : LOST)) ? [i] : []; }).sort((a, b) => back[b] - back[a]);
  return back[beside[0]] >= SOME && !(sure && beside[0] === on) ? beside[0] : null;
}
