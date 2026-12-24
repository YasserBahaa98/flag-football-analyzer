// Runs the ball AI through the browser's way to the graphics card. No card is needed: the browser imitates one, slowly but with the same steps.
// Unit tests run on the processor, and once missed that every graphics card got a wrong answer.
import { readdirSync, readFileSync } from 'node:fs';

export async function checkBall({ chromium, ok, url }) {
  const files = readdirSync('dist/assets'), net = files.find((f) => /^ball-.*\.onnx$/.test(f)), worker = files.find((f) => /^worker-.*\.js$/.test(f) && readFileSync(`dist/assets/${f}`, 'utf8').includes('other layout')); ok('the ball AI is part of the website', !!net && !!worker);
  const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage(); await p.goto(url);
    const ask = (more) => p.evaluate(([w, n, more]) => new Promise((done) => { const k = new Worker(w, { type: 'module' }); k.onmessage = (e) => done(e.data); k.onerror = (e) => done({ type: 'error', message: e.message }); k.postMessage({ type: 'load', url: n, half: n, size: [256, 128], card: true, rest: 0.25, ...more }); setTimeout(() => done({ type: 'error', message: 'no answer' }), 60000); }), [`/assets/${worker}`, `${url}assets/${net}`, more]), said = await ask({ heavy: 20000 });
    ok('the ball AI finds the ball on the graphics card, the first way', said.type === 'ready' && said.engine === 'gpu' && /^graphics card, recorded: 1[23]/.test(said.note), JSON.stringify(said));
    // The imitated card needs far longer than a tenth of a millisecond, so with that limit it has to be left alone. That is no failure of the card.
    const slow = await ask({ heavy: 0.1 }); ok('a graphics card that is too slow in one go is left alone', slow.type === 'ready' && slow.engine === 'cpu' && slow.note.includes('too slow in one go') && !slow.upset, JSON.stringify(slow));
  } finally { await b.close(); }
}
