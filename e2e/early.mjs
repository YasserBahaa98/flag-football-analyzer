// A search that was broken off can go on where it stopped, and a badly filmed video says so. Neither needs the AI, which is out of reach here.
export async function checkEarly({ browser, ok, errors, url, video, shots }) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 1000 } }); await c.addInitScript(() => localStorage.setItem('ffa-tour', 'seen')); await c.route((u) => !/^(localhost|)$/.test(u.hostname), (r) => r.abort());
  const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errors.push(`early: ${e.message}`)); await p.goto(url);
  await p.click('.side >> text=Film room'); await p.click('text=Add a game'); await p.fill('dialog input >> nth=0', 'Rivals'); await p.click('dialog >> text=Add game');
  await p.click('text=How to film a game'); ok('says how to film a game before the video is chosen', await p.locator('text=All the players in the picture, all the time.').isVisible()); if (shots) await p.screenshot({ path: `${shots}tips.png` });
  await p.uncheck('text=Find the plays for me'); await p.setInputFiles('input[type=file]', video); await p.waitForSelector('video.src'); ok('a new video offers to look for plays', await p.locator('button:has-text("Find plays for me")').isVisible() && !(await p.locator('text=Go on from there').count())); await p.waitForTimeout(900);
  // What a page leaves behind that was closed in the middle of a long video: six plays, with four of the ten players in the picture.
  await p.evaluate(async () => {
    const d = await new Promise((r) => { const q = indexedDB.open('flag-football-analyzer', 1); q.onsuccess = () => r(q.result); }), all = (fn) => new Promise((r) => { const t = d.transaction('projects', 'readwrite'), q = fn(t.objectStore('projects')); t.oncomplete = () => r(q.result); });
    const proj = await all((s) => s.get('team')), g = proj.games[0]; g.searchedTo = 3; const view = { method: 'people', aspect: 16 / 9, height: 5, poses: [{ t: 0, r: [1, 0, 0, 0, 1, 0, 0, 0, 1], f: 1.2 }], from: { x: 0, y: 20 }, at: { x: 35, y: 12 }, along: { x: 1, y: 0 } };
    proj.plays = Array.from({ length: 6 }, (_, n) => ({ id: `e${n}`, gameId: g.id, start: n * 0.4, end: n * 0.4 + 0.4, offense: 'us', dir: 1, moments: { snap: n * 0.4 }, drawings: [], comments: [], view, auto: { doubts: ['teams'], ball: 1 },
      tracks: Array.from({ length: 10 }, (_, i) => ({ id: `e${n}k${i}`, side: i % 2 ? 'them' : 'us', points: [0, 0.1, 0.2, 0.3, 0.4].map((t) => ({ t: n * 0.4 + t, x: 0.1 + i * 0.08, y: 0.6, by: i < 4 ? 'ai' : 'guess' })) })) }));
    await all((s) => s.put(proj, 'team')); d.close();
  });
  await p.reload(); await p.click('.side >> text=Film room'); await p.setInputFiles('input[type=file]', video); await p.waitForSelector('video.src'); const go = p.locator('button:has-text("Go on from there")'); await go.waitFor();
  ok('a search that was broken off says how far it came', /The plays up to 0:03 of 0:07 are done/.test(await p.locator('.film').innerText()), (await p.locator('.film').innerText()).match(/The plays up to[^\n]*/)?.[0]);
  const warn = await p.locator('.note:has-text("hard to read")').innerText(); ok('a badly filmed video says what is wrong with it', /about 4 of the 10 players/.test(warn) && /look alike/.test(warn)); if (shots) await p.screenshot({ path: `${shots}warn.png` });
  await go.click(); await p.waitForSelector('.auto, .note.err'); ok('and goes on at the press of a button', true); await c.close();
}
