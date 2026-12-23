// Walks the guided tour the way a first visitor would. Part of run.mjs; "node e2e/tour.mjs" runs it alone, after a build.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const STEPS = ['video', 'plays', 'replay', 'both', 'whatif', 'camera', 'ball', 'people', 'send', 'bin'];

export async function checkTour({ browser, ok, errors, url, video, shot = async () => {} }) {
  const open = async (o = {}) => { const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errors.push(`tour: ${e.message}`)); return p; };
  /** Everything saved for one season, read straight from the browser's storage. */
  const saved = (p, id) => p.evaluate((id) => new Promise((done, no) => { const r = indexedDB.open('flag-football-analyzer', 1); r.onupgradeneeded = () => r.result.createObjectStore('projects'); r.onerror = no; r.onsuccess = () => { const g = r.result.transaction('projects').objectStore('projects').get(id); g.onsuccess = () => { r.result.close(); done(g.result ? JSON.stringify(g.result) : ''); }; }; }), id);
  const store = (p, project) => p.evaluate((project) => new Promise((done, no) => { const r = indexedDB.open('flag-football-analyzer', 1); r.onerror = no; r.onsuccess = () => { const t = r.result.transaction('projects', 'readwrite'); t.objectStore('projects').put(project, project.id); t.oncomplete = () => { r.result.close(); done(); }; }; }), project);
  /** What the card says and whether it really points at something: the target has to be on the screen, on top, and inside the frame. */
  const read = async (p) => {
    await p.waitForSelector('.tourcard >> nth=0'); await p.waitForFunction(() => document.querySelector('.hole') && document.querySelector('.tourcard')?.style.visibility !== 'hidden'); await p.waitForTimeout(260);
    return p.evaluate(() => {
      const card = document.querySelector('.tourcard'), hole = document.querySelector('.hole'), c = card.getBoundingClientRect(), h = hole.getBoundingClientRect(), all = [...document.querySelectorAll(hole.dataset.at)].filter((e) => e.getClientRects().length);
      const over = Math.max(0, Math.min(c.right, h.right) - Math.max(c.left, h.left)) * Math.max(0, Math.min(c.bottom, h.bottom) - Math.max(c.top, h.top));
      const points = all.some((e) => { const r = e.getBoundingClientRect(); for (const fx of [0.5, 0.15, 0.85]) for (const fy of [0.5, 0.1, 0.3, 0.7]) { const x = r.left + r.width * fx, y = r.top + r.height * fy, on = document.elementFromPoint(x, y); if (on && e.contains(on) && x > h.left && x < h.right && y > h.top && y < h.bottom) return true; } return false; });
      return { step: card.dataset.step, points, over, away: card.textContent.includes('not on the screen now'), inView: c.left >= 0 && c.top >= 0 && c.right <= innerWidth && c.bottom <= innerHeight && h.left >= 0 && h.top >= 0 && h.right <= innerWidth && h.bottom <= innerHeight, focus: card.contains(document.activeElement), wide: document.documentElement.scrollWidth <= innerWidth, demo: !!document.querySelector('.shell.demo'), text: card.innerText.replace(/\s+/g, ' ') };
    });
  };
  const fine = (s) => s.points && s.inView && s.focus && s.wide && !s.away;
  const next = (p) => p.click('.tourcard .btn.go');
  /** From the first step to the last, giving every step as it was. */
  const walk = async (p, name) => { const l = []; for (;;) { const s = await read(p); l.push(s); if (name) await shot(p, `${name}-${l.length}-${s.step}`); await next(p); if (s.step === 'end') return l; await p.waitForFunction((was) => document.querySelector('.tourcard')?.dataset.step !== was, s.step); } };
  const bad = (l) => JSON.stringify(l.filter((s) => !fine(s) || s.over).map(({ text, ...s }) => s));

  // A first visitor: the welcome, Skip, and not again.
  const p = await open(); await p.context().route((u) => u.hostname !== 'localhost', (r) => r.abort()); await p.goto(url); await p.waitForSelector('dialog[open]:has-text("Welcome")'); await shot(p, 'welcome'); ok('tour: a first visitor is welcomed', await p.isVisible('dialog >> text=Show me around') && await p.isVisible('dialog >> text=Skip'));
  await p.click('dialog >> text="Skip"'); await p.waitForSelector('dialog', { state: 'detached' }); await p.reload(); await p.waitForSelector('.help'); await p.waitForTimeout(400); ok('tour: Skip closes it, and it does not come back after a reload', !(await p.locator('dialog, .tourcard, .hint').count()));
  await shot(p, 'home');
  // The button starts it again. Every step points at something real, and the card never hides it.
  await p.click('.help'); await p.waitForSelector('dialog.wide'); await p.waitForTimeout(200); await shot(p, 'guide'); await p.click('text=Start from the beginning'); const own = await walk(p, 'tour');
  ok('tour: the button starts it again, and every step points at something you can see', own.map((s) => s.step).join() === [...STEPS, 'end'].join() && own.every(fine) && own.every((s) => !s.over), own.every((s) => fine(s) && !s.over) ? `${own.length} cards` : bad(own));
  ok('tour: it says so when it opens the demo season, and comes back', !own[0].demo && own[1].demo && own[1].text.includes('made-up games') && !own[10].demo && await p.isVisible('text=See what really happened on every play') && !(await p.locator('.tourcard').count()));
  // The keyboard: Enter opens it, Esc closes it, and the focus is back on the button.
  await p.focus('.help'); await p.keyboard.press('Enter'); await p.waitForSelector('dialog.wide'); await p.keyboard.press('Escape'); await p.waitForSelector('dialog', { state: 'detached' }); await p.waitForTimeout(80); const f1 = await p.evaluate(() => document.activeElement?.classList.contains('help'));
  await p.keyboard.press('Enter'); await p.waitForSelector('dialog.wide'); await p.waitForTimeout(80); await p.keyboard.press('Enter'); await read(p); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-step=plays]'); const k = await read(p); await p.keyboard.press('Escape'); await p.waitForSelector('.tourcard', { state: 'detached' }); await p.waitForTimeout(400);
  ok('tour: works with the keyboard, and Esc closes it and goes back', f1 && fine(k) && await p.evaluate(() => document.activeElement?.classList.contains('help') && !document.querySelector('.shell.demo') && !/film|replay/.test(location.hash)));
  // Reloading in the middle carries on. Closing the page in the middle does not leave you in the demo season.
  await p.click('.help'); await p.click('text=Start from the beginning'); for (const s of ['video', 'plays']) { await p.waitForSelector(`[data-step=${s}]`); await read(p); await next(p); } await p.waitForSelector('[data-step=replay]'); await read(p); await p.waitForTimeout(700); await p.reload(); const re = await read(p); const tab2 = await p.context().newPage(); await tab2.goto(url); await tab2.waitForSelector('.help'); await tab2.waitForTimeout(500);
  ok('tour: a reload carries on, and a new visit opens your own team', re.step === 'replay' && fine(re) && !(await tab2.locator('.shell.demo, .tourcard').count())); await tab2.close();
  // Wandering off in the middle: the card says so and leads back. Scrolling and resizing keep the frame on its target.
  await p.click('.side >> text=Team'); await p.waitForSelector('text=This is not on the screen now'); await shot(p, 'away'); await p.click('text=Show it again'); await p.waitForFunction(() => !document.querySelector('.tourcard')?.textContent.includes('not on the screen now')); const b1 = await read(p);
  await p.setViewportSize({ width: 1100, height: 700 }); const b2 = await read(p); await p.mouse.move(700, 660); await p.mouse.wheel(0, 260); await p.waitForTimeout(300); const b3 = await read(p); await p.setViewportSize({ width: 1440, height: 900 }); const b4 = await read(p);
  ok('tour: changing page, scrolling and resizing in the middle all work', [b1, b2, b3, b4].every((s) => s.step === 'replay' && s.points && s.inView && !s.away), JSON.stringify([b1, b2, b3, b4].map((s) => [s.points, s.inView, s.over]))); await p.click('text=Skip the tour'); await p.waitForSelector('.shell:not(.demo)');

  // Someone with a full season of their own: no welcome, only a line that can be closed. Their data stays exactly as it was.
  await p.click('text=Try the demo season'); await p.waitForSelector('.shell.demo'); await p.goto(`${url}#/share`); const [bk] = await Promise.all([p.waitForEvent('download'), p.click('text=Download backup')]), season = JSON.parse(readFileSync(await bk.path(), 'utf8')).project; await p.click('text=Open my team'); await p.waitForSelector('.shell:not(.demo)'); await p.waitForTimeout(700); season.id = 'team'; season.teamName = 'Test Tigers'; season.plays[3].auto = { doubts: ['passer'] }; await store(p, season); await p.evaluate(() => { localStorage.removeItem('ffa-tour'); }); await p.goto(`${url}#/team`); await p.reload();
  await p.waitForSelector('.hint'); await shot(p, 'hint'); const calm = !(await p.locator('dialog').count()); await p.click('.hint >> text=No thanks'); await p.waitForSelector('.hint', { state: 'detached' }); await p.reload(); await p.waitForSelector('.help'); await p.waitForTimeout(300); ok('tour: someone with games sees only a small hint, once', calm && !(await p.locator('.hint, dialog').count()));
  await p.waitForTimeout(700); const before = await saved(p, 'team'); await p.click('.help'); await p.waitForSelector('text=What do you want to do?'); const asks = await p.locator('.ask').evaluateAll((l) => l.map((e) => e.dataset.ask)); await p.click('text=Start from the beginning'); const mine = await walk(p, 'own');
  ok('tour: with your own games it stays with them', mine.length === 11 && mine.every((s) => fine(s) && !s.over && !s.demo) && await p.evaluate(() => location.hash === '#/team'), mine.every((s) => fine(s) && !s.over) ? '' : bad(mine));
  const wrong = []; for (const a of asks) { await p.click('.help'); await p.click(`[data-ask=${a}]`); await p.waitForSelector(`[data-step=${a}]`); const s = await read(p); await shot(p, `ask-${a}`); if (!fine(s) || s.over || s.demo) wrong.push(`${a} ${bad([s])}`); await p.click('.tourcard >> text="Done"'); await p.waitForSelector('.tourcard', { state: 'detached' }); }
  ok('tour: every "What do you want to do?" entry goes there and points at it', asks.length > 14 && !wrong.length, wrong.join(' ') || `${asks.length} entries`);
  await p.waitForTimeout(800); ok('tour: your own data is exactly the same afterwards', (await saved(p, 'team')) === before && before.length > 10000);
  // With a game but no plays yet, it borrows the demo season and brings you back to your game.
  const bare = { ...season, plays: [], players: [], games: [{ ...season.games[0], id: 'mine', name: 'v Comets', demo: undefined }] }; await p.goto('about:blank'); await p.goto(url); await p.waitForSelector('.help'); await store(p, bare); await p.goto(`${url}#/film?game=mine`); await p.reload(); await p.waitForSelector('[data-tour=open]'); const was = await saved(p, 'team');
  await p.click('.help'); await p.click('[data-ask=whatif]'); const w = await read(p); await shot(p, 'borrowed'); await p.click('text=Back to where I was'); await p.waitForSelector('.shell:not(.demo) [data-tour=open]'); ok('tour: a feature you have no plays for is shown in the demo season, and it leads back to your game', w.demo && fine(w) && w.text.includes('Your own team is not touched') && await p.evaluate(() => location.hash === '#/film?game=mine') && (await saved(p, 'team')) === was);
  await p.click('.help'); await p.click('[data-ask=again]'); const a1 = await read(p); await p.keyboard.press('Escape'); ok('tour: with the video not open, it points at where to open it', fine(a1) && !a1.demo && a1.text.includes('same video again'), a1.text);
  await p.context().close();
  // Someone who drops in a video at the first step has begun for real: the tour goes on, and comes back to their new game.
  if (video) { const v = await open(); await v.context().route((u) => u.hostname !== 'localhost', (r) => r.abort()); await v.goto(url); await v.click('dialog >> text="Show me around"'); await read(v); await v.setInputFiles('input[aria-label="Choose a game video"]', video); await v.waitForSelector('[data-step=plays]'); const s = await read(v); await next(v); await v.waitForSelector('[data-step=replay]'); const d = await read(v); await v.click('text=Skip the tour'); await v.waitForSelector('.film video.src'); const there = await v.evaluate(() => location.hash);
    ok('tour: a video added during the tour is kept, and the tour leads back to it', fine(s) && !s.demo && d.demo && /film\?game=/.test(there) && (await v.locator('main select option').first().innerText()) === 'play', there); await v.context().close(); }

  // A phone.
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await m.goto(url); await m.waitForSelector('dialog[open]'); await shot(m, 'phone-welcome'); await m.click('dialog >> text="Show me around"'); const small = await walk(m, 'phone');
  ok('tour: works on a phone', small.length === 11 && small.every(fine), small.every(fine) ? `at most ${Math.round(Math.max(...small.map((s) => s.over)))} px² hidden` : bad(small)); await m.click('.help'); await m.waitForTimeout(200); await shot(m, 'phone-guide'); await m.context().close();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { preview } = await import('vite'), { chromium } = createRequire(import.meta.url)('playwright'), dir = process.env.SHOTS, errors = []; let n = 0;
  const server = await preview({ preview: { port: 5327 }, logLevel: 'error' }), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try { await checkTour({ browser, errors, url: 'http://localhost:5327/', video: existsSync('e2e/out/play.mp4') ? 'e2e/out/play.mp4' : undefined, ok: (name, cond, extra = '') => { if (!cond) throw new Error(`FAILED: ${name} ${extra}`); n++; console.log(`  ok  ${name} ${extra}`); }, shot: dir ? async (p, name) => { await p.screenshot({ path: `${dir}/${name}.png` }); } : undefined }); console.log(`\n${n} checks passed, page errors: ${errors.join(' | ') || 'none'}`); }
  catch (e) { console.error(e.message.slice(0, 1500)); console.error('page errors:', errors); process.exitCode = 1; for (const c of browser.contexts()) for (const q of c.pages()) if (dir) await q.screenshot({ path: `${dir}/failure.png` }).catch(() => {}); }
  finally { await browser.close(); process.exit(); }
}
