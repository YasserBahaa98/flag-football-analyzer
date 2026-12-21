import { describe, expect, it } from 'vitest';
import { fieldMap } from '../src/core/homography';
import { at, distance, smooth, topSpeed } from '../src/core/motion';
import { DEMO_CAMS, camFor, demoGames, mapDemo, observe } from '../src/demo/demo';

const pct = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))];

/** Same path as the app: noisy image points -> field mapping from noisy clicks -> smoothing. */
function measure(px: number, hz: number, z = 6) {
  const pos: number[] = [], speed: number[] = [], moving: number[] = [], top: number[] = [], dist: number[] = [];
  demoGames().forEach((g, gi) => g.plays.forEach((p, i) => {
    const cam = { ...DEMO_CAMS[camFor(p)], z };
    const map = fieldMap({ id: 'm', name: '', points: mapDemo(cam, gi * 31 + i) })!;
    observe(p, cam, gi * 100 + i + 7, px, hz).forEach((o, n) => {
      if (o.points.length < 6) return;
      const truth = p.agents[n].path, from = o.points[0].t, to = o.points[o.points.length - 1].t;
      const path = smooth(o.points.map((q) => ({ t: q.t, ...map.toField(q) })));
      const real = truth.filter((s) => s.t >= from && s.t <= to).map((s) => ({ ...s, vx: 0, vy: 0 }));
      for (const s of path) {
        const r = at(real, s.t); if (!r) continue;
        pos.push(Math.hypot(s.x - r.x, s.y - r.y)); speed.push(Math.abs(s.speed - r.speed));
        if (r.speed > 3) moving.push(Math.abs(s.speed - r.speed) / r.speed);
      }
      const rt = topSpeed(real.filter((_, k) => k % 5 === 0));
      if (rt > 4) { top.push(Math.abs(topSpeed(path) - rt) / rt); const rd = real.reduce((d, s, k) => (k ? d + Math.hypot(s.x - real[k - 1].x, s.y - real[k - 1].y) : 0), 0); dist.push(Math.abs(distance(path) - rd) / rd); }
    });
  }));
  return { pos: pct(pos, 0.5), pos90: pct(pos, 0.9), moving: pct(moving, 0.5), top: pct(top, 0.5), top90: pct(top, 0.9), dist: pct(dist, 0.5), n: pos.length };
}

describe('accuracy on synthetic plays with known positions', () => {
  it('meets the position and speed targets, and shows how camera height and tracking noise change them', () => {
    const rows = [
      ['AI points, 2 px noise, camera 6 yd up', 2, 8, 6], ['AI points, 5 px noise, camera 6 yd up', 5, 8, 6],
      ['Hand clicks every 0.5 s, 3 px, 6 yd up', 3, 2, 6], ['AI points, 2 px noise, camera 2 yd up', 2, 8, 2],
    ] as const;
    const out = rows.map(([name, px, hz, z]) => ({ name, ...measure(px, hz, z) }));
    for (const r of out) console.log(
      `${r.name}: position median ${r.pos.toFixed(2)} yd (90th ${r.pos90.toFixed(2)}), running speed median ${(r.moving * 100).toFixed(1)}%, ` +
      `top speed median ${(r.top * 100).toFixed(1)}% (90th ${(r.top90 * 100).toFixed(1)}%), distance median ${(r.dist * 100).toFixed(1)}%, ${r.n} samples`);
    expect(out[0].pos).toBeLessThan(0.5);
    expect(out[0].moving).toBeLessThan(0.1);
    expect(out[0].top).toBeLessThan(0.1);
    expect(out[0].dist).toBeLessThan(0.1);
  });
});
