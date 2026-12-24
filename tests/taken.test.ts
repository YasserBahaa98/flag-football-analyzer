import { describe, expect, it } from 'vitest';
import { interceptor, turnedBack } from '../src/auto/swing';
import type { Sample } from '../src/core/motion';
import type { Pt } from '../src/core/types';
import { ASPECT, poseOf, type World } from './world';

const line = (...k: [number, number, number][]): Sample[] => { const l: ({ t: number } & Pt)[] = []; for (let t = k[0][0]; t <= k[k.length - 1][0] + 1e-6; t += 0.1) { const i = Math.max(1, k.findIndex((q) => q[0] >= t - 1e-6)), a = k[i - 1], b = k[i], u = (t - a[0]) / (b[0] - a[0]); l.push({ t, x: a[1] + (b[1] - a[1]) * u, y: a[2] + (b[2] - a[2]) * u } as { t: number } & Pt); } return l as unknown as Sample[]; };
/** The offence goes to the right. After the catch at 4 s the camera goes on, or swings back by `far` (radians) from 4.4 s on. */
const film = (far: number, slow = 1) => { const w: World = { height: 4.2, lens: 1.5, lines: false, angle: 0, pitch: -0.13, look: (t) => ({ yaw: Math.min(t, 4.4) * 0.05 - Math.min(1, Math.max(0, (t - 4.4) / slow)) * far, zoom: 1 }) }; return Array.from({ length: 90 }, (_, i) => poseOf(w, i / 12)); };
const down = { x: 1, y: 0 }, on = (l: Sample[], offence: boolean, seen = true) => ({ line: l, offence, seen });
const catcher = on(line([0, -5, 25], [4, 5, 25], [7, 6, 25]), true), runner = on(line([0, 0, 27], [4, 6, 26], [4.4, 6, 26], [7, -8, 24]), false), still = on(line([0, 12, 30], [7, 12, 30]), false);

describe('an interception seen from how the camera turns', () => {
  it('measures how far the picture swings back, whichever way the offence goes', () => {
    expect(turnedBack(film(0.35), { x: 5, y: 25 }, down, 4, ASPECT)).toBeCloseTo(20, 0); expect(turnedBack(film(0), { x: 5, y: 25 }, down, 4, ASPECT)).toBeLessThan(1); expect(turnedBack(film(0.35), { x: 5, y: 25 }, { x: -1, y: 0 }, 4, ASPECT)).toBeLessThan(5);
  });
  it('names the defender beside the catcher who runs back', () => { expect(interceptor([catcher, still, runner], 0, down, 4, film(0.35), ASPECT)).toBe(2); });
  it('takes the catcher as the one when their own team was read wrongly', () => { expect(interceptor([on(runner.line, true), still], 0, down, 4, film(0.35), ASPECT)).toBe(0); });
  it('finds somebody who was lost in the jump, but nobody that far away who was in sight', () => {
    const far = line([0, 0, 27], [4, 11, 30], [7, -8, 24]); expect(interceptor([catcher, on(far, false, false)], 0, down, 4, film(0.35), ASPECT)).toBe(1); expect(interceptor([catcher, on(far, false)], 0, down, 4, film(0.35), ASPECT)).toBeNull();
  });
  it('is not claimed for a receiver whose team is certain, who runs back with the ball', () => { expect(interceptor([on(runner.line, true), still], 0, down, 4, film(0.35), ASPECT, true)).toBeNull(); expect(interceptor([catcher, still, runner], 0, down, 4, film(0.35), ASPECT, true)).toBe(2); });
  it('is not claimed for players who jog back later, when the play is over', () => { const late = on(line([0, 0, 27], [4, 6, 26], [5.6, 6, 26], [8, -4, 24]), false); expect(interceptor([catcher, still, late], 0, down, 4, film(0.35), ASPECT)).toBeNull(); });
  it('says nothing from behind the end zone, where a swing only follows somebody across the field', () => { expect(turnedBack(film(0.35), { x: 5, y: 25 }, { x: 0, y: 1 }, 4, ASPECT)).toBe(0); expect(turnedBack(film(0.35), { x: -5, y: 25 }, { x: 0, y: -1 }, 4, ASPECT)).toBe(0); });
  it('leaves a catch alone when the camera goes on, or only drifts back to the middle, or nobody runs back', () => {
    expect(interceptor([catcher, still, runner], 0, down, 4, film(0), ASPECT)).toBeNull(); expect(interceptor([catcher, still, runner], 0, down, 4, film(0.25, 2.6), ASPECT)).toBeNull(); expect(interceptor([catcher, still], 0, down, 4, film(0.35), ASPECT)).toBeNull();
  });
});
