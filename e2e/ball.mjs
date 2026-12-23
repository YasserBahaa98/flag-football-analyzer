// Runs the ball AI through the browser's way to the graphics card. No card is needed: the browser imitates one, slowly but with the same steps.
// Unit tests run on the processor, and once missed that every graphics card got a wrong answer.
import { readdirSync, readFileSync } from 'node:fs';

export async function checkBall({ chromium, ok, url }) {
  const files = readdirSync('dist/assets'), net = files.find((f) => /^ball-.*\.onnx$/.test(f)), worker = files.find((f) => /^worker-.*\.js$/.test(f) && readFileSync(`dist/assets/${f}`, 'utf8').includes('other layout')); ok('the ball AI is part of the website', !!net && !!worker);
  const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage(); await p.goto(url);
    const said = await p.evaluate(([w, n]) => new Promise((done) => { const k = new Worker(w, { type: 'module' }); k.onmessage = (e) => done(e.data); k.onerror = (e) => done({ type: 'error', message: e.message }); k.postMessage({ type: 'load', url: n, size: [256, 128], card: true }); setTimeout(() => done({ type: 'error', message: 'no answer' }), 60000); }), [`/assets/${worker}`, `${url}assets/${net}`]);
    ok('the ball AI finds the ball on the graphics card, the first way', said.type === 'ready' && said.engine === 'gpu' && !said.note.includes('other layout'), JSON.stringify(said));
  } finally { await b.close(); }
}
