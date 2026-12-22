// The half-size AI file squares some numbers up to about 470,000. Half precision ends at 65,504, so on a real graphics
// card they became infinite and most people vanished. The next steps divide by the size of these same numbers, so making
// them 16 times smaller beforehand changes nothing else. Processors use wider numbers inside and never showed the fault.
const LAYER = 'backbone.0.projector.stages.0.0.cv1.conv.weight', STEPS = 4; // 2 ** 4 = 16

/** Goes through the fields of one protobuf message: field number, where its content starts and ends, and where the field itself starts. */
function* fields(b: Uint8Array, at: number, end: number): Generator<[number, number, number, number]> {
  const num = () => { let v = 0, k = 1; for (;;) { const c = b[at++]; v += (c & 127) * k; if (c < 128) return v; k *= 128; } };
  while (at < end) {
    const from = at, tag = num(), kind = tag & 7, id = Math.floor(tag / 8);
    if (kind === 0) num(); else if (kind === 1) at += 8; else if (kind === 5) at += 4;
    else if (kind === 2) { const n = num(); yield [id, at, at + n, from]; at += n; } else throw new Error('Unknown AI file');
  }
}
/** Divides a half-precision number by 16 without leaving half precision. */
export function smaller(h: number, steps = STEPS): number {
  const sign = h & 0x8000, exp = (h >> 10) & 31, frac = h & 1023; if (exp === 31) return h;
  if (exp > steps) return sign | ((exp - steps) << 10) | frac;
  const down = exp ? steps - exp + 1 : steps, full = exp ? frac | 1024 : frac; return sign | ((full + (1 << (down - 1))) >> down);
}
/** Repairs the file in place. True when the layer was found. */
export function repairHalf(b: Uint8Array): boolean {
  for (const [f, s, e] of fields(b, 0, b.length)) if (f === 7) for (const [g, s1, e1] of fields(b, s, e)) if (g === 5) {
    let name = '', raw: [number, number] | null = null; for (const [k, s2, e2] of fields(b, s1, e1)) { if (k === 8) name = new TextDecoder().decode(b.subarray(s2, e2)); else if (k === 9) raw = [s2, e2]; }
    if (name === LAYER && raw) { for (let i = raw[0]; i < raw[1]; i += 2) { const v = smaller(b[i] | (b[i + 1] << 8)); b[i] = v & 255; b[i + 1] = v >> 8; } return true; }
  }
  return false;
}

// Four values in the half-size file never depend on the picture, yet they were worked out again on the processor each time,
// and the graphics card had to wait for them in the middle of its work. Only right for pictures of 512 x 512.
const E = '/backbone/backbone.0/encoder/encoder/embeddings/', T = '/transformer/', N = '_output_0';
const FIXED: Record<string, [number, number[], number[]]> = { // number type (10 half, 9 yes/no), shape, bytes
  [`${E}Pow${N}`]: [10, [], [0, 0x50]], [`${T}Div${N}`]: [10, [], [0, 0x3c]], [`${T}Div_1${N}`]: [10, [], [0, 0x3c]], [`${T}Cast_11${N}`]: [9, [1, 1, 1], [0]],
};
const SPARE = new Set(['Not_1', 'Greater_1', 'ReduceSum', 'Cast_9', 'Not', 'And', 'Greater', 'Less'].map((n) => T + n + N));
/** A copy of the file with those four answers written in, or null if the file is not the one this was made for. */
export function settle(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const cut: number[] = [], add: number[] = [];
  for (const [f, s, e] of fields(b, 0, b.length)) if (f === 7) for (const [g, s1, e1, from] of fields(b, s, e)) if (g === 1) for (const [k, s2, e2] of fields(b, s1, e1)) if (k === 2) {
    const name = new TextDecoder().decode(b.subarray(s2, e2)), v = FIXED[name]; if (!v && !SPARE.has(name)) continue; cut.push(from); if (!v) continue;
    const n = new TextEncoder().encode(name), t = [...v[1].flatMap((d) => [8, d]), 16, v[0], 66, n.length, ...n, 74, v[2].length, ...v[2]]; add.push(42, t.length, ...t);
  }
  if (cut.length !== Object.keys(FIXED).length + SPARE.size) return null;
  // The steps get a field number this format does not use, so they are passed over. A second "graph" part is merged into the first.
  const out = new Uint8Array(b.length + 3 + add.length); out.set(b); for (const at of cut) out[at] = 74; out.set([58, (add.length & 127) | 128, add.length >> 7, ...add], b.length); return out;
}
