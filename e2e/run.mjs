// Uses the built app the way a coach would, from opening a video to a player report.
// Needs ffmpeg and Playwright with Chromium. Run "npm run build" first.
import { preview } from 'vite';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
const { chromium } = createRequire(import.meta.url)('playwright');
import { checkCard } from './card.mjs';
import { checkEarly } from './early.mjs';
import { checkTour } from './tour.mjs';
if (!existsSync('e2e/out/play.mp4')) await import('./fixture.mjs');

const truth = JSON.parse(readFileSync('e2e/out/truth.json', 'utf8')), OUT = 'e2e/out/';
const server = await preview({ preview: { port: 5320 }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const { checkBall } = await import('./ball.mjs'); const { checkBoard } = await import('./board.mjs');
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = [], outside = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) outside.push(r.url()); });
/** A browser that has been here before, so the welcome does not show. */
const known = async (o) => { const c = await browser.newContext(o); await c.addInitScript(() => localStorage.setItem('ffa-tour', 'seen')); return c; };
let passed = 0;
const ok = (name, cond, extra = '') => { if (!cond) throw new Error(`FAILED: ${name} ${extra}`); passed++; console.log(`  ok  ${name} ${extra}`); };
const inPlay = (t) => t - truth.t0;
const clickImg = async (p) => { const b = await page.locator('svg.over').boundingBox(); await page.mouse.click(b.x + p.x * b.width, b.y + p.y * b.height); };
const seek = (t) => page.evaluate((v) => new Promise((r) => { const el = document.querySelector('video.src'); if (Math.abs(el.currentTime - v) < 0.001) return r(); el.addEventListener('seeked', () => setTimeout(r, 40), { once: true }); el.currentTime = v; }), t);
const time = () => page.evaluate(() => document.querySelector('video.src').currentTime);
const tab = (n) => page.click(`[role=tab]:has-text("${n}")`);

try {
  await page.goto('http://localhost:5320/'); await page.click('dialog >> text="Skip"');
  await page.fill('label:has-text("Team name") input', 'Test Tigers'); await page.keyboard.press('Tab');
  await page.click('.side >> text=Film room');
  await page.click('text=Add a game'); await page.fill('dialog input >> nth=0', 'Rivals'); await page.click('dialog >> text=Add game');

  writeFileSync(`${OUT}bad.mov`, 'not a video');
  await page.setInputFiles('input[type=file]', `${OUT}bad.mov`);
  await page.waitForSelector('text=cannot read that video format'); ok('explains an unsupported video', true);
  ok('offers to do everything by itself', await page.isChecked('text=Find the plays for me')); await page.uncheck('text=Find the plays for me');
  await page.setInputFiles('input[type=file]', `${OUT}play.mp4`);
  await page.waitForSelector('video.src'); ok('opens a real MP4', true);

  await seek(inPlay(truth.start)); await page.click('text=Start of play');
  await seek(inPlay(truth.end)); await page.click('text=End of play');
  await page.waitForSelector('text=1 in this game'); ok('cuts a play', true);

  await page.selectOption('label:has-text("Down") select', '1'); await page.fill('label:has-text("Yards to go") input', '20'); await page.keyboard.press('Tab');
  await page.fill('label:has-text("Play name") input', 'Slants'); await page.keyboard.press('Tab');
  for (const [k, key] of [['snap', 's'], ['throw', 't'], ['catch', 'c'], ['pull', 'f']]) { await seek(inPlay(truth.moments[k])); await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press(key); }
  await page.selectOption('label:has-text("Result") select', 'complete');
  const answers = { Passer: '7', 'Thrown to': '11', 'Flag pulled by': '4' };
  for (const [label, n] of Object.entries(answers)) { page.once('dialog', (d) => d.accept(n)); await page.selectOption(`label:has-text("${label}") select >> nth=0`, '+'); await page.waitForTimeout(60); }
  ok('tags moments, result and players', (await page.locator('.steps .ok').count()) >= 1);

  await tab('Field');
  const mark = { '10,0': 'Near sideline, left goal line', '35,0': 'Near sideline, midfield', '10,25': 'Far sideline, left goal line', '35,25': 'Far sideline, midfield', '15,0': 'Near sideline, left no-run line' };
  for (const [k, label] of Object.entries(mark)) { await clickImg(truth.spots[k]); await page.click(`[aria-label="${label}"]`); }
  await page.waitForSelector('text=Mapped and checked'); ok('maps the field and checks it', true, await page.locator('.note:has-text("Mapped and checked")').innerText());
  await page.screenshot({ path: `${OUT}map.png` });

  await page.click('text=Next: players');
  await page.waitForTimeout(2500);
  ok('does not claim a still camera moved', !(await page.locator('text=The camera moved during this play').count()));
  const others = truth.agents.filter((a) => a.side === 'us' && ![truth.passerId, truth.targetId].includes(a.id)).slice(0, 2);
  const people = [[truth.passerId, 'us', 'Player 7'], [truth.targetId, 'us', 'Player 11'], [truth.pullerId, 'them', 'Opponent 4'], ...others.map((a, i) => [a.id, 'us', String(50 + i)])];
  for (const [id, side, name] of people) {
    const path = truth.agents.find((a) => a.id === id).path;
    await page.click('text=Trace a player'); await page.waitForTimeout(120);
    for (let last = -1; ;) {
      const now = await time(); if (now <= last + 0.01) break; last = now;
      const s = path.reduce((b, q) => (Math.abs(inPlay(q.t) - now) < Math.abs(inPlay(b.t) - now) ? q : b));
      await clickImg(s.img); await page.waitForTimeout(70);
    }
    await page.selectOption('label:has-text("Team") select', side);
    const sel = page.locator('label:has-text("Player") select').last(), opt = await sel.locator('option', { hasText: name }).count();
    if (opt) await sel.selectOption(await sel.locator('option', { hasText: name }).first().getAttribute('value')); else { page.once('dialog', (d) => d.accept(name)); await sel.selectOption('+'); }
    await page.click('text=Done clicking');
  }
  ok('traces five players by hand', (await page.locator('text=5 tracks').count()) === 1);
  await page.screenshot({ path: `${OUT}track.png` });
  await tab('Notes'); await page.click('button:has-text("Arrow")');
  const b = await page.locator('svg.over').boundingBox(); await page.mouse.move(b.x + 300, b.y + 200); await page.mouse.down(); await page.mouse.move(b.x + 420, b.y + 260); await page.mouse.up();
  await page.selectOption('label:has-text("For") select', { label: '#11 Player 11' }); await page.fill('textarea', 'Great <b>catch</b>'); await page.click('text=Save comment');
  ok('draws and comments', (await page.locator('svg.over path').count()) > 0);

  await page.click('.side >> text=Replay'); await page.waitForSelector('.replay3d canvas'); await page.click('.ctrl >> text=Catch'); await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}replay.png` }); ok('plays back in 3D', true);
  const at = () => page.locator('.tl input').inputValue().then(Number);
  await page.click('.ctrl >> text=Snap'); const t0 = await at(); await page.click('.replay .play'); await page.waitForTimeout(900); await page.click('.replay .play'); const t1 = await at(); await page.waitForTimeout(250);
  ok('replay plays and pauses', t1 > t0 + 0.4 && Math.abs((await at()) - t1) < 0.02, `${t0.toFixed(1)}s to ${t1.toFixed(1)}s`);
  await page.locator('h1').click(); await page.keyboard.press('ArrowRight'); ok('arrow keys step the replay', Math.abs((await at()) - t1 - 0.1) < 0.02);
  const cams = ['Orbit', 'Free roam', 'Sideline', 'Overhead', 'Behind QB', 'Defence', 'Follow', "Player's eyes"];
  for (const [i, c] of cams.entries()) { await page.keyboard.press(String(i + 1)); await page.waitForSelector(`.cams [aria-pressed=true]:text-is("${c}")`); await page.waitForTimeout(120); }
  ok('all eight cameras work', true); await page.keyboard.press('3'); await page.waitForTimeout(1000);
  await page.click('.cams >> text=2D'); await page.waitForSelector('svg.replay2d'); await page.click('.cams >> text=Behind QB'); await page.waitForSelector('.replay3d canvas'); await page.waitForTimeout(300); ok('switches to 2D and back', true);
  await page.click('.ctrl >> text=Snap'); await page.waitForTimeout(300);
  if (await page.locator('.plist [aria-current=true]').count()) await page.click('.plist [aria-current=true]');
  const box = await page.locator('.replay3d canvas').boundingBox(); let hit = false;
  for (let y = 0.45; y < 0.95 && !hit; y += 0.06) { await page.mouse.click(box.x + box.width / 2, box.y + box.height * y); await page.waitForTimeout(60); hit = (await page.locator('.plist [aria-current=true]').count()) > 0; }
  ok('tapping a player in 3D selects them', hit);
  if (await page.locator('.plist [aria-current=true]').count()) await page.click('.plist [aria-current=true]');
  // What if?: drag a player while paused, play it, change it, and return to the very same picture.
  await page.click('.cams >> text=Overhead'); await page.click('.ctrl >> text=Snap'); for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight'); await page.mouse.move(5, 5); await page.waitForTimeout(1200);
  const canvas = page.locator('.replay3d canvas'), pic = async () => { await page.mouse.move(5, 5); await page.waitForTimeout(300); return (await canvas.screenshot()).toString('base64'); }, before = await pic(), t2 = await at(), b2 = await canvas.boundingBox();
  const grab = async () => { for (let y = 0.15; y < 0.9; y += 0.05) for (let x = 0.15; x < 0.9; x += 0.02) { const p = [b2.x + b2.width * x, b2.y + b2.height * y]; await page.mouse.move(...p); if (await canvas.evaluate((c) => c.style.cursor === 'pointer')) return p; } throw new Error('no player to drag'); };
  const pull = async (dx, dy) => { const p = await grab(); await page.mouse.down(); await page.mouse.move(p[0] + dx, p[1] + dy, { steps: 14 }); await page.mouse.up(); await page.waitForTimeout(150); };
  await pull(150, 40); await page.waitForSelector('.whatif.on'); const one = await pic(); await pull(60, 50); const two = await pic(); await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  ok('what if: players can be dragged and undone', one !== before && two !== one && (await pic()) === one);
  const smooth = async () => { await page.click('[aria-label="Lines and view"]'); await page.click('text=Smooth lines'); await page.keyboard.press('Escape'); await page.waitForSelector('.pop', { state: 'detached' }); };
  await smooth(); const exact = await pic(); await smooth(); ok('smooth lines can be switched off and on', exact !== one && (await pic()) === one);
  const ways = await page.locator('select[aria-label="Ball"] option').count(); await page.selectOption('select[aria-label="Ball"]', { index: ways - 1 }); await page.selectOption('select[aria-label="Other players"]', 'stay');
  await page.click('text=Play my version'); let t3 = t2; for (let i = 0; i < 40 && t3 <= t2 + 0.3; i++) { await page.waitForTimeout(150); t3 = await at(); } await page.keyboard.press(' '); await page.waitForTimeout(100); await pull(-60, 30);
  ok('what if: plays the new version, and can branch again from it', ways > 2 && t3 > t2 + 0.3 && (await page.locator('.tip3d').innerText()).includes('yards, about'), JSON.stringify({ ways, from: +t2.toFixed(2), after: +t3.toFixed(2) }));
  await page.keyboard.press('b'); await page.waitForTimeout(200); ok('what if: goes back to the real play where it was paused', (await page.locator('.whatif.on').count()) === 0 && (await at()) === t2 && (await pic()) === before);
  await page.click('.replay .play'); await page.waitForTimeout(500); await page.click('.cams >> text=Free roam'); await page.waitForTimeout(200); await page.keyboard.down('d'); await page.waitForTimeout(500); await page.keyboard.up('d'); const t4 = await at(); ok('free roam works while it plays', t4 > t2 + 0.5 || t4 >= Number(await page.locator('.tl input').getAttribute('max')) - 0.05);
  await page.waitForFunction(() => document.querySelector('.replay .play').textContent === 'Play', undefined, { timeout: 15000 }); await page.mouse.move(5, 5); const r0 = await pic(); await page.keyboard.down('w'); await page.waitForTimeout(500); await page.keyboard.up('w'); const r1 = await pic(); await page.mouse.move(b2.x + 20, b2.y + 40); await page.mouse.down(); await page.mouse.move(b2.x + 140, b2.y + 60, { steps: 5 }); await page.mouse.up(); ok('free roam moves with the keys and looks with the mouse', r1 !== r0 && (await pic()) !== r1);
  await page.selectOption('select[aria-label="Speed"]', '1');
  const [mov] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('[aria-label="Save clip"]')]); const clip = `${OUT}clip.${mov.suggestedFilename().split('.').pop()}`; await mov.saveAs(clip);
  const info = execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_name,width,height,nb_read_packets', '-of', 'csv=p=0', clip]).toString().trim().split(',');
  ok('saves the replay as a video', Number(info[1]) > 600 && Number(info[3]) > 20, `${mov.suggestedFilename()}: ${info.join(' ')}`);
  // The real video beside the replay, on one clock.
  await page.click('text=Video side by side'); await page.waitForSelector('.pane.vid video'); await page.click('.ctrl >> text=Throw'); await page.waitForTimeout(500);
  const gap = () => page.evaluate(() => Math.abs(document.querySelector('.pane.vid video').currentTime - Number(document.querySelector('.tl input').value)));
  ok('video beside the replay shows the same moment', (await gap()) < 0.011);
  const drift = (ms) => page.evaluate((ms) => new Promise((done) => { const v = document.querySelector('.pane.vid video'), b = document.querySelector('.tl input'), a = v.currentTime, end = performance.now() + ms; let n = 0, last = 0, slow = 0; const g = [];
    // Watched for long enough that real drift would add up, while the jitter of single pictures averages out.
    // The replay can only be as fresh as its last picture, so the gap is compared with the longest time between two pictures.
    const f = (now) => { if (!v.paused && last) { const d = (v.currentTime - Number(b.value)) / v.playbackRate; g.push(d); slow = Math.max(slow, (now - last) / 1000); n++; } last = now; if (performance.now() < end) requestAnimationFrame(f); else { const h = g.length >> 1, mean = (l) => l.reduce((x, y) => x + y, 0) / l.length; done({ worst: Math.max(...g.map(Math.abs)), slow, growth: mean(g.slice(h)) - mean(g.slice(0, h)), n, moved: v.currentTime - a }); } }; requestAnimationFrame(f); }), ms);
  await page.click('.ctrl >> text=Snap'); await page.waitForTimeout(300); await page.click('.replay .play'); const d1 = await drift(4200); await page.click('.replay .play'); await page.waitForTimeout(300); const g1 = await gap();
  await page.click('.ctrl >> text=Snap'); await page.waitForTimeout(300); await page.selectOption('select[aria-label="Speed"]', '0.25'); await page.click('.replay .play'); const d2 = await drift(4200); await page.click('.replay .play'); await page.waitForTimeout(300); await page.selectOption('select[aria-label="Speed"]', '1');
  ok('one player runs both in step, at full and quarter speed', d1.n > 5 && d2.n > 5 && [d1, d2].every((d) => d.worst < d.slow + 0.034 && Math.abs(d.growth) < 0.03) && d1.moved > 2.1 && d2.moved > 0.3 && d2.moved < 1.5 && g1 < 0.011 && (await gap()) < 0.011, `gap ${Math.max(d1.worst, d2.worst).toFixed(3)}s at most, longest picture ${Math.max(d1.slow, d2.slow).toFixed(3)}s, growth ${d1.growth.toFixed(3)} and ${d2.growth.toFixed(3)}s, moved ${d1.moved.toFixed(1)} and ${d2.moved.toFixed(1)}s, paused gap ${g1.toFixed(3)}s`);
  if (await page.locator('.plist [aria-current=true]').count()) await page.click('.plist [aria-current=true]');
  const el = await page.locator('.vid g[data-id] ellipse').first().boundingBox(), who = await page.locator('.vid g[data-id]').first().getAttribute('data-id'); await page.mouse.click(el.x + el.width / 2, el.y + el.height / 2); ok('clicking a player on the video selects them', !!who && (await page.locator('.plist [aria-current=true]').count()) === 1);
  const vb = await page.locator('.pane.vid').boundingBox(), w0 = (await page.locator('.pane.vid video').boundingBox()).width; await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2); await page.mouse.wheel(0, -400); await page.waitForTimeout(100); ok('the video can be zoomed', (await page.locator('.pane.vid video').boundingBox()).width > w0 * 1.5); await page.click('text=Whole picture');
  await page.click('.ctrl >> text=Snap'); const [mov2] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('[aria-label="Save clip"]')]); await mov2.saveAs(`${OUT}both.mp4`); const inf2 = execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=width,height,nb_read_packets', '-of', 'csv=p=0', `${OUT}both.mp4`]).toString().trim().split(','); ok('saves both side by side as one video', Math.abs(Number(inf2[0]) - 2 * (await canvas.evaluate((c) => c.width))) <= 4 && Number(inf2[2]) > 20, inf2.join(' '));
  await page.click('.top >> text=Film room'); await page.waitForSelector('.film video.src'); await page.goBack(); await page.waitForSelector('.pane.vid video'); ok('the video moves between the film room and the replay', true); await page.click('text=Video side by side'); await page.waitForSelector('.pane.vid', { state: 'detached' });
  const gain = Number(await page.locator('.stat b').first().innerText()); ok('works out yards gained from the clicks', Math.abs(gain - truth.gain) <= 1, `${gain} measured, ${truth.gain} true`);

  await page.click('.side >> text=Players'); await page.click('a:has-text("Player 11")'); await page.waitForSelector('text=top speed');
  const mph = Number(await page.locator('.stat:has-text("top speed") b').innerText());
  const real = truth.agents.find((a) => a.id === truth.targetId).path.filter((s) => s.t <= truth.moments.pull), top = Math.max(...real.map((s) => s.speed)) * 3600 / 1760;
  ok('top speed is within 10% of the truth', Math.abs(mph - top) / top < 0.1, `${mph} mph measured, ${top.toFixed(1)} true`);

  await page.click('text=Make a report'); await page.fill('textarea >> nth=0', 'Keep it up'); await page.waitForTimeout(300);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('text=Download report')]); await d.saveAs(`${OUT}report.html`);
  const html = readFileSync(`${OUT}report.html`, 'utf8');
  ok('makes a safe, self-contained report', html.includes('Keep it up') && html.includes('data:image/jpeg') && html.includes('&lt;b>catch') && !/(src|href)="https?:/.test(html), `${Math.round(html.length / 1024)} KB`);
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, offline: true }), rp = await phone.newPage(); rp.on('pageerror', (e) => errors.push(`report: ${e.message}`));
  await rp.setContent(html); await rp.locator('[data-anim]').first().click(); await rp.waitForTimeout(500);
  ok('report animates offline and fits a phone', (await rp.locator('svg g circle[r="1.15"][stroke="#f2c500"]').count()) > 0 && await rp.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await rp.screenshot({ path: `${OUT}report.png`, fullPage: true });

  const [bk] = await Promise.all([page.waitForEvent('download'), page.click('text=Download backup')]); await bk.saveAs(`${OUT}backup.json`);
  await page.waitForTimeout(700); await page.reload(); await page.goto('http://localhost:5320/#/film'); await page.waitForSelector('text=Open "play.mp4" again'); ok('keeps work after closing, asks for the video again', true);
  const other = await known({ viewport: { width: 1280, height: 900 } }), op = await other.newPage(); await op.goto('http://localhost:5320/#/share');
  await op.setInputFiles('input[aria-label="Choose backup file"]', `${OUT}backup.json`); await op.waitForSelector('h1:has-text("Test Tigers")'); ok('restores the backup on another computer', true);
  await op.goto('http://localhost:5320/#/film');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', `${OUT}play.mp4`, '-t', '2', `${OUT}short.mp4`]); await op.setInputFiles('input[type=file]', `${OUT}short.mp4`); await op.waitForSelector('text=This looks like a different video'); ok('warns when a different video is opened', true);
  await op.setInputFiles('input[type=file]', `${OUT}play.mp4`); await op.waitForSelector('video.src'); await op.click('.plist button'); await op.waitForTimeout(400); ok('tracks reappear on the reopened video', (await op.locator('svg.over ellipse').count()) >= 4);
  // From the front page straight to a new game. The AI download is blocked here, so only the opening is checked.
  const first = await known({ viewport: { width: 1280, height: 720 } }); await first.route((u) => u.hostname !== 'localhost', (r) => r.abort()); const fp = await first.newPage(); fp.on('pageerror', (e) => errors.push(`front page: ${e.message}`));
  await fp.goto('http://localhost:5320/'); await fp.setInputFiles('input[aria-label="Choose a game video"]', `${OUT}play.mp4`); await fp.waitForSelector('.film video.src'); ok('a video chosen on the front page becomes a new game with its name', (await fp.locator('main select option').first().innerText()) === 'play');
  await fp.click('[aria-label="Change the game\'s name or date"]'); await fp.fill('dialog input >> nth=0', 'v Comets'); await fp.fill('dialog input[type=date]', '2026-10-03'); await fp.click('dialog >> text=Save'); await fp.evaluate(() => { location.hash = '#/home'; }); await fp.waitForSelector('text=/Latest game, .*2026/'); ok('a game can be renamed and dated', (await fp.locator('.hero h2').innerText()) === 'v Comets');
  // Deleting a game asks first; Cancel changes nothing.
  await fp.evaluate(() => { location.hash = '#/film'; }); await fp.waitForSelector('[aria-label="Delete this game"]'); let asked = ''; fp.once('dialog', (d) => { asked = d.message(); void d.dismiss(); }); await fp.click('[aria-label="Delete this game"]'); await fp.waitForTimeout(300); const kept = await fp.locator('.top select option').count();
  fp.once('dialog', (d) => void d.accept()); await fp.click('[aria-label="Delete this game"]'); await fp.waitForSelector('text=Drop your game video here'); await fp.waitForTimeout(800); await fp.reload(); await fp.waitForSelector('text=Drop your game video here'); ok('a game can be deleted, after asking', kept === 1 && asked.includes('v Comets') && (await fp.locator('[aria-label="Delete this game"]').count()) === 0);
  {
  // With a play chosen, the player stops where the play ends, and starts it over from there. "Whole game" runs on.
  const dc = await known({ viewport: { width: 1280, height: 720 } }), dp = await dc.newPage(); dp.on('pageerror', (e) => errors.push(`film room: ${e.message}`)); await dp.goto('http://localhost:5320/'); await dp.click('text=/demo season/i'); await dp.waitForTimeout(400); await dp.evaluate(() => { location.hash = '#/film'; }); await dp.click('.plist button >> nth=1'); await dp.waitForTimeout(400);
  const line = await dp.locator('.ctrl .line').boundingBox(), secs = async () => { const [m, q] = (await dp.locator('.ctrl .num').innerText()).split(':'); return Number(m) * 60 + Number(q); }, near = () => dp.mouse.click(line.x + line.width * 0.85, line.y + line.height - 6); await near(); await dp.waitForTimeout(300); const from0 = await secs();
  await dp.click('.ctrl .play'); await dp.waitForTimeout(2600); const stop = await secs(), paused = (await dp.locator('.ctrl .play').getAttribute('title')).startsWith('Play'); await dp.waitForTimeout(400); const same = await secs(); await dp.click('.ctrl .play'); await dp.waitForTimeout(500); const again = await secs();
  await dp.click('.ctrl .play'); await near(); await dp.waitForTimeout(200); await dp.click('text=Whole game'); await dp.click('.ctrl .play'); await dp.waitForTimeout(2600); const on = await secs(); ok('the film room player stops at the end of the chosen play', paused && stop > from0 && stop === same && again < from0 && on > stop + 0.2, JSON.stringify({ from0, stop, same, again, on, paused }));
  // Space plays the video even right after a click on a button; a key moment can only be set inside its play; undo shows the play it changed.
  await dp.click('.ctrl .play'); await dp.click('text=Only this play'); await dp.click('.cardsx button >> nth=2'); await dp.waitForTimeout(400); const s0 = await secs(); await dp.keyboard.press(' '); await dp.waitForTimeout(900); const s1 = await secs(); await dp.keyboard.press(' ');
  const snapped = () => dp.getByLabel('Go to Snap').innerText(), old = await snapped(); await dp.keyboard.press('s'); const now = await snapped(); await dp.click('text=Whole game'); const bar = await dp.locator('.ctrl .line').boundingBox(); await dp.mouse.click(bar.x + bar.width * 0.97, bar.y + 2); await dp.waitForTimeout(300); await dp.keyboard.press('s'); const far = await snapped();
  await dp.click('.cardsx button >> nth=0'); await dp.waitForTimeout(200); await dp.keyboard.press('Control+z'); await dp.waitForTimeout(300); const shown = await dp.locator('.cardsx button').nth(2).getAttribute('aria-current'), undone = await snapped();
  ok('film room keys do what they say', s1 > s0 && now !== old && far === now && shown === 'true' && undone === old, JSON.stringify({ s0, s1, old, now, far, shown, undone })); await dc.close();
  }
  // On a simple web host the very first visit reloads itself once. The slow service worker leaves time to pick a video first.
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' }, plain = createServer((q, r) => { const f = `dist${q.url === '/' ? '/index.html' : q.url.split('?')[0]}`; setTimeout(() => { if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[f.split('.').pop()] ?? 'application/octet-stream' }); r.end(readFileSync(f)); }, f.endsWith('sw.js') ? 1500 : 0); }).listen(5321);
  const visit = async (pick) => { const c = await known(); await c.route((u) => u.hostname !== 'localhost', (r) => r.abort()); const v = await c.newPage(); let loads = 0; v.on('load', () => loads++); await v.goto('http://localhost:5321/'); if (pick) await v.setInputFiles('input[aria-label="Choose a game video"]', `${OUT}play.mp4`); await v.waitForTimeout(4000); const r = { loads, fast: await v.evaluate(() => crossOriginIsolated), video: await v.locator('.film video.src').count() }; await c.close(); return r; };
  const [still, picked] = await Promise.all([visit(false), visit(true)]); plain.close(); ok('the first visit speeds up the AI, but never loses a chosen video', still.fast && still.loads === 2 && picked.video === 1 && picked.loads === 1, JSON.stringify([still, picked]));
  await checkBall({ chromium, ok, url: 'http://localhost:5320/' }); await checkBoard({ chromium, ok, url: 'http://localhost:5320/' });
  await checkCard({ browser, ok, errors, url: 'http://localhost:5320/' });
  await checkEarly({ browser, ok, errors, url: 'http://localhost:5320/', video: `${OUT}play.mp4` });
  await checkTour({ browser, ok, errors, url: 'http://localhost:5320/', video: `${OUT}play.mp4` });
  ok('no page errors', errors.length === 0, errors.join(' | '));
  ok('nothing was sent to the internet', outside.length === 0, outside.join(' '));
  console.log(`\n${passed} checks passed`);
} catch (e) {
  await page.screenshot({ path: `${OUT}failure.png` }); console.error(e.message.slice(0, 700)); console.error('page errors:', errors); process.exitCode = 1;
} finally { await browser.close(); await new Promise((r) => server.httpServer.close(r)); process.exit(); }
