/// <reference lib="webworker" />
// Finds and reads the writing in a picture. It runs on the processor alone: a few pictures a play are no work for the graphics card.
import type * as Ort from 'onnxruntime-web';
import type { Word } from './board';
import { boxes, forFinder, forReader, letters, type Pic } from './letters';

export type BoardAsk = { type: 'load'; find: string; read: string } | { type: 'look'; pic: Pic; /** Points along the longer side while looking for writing. */ longest: number };
export type BoardReply = { type: 'ready' } | { type: 'words'; words: Word[]; ms: number } | { type: 'error'; message: string };
const reply = (m: BoardReply) => postMessage(m);
let ort: typeof Ort, find: Ort.InferenceSession, read: Ort.InferenceSession;
const ask = async (s: Ort.InferenceSession, q: { px: Float32Array; w: number; h: number }) => Object.values(await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', q.px, [1, 3, q.h, q.w]) }))[0];

onmessage = async ({ data: q }: MessageEvent<BoardAsk>) => {
  try {
    if (q.type === 'load') {
      ort = await import('onnxruntime-web/wasm'); ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency >> 1)) : 1;
      const get = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`not found (${r.status})`); return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ['wasm'], logSeverityLevel: 3 }); };
      find = await get(q.find); read = await get(q.read); return reply({ type: 'ready' });
    }
    const t0 = performance.now(), f = forFinder(q.pic, q.longest), map = (await ask(find, f)).data as Float32Array, words: Word[] = [];
    for (const b of boxes(map, f.w, f.h, q.pic).filter((k) => k.w > k.h * 0.4 && k.h < q.pic.w * 0.08).slice(0, 60)) { const r = await ask(read, forReader(q.pic, b)), l = letters(r.data as Float32Array, r.dims[1], r.dims[2]); if (l.sure > 0.7 && l.s) words.push({ s: l.s, x: (b.x + b.w / 2) / q.pic.w, y: (b.y + b.h / 2) / q.pic.h, h: b.h / q.pic.h }); }
    reply({ type: 'words', words, ms: performance.now() - t0 });
  } catch (e) { reply({ type: 'error', message: (e instanceof Error ? e.message : String(e)).slice(0, 160) }); }
};
