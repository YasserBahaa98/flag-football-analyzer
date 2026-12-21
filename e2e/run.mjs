// Uses the built app the way a coach would, from opening a video to a player report.
// Needs ffmpeg and Playwright with Chromium. Run "npm run build" first.
import { preview } from 'vite';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
if (!existsSync('e2e/out/play.mp4')) await import('./fixture.mjs');

const truth = JSON.parse(readFileSync('e2e/out/truth.json', 'utf8')), OUT = 'e2e/out/';
const server = await preview({ preview: { port: 5320 }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const page = await ctx.newPage(); page.setDefaultTimeout(8000);
const errors = [], outside = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) outside.push(r.url()); });
let passed = 0;
const ok = (name, cond, extra = '') => { if (!cond) throw new Error(`FAILED: ${name} ${extra}`); passed++; console.log(`  ok  ${name} ${extra}`); };
const inPlay = (t) => t - truth.t0;
const clickImg = async (p) => { const b = await page.locator('svg.over').boundingBox(); await page.mouse.click(b.x + p.x * b.width, b.y + p.y * b.height); };
const seek = (t) => page.evaluate((v) => new Promise((r) => { const el = document.querySelector('video.src'); if (Math.abs(el.currentTime - v) < 0.001) return r(); el.addEventListener('seeked', () => setTimeout(r, 40), { once: true }); el.currentTime = v; }), t);
const time = () => page.evaluate(() => document.querySelector('video.src').currentTime);
const tab = (n) => page.click(`[role=tab]:has-text("${n}")`);

try {
  await page.goto('http://localhost:5320/');
  await page.fill('input >> nth=0', 'Test Tigers'); await page.keyboard.press('Tab');
  await page.click('.side >> text=Film room');
  await page.click('text=Add a game'); await page.fill('dialog input >> nth=0', 'Rivals'); await page.click('dialog >> text=Add game');

  writeFileSync(`${OUT}bad.mov`, 'not a video');
  await page.setInputFiles('input[type=file]', `${OUT}bad.mov`);
  await page.waitForSelector('text=cannot read that video format'); ok('explains an unsupported video', true);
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
  await page.click('text=Smooth lines'); const exact = await pic(); await page.click('text=Smooth lines'); ok('smooth lines can be switched off and on', exact !== one && (await pic()) === one);
  const ways = await page.locator('select[aria-label="Ball"] option').count(); await page.selectOption('select[aria-label="Ball"]', { index: ways - 1 }); await page.selectOption('select[aria-label="Other players"]', 'stay');
  await page.click('text=Play my version'); await page.waitForTimeout(900); const t3 = await at(); await page.keyboard.press(' '); await page.waitForTimeout(100); await pull(-60, 30);
  ok('what if: plays the new version, and can branch again from it', ways > 2 && t3 > t2 + 0.3 && (await page.locator('.tip3d').innerText()).includes('yards, about'));
  await page.keyboard.press('b'); await page.waitForTimeout(200); ok('what if: goes back to the real play where it was paused', (await page.locator('.whatif.on').count()) === 0 && (await at()) === t2 && (await pic()) === before);
  await page.click('.replay .play'); await page.waitForTimeout(500); await page.click('.cams >> text=Free roam'); await page.waitForTimeout(200); await page.keyboard.down('d'); await page.waitForTimeout(500); await page.keyboard.up('d'); const t4 = await at(); ok('free roam works while it plays', t4 > t2 + 0.5 || t4 >= Number(await page.locator('.tl input').getAttribute('max')) - 0.05);
  await page.waitForFunction(() => document.querySelector('.replay .play').textContent === 'Play', undefined, { timeout: 15000 }); await page.mouse.move(5, 5); const r0 = await pic(); await page.keyboard.down('w'); await page.waitForTimeout(500); await page.keyboard.up('w'); const r1 = await pic(); await page.mouse.move(b2.x + 20, b2.y + 40); await page.mouse.down(); await page.mouse.move(b2.x + 140, b2.y + 60, { steps: 5 }); await page.mouse.up(); ok('free roam moves with the keys and looks with the mouse', r1 !== r0 && (await pic()) !== r1);
  await page.selectOption('select[aria-label="Speed"]', '1');
  const [mov] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('text=Save clip')]); const clip = `${OUT}clip.${mov.suggestedFilename().split('.').pop()}`; await mov.saveAs(clip);
  const info = execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_name,width,height,nb_read_packets', '-of', 'csv=p=0', clip]).toString().trim().split(',');
  ok('saves the replay as a video', Number(info[1]) > 600 && Number(info[3]) > 20, `${mov.suggestedFilename()}: ${info.join(' ')}`);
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
  const other = await browser.newContext({ viewport: { width: 1280, height: 900 } }), op = await other.newPage(); await op.goto('http://localhost:5320/#/share');
  await op.setInputFiles('input[aria-label="Choose backup file"]', `${OUT}backup.json`); await op.waitForSelector('h1:has-text("Test Tigers")'); ok('restores the backup on another computer', true);
  await op.goto('http://localhost:5320/#/film'); await op.setInputFiles('input[type=file]', `${OUT}play.mp4`); await op.waitForSelector('video.src'); await op.click('.plist button'); await op.waitForTimeout(400); ok('tracks reappear on the reopened video', (await op.locator('svg.over ellipse').count()) >= 4);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  ok('nothing was sent to the internet', outside.length === 0, outside.join(' '));
  console.log(`\n${passed} checks passed`);
} catch (e) {
  await page.screenshot({ path: `${OUT}failure.png` }); console.error(e.message.slice(0, 700)); console.error('page errors:', errors); process.exitCode = 1;
} finally { await browser.close(); await new Promise((r) => server.httpServer.close(r)); process.exit(); }
