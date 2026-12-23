import { describe, expect, test } from 'vitest';
import { emptyProject } from '../src/core/types';
import { demoProject } from '../src/demo/demo';
import { around, ASKS, has, isTopic, placeCard, topic, TOUR, type Box } from '../src/ui/tourplan';

const card = { w: 340, h: 220 };
const hides = (p: { x: number; y: number }, t: Box) => p.x < t.x + t.w && p.x + card.w > t.x && p.y < t.y + t.h && p.y + card.h > t.y;
describe('where the card goes', () => {
  test.each<[string, Box]>([['a button at the top right', { x: 1200, y: 22, w: 160, h: 40 }], ['the menu on the left', { x: 6, y: 260, w: 84, h: 130 }], ['a list down the right side', { x: 1024, y: 90, w: 384, h: 760 }], ['the replay with details beside it', { x: 124, y: 130, w: 940, h: 768 }], ['a row at the bottom', { x: 140, y: 830, w: 560, h: 50 }]])('beside %s', (_, t) => {
    const p = placeCard(t, card, { w: 1440, h: 900 }); expect(hides(p, t)).toBe(false); expect(p.covers).toBe(0);
  });
  test('always on the screen, whatever the target and the screen', () => {
    for (const [w, h, floor] of [[1440, 900, 0], [1024, 700, 0], [390, 844, 62], [360, 640, 62]]) for (let x = -200; x < w + 200; x += 90) for (let y = -300; y < h + 300; y += 90) for (const [tw, th] of [[40, 40], [300, 60], [360, 480], [1200, 800]]) {
      const c = { w: Math.min(340, w - 24), h: 220 }, p = placeCard({ x, y, w: tw, h: th }, c, { w, h }, floor); expect(p.x >= 0 && p.y >= 0 && p.x + c.w <= w && p.y + c.h <= h - floor, JSON.stringify({ w, h, x, y, tw, th, p })).toBe(true);
    }
  });
  test('without room it hides as little as it can', () => { const t = { x: 14, y: 150, w: 362, h: 480 }, p = placeCard(t, card, { w: 390, h: 844 }, 62); expect(p.y).toBe(844 - 62 - card.h - 12); });
});

describe('what the tour shows', () => {
  const demo = demoProject();
  test('every step and every entry has something to say, wherever it runs', () => {
    for (const id of [...TOUR, ...ASKS.flatMap(([, l]) => l)]) for (const proj of [demo, emptyProject()]) { const l = topic(id).places(around(proj, null, false)); expect(l.length).toBeGreaterThan(0); for (const p of l) for (const [target, text] of p.at) { expect(target).toBeTruthy(); expect(text.length).toBeLessThan(175); } }
    for (const [, l] of ASKS) for (const id of l) expect(topic(id).label).not.toBe('');
  });
  test('the demo season can show everything that a new team cannot', () => { for (const id of TOUR) { const n = topic(id).need; expect(has(demo, n) || n === 'own').toBe(true); expect(has(emptyProject(), n)).toBe(n === 'own'); } });
  test('it stays with the play on screen, and points at the ball panel only for a play the app made', () => {
    const third = demo.plays[2].id; expect(around(demo, third, false).play!.id).toBe(third); expect(around(demo, 'gone', false).play).toBeDefined();
    expect(topic('ball').places(around(demo, null, false))[0].page).toBe('film'); const own = structuredClone(demo); own.plays[4].auto = { doubts: [] } as never; const [first] = topic('ball').places(around(own, null, false)); expect([first.page, first.q?.play]).toEqual(['replay', own.plays[4].id]);
  });
  test('a saved step from an older version is not trusted', () => { expect(isTopic('replay')).toBe(true); expect(isTopic('toString')).toBe(false); expect(isTopic(3)).toBe(false); });
});
