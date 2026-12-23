// The guided tour: a welcome for first visitors, a card that points at the real buttons, and "What do you want to do?".
// It only opens pages and tabs. It never changes a game, and it goes back to where you were.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Modal } from './bits';
import { Icon } from './icons';
import { flush, getProject, getSaveState, href, openProject, readRoute, useStore } from './store';
import { around, ASKS, has, inside, isTopic, placeCard, topic, TOUR, type Box, type Need, type TopicId } from './tourplan';

type From = { project: 'team' | 'demo'; hash: string };
/** `said` tells that another season was opened for this step. */
type Now = { target: string; text: string; said?: string };
type Run = { ids: TopicId[]; i: number; from: From; games: number; now?: Now; end?: boolean; lost?: boolean };
let run: Run | null = null, guide = false, going = false, turn = 0;
const subs = new Set<() => void>(), tell = () => subs.forEach((l) => l());

// Remembered on this device, like the other small settings.
const keep = (s: () => Storage, key: string, v: string | null) => { try { if (v === null) s().removeItem(key); else s().setItem(key, v); } catch { /* Not remembered then. */ } };
const recall = (s: () => Storage, key: string) => { try { return s().getItem(key); } catch { return null; } };
const long = () => localStorage, short = () => sessionStorage;
let known = false;
const seen = () => known || recall(long, 'ffa-tour') === 'seen', markSeen = () => { known = true; keep(long, 'ffa-tour', 'seen'); tell(); };
/** Where you were is kept too, so closing the page during the tour cannot leave you in the demo season. The step is only kept for a reload. */
function remember() { keep(long, 'ffa-tour-from', run && JSON.stringify(run.from)); keep(short, 'ffa-tour-step', run && !run.end ? JSON.stringify({ tour: run.ids.length > 1, id: run.ids[run.i] }) : null); }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const idOf = (): From['project'] => (getProject().id === 'demo' ? 'demo' : 'team');
let line: Promise<unknown> = Promise.resolve();
/** One change of season at a time, so a quick Esc cannot end in the wrong one. */
const queue = <R,>(fn: () => Promise<R>): Promise<R> => { const p = line.then(fn, fn); line = p.catch(() => undefined); return p; };
/** Opens the other season. Never leaves a team whose latest work could not be saved. */
async function change(to: From['project']) { if (idOf() === to) return true; await flush(); if (idOf() === 'team' && getSaveState() !== 'saved') return false; await openProject(to); return true; }
const ensure = (need: Need) => queue(async () => {
  if (has(getProject(), need)) return true; const here = idOf(), other = here === 'demo' ? 'team' : 'demo';
  if (!await change(other)) return false; if (has(getProject(), need)) return true; await change(here); return false;
});

/** The part of the screen a target takes up, without what is scrolled out of its box. Several matches count as one. */
function boxOf(target: string): Box | null {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const el of document.querySelectorAll(target)) {
    const q = el.getBoundingClientRect(); let box: Box | null = { x: q.x, y: q.y, w: q.width, h: q.height };
    if (box.w < 2 || box.h < 2 || getComputedStyle(el).visibility === 'hidden') continue;
    for (let p = el.parentElement; p && p !== document.body && box; p = p.parentElement) if (getComputedStyle(p).overflow !== 'visible') { const c = p.getBoundingClientRect(); box = inside(box, { x: c.x, y: c.y, w: c.width, h: c.height }); }
    if (box) { l = Math.min(l, box.x); t = Math.min(t, box.y); r = Math.max(r, box.x + box.w); b = Math.max(b, box.y + box.h); }
  }
  return l < r ? { x: l, y: t, w: r - l, h: b - t } : null;
}
const onPage = (target: string) => [...document.querySelectorAll(target)].some((e) => e.getClientRects().length > 0);

/** Goes to a topic's page and waits for its target. Gives nothing if it is not there. */
async function find(id: TopicId, me: number): Promise<Now | null> {
  const t = topic(id), before = idOf(); if (!await ensure(t.need) || me !== turn) return null;
  const said = idOf() === before ? undefined : before === 'team' ? 'This is the demo season, with made-up games. Your own team is not touched, and you go back to it afterwards.' : 'This is your own team now.';
  for (const p of t.places(around(getProject(), readRoute().q.get('play'), matchMedia('(hover: none)').matches))) {
    const to = href(p.page, p.q); if (location.hash !== to) location.hash = to; await wait(90);
    for (const until = performance.now() + 5000; performance.now() < until && me === turn; await wait(60)) {
      if (!document.querySelector(`main.p-${p.page}`)) continue;
      const tab = p.tab && document.querySelector<HTMLElement>(`[data-tour="tab-${p.tab}"]`); if (tab && tab.getAttribute('aria-selected') !== 'true') { tab.click(); continue; }
      const hit = p.at.find(([target]) => onPage(target)); if (hit) return { target: hit[0], text: hit[1], said };
    }
    if (me !== turn) return null;
  }
  return null;
}
/** Shows step `i`. A step that cannot be shown is passed over, in the direction you were going. */
async function show(i: number, dir: 1 | -1 = 1) {
  if (!run) return; const me = ++turn, { ids } = run; going = true;
  for (let n = i; n >= 0 && n < ids.length; n += dir) {
    const now = await find(ids[n], me).catch(() => null); if (me !== turn || !run) return;
    if (now) { going = false; run = { ...run, i: n, now, lost: false, games: getProject().games.length }; remember(); return tell(); }
  }
  if (dir < 0) return show(run.i); if (ids.length > 1) return finish();
  going = false; run = { ...run, lost: true, now: undefined }; tell();
}
/** Someone who adds a game while the card points at that button has begun for real: their new game is now the place to come back to. */
function added() { if (!run || going || run.end || run.ids[run.i] !== 'video' || idOf() !== 'team' || getProject().games.length <= run.games) return; if (run.ids.length === 1) return void close(true); run = { ...run, from: { project: 'team', hash: location.hash } }; void show(run.i + 1); }
const goBack = (from: From) => queue(async () => { if (await change(from.project) && location.hash !== from.hash) location.hash = from.hash; });
const focusHelp = () => document.querySelector<HTMLElement>('[data-tour="help"]')?.focus({ preventScroll: true });

function start(ids: TopicId[], i = 0, from: From = run?.from ?? { project: idOf(), hash: location.hash }) { guide = false; run = { ids, i, from, games: Infinity }; markSeen(); remember(); void show(i); }
/** After the last step: back to your own page, where the card points at the button that starts it all again. */
async function finish() {
  if (!run) return; const me = ++turn; going = true; await goBack(run.from); await wait(120); if (me !== turn || !run) return;
  going = false; run = { ...run, end: true, now: { target: '[data-tour="help"]', text: `You are back where you started. Lost later on? Press ${called()} on any page to start again, or to jump straight to what you want to do.` } }; remember(); tell();
}
/** Closes the card. After a jump you stay on the page you asked for, unless it is in the demo season and you came from your own team. */
async function close(stay = false) {
  if (!run) return; turn++; going = false; const { from, end, ids } = run; run = null; remember(); tell();
  if (!stay && !end && (ids.length > 1 || from.project !== idOf())) { await goBack(from); await wait(60); } focusHelp();
}
/** What the button is called: on a phone it is only a question mark. */
const called = () => (matchMedia('(max-width: 760px)').matches ? 'the question mark' : '"Show me around"');
export const openGuide = () => { guide = true; tell(); };
const closeGuide = () => { guide = false; markSeen(); setTimeout(focusHelp); };

function useTour() { const [, set] = useState(0); useEffect(() => { const l = () => set((n) => n + 1); subs.add(l); l(); return () => { subs.delete(l); }; }, []); }

/** The way back into the tour, in the same corner of every page. */
export const HelpButton = () => <button class="btn help noprint" data-tour="help" title="Show me around" onClick={openGuide}><Icon n="help" /><span>Show me around</span></button>;

/** For someone who already has work here: a line that says the tour exists, instead of a welcome in the way. */
export const wantsHint = () => !seen() && !isNew();
const isNew = () => { const p = getProject(); return p.id !== 'demo' && !p.games.length && !p.players.length; };
export const Hint = () => <div class="demo-bar hint noprint"><Icon n="help" s={18} /><span>A short tour shows where everything is.</span><button class="link" onClick={openGuide}>Show me around</button><span class="push" /><button class="link" onClick={markSeen}>No thanks</button></div>;
/** Redraws the frame around the page when the hint comes or goes. */
export const useHint = () => { useTour(); return wantsHint(); };

export function Tour() {
  useStore(); useTour();
  useEffect(() => {
    // Picks up after a reload. If the page was closed during the tour, only your own team is opened again.
    let from: From | null = null, step: { tour?: boolean; id?: unknown } | null = null; try { from = JSON.parse(recall(long, 'ffa-tour-from') ?? 'null'); step = JSON.parse(recall(short, 'ffa-tour-step') ?? 'null'); } catch { /* Nothing to pick up. */ }
    if (from?.project !== 'team' && from?.project !== 'demo') return; const f: From = { project: from.project, hash: String(from.hash ?? '') };
    if (step && isTopic(step.id)) { const i = TOUR.indexOf(step.id); if (step.tour && i >= 0) start(TOUR, i, f); else start([step.id], 0, f); } else { remember(); if (f.project !== idOf()) void goBack(f); }
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape' || !run || document.fullscreenElement || document.querySelector('dialog[open], .pop, .stage.big')) return; e.preventDefault(); e.stopPropagation(); void close(); };
    addEventListener('keydown', key, true); return () => removeEventListener('keydown', key, true);
  }, []);
  useEffect(added);
  if (guide) return <><Guide />{run && <Card r={run} />}</>;
  if (run) return <Card r={run} />;
  if (seen() || !isNew()) return null;
  return <Modal title="Welcome" onClose={markSeen}>
    <p>This app turns your game video into 3D replays you can look at from every side. Would you like to see where everything is?</p><p class="small muted">The tour has {TOUR.length} short steps and uses a made-up game. You can start it any time with {called()} at the top of every page.</p>
    <div class="row"><button class="btn go big" onClick={() => start(TOUR)}>Show me around</button><button class="btn big" onClick={markSeen}>Skip</button></div></Modal>;
}

function Guide() {
  const proj = getProject(), own = has(proj, 'replay'), unsaved = !!document.querySelector('.whatif.on') || [...document.querySelectorAll<HTMLTextAreaElement>('main textarea:not([readonly])')].some((t) => t.value.trim());
  return <Modal title="Show me around" wide onClose={closeGuide}>
    <div class="guide-top"><div><b>Take the tour</b><p class="small muted">{TOUR.length} short steps. {own ? 'It goes back to this page afterwards.' : 'It shows some things in the demo season, with made-up games, and goes back to this page afterwards.'}</p></div><button class="btn go big" onClick={() => start(TOUR)}>Start from the beginning</button></div>
    {unsaved && <p class="note warn small">Something on this page is not saved yet: your "What if?" version or the text you typed. It will be gone if you go to another page.</p>}
    <h3>What do you want to do?</h3>
    <div class="asks">{ASKS.map(([name, ids]) => <section key={name} aria-label={name}><h4>{name}</h4>{ids.map((id) => <button key={id} class="ask" data-ask={id} onClick={() => start([id])}><Icon n={topic(id).icon} />{topic(id).label}</button>)}</section>)}</div>
    <div class="row"><button class="btn" onClick={closeGuide}>Close</button></div>
  </Modal>;
}

/** Scrolls the boxes around an element, not the page, so that it starts at their top. */
function scrollBoxes(el: Element) { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) p.scrollTop += el.getBoundingClientRect().top - p.getBoundingClientRect().top - 8; }

type Lay = { x: number; y: number; hole: Box | null };
function Card({ r }: { r: Run }) {
  const ref = useRef<HTMLDivElement>(null), [lay, setLay] = useState<Lay | null>(null), { now } = r, away = !!now && !!lay && !lay.hole, tour = r.ids.length > 1;
  const look = () => {
    const c = ref.current; if (!c) return null; const view = { w: innerWidth, h: innerHeight }, side = document.querySelector<HTMLElement>('.side'), floor = side && getComputedStyle(side).position === 'fixed' ? side.offsetHeight : 0;
    const box = now ? boxOf(now.target) : null, room = view.h - floor, seen = box && inside(box, { x: 0, y: 0, w: view.w, h: box.y < room - 40 ? room : view.h }), at = placeCard(seen, { w: c.offsetWidth, h: c.offsetHeight }, view, floor); return { box, seen, at, view, floor, card: c.offsetHeight };
  };
  /** Scrolls the target into view with room for the card, but only if it has to. */
  const bring = () => {
    const el = now && document.querySelectorAll(now.target); if (!el?.length) return; const all = [...el].map((e) => e.getBoundingClientRect()), shown = boxOf(now!.target);
    if (!shown || Math.max(...all.map((q) => q.bottom)) > shown.y + shown.h + 2 || Math.min(...all.map((q) => q.top)) < shown.y - 2) scrollBoxes(el[0]);
    const l = look(); if (!l) return; const whole = l.box && l.box.y >= -2 && l.box.y + l.box.h <= l.view.h + 2; if (whole && !l.at.covers) return;
    const h = l.box?.h ?? el[0].getBoundingClientRect().height, first = () => el[0].scrollIntoView({ block: el.length > 1 || h > l.view.h - l.floor - 2 * l.card - 60 ? 'start' : 'center', inline: 'nearest' }); first();
    // Near the end of a page there may only be room above it.
    const under = look()?.at.covers; if (under) { el[el.length - 1].scrollIntoView({ block: 'end', inline: 'nearest' }); scrollBy(0, l.floor + 12); if ((look()?.at.covers ?? 0) >= under) first(); }
  };
  const again = useRef<() => void>(() => undefined);
  // The extra line makes the card taller, so it gets a new place before it is seen.
  useLayoutEffect(() => again.current(), [away]);
  useLayoutEffect(() => {
    let none = 0;
    const tick = again.current = () => { if (going) return; const l = look(); if (!l) return; none = l.seen || !now ? 0 : none + 1; if (none === 1 || none === 2) return;
      // The frame around the target stays on the screen, so all four sides can be seen.
      const s = l.seen, x = s && Math.max(3, s.x - 6), y = s && Math.max(3, s.y - 6), hole = s && { x: x!, y: y!, w: Math.min(l.view.w - 3, s.x + s.w + 6) - x!, h: Math.min(l.view.h - 3, s.y + s.h + 6) - y! }, next = { x: l.at.x, y: l.at.y, hole };
      setLay((old) => (old && JSON.stringify(old) === JSON.stringify(next) ? old : next)); };
    bring(); tick(); const id = setInterval(tick, 120); addEventListener('resize', tick); addEventListener('scroll', tick, true); return () => { clearInterval(id); removeEventListener('resize', tick); removeEventListener('scroll', tick, true); };
  }, [now, r.lost]);
  // Only what is visible can take the focus, so this waits until the card has its place.
  useEffect(() => { if (lay) ref.current?.focus({ preventScroll: true }); }, [now, r.lost, !!lay]);
  if (!now && !r.lost) return null;
  const t = topic(r.ids[r.i]), other = !tour && r.from.project !== idOf(), go = (d: 1 | -1) => () => { if (!going) void show(r.i + d, d); }, last = r.i === r.ids.length - 1;
  return <>
    {lay?.hole && <div class="hole noprint" key={now?.target} data-at={now?.target} style={`left:${lay.hole.x}px;top:${lay.hole.y}px;width:${lay.hole.w}px;height:${lay.hole.h}px`} aria-hidden="true" />}
    <div class="tourcard noprint" key={`${r.i}${r.end ?? ''}${now?.target}`} ref={ref} data-step={r.end ? 'end' : r.ids[r.i]} role="dialog" aria-labelledby="tour-title" aria-describedby="tour-count tour-text" tabIndex={-1} style={lay ? `left:${lay.x}px;top:${lay.y}px` : 'left:0;top:0;visibility:hidden'}
      onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }}>
      <div class="row between"><span class="small muted num" id="tour-count">{r.end ? 'Finished' : tour ? `${r.i + 1} of ${r.ids.length}` : 'Here it is'}</span>{!r.end && <button class="link small" onClick={() => close()}>{tour ? 'Skip the tour' : 'Close'}</button>}</div>
      <h2 id="tour-title">{r.end ? 'That was the tour' : t.title}</h2><div class="stack" id="tour-text" style="gap:8px"><p>{r.lost ? 'This could not be opened just now. Choose something else, or try again later.' : now!.text}</p>{now?.said && <p class="note small">{now.said}</p>}{away && <p class="note warn small">This is not on the screen now. <button class="link" onClick={() => { if (now && boxOf(now.target)) bring(); else void show(r.i); }}>Show it again</button></p>}</div>
      <div class="row">{r.end ? <button class="btn go" onClick={() => close()}>Done</button> : tour ? <><button class="btn" disabled={r.i === 0} onClick={go(-1)}>Back</button><button class="btn go" onClick={go(1)}>{last ? 'Finish' : 'Next'}</button></>
        : <>{other ? <><button class="btn go" onClick={() => close()}>Back to where I was</button><button class="btn" onClick={() => close(true)}>Stay here</button></> : <button class="btn go" onClick={() => close()}>Done</button>}<button class="link small" onClick={openGuide}>Something else</button></>}</div>
    </div></>;
}
