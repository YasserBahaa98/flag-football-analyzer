// Runs the AI on the graphics card from a recording: the list of steps is worked out once and then only replayed.
// The usual way works out all 650 steps again for every pair of pictures, while the card waits.
import type * as Ort from 'onnxruntime-web';
import { SIZE } from './boxes';

export type Answer = { boxes: Float32Array; logits: Float32Array };
export type Card = { look: (input: Float32Array) => Promise<Answer>; close: () => Promise<unknown> };
export type Buf = { mapAsync(mode: number): Promise<void>; getMappedRange(): ArrayBuffer; unmap(): void; destroy(): void } & Record<symbol, number[]>;
export type Device = {
  createBuffer(o: { size: number; usage: number }): Buf; createCommandEncoder(): { copyBufferToBuffer(a: Buf, from: number, b: Buf, to: number, n: number): void; finish(): unknown };
  queue: { writeBuffer(b: Buf, at: number, d: Float32Array): void; submit(l: unknown[]): void };
};
const STORE = 128 | 8 | 4, READ = 1 | 8; // storage + copy to + copy from; read back + copy to
export const QUERIES = 300, CLASSES = 91;

/** Runs a session made with `enableGraphCapture`: the first time it is recorded, afterwards it is replayed. */
export function recorded(s: Ort.InferenceSession, feeds: Record<string, Ort.Tensor>, fetches: Record<string, Ort.Tensor>, bufs: Buf[]): () => Promise<void> {
  let first = true;
  return async () => {
    const p = s.run(feeds, fetches);
    if (first) {
      // The library lets go of these buffers after each run although the recording still uses them, so one more user is counted.
      // If that is not possible, this way of running is not used at all.
      first = false; let over = false, held = 0; p.then(() => { over = true; }, () => { over = true; });
      for (const b of bufs) { let k: symbol | undefined; while (!over && !(k = Object.getOwnPropertySymbols(b).find((x) => x.description === 'gpuBufferMetadata'))) await null; if (k) { b[k][1]++; held++; } }
      if (held < bufs.length) { await p; throw new Error('recording is not possible'); }
    }
    await p;
  };
}

export async function openCard(ort: typeof Ort, file: Uint8Array, n: number): Promise<Card> {
  // The option only counts when the engine is written as an object.
  const s = await ort.InferenceSession.create(file, { executionProviders: [{ name: 'webgpu' }], enableGraphCapture: true, freeDimensionOverrides: { batch_size: n, height: SIZE, width: SIZE } });
  const dev = (await ort.env.webgpu.device) as unknown as Device, sizes = [n * QUERIES * 4 * 4, n * QUERIES * CLASSES * 4], input = dev.createBuffer({ size: n * 3 * SIZE * SIZE * 4, usage: STORE }), outs = sizes.map((size) => dev.createBuffer({ size, usage: STORE }));
  const tensor = (b: Buf, dims: number[]) => ort.Tensor.fromGpuBuffer(b as never, { dataType: 'float32', dims }), feeds = { pixel_values: tensor(input, [n, 3, SIZE, SIZE]) }, fetches = { pred_boxes: tensor(outs[0], [n, QUERIES, 4]), logits: tensor(outs[1], [n, QUERIES, CLASSES]) };
  const spare: Buf[] = []; let gate: Promise<unknown> = Promise.resolve(); const run = recorded(s, feeds, fetches, [input, ...outs]);

  return {
    close: () => s.release(),
    /** The next pictures can be sent before the answers for the last ones are back. */
    async look(data) {
      let back!: Buf;
      const sent = gate.then(async () => {
        dev.queue.writeBuffer(input, 0, data); await run(); back = spare.pop() ?? dev.createBuffer({ size: sizes[0] + sizes[1], usage: READ });
        const e = dev.createCommandEncoder(); e.copyBufferToBuffer(outs[0], 0, back, 0, sizes[0]); e.copyBufferToBuffer(outs[1], 0, back, sizes[0], sizes[1]); dev.queue.submit([e.finish()]);
      });
      gate = sent.catch(() => undefined); await sent; await back.mapAsync(1);
      const all = new Float32Array(back.getMappedRange().slice(0)); back.unmap(); spare.push(back);
      return { boxes: all.subarray(0, sizes[0] / 4), logits: all.subarray(sizes[0] / 4) };
    },
  };
}
