/// <reference lib="webworker" />
// Runs RF-DETR off the main thread so the page stays responsive.
import type * as Ort from 'onnxruntime-web';
import { Card, gaveUp, HEAVY } from '../core/care';
import checkUrl from './check.webp?url';
import { openCard, type Answer } from './card';
import { repairHalf, settle } from './half';
import { agree, CHECK, shirt, SIZE, type Box, type Person } from './boxes';

const PERSON = 1; // COCO category id used by this export

export type ModelUrls = Record<'half' | 'full' | 'cpu', string>;
export type Engine = { engine: 'gpu' | 'cpu'; model: keyof ModelUrls; threads: number; /** How many of these work side by side. */ copies: number; batch: number; /** The steps on the graphics card are replayed from a recording. */ recorded: boolean; card: string; ms: number; notes: string[]; /** The graphics card or its driver gave up while it was tried out. */ upset?: boolean };
export type WorkerRequest =
  | { type: 'load'; modelUrls: ModelUrls; forceCpu?: boolean; /** Only the usual way of running, without a recording. */ plain?: boolean; /** How long the graphics card rests after each round. */ rest: number }
  | { type: 'detect'; id: number; pictures: ArrayBuffer[]; threshold: number };
export type WorkerReply =
  | { type: 'progress'; loaded: number; total: number }
  | ({ type: 'ready' } & Engine)
  | { type: 'people'; id: number; people: Person[][]; ms: number }
  | { type: 'error'; id?: number; message: string };

let ort: typeof Ort;
/** One way of running the AI: how many pictures it takes at once, and how many rounds may be on their way. */
type Runner = { batch: number; lanes: number; look: (input: Float32Array) => Promise<Answer>; close: () => Promise<unknown> };
let runner: Runner | null = null, card0: Card | null = null;
const reply = (m: WorkerReply) => postMessage(m);

async function download(url: string): Promise<Uint8Array> {
  const cache = await caches.open('ffa-model-v1').catch(() => null);
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Model download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    reply({ type: 'progress', loaded, total });
  }
  const all = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  await cache?.put(url, new Response(all)).catch(() => undefined);
  return all;
}

// Every colour value is looked up instead of worked out again for each of 786,000 numbers per picture.
const TABLE = [[0.485, 0.229], [0.456, 0.224], [0.406, 0.225]].map(([mean, dev]) => Float32Array.from({ length: 256 }, (_, v) => (v / 255 - mean) / dev));
function prepare(pictures: Uint8ClampedArray[]): Float32Array {
  const n = SIZE * SIZE, input = new Float32Array(n * 3 * pictures.length), [R, G, B] = TABLE;
  pictures.forEach((px, k) => { for (let i = 0, j = 0, r = k * n * 3, g = r + n, b = g + n; i < n; i++, j += 4) { input[r + i] = R[px[j]]; input[g + i] = G[px[j + 1]]; input[b + i] = B[px[j + 2]]; } });
  return input;
}
function plain(s: Ort.InferenceSession, batch: number): Runner {
  return { batch, lanes: 1, close: () => s.release(), look: async (input) => {
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [batch, 3, SIZE, SIZE]) }), tensors = Object.values(out), box = tensors.find((t) => t.dims[2] === 4)!;
    return { boxes: box.data as Float32Array, logits: tensors.find((t) => t !== box)!.data as Float32Array };
  } };
}
function read({ boxes: b, logits }: Answer, batch: number, threshold: number): Box[][] {
  const queries = b.length / 4 / batch, classes = logits.length / queries / batch;
  return Array.from({ length: batch }, (_, k) => {
    const boxes: Box[] = [];
    for (let q = k * queries; q < (k + 1) * queries; q++) {
      const score = 1 / (1 + Math.exp(-logits[q * classes + PERSON]));
      if (!(score >= threshold)) continue;
      const [cx, cy, w, h] = [b[q * 4], b[q * 4 + 1], b[q * 4 + 2], b[q * 4 + 3]];
      boxes.push({ x: cx - w / 2, y: cy - h / 2, w, h, score });
    }
    return boxes;
  });
}

let known: Uint8ClampedArray | null = null;
/** Looks at a picture with known people in it. An engine that gets it wrong is not used, whatever the reason. */
async function trial(r: Runner): Promise<{ ok: boolean; found: string; ms: number }> {
  if (!known) { const c = new OffscreenCanvas(SIZE, SIZE).getContext('2d')!; c.drawImage(await createImageBitmap(await (await fetch(checkUrl)).blob()), 0, 0, SIZE, SIZE); known = c.getImageData(0, 0, SIZE, SIZE).data; }
  // An empty picture first and in between: an engine that only repeats an old answer is found out.
  const full = prepare(Array(r.batch).fill(known)), empty = prepare(Array(r.batch).fill(new Uint8ClampedArray(known.length))); await r.look(empty); await r.look(full);
  const many = r.lanes > 1 ? [full, empty, full, full, full, full] : [full], t0 = performance.now(), all = await Promise.all(many.map((x) => r.look(x))), ms = (performance.now() - t0) / many.length / r.batch;
  const seen = all.filter((_, i) => many[i] === full).flatMap((a) => read(a, r.batch, 0.35)), none = all.filter((_, i) => many[i] === empty).flatMap((a) => read(a, r.batch, 0.35)), hits = seen.map((b) => agree(CHECK, b));
  return { ok: Math.min(...hits) >= CHECK.length - 1 && Math.max(...seen.map((b) => b.length)) <= CHECK.length + 8 && none.every((b) => agree(CHECK, b) < 2), found: `${Math.min(...hits)}/${CHECK.length}`, ms };
}

type Adapter = { features: Set<string>; info?: { vendor?: string; architecture?: string; description?: string; isFallbackAdapter?: boolean } };
async function load(req: Extract<WorkerRequest, { type: 'load' }>) {
  let upset = false; const notes: string[] = [], line = new Card(req.rest), watched = new Set<unknown>(), gpu = (navigator as { gpu?: { requestAdapter(o?: object): Promise<Adapter | null> } }).gpu;
  const adapter = req.forceCpu ? null : await gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null), info = adapter?.info, card = [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' ');
  if (!adapter) notes.push(gpu ? 'no graphics card offered' : 'browser has no WebGPU');
  else if (info?.isFallbackAdapter || info?.architecture === 'swiftshader') notes.push('the graphics card is only imitated');
  else {
    ort = await import('onnxruntime-web/webgpu'); ort.env.webgpu.powerPreference = 'high-performance';
    let slow = false; const shut = async (r: Runner | null) => { if (r && !upset) await line.use(() => r.close()).catch(() => undefined); };
    for (const model of adapter.features.has('shader-f16') ? ['half', 'full'] as const : ['full'] as const) {
      if (slow || upset) break; let best: Runner | null = null, ms = Infinity, recorded = false; const say = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);
      try {
        const file = await download(req.modelUrls[model]); if (model === 'half' && !repairHalf(file)) throw new Error('the AI file has changed');
        // The usual way first. The recorded ways have to give the right answers too, and be faster on this very card.
        const ways: { name: string; open: () => Promise<Runner> }[] = [{ name: '', open: async () => plain(await ort.InferenceSession.create(file, { executionProviders: ['webgpu'], freeDimensionOverrides: { batch_size: 2, height: SIZE, width: SIZE } }), 2) }];
        const ready = req.plain ? null : model === 'half' ? settle(file) : file;
        if (ready) for (const n of [2, 4]) ways.push({ name: `, recorded, ${n} at once`, open: async () => ({ ...await openCard(ort, ready, n), batch: n, lanes: 2 }) });
        for (const [i, way] of ways.entries()) {
          if (i && ms * (i === 1 ? 2 : 4) > HEAVY) break; let r = null as Runner | null, heavy = false;
          try {
            const t = await line.use(async () => { r = await way.open(); const dev = await ort.env.webgpu.device as unknown as { lost: Promise<object> }; if (dev && !watched.has(dev)) { watched.add(dev); line.watch(dev); } return trial(r); }, 120000), now = r as Runner | null; heavy = t.ms * (now?.batch ?? 1) > HEAVY;
            notes.push(`${model} on graphics card${way.name}: ${t.found}, ${t.ms.toFixed(1)} ms${heavy ? ', too slow in one go' : ''}`); if (t.ok && !heavy && t.ms < ms * (i ? 0.95 : 1)) { const old: Runner | null = best; best = now; r = old; ms = t.ms; recorded = i > 0; } }
          catch (e) { notes.push(`${model} on graphics card${way.name} failed: ${say(e)}`); upset ||= gaveUp(e); if (i || upset) { await shut(r); break; } }
          await shut(r); if (!best) { slow = heavy; break; }
        }
        // A failed recording may have upset the card, so the winner has to prove itself once more.
        const last: Runner | null = best; if (last && !upset && (await line.use(() => trial(last), 60000)).ok) { runner = last; card0 = line; return reply({ type: 'ready', engine: 'gpu', model, threads: 1, copies: 1, batch: last.batch, recorded, card, ms, notes }); }
      } catch (e) { notes.push(`${model} on graphics card failed: ${say(e)}`); upset ||= gaveUp(e); }
      await shut(best);
    }
    // Trying out the recorded ways must never cost someone their graphics card: start afresh without them.
    if (!req.plain && notes.some((n) => n.includes('recorded'))) throw new Error('recording upset the graphics card');
    console.warn('The graphics card could not be used', notes);
  }
  ort = await import('onnxruntime-web/wasm');
  // Two AIs with half the cores each get through more pictures than one with all of them. The answers are the same.
  const cores = navigator.hardwareConcurrency, many = self.crossOriginIsolated, copies = many && cores >= 4 ? 2 : 1, threads = !many ? 1 : copies > 1 ? Math.min(8, cores >> 1) : Math.max(1, cores - 1);
  ort.env.wasm.numThreads = threads;
  // This version adjusts itself to each picture, so two at once would change its answers.
  runner = plain(await ort.InferenceSession.create(await download(req.modelUrls.cpu), { executionProviders: ['wasm'], freeDimensionOverrides: { batch_size: 1, height: SIZE, width: SIZE } }), 1);
  const t = await trial(runner); notes.push(`processor: ${t.found}, ${t.ms.toFixed(0)} ms`); if (!t.ok) throw new Error('The AI gave wrong answers on the test picture');
  reply({ type: 'ready', engine: 'cpu', model: 'cpu', threads, copies, batch: 1, recorded: false, card, ms: t.ms, notes, upset });
}

type Job = { input: Float32Array; ok: (a: Answer) => void; no: (e: unknown) => void };
const line: Job[] = []; let flying = 0, free = 0;
/** Sends full rounds. Pictures of different moments share a round; one that is not full only goes when nothing else is running. */
function pump() {
  const r = runner!;
  while (flying < r.lanes && line.length && (line.length >= r.batch || !flying)) {
    const jobs = line.splice(0, r.batch), size = jobs[0].input.length, input = r.batch === 1 ? jobs[0].input : new Float32Array(size * r.batch);
    if (r.batch > 1) for (let i = 0; i < r.batch; i++) input.set((jobs[i] ?? jobs[0]).input, i * size);
    flying++;
    (card0 ? card0.use(() => r.look(input)) : r.look(input)).then(({ boxes, logits }) => { const b = boxes.length / r.batch, l = logits.length / r.batch; jobs.forEach((j, at) => j.ok({ boxes: boxes.subarray(at * b, (at + 1) * b), logits: logits.subarray(at * l, (at + 1) * l) })); }, (e) => jobs.forEach((j) => j.no(e)))
      .finally(() => { flying--; pump(); });
  }
}
async function detect(req: Extract<WorkerRequest, { type: 'detect' }>) {
  if (!runner) throw new Error('Model is not loaded');
  // Pictures are prepared as they arrive, while the engine is still busy with the last ones.
  const pictures = req.pictures.map((p) => new Uint8ClampedArray(p)), came = performance.now(), answers = pictures.map((px) => { const input = prepare([px]); return new Promise<Answer>((ok, no) => { line.push({ input, ok, no }); }); });
  pump(); const out = (await Promise.all(answers)).flatMap((a) => read(a, 1, req.threshold));
  // Only the time nobody else has counted yet, as several rounds overlap.
  const now = performance.now(), ms = now - Math.max(came, free); free = now;
  reply({ type: 'people', id: req.id, people: out.map((boxes, i) => boxes.map((b) => ({ ...b, color: shirt(pictures[i], b) }))), ms });
}

onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'load') await load(data);
    else await detect(data);
  } catch (e) {
    reply({ type: 'error', id: data.type === 'detect' ? data.id : undefined, message: e instanceof Error ? e.message : String(e) });
  }
};
