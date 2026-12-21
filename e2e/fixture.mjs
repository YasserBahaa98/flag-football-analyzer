// Renders one made-up play to a real video file and saves the true positions.
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');

mkdirSync('e2e/out/frames', { recursive: true });
const server = await createServer({ server: { port: 5310 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:5310/');
const { frames, truth } = await page.evaluate(async () => {
  const { demoGames, DEMO_CAMS, camFor } = await import('/src/demo/demo.ts');
  const { drawDemo } = await import('/src/demo/draw.ts');
  const { project } = await import('/src/demo/camera.ts');
  const plays = demoGames()[0].plays, play = plays.find((p) => p.offense === 'us' && p.result === 'complete' && p.moments.pull);
  const cam = DEMO_CAMS[camFor(play)], c = document.createElement('canvas'); c.width = 1280; c.height = 720;
  const frames = [], t0 = play.start - 0.5;
  for (let t = t0; t < play.end + 0.5; t += 1 / 25) { drawDemo(c.getContext('2d'), play, cam, t); frames.push(c.toDataURL('image/jpeg', 0.9)); }
  const spots = {};
  for (const [x, y] of [[10, 0], [15, 0], [35, 0], [10, 25], [15, 25], [35, 25]]) spots[`${x},${y}`] = project(cam, x, y);
  return { frames, truth: { t0, start: play.start, end: play.end, dir: play.dir, losX: play.losX, moments: play.moments, gain: play.gain, passerId: play.passerId, targetId: play.targetId, pullerId: play.pullerId, spots,
    agents: play.agents.map((a) => ({ id: a.playerId, side: a.side, path: a.path.filter((_, i) => i % 5 === 0).map((s) => ({ ...s, img: project(cam, s.x, s.y) })) })) } };
});
frames.forEach((f, i) => writeFileSync(`e2e/out/frames/${String(i).padStart(4, '0')}.jpg`, Buffer.from(f.split(',')[1], 'base64')));
writeFileSync('e2e/out/truth.json', JSON.stringify(truth));
const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '25', '-i', 'e2e/out/frames/%04d.jpg', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '12', 'e2e/out/play.mp4'], { stdio: 'inherit' });
await browser.close(); await server.close();
if (r.status) { console.error('ffmpeg is needed to build the test video'); process.exit(1); }
console.log(`Test video: ${frames.length} frames`);
