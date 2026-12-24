/// <reference lib="webworker" />
// Looks for the ball in every picture of a play. It sees three pictures at once, lined up so that only what moves by itself has moved.
import type * as Ort from 'onnxruntime-web';
import { Card, gaveUp, HEAVY } from '../core/care';
import type { Gray } from '../core/camera';
import { openEyes, type Eyes } from './card';
import { Finder, type Seen, type Trio } from './finder';
import { peaks, pile, sample } from './spots';

export type BallAsk = { type: 'load'; url: string; /** The same AI in half precision. */ half: string; size: [number, number]; card: boolean; rest: number; /** Only for the test on an imitated graphics card, which is slow: the longest one look may take there. */ heavy?: number } | { type: 'picture'; run: number; t: number; px: ArrayBuffer; small: Gray; mine: boolean } | { type: 'end'; run: number };
export type BallReply = { type: 'ready'; engine: 'gpu' | 'cpu'; ms: number; note: string; /** The graphics card or its driver gave up while it was tried out. */ upset?: boolean } | { type: 'took'; ms: number } | { type: 'spots'; run: number; looks: Seen[] } | { type: 'error'; message: string };
const reply = (m: BallReply) => postMessage(m), words = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

let card: Card | null = null, ort: typeof Ort, net: Ort.InferenceSession | null = null, eyes: Eyes | null = null, size: [number, number] = [1280, 720], /** How many looks go to the card in one piece of work. */ many = 1;
const spots = (z: Float32Array) => peaks(z, size[0] >> 1, size[1] >> 1);
/** The usual way: the pictures are laid on each other here, and the engine gets all three. */
async function usual(l: Trio[]) { const [w, h] = size, all: Float32Array[] = []; for (const q of l) all.push(Object.values(await net!.run({ px: new ort.Tensor('int32', pile(q, w, h), [3, h, w]) }))[0].data as Float32Array); return all; }
const look = (l: Trio[]) => (eyes ? eyes.look(l) : usual(l));
/** A made-up scene with a known answer. An engine that gets it wrong is not used, whatever the reason. */
async function trial(): Promise<{ ok: boolean; ms: number; found: string }> {
  const [w, h] = size, n = w * h, all = sample(w, h), [before, now, after] = [0, 1, 2].map((t) => ({ t, px: all.slice(t * n, (t + 1) * n) })), scene: Trio = { before, now, after, on: { before: null, after: null } }, empty: Trio = { before: null, now: { t: 3, px: before.px.map((_, i) => all[i % (w * 4)]) }, after: null, on: scene.on };
  // An empty picture in between: an engine that only repeats an old answer is found out.
  await look([scene]); const none = spots((await look([empty]))[0]); await look([scene]); const t0 = performance.now(), l = spots((await look([scene]))[0]), ms = performance.now() - t0, b = l[0];
  return { ok: !!b && Math.hypot((b.x - 0.5) * w, (b.y - 0.5) * h) < 5 && b.s > 0.5 && !(l[1]?.s > b.s * 0.7) && !none.some((q) => q.s > 0.5 && Math.hypot((q.x - 0.5) * w, (q.y - 0.5) * h) < 5), ms, found: b ? `${(b.x * w).toFixed(0)},${(b.y * h).toFixed(0)} ${b.s.toFixed(2)}` : 'nothing' };
}
/** One way of running the AI. Only one of the two is there. */
type Ways = { net: Ort.InferenceSession | null; eyes: Eyes | null };
const letGo = async (q: Ways) => { await q.net?.release(); await q.eyes?.close(); };
async function load(q: Extract<BallAsk, { type: 'load' }>) {
  size = q.size; let upset = false, slow = false; const [w, h] = size, notes: string[] = [], get = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer()), freeDimensionOverrides = { height: h, width: w };
  if (q.card) {
    const line = new Card(q.rest), half = !!(await (navigator as { gpu?: { requestAdapter(o: object): Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null))?.features.has('shader-f16'); let seen: unknown;
    const plain = (way: Ort.InferenceSession.ExecutionProviderConfig) => async (): Promise<Ways> => ({ net: await ort.InferenceSession.create(await get(q.url), { executionProviders: [way], freeDimensionOverrides }), eyes: null }), fast = (url: string) => async (): Promise<Ways> => ({ net: null, eyes: await openEyes(ort, await get(url), size) });
    // The quickest way comes first. The engine once read the first layer wrongly in its usual memory layout, on every card. The AI file avoids that now; the other layout is there in case something like it happens again.
    const ways: [string, () => Promise<Ways>][] = [...(half ? [['graphics card, recorded, half', fast(q.half)] as [string, () => Promise<Ways>]] : []), ['graphics card, recorded', fast(q.url)], ['graphics card', plain('webgpu')], ['graphics card, other layout', plain({ name: 'webgpu', preferredLayout: 'NCHW' } as Ort.InferenceSession.ExecutionProviderConfig)]];
    for (const [name, open] of ways) {
      try {
        ort = await import('onnxruntime-web/webgpu'); ort.env.webgpu.powerPreference = 'high-performance';
        // Setting up and trying out is one turn on the card. Its rest comes afterwards and is not part of the time measured.
        let gone = false; const t = await line.use(async () => { const got = await open(); if (gone) { await letGo(got); throw new Error('too late'); } ({ net, eyes } = got); const dev = await ort.env.webgpu.device as unknown as { lost: Promise<object> }; if (dev && dev !== seen) { seen = dev; line.watch(dev); } return trial(); }, 60000).catch((e) => { gone = true; throw e; }), heavy = t.ms > (q.heavy ?? HEAVY); notes.push(`${name}: ${t.found}, ${t.ms.toFixed(1)} ms${heavy ? ', too slow in one go' : ''}`);
        if (t.ok && !heavy) { card = line; many = Math.max(1, Math.min(3, Math.floor(HEAVY / 4 / t.ms))); return reply({ type: 'ready', engine: 'gpu', ms: t.ms, note: notes.join('; ') }); } slow = heavy;
      } catch (e) { notes.push(`${name} failed: ${words(e)}`); upset = gaveUp(e); }
      const old: Ways = { net, eyes }; net = eyes = null; if (upset) break; if (old.net || old.eyes) await line.use(() => letGo(old)).catch(() => undefined);
      if (slow) break; // the other ways are slower still
    }
  }
  ort = await import('onnxruntime-web/wasm'); ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency >> 1)) : 1; net = await ort.InferenceSession.create(await get(q.url), { executionProviders: ['wasm'], freeDimensionOverrides });
  const t = await trial(); notes.push(`processor: ${t.found}, ${t.ms.toFixed(0)} ms`); if (!t.ok) throw new Error(notes.join('; ')); reply({ type: 'ready', engine: 'cpu', ms: t.ms, note: notes.join('; '), upset });
}

type Job = { q: Trio; ok: (l: Seen['spots']) => void; no: (e: unknown) => void };
const runs = new Map<number, Finder>(), waiting: Job[] = []; let busy = false;
/** One piece of work at a time; meanwhile the next pictures are being got ready. Those that wait when the card is free go together. */
async function pump() {
  if (busy) return; busy = true;
  while (waiting.length) {
    let l: Job[] = []; const go = () => { l = waiting.splice(0, many); return look(l.map((j) => j.q)); };
    try { const all = await (card ? card.use(go, 60000, () => l.length) : go()); l.forEach((j, i) => j.ok(spots(all[i]))); } catch (e) { (l.length ? l : waiting.splice(0)).forEach((j) => j.no(e)); }
  }
  busy = false;
}
const inTurn = (q: Trio) => new Promise<Seen['spots']>((ok, no) => { waiting.push({ q, ok, no }); void pump(); });
onmessage = async ({ data: q }: MessageEvent<BallAsk>) => {
  try {
    if (q.type === 'load') return await load(q);
    if (q.type === 'picture') { let f = runs.get(q.run); if (!f) runs.set(q.run, f = new Finder(inTurn, size)); const t0 = performance.now(), job = f.add(q.t, new Int32Array(q.px), q.small, q.mine), ms = performance.now() - t0; await job; return reply({ type: 'took', ms }); }
    const f = runs.get(q.run); runs.delete(q.run); reply({ type: 'spots', run: q.run, looks: f ? await f.end() : [] });
  } catch (e) { reply({ type: 'error', message: words(e) }); }
};
