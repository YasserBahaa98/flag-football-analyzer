import type { Pt } from './types';

export const ROUTES = ['Go', 'Slant', 'Post', 'Corner', 'In', 'Out', 'Curl', 'Comeback', 'Drag', 'Flat', 'Fade', 'Short'] as const;
export type Route = (typeof ROUTES)[number];

const deg = (r: number) => (r * 180) / Math.PI;

/**
 * Name a route from its shape. `path` is relative to the start: `depth` is
 * yards upfield and `inside` is yards toward the ball.
 */
export function nameRoute(path: { depth: number; inside: number }[]): { route: Route; breakAt: number } {
  const p: Pt[] = path.map((q) => ({ x: q.inside, y: q.depth }));
  const end = p[p.length - 1], start = p[0];
  let length = 0;
  for (let i = 1; i < p.length; i++) length += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  if (length < 3) return { route: 'Short', breakAt: 0 };

  const deepest = p.reduce((b, q, i) => (q.y > p[b].y ? i : b), 0);
  if (p[deepest].y - end.y > 1.2 && p[deepest].y > 3) {
    const back = { x: end.x - p[deepest].x, y: p[deepest].y - end.y };
    const angle = deg(Math.atan2(Math.abs(back.x), back.y));
    if (angle < 68) return { route: back.x < 0 && p[deepest].y >= 9 ? 'Comeback' : 'Curl', breakAt: deepest };
  }

  const chord = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  let far = 0, breakAt = 0;
  p.forEach((q, i) => {
    const d = Math.abs((end.x - start.x) * (start.y - q.y) - (start.x - q.x) * (end.y - start.y)) / chord;
    if (d > far) { far = d; breakAt = i; }
  });

  const heading = (a: Pt, b: Pt) => deg(Math.atan2(b.x - a.x, b.y - a.y)); // 0 upfield, + inside
  if (far < Math.max(0.7, length * 0.06)) {
    const h = heading(start, end);
    if (Math.abs(h) < 18) return { route: 'Go', breakAt: 0 };
    if (h > 0) return { route: h < 62 ? 'Slant' : 'Drag', breakAt: 0 };
    return { route: h > -50 ? 'Fade' : 'Flat', breakAt: 0 };
  }
  const h = heading(p[breakAt], end), depth = p[breakAt].y;
  if (Math.abs(h) < 18) return { route: 'Go', breakAt };
  if (h > 0) {
    if (h > 62) return { route: depth < 4 ? 'Drag' : 'In', breakAt };
    return { route: depth < 6.5 ? 'Slant' : 'Post', breakAt };
  }
  if (h < -62) return { route: depth < 4 ? 'Flat' : 'Out', breakAt };
  return { route: depth < 6.5 ? 'Fade' : 'Corner', breakAt };
}
