// Uses the built app the way a coach would, from opening a video to a player report.
// Needs ffmpeg and Playwright with Chromium. Run "npm run build" first.
import { preview } from 'vite';
import { createRequire } from 'node:module';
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
