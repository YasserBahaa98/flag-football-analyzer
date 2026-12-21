import { describe, expect, it } from 'vitest';
import { playInfo } from '../src/core/analyze';
import { calm, LEEWAY, type Dot } from '../src/core/line';
import { between } from '../src/core/motion';
import { demoProject } from '../src/demo/demo';

const seg = (p: Dot, a: Dot, b: Dot) => { const dx = b.x - a.x, dy = b.y - a.y, k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k); };
const off = (p: Dot, l: Dot[]) => Math.min(...l.slice(1).map((b, i) => seg(p, l[i], b)));
/** Total turning in degrees: a straight line has none, wiggles add up fast. */
const turning = (l: Dot[]) => { let s = 0; for (let i = 2; i < l.length; i++) { const a = Math.atan2(l[i - 1].y - l[i - 2].y, l[i - 1].x - l[i - 2].x), b = Math.atan2(l[i].y - l[i - 1].y, l[i].x - l[i - 1].x); s += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); } return (s * 180) / Math.PI; };
const along = (c: [number, number][]): Dot[] => { const o: Dot[] = []; let t = 0; for (let i = 1; i < c.length; i++) { const [a, b] = [c[i - 1], c[i]], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25); for (let k = 0; k < n; k++) o.push({ x: a[0] + ((b[0] - a[0]) * k) / n, y: a[1] + ((b[1] - a[1]) * k) / n, t: (t += 0.04) }); } o.push({ x: c[c.length - 1][0], y: c[c.length - 1][1], t }); return o; };
// A slow sway, like real tracking shake.
const shake = (l: Dot[], amp = 0.18): Dot[] => l.map((p, i) => ({ ...p, x: p.x + amp * Math.sin(i * 0.5) * Math.cos(i * 0.13), y: p.y + amp * Math.sin(i * 0.37 + 1) }));
const rms = (l: Dot[], truth: Dot[]) => Math.sqrt(l.reduce((s, p) => s + off(p, truth) ** 2, 0) / l.length);

describe('calm lines', () => {
  const shapes: Record<string, [number, number][]> = {
    straight: [[0, 0], [16, 0]], slant: [[0, 0], [5, 0], [12, 7]], zigzag: [[0, 0], [6, 0], [9, 4], [12, 0], [15, 4]], comeback: [[0, 0], [10, 0], [7, 1.5]],
    curve: Array.from({ length: 40 }, (_, i) => [8 * Math.sin((i / 39) * (Math.PI / 2)), 8 - 8 * Math.cos((i / 39) * (Math.PI / 2))] as [number, number]),
  };
  for (const [name, c] of Object.entries(shapes)) it(`${name}: fewer wiggles and no less accurate`, () => {
    const truth = along(c), seen = shake(truth), l = calm(seen);
    console.log(`line ${name}: turning ${turning(truth).toFixed(0)} true, ${turning(seen).toFixed(0)} tracked, ${turning(l).toFixed(0)} drawn; error ${rms(seen, truth).toFixed(3)} tracked, ${rms(l, truth).toFixed(3)} drawn`);
    // At least 70% of the wiggling goes, and the drawn line is never further from the truth than the tracked one.
    expect(turning(l) - turning(truth)).toBeLessThan(Math.max(25, 0.3 * (turning(seen) - turning(truth)))); expect(rms(l, truth)).toBeLessThan(rms(seen, truth));
  });
  it('keeps every real corner of a zigzag', () => { const l = calm(shake(along(shapes.zigzag))); for (const [x, y] of shapes.zigzag) expect(off({ x, y, t: 0 }, l)).toBeLessThan(0.45); });
  it('never strays more than a foot from the path on any demo play', () => {
    const proj = demoProject(); let worst = 0, n = 0, a = 0, b = 0;
    for (const p of proj.plays) for (const q of playInfo(proj, p).players) { const raw = between(q.path, p.moments.snap ?? p.start, p.end), l = calm(raw); if (raw.length < 4) continue; for (const d of l) worst = Math.max(worst, off(d, raw)); for (const s of raw) worst = Math.max(worst, off(s, l)); a += turning(raw); b += turning(l); n++; for (let i = 1; i < l.length; i++) expect(l[i].t).toBeGreaterThanOrEqual(l[i - 1].t); }
    console.log(`line: ${n} demo paths, furthest from the path ${worst.toFixed(2)} yd, turning ${(a / n).toFixed(0)} to ${(b / n).toFixed(0)} degrees`);
    expect(worst).toBeLessThan(LEEWAY + 0.13);
  });
  it('copes with a player who hardly moves', () => { expect(calm([]).length).toBe(0); expect(calm([{ x: 1, y: 1, t: 0 }, { x: 1, y: 1, t: 1 }]).every((p) => p.x === 1)).toBe(true); });
});
