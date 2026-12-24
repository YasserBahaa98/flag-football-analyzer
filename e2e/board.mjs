// Lets the website's own reader look at a score board that is drawn on the spot.
import { readdirSync, readFileSync } from 'node:fs';

export async function checkBoard({ chromium, ok, url }) {
  const files = readdirSync('dist/assets'), net = (n) => files.find((f) => new RegExp(`^${n}-.*\\.onnx$`).test(f)), find = net('find'), read = net('read'), worker = files.find((f) => /^worker-.*\.js$/.test(f) && /longest/.test(readFileSync(`dist/assets/${f}`, 'utf8'))); ok('the score board reader is part of the website', !!find && !!read && !!worker);
  const b = await chromium.launch();
  try {
    const p = await b.newPage(); await p.goto(url);
    const words = await p.evaluate(([w, find, read]) => new Promise((done) => {
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1920; c.height = 150; g.fillStyle = '#3f6f3f'; g.fillRect(0, 0, 1920, 150); g.fillStyle = '#0a2a5a'; g.fillRect(200, 40, 1500, 70); g.fillStyle = '#fff'; g.font = '600 38px sans-serif'; [['USA', 300], ['26', 420], ['ESP', 640], ['13', 760], ['1st', 960], ['01:14', 1060], ['4th', 1300], ['DOWN', 1400]].forEach(([s, x]) => g.fillText(s, x, 88));
      const k = new Worker(w, { type: 'module' }), d = g.getImageData(0, 0, 1920, 150); k.onerror = (e) => done({ type: 'error', message: e.message }); setTimeout(() => done({ type: 'error', message: 'no answer' }), 60000);
      k.onmessage = (e) => (e.data.type === 'ready' ? k.postMessage({ type: 'look', pic: { w: 1920, h: 150, d: d.data }, longest: 1920 }) : done(e.data)); k.postMessage({ type: 'load', find, read });
    }), [`/assets/${worker}`, `${url}assets/${find}`, `${url}assets/${read}`]);
    const said = (words.words ?? []).sort((a, b) => a.x - b.x).map((q) => q.s).join(' '); ok('it reads the score, the clock and the down', /USA ?26 ESP ?13 ?1st ?01:14 ?4th ?DOWN/.test(said), said || words.message);
  } finally { await b.close(); }
}
