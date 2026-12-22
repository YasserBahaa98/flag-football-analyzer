import { expect, test, vi } from 'vitest';
import { agree, CHECK } from '../src/detect/boxes';
import { repairHalf, settle, smaller } from '../src/detect/half';
import { apart } from '../src/auto/reader';
import { crowd, newLog } from '../src/auto/log';
import { moment, onePerPerson } from '../src/auto/run';
import { crewSize } from '../src/auto/crew';

const real = (h: number) => { const e = (h >> 10) & 31, f = h & 1023; return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024)); };
test('half-precision numbers become 16 times smaller', () => {
  for (let h = 0; h < 0x7c00; h++) for (const s of [0, 0x8000]) { const want = real(h | s) / 16, got = real(smaller(h | s)); expect(Math.abs(got - want)).toBeLessThanOrEqual(2 ** -25); if (Math.abs(want) >= 2 ** -14) expect(got).toBe(want); }
});

const num = (v: number) => { const o = []; do { o.push((v & 127) | (v > 127 ? 128 : 0)); v >>= 7; } while (v); return o; };
const part = (id: number, body: number[]) => [...num(id * 8 + 2), ...num(body.length), ...body], text = (s: string) => [...new TextEncoder().encode(s)];
const layer = (name: string, raw: number[]) => part(5, [...num(8), 2, ...part(8, text(name)), ...part(9, raw)]);
test('only the faulty layer of the AI file is repaired', () => {
  const name = 'backbone.0.projector.stages.0.0.cv1.conv.weight', make = (n: string) => Uint8Array.from([...num(8), 8, ...part(7, [...part(1, text('a node')), ...layer('other', [0, 0x3c]), ...layer(n, [0, 0x3c, 0, 0xc0])])]);
  const file = make(name), before = file.slice(); expect(repairHalf(file)).toBe(true);
  const changed = [...file.keys()].filter((i) => file[i] !== before[i]); expect(changed.map((i) => file[i])).toEqual([0x2c, 0xb0]); expect(file.slice(-4)).toEqual(Uint8Array.from([0, 0x2c, 0, 0xb0])); // 1 and -2 became 1/16 and -1/8
  const other = make('something else'), same = other.slice(); expect(repairHalf(other)).toBe(false); expect(other).toEqual(same);
});
test('the test picture tells a working AI from a broken one', () => {
  const good = CHECK.map(([x, y, w, h]) => ({ x: x - w / 2 + 0.002, y: y - h / 2, w, h, score: 0.8 }));
  expect(agree(CHECK, good)).toBe(8); expect(agree(CHECK, good.slice(0, 3))).toBe(3); expect(agree(CHECK, good.map((b) => ({ ...b, x: b.x + 0.2 })))).toBeLessThan(3); expect(agree(CHECK, [{ x: NaN, y: NaN, w: NaN, h: NaN, score: 1 }])).toBe(0);
});
test('pictures count as the same moment when only the brightness differs', () => {
  const a = { w: 40, h: 30, d: Uint8Array.from({ length: 1200 }, (_, i) => 60 + ((i * 7) % 90)) }, bright = { ...a, d: a.d.map((v) => v + 5) }, moved = { ...a, d: a.d.map((_, i) => a.d[(i + 9) % 1200]) };
  expect(apart(a, a)).toBe(0); expect(apart(a, bright)).toBeLessThan(1); expect(apart(a, moved)).toBeGreaterThan(4);
});
test('the log notices when the AI sees nobody', () => {
  const l = newLog([1280, 720], 60); expect(crowd(l)).toBe(0); l.beats = [[0, 1, 0, 0], [0.5, 1, 1, 0], [1, 1, 22, 0]]; expect(crowd(l)).toBe(1);
});
test('a person seen in both halves counts once', () => { const p = { x: 0.48, y: 0.4, w: 0.04, h: 0.2, score: 0.9, color: [1, 2, 3] as [number, number, number] }; expect(onePerPerson([p, { ...p, x: 0.482, score: 0.7 }, { ...p, x: 0.7 }])).toHaveLength(2); });
test('the same moment is recognised in overlapping stretches', () => { for (let i = 0; i < 120; i++) expect(moment(7.5 + (i + 6) / 12)).toBe(moment(8 + i / 12)); });
test('the maths is shared out, but leaves the processor to the AI when it needs it', () => { expect([crewSize(20, true), crewSize(8, true), crewSize(2, true), crewSize(4, false), crewSize(2, false)]).toEqual([8, 4, 1, 2, 1]); });

test('fixed answers are written into the AI file, and only into the file they were made for', () => {
  const E = '/backbone/backbone.0/encoder/encoder/embeddings/Pow', names = [E, ...['Div', 'Div_1', 'Cast_11', 'Not_1', 'Greater_1', 'ReduceSum', 'Cast_9', 'Not', 'And', 'Greater', 'Less'].map((n) => `/transformer/${n}`)].map((n) => `${n}_output_0`);
  const node = (out: string) => part(1, [...part(1, text('in')), ...part(2, text(out))]), make = (l: string[]) => Uint8Array.from(part(7, [...node('first'), ...l.flatMap(node), ...node('last')])), file = make(names), before = file.slice(), out = settle(file)!;
  expect(file).toEqual(before); expect([...before.keys()].filter((i) => out[i] !== before[i])).toHaveLength(12); // twelve steps are passed over
  const added = new TextDecoder('latin1').decode(out.slice(before.length)); expect(out[before.length]).toBe(58); for (const n of names.slice(0, 4)) expect(added).toContain(n); expect(added).not.toContain('Not_1');
  expect(settle(make(names.slice(1)))).toBeNull();
});
test('stopping one game leaves the other one alone, and a failed AI is replaced', async () => {
  const made: Fake[] = []; let fail = false;
  class Fake {
    onmessage?: (e: { data: unknown }) => void; plain?: boolean; gone = false; held: (() => void)[] = [];
    constructor() { made.push(this); }
    terminate() { this.gone = true; }
    postMessage(m: { type: string; id: number; pictures: unknown[]; plain?: boolean }) {
      if (m.type === 'load') { this.plain = m.plain; queueMicrotask(() => this.onmessage!({ data: { type: 'ready', engine: 'gpu', copies: 1, notes: [] } })); }
      else this.held.push(() => this.onmessage!({ data: fail ? { type: 'error', id: m.id, message: 'device lost' } : { type: 'people', id: m.id, people: m.pictures.map(() => []), ms: 1 } }));
    }
  }
  vi.stubGlobal('Worker', Fake); const { ready, lookAt } = await import('../src/detect/client'), a = new AbortController(), b = new AbortController(), no = () => undefined;
  await Promise.all([ready(a.signal, no), ready(b.signal, no)]); expect(made).toHaveLength(1);
  const one = lookAt([new ArrayBuffer(4)], a.signal), two = lookAt([new ArrayBuffer(4)], b.signal); b.abort(); await expect(two).rejects.toThrow('Stopped'); expect(made[0].gone).toBe(false);
  made[0].held.forEach((f) => f()); expect((await one).people).toEqual([[]]);
  fail = true; const bad = lookAt([new ArrayBuffer(4)], a.signal); made[0].held.at(-1)!(); await expect(bad).rejects.toThrow('device lost'); expect(made[0].gone).toBe(true);
  fail = false; await ready(a.signal, no); expect(made).toHaveLength(2); expect([made[0].plain, made[1].plain]).toEqual([false, true]); // the second one does without the recording
  const again = lookAt([new ArrayBuffer(4)], a.signal); made[1].held[0](); expect((await again).people).toEqual([[]]); vi.unstubAllGlobals();
});
