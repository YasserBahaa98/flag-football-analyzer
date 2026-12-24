// The camera stays as chosen from play to play, and the graphics card has nothing to do while nothing moves.
export async function checkCard({ browser, ok, errors, url }) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 720 } }); await c.addInitScript(() => {
    try { localStorage.setItem('ffa-tour', 'seen'); } catch { /* no storage */ }
    window.__draws = 0; window.__frames = 0; let last = -1;
    for (const G of [WebGL2RenderingContext, WebGLRenderingContext]) for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const was = G.prototype[k]; if (was) G.prototype[k] = function (...a) { window.__draws++; const f = Math.floor(performance.now() * 2) / 2; if (f - last > 6) window.__frames++; last = f; return was.apply(this, a); }; }
  });
  const p = await c.newPage(); p.on('pageerror', (e) => errors.push(`card: ${e.message}`)); await p.goto(url); await p.click('text=/demo season/i'); await p.waitForTimeout(400); await p.evaluate(() => { location.hash = '#/replay'; }); await p.waitForSelector('canvas');
  const on = (name) => p.locator('button', { hasText: name }).first(), pressed = async (name) => (await on(name).getAttribute('aria-pressed')) === 'true' || /\bon\b/.test((await on(name).getAttribute('class')) ?? '');
  for (const cam of ['Sideline', 'Overhead', 'Follow']) { await on(cam).click(); await p.click('[aria-label="Next play"]'); await p.waitForTimeout(500); ok(`the ${cam} camera stays when the play changes`, await pressed(cam)); }
  await on('Sideline').click(); if (await p.locator('.ctrl button[title^="Pause"], button[aria-label^="Pause"]').count()) await p.keyboard.press(' ');
  await p.waitForTimeout(3000); const a = await p.evaluate(() => window.__draws); await p.waitForTimeout(2500); const b = await p.evaluate(() => window.__draws); ok('a still replay draws nothing at all', a > 0 && a === b, `${a} ${b}`);
  await p.keyboard.press(' '); await p.waitForTimeout(700); const f0 = await p.evaluate(() => [window.__draws, window.__frames, performance.now()]); await p.waitForTimeout(1500); const f1 = await p.evaluate(() => [window.__draws, window.__frames, performance.now()]), rate = (f1[1] - f0[1]) / ((f1[2] - f0[2]) / 1000);
  ok('it does draw while playing, but never faster than needed', f1[0] > f0[0] && rate < 80, rate.toFixed(0));
  await c.close();
  await checkPull({ browser, ok, errors, url });
}

/** A flag pull the app saw is shown as a guess, counts once a coach agrees, and can be set by hand and taken away again. */
export async function checkPull({ browser, ok, errors, url }) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await c.addInitScript(() => localStorage.setItem('ffa-tour', 'seen')); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(`pull: ${e.message}`));
  await p.goto(url); await p.click('text=/demo season/i'); await p.waitForTimeout(400); // Only a season somebody has worked on is stored, so the snap is set once.
  await p.evaluate(() => { location.hash = '#/film'; }); await p.click('.plist button >> nth=1'); await p.waitForTimeout(400); await p.keyboard.press('s'); await p.waitForTimeout(1500);
  // The demo's plays were made by hand. One of them is turned into a play the app has read from a video.
  const id = await p.evaluate(async () => {
    const d = await new Promise((r) => { const q = indexedDB.open('flag-football-analyzer', 1); q.onsuccess = () => r(q.result); }), all = (fn) => new Promise((r) => { const t = d.transaction('projects', 'readwrite'), q = fn(t.objectStore('projects')); t.oncomplete = () => r(q.result); });
    const proj = await all((s) => s.get('demo')); if (!proj) return null; const y = proj.plays.find((k) => k.result === 'complete' && k.pullerId && k.moments.pull && k.moments.catch && !k.touchdown && k.tracks.length), { snap, pull } = y.moments;
    y.auto = { doubts: [], saw: { snap, throw: y.moments.throw, catch: y.moments.catch, targetId: y.targetId, result: y.result, pull, pullerId: y.pullerId } }; delete y.moments.pull; delete y.pullerId; delete y.gain; delete y.missedPullIds; await all((s) => s.put(proj, 'demo')); return y.id;
  });
  if (!id) throw new Error('the demo season was not stored'); await p.goto(`${url}?back#/replay?play=${id}`); await p.waitForSelector('[data-tour="ball"]'); const says = () => p.locator('[data-tour="ball"]').innerText();
  ok('a flag pull the app saw is shown as a guess', /It looks like .* pulled the flag\./.test(await says()) && (await p.locator('text=Flag pull?').count()) > 0); await p.click('text=That\'s right'); await p.waitForTimeout(300);
  ok('and is certain once a coach agrees', /pulled the flag\./.test(await says()) && !/It looks like/.test(await says()) && !(await p.locator('text=Flag pull?').count())); await p.click('text=No flag was pulled'); await p.waitForTimeout(200); ok('it can be taken away', !/pulled the flag\./.test(await says()));
  const who = p.locator('.plist button'), set = p.locator('text=Pulled the flag now'); for (let i = 0; i < (await who.count()) && !(await set.count()); i++) { await who.nth(i).click(); await p.waitForTimeout(80); }
  await p.locator('.tl input').evaluate((e) => { e.value = String(Number(e.max) - 0.6); e.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(200); await set.click(); await p.waitForTimeout(300); ok('and set by hand', /pulled the flag\./.test(await says()));
  // Another play, in which the app saw no throw: the button leads there from any play, the panel asks, and one answer settles it.
  await p.waitForTimeout(900); const lost = await p.evaluate(async (id) => {
    const d = await new Promise((r) => { const q = indexedDB.open('flag-football-analyzer', 1); q.onsuccess = () => r(q.result); }), all = (fn) => new Promise((r) => { const t = d.transaction('projects', 'readwrite'), q = fn(t.objectStore('projects')); t.oncomplete = () => r(q.result); });
    const proj = await all((s) => s.get('demo')), here = proj.plays.find((k) => k.id === id), y = proj.plays.find((k) => k.id !== id && k.gameId === here.gameId && k.result === 'complete' && k.tracks.length), snap = y.moments.snap;
    y.auto = { doubts: [], saw: { snap } }; y.moments = { snap }; for (const k of ['result', 'targetId', 'pullerId', 'gain', 'touchdown', 'missedPullIds']) delete y[k]; await all((s) => s.put(proj, 'demo')); return y.id;
  }, id);
  await p.goto(`${url}?again#/replay?play=${id}`); await p.waitForSelector('text=Next to check (1)'); await p.click('text=Next to check (1)'); await p.waitForSelector('text=What happened to the ball?'); const there = p.url().includes(lost); await p.click('text=It was a pass'); await p.waitForSelector('text=/press "Thrown now"/');
  await p.locator('.ask .btn', { hasText: 'Sack' }).click(); await p.waitForTimeout(200); ok('leads to the plays the app is not sure about, and asks', there && !(await p.locator('text=What happened to the ball?').count()) && !(await p.locator('text=/Next to check/').count())); await c.close();
}
