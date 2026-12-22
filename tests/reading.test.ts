import { expect, test } from 'vitest';
import { ownColor, type Path } from '../src/auto/people';
import { readPlay } from '../src/auto/reading';

type RGB = [number, number, number];
const RED: RGB = [143, 84, 86], NAVY: RGB = [99, 99, 104];
/** Shirts as a camera sees them: some in the sun or with white sleeves, some in shade. */
const shade = (c: RGB, k: number): RGB => c.map((v) => v + [0, 38, -30, 22, -14][k % 5]) as RGB;
/** Someone at (x, y) who sets off at two seconds with speed (vx, vy). The camera stands at the origin and looks along y. */
const person = (id: number, x: number, y: number, vx: number, vy: number, color: RGB, to = 7): Path => ownColor({ id, color, pts: Array.from({ length: Math.round(to * 10) }, (_, i) => {
  const t = i / 10, on = Math.max(0, Math.min(t, 5) - 2), g = { x: x + vx * on, y: y + vy * on }; return { t, img: { x: 0.5, y: 0.5 }, g, h: 0.1, score: 0.9, color };
}) });
/** Red attacks to the right. Its quarterback hardly moves and the two deep defenders only drift back. */
const play = () => [
  person(1, 0, 30, 5, 0, shade(RED, 0)), person(2, -0.3, 24, 5, 1, shade(RED, 1)), person(3, -0.4, 35, 5, -1, shade(RED, 2)), person(4, 0, 38, 5, 0, shade(RED, 3)), person(5, -8, 30.5, 0.2, 0, shade(RED, 1)),
  person(6, 6, 24, 3.5, 1, shade(NAVY, 0)), person(7, 5, 30, -4, 0, shade(NAVY, 1)), person(8, 6, 37, 3.5, 0, shade(NAVY, 2)), person(9, 12, 27, 1.8, 0, shade(NAVY, 3)), person(10, 12, 34, 1.8, 0, shade(NAVY, 1)),
];
const read = (l: Path[]) => readPlay(l, 0, 7, { across: Math.PI / 2, size: 5, width: 25, height: 5.5, lens: 1.2 });

test('tells two teams apart by colour, even when sun, shade and sleeves differ more than the shirts', () => {
  const r = read(play())!; expect(r.sure.teams).toBe(true); expect(r.down.x).toBeGreaterThan(0.9);
  const red = r.actors.filter((a) => a.team === r.offence).map((a) => a.path.id).sort((a, b) => a - b), navy = r.actors.filter((a) => a.team !== r.offence).map((a) => a.path.id).sort((a, b) => a - b);
  expect(red).toEqual([1, 2, 3, 4, 5]); expect(navy).toEqual([6, 7, 8, 9, 10]); expect(r.sure.people).toBe(true); expect(r.actors[r.passer!].path.id).toBe(5);
});

test('stays unsure about the players when one is missing', () => { const r = read(play().filter((p) => p.id !== 9))!; expect(r.sure.people).toBe(false); });

test('stays unsure about the teams when everybody wears the same', () => {
  const r = read(play().map((p, i) => ({ ...p, ...ownColor({ ...p, pts: p.pts.map((q) => ({ ...q, color: shade(NAVY, i) })) }) })))!; expect(r.sure.teams).toBe(false);
});

test('one patch of grass or somebody passing in front does not change a shirt', () => {
  const p = person(1, 0, 30, 0, 0, RED); p.pts.slice(0, 15).forEach((q) => (q.color = [90, 130, 60])); expect(ownColor(p).color).toEqual(RED);
});
