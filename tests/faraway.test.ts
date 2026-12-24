import { describe, expect, it } from 'vitest';
import { flights, pieces, type Look } from '../src/auto/flight';

const ASPECT = 16 / 9, G = 10.7, STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A steady camera looking level, `far` yards from everything, through a lens that shows people equally tall at any distance. */
const film = (path: (t: number) => { x: number; z: number } | null, far: number, seconds: number): Look[] => {
  const f = (0.17 * far) / 1.85, put = (x: number, z: number) => ({ x: 0.5 + (x / far) * f / ASPECT, y: 0.5 - (z / far) * f });
  return Array.from({ length: Math.round(seconds * 30) }, (_, i) => {
    const t = i / 30, b = path(t), people = [-6, -2, 3, 7].map((x) => ({ x: put(x, 0).x, top: put(x, -4).y, low: put(x, -5.85).y, half: 0.02 }));
    return { t, pose: { t, ok: true, r: STILL, f }, boxes: people, spots: [...(b ? [{ ...put(b.x, b.z), s: 0.7 }] : []), { x: 0.05 + ((i * 7) % 11) / 12, y: 0.1 + ((i * 5) % 7) / 40, s: 0.3 }] };
  });
};
/** Thrown at half a second, 11 yards a second across the picture, in the air for a second. */
const pass = (t: number) => { const s = t - 0.5; return s > 0 && s < 1 ? { x: -5 + 11 * s, z: 5 * s - (G / 2) * s * s } : null; };
const found = (far: number) => flights(film(pass, far, 2), ASPECT).filter((f) => f.from < 0.75 && f.to > 1.25 && f.dots.length > 18);

describe('a throw filmed from far away through a long lens', () => {
  it('is found although it turns the camera’s head only slowly', () => { expect(found(90)).toHaveLength(1); });
  it('is found from nearby as before', () => { expect(found(40)).toHaveLength(1); expect(found(25)).toHaveLength(1); });
  it('is not a shoe: somebody jogging is still too slow', () => {
    const jog = flights(film((t) => ({ x: -5 + 3.5 * t, z: -5 }), 90, 2), ASPECT).filter((f) => f.dots.length > 18); expect(jog).toHaveLength(0);
  });
});
describe('a ball that is thrown, dropped and rolls away', () => {
  const end = pass(1.499)!, story = (t: number) => (t < 1.5 ? pass(t) : t < 1.9 ? { x: end.x - 2 * (t - 1.5), z: end.z + 1 * (t - 1.5) - (G / 2) * (t - 1.5) ** 2 } : t < 2.6 ? { x: end.x - 0.8 + 6 * (t - 1.9), z: end.z - 0.456 } : null);
  const line = (path: typeof story, seconds: number) => { const l = film(path, 45, seconds).filter((q) => path(q.t)); const dots = l.map((q) => ({ t: q.t, img: q.spots[0], a: Math.atan2((q.spots[0].x - 0.5) * ASPECT, q.pose.f), e: Math.atan2(0.5 - q.spots[0].y, q.pose.f), s: 0.7, free: true })); return { from: dots[0].t, to: dots[dots.length - 1].t, dots, score: 40, speed: 0.3 }; };
  it('is cut where its course changes', () => {
    const l = pieces(line(story, 3)); expect(l).toHaveLength(3); expect(l[0].from).toBeCloseTo(0.53, 1); expect(Math.abs(l[0].to - 1.5)).toBeLessThan(0.1); expect(Math.abs(l[1].to - 1.9)).toBeLessThan(0.12); expect(l.reduce((s, f) => s + f.score, 0)).toBeCloseTo(40);
  });
  it('is left alone when it is one throw, or turns only once', () => { expect(pieces(line(pass, 2))).toEqual([]); expect(pieces(line((t) => (t < 1.9 ? story(t) : null), 2))).toEqual([]); });
});
