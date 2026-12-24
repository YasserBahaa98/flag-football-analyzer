// Was the pass really caught? A dropped ball leaves the hands of its catcher again: it falls or bounces, alone, on the curve of a thing nobody holds.
import type { Sample } from '../core/motion';
import { aim, type Look } from './flight';

/** Gravity in yards per second squared, and half of it. */
const G = 10.7, HALF = G / 2;
/** How far a spot may lie off its curve, in rows of a 720-row picture. */
const OFF = 5;
/** So far from its catcher, in yards, the ball has to get. Somebody who runs with it stays with it. */
const AWAY = 1.5;
/** With this much behind it the ball was dropped. When everybody stopped right after the catch as well, much less is enough. */
export const SPILT = 8, SPILT_DEAD = 2;
/** Less is enough as well when it flies off this soon after the catch, in seconds. Later it may be a receiver who throws the ball away because the play is over. */
const AT_ONCE = 0.4, SPILT_SOON = 3.2;

/**
 * How much speaks for the ball flying off, by itself, from beside the player with this `line` who seemed to catch it at `caught`.
 * It has to get away from its catcher, who may run on with it. Of all curves that start there within a second it takes the one with the most spots on it. What stays at its place, such as a
 * cone or a sign, does not count, and what lies on somebody's body counts for little.
 */
export function spill(looks: Look[], line: Sample[], caught: number, height: number, aspect: number): number {
  const near = (t: number) => line.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)); if (!line.length) return 0;
  const L = looks.filter((l) => l.t > caught - 0.02 && l.t < caught + 1.5).map((l) => ({
    t: l.t, rows: l.pose.f * 720,
    d: l.spots.filter((q) => q.s > 0.3).map((q) => ({ ...aim(q, l.pose, aspect), s: q.s, w: l.boxes.some((b) => Math.abs(q.x - b.x) < b.half * 1.1 && q.y > b.top - (b.low - b.top) * 0.06 && q.y < b.low + (b.low - b.top) * 0.04) ? 0.25 : 1 })),
  }));
  let best = 0, start = 0;
  for (let i = 0; i < L.length && L[i].t < caught + 1.1; i++) {
    const h = near(L[i].t), far = Math.hypot(h.x, h.y), way = Math.atan2(h.x, h.y); if (far < 3) continue;
    for (const p of L[i].d) {
      // It starts within reach of the catcher, between the grass and a jumping hand.
      const side = Math.atan2(Math.sin(p.a - way), Math.cos(p.a - way)) * far, up = height + far * Math.tan(p.e); if (Math.abs(side) > 2.5 || up < -0.3 || up > 4) continue;
      for (let j = i + 1; j < L.length && L[j].t - L[i].t < 0.6; j++) {
        const T = L[j].t - L[i].t; if (T < 0.1) continue;
        for (const q of L[j].d) {
          const va = (q.a - p.a) / T, ve = (q.e - p.e) / T + (HALF / far) * T, fast = Math.abs(va) * far; if (fast < 1 || fast > 12) continue;
          let w = 0, gone = 0, last = 0, left = 0;
          for (let k = i; k < L.length && gone < 0.16; k++) {
            const dt = L[k].t - L[i].t, a = p.a + va * dt, e = p.e + ve * dt - (HALF / far) * dt * dt; if (height + far * Math.tan(e) < -0.6) break;
            let off = OFF, hit: (typeof L)[number]['d'][number] | null = null; for (const x of L[k].d) { const o = Math.hypot(x.a - a, x.e - e) * L[k].rows; if (o < off) { off = o; hit = x; } }
            const step = k ? Math.min(0.08, L[k].t - L[k - 1].t) : 0.04;
            if (hit) { w += (hit.s * hit.w * (1 - (off / OFF) ** 2 * 0.5) * step) / 0.04; gone = 0; const g = near(L[k].t); last = Math.abs(Math.sin(hit.a - Math.atan2(g.x, g.y))) * far; left = Math.max(left, last); } else { gone += step; w -= (0.15 * step) / 0.04; }
          }
          if (w > best && left >= AWAY && left - last < 0.5) { best = w; start = L[i].t - caught; }
        }
      }
    }
  }
  return best > SPILT_SOON && best <= SPILT && start <= AT_ONCE ? SPILT + 0.01 : best;
}
