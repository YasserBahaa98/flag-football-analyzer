// The play is over when the passer's flag is pulled, but passers often throw all the same, or the ball slips out of their hand.
// Such a ball is not a pass.
import { at, type Sample } from '../core/motion';

/** A defender this close, in yards, has a hand on the flag. */
const CLOSE = 1.2;
/** When a ball is really thrown everybody runs. Below this mean speed, in yards a second, they had already stopped. */
const STOOD = 1.9;
/** They need a moment to see that it is over. */
const NOTICED = 0.7;
/** Somebody who only runs past is not there for long. So many looks in a row, 0.05 s apart, make a grab. */
const STAYED = 6;

/** Did a defender get to the passer `by` well before the throw, and had everybody else about stopped when the ball left the hand? */
export function overBefore(people: { line: Sample[]; offence: boolean }[], by: number, snap: number, thrown: number): boolean {
  const near = (t: number) => { const a = at(people[by].line, t, 0.2); return !!a && people.some((p) => { const b = p.offence ? null : at(p.line, t, 0.2); return !!b && Math.hypot(a.x - b.x, a.y - b.y) < CLOSE; }); };
  let there = 0; for (let t = snap + 0.6; t < thrown - NOTICED && there < STAYED; t += 0.05) there = near(t) ? there + 1 : 0; if (there < STAYED) return false;
  const go: number[] = []; people.forEach((p, i) => { if (i === by) return; for (let t = thrown; t < thrown + 0.31; t += 0.1) { const v = at(p.line, t, 0.2)?.speed; if (v !== undefined) go.push(v); } });
  return go.length >= 12 && go.reduce((a, b) => a + b, 0) / go.length < STOOD;
}
