import { project, type Cam } from './camera';
import { demoField } from './demo';
import type { SimPlay, Truth } from './sim';

const at = (p: Truth[], t: number) => p[Math.max(0, Math.min(p.length - 1, Math.round((t - p[0].t) / 0.02)))];

/** Draw one frame of the made-up demo game as if filmed by the demo camera. */
export function drawDemo(c: CanvasRenderingContext2D, p: SimPlay, cam: Cam, t: number) {
  const W = c.canvas.width, H = c.canvas.height, f = demoField;
  const P = (x: number, y: number, z = 0) => { const q = project(cam, x, y, z); return q && { x: q.x * W, y: q.y * H, s: q.scale * H }; };
  const sky = c.createLinearGradient(0, 0, 0, H * 0.35);
  sky.addColorStop(0, '#a9cbe0'); sky.addColorStop(1, '#dfeaee');
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  const far = P(cam.aimX, 60)!.y;
  c.fillStyle = '#6f8d6b'; c.fillRect(0, far - 26, W, 40);
  c.fillStyle = '#4f8a52'; c.fillRect(0, far, W, H);
  const poly = (pts: [number, number][], fill: string) => { c.beginPath(); pts.forEach(([x, y], i) => { const q = P(x, y); if (q) (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); }); c.closePath(); c.fillStyle = fill; c.fill(); };
  for (let x = 0; x < f.length; x += 5) poly([[x, 0], [x + 5, 0], [x + 5, f.width], [x, f.width]], x < f.endzone || x >= f.length - f.endzone ? '#3f7a68' : (x / 5) % 2 ? '#5a9a5c' : '#54925a');
  c.strokeStyle = 'rgba(255,255,255,.88)'; c.lineWidth = 2;
  const line = (a: [number, number], b: [number, number]) => { const q = P(...a), r = P(...b); if (q && r) { c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(r.x, r.y); c.stroke(); } };
  line([0, 0], [f.length, 0]); line([0, f.width], [f.length, f.width]);
  for (const x of [0, f.endzone, f.length / 2, f.length - f.endzone, f.length]) line([x, 0], [x, f.width]);
  c.fillStyle = '#ff7a1a';
  for (const x of [0, f.endzone, f.endzone + 5, f.length / 2, f.length - f.endzone - 5, f.length - f.endzone, f.length]) for (const y of [0, f.width]) {
    const q = P(x, y); if (q) { c.beginPath(); c.moveTo(q.x - q.s * 0.16, q.y); c.lineTo(q.x + q.s * 0.16, q.y); c.lineTo(q.x, q.y - q.s * 0.42); c.fill(); }
  }
  const who = p.agents.map((a) => ({ a, s: at(a.path, t) })).sort((a, b) => b.s.y - a.s.y);
  for (const { a, s } of who) {
    const q = P(s.x, s.y); if (!q) continue;
    const u = q.s, us = a.side === 'us', stride = Math.sin(t * (4 + s.speed * 1.6) + a.playerId.charCodeAt(1)) * Math.min(1, s.speed / 5) * 0.32;
    c.fillStyle = 'rgba(10,30,15,.28)'; c.beginPath(); c.ellipse(q.x, q.y, u * 0.42, u * 0.12, 0, 0, 7); c.fill();
    c.lineCap = 'round'; c.strokeStyle = us ? '#2b2f38' : '#e8e8e4'; c.lineWidth = u * 0.17;
    for (const k of [1, -1]) { c.beginPath(); c.moveTo(q.x, q.y - u * 0.9); c.lineTo(q.x + stride * u * k, q.y - u * 0.04); c.stroke(); }
    c.fillStyle = '#f2c500'; c.fillRect(q.x - u * 0.33, q.y - u * 0.98, u * 0.1, u * 0.42); c.fillRect(q.x + u * 0.23, q.y - u * 0.98, u * 0.1, u * 0.42);
    c.fillStyle = us ? '#e2551c' : '#2f66c4'; c.beginPath(); c.roundRect(q.x - u * 0.27, q.y - u * 1.62, u * 0.54, u * 0.78, u * 0.14); c.fill();
    c.fillStyle = ['#8d5a3b', '#c98f68', '#e3b48f', '#5e3b28'][a.playerId.charCodeAt(1) % 4]; c.beginPath(); c.arc(q.x, q.y - u * 1.8, u * 0.16, 0, 7); c.fill();
  }
  const m = p.moments, get = (id: string, time: number) => at(p.agents.find((a) => a.playerId === id)!.path, time);
  let b: { x: number; y: number; z: number } | null = null;
  const passer = get(p.passerId, t), target = get(p.targetId, t);
  if (t < m.snap) b = { x: p.losX, y: f.width / 2, z: 0.15 };
  else if (m.throw && t < m.throw) b = { ...passer, z: 1.5 };
  else if (m.throw) {
    const land = m.catch ?? m.throw + 1, k = Math.min(1, (t - m.throw) / (land - m.throw)), a = get(p.passerId, m.throw), e = get(p.targetId, land), T = land - m.throw;
    b = k < 1 ? { x: a.x + (e.x - a.x) * k, y: a.y + (e.y - a.y) * k, z: 2 + 0.5 * 10.7 * T * T * k * (1 - k) - 0.7 * k } : m.catch ? { ...target, z: 1.2 } : { x: e.x, y: e.y, z: 0.1 };
  } else b = { ...(t < m.snap + 0.7 ? passer : target), z: 1.1 };
  const q = P(b.x, b.y, b.z);
  if (q) { c.fillStyle = '#6b3416'; c.strokeStyle = '#fff'; c.lineWidth = 1; c.beginPath(); c.ellipse(q.x, q.y, Math.max(3, q.s * 0.17), Math.max(2, q.s * 0.1), -0.5, 0, 7); c.fill(); c.stroke(); }
  c.fillStyle = 'rgba(13,23,20,.72)'; c.fillRect(W - 232, 14, 218, 32); c.fillStyle = '#fff'; c.font = '600 17px Barlow, sans-serif'; c.textAlign = 'center'; c.fillText('DEMO: MADE-UP GAME', W - 123, 36); c.textAlign = 'start';
}
