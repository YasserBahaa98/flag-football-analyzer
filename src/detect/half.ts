// The half-size AI file squares some numbers up to about 470,000. Half precision ends at 65,504, so on a real graphics
// card they became infinite and most people vanished. The next steps divide by the size of these same numbers, so making
// them 16 times smaller beforehand changes nothing else. Processors use wider numbers inside and never showed the fault.
const LAYER = 'backbone.0.projector.stages.0.0.cv1.conv.weight', STEPS = 4; // 2 ** 4 = 16

/** Goes through the fields of one protobuf message: field number, and where its content starts and ends. */
function* fields(b: Uint8Array, at: number, end: number): Generator<[number, number, number]> {
  const num = () => { let v = 0, k = 1; for (;;) { const c = b[at++]; v += (c & 127) * k; if (c < 128) return v; k *= 128; } };
  while (at < end) {
    const tag = num(), kind = tag & 7, id = Math.floor(tag / 8);
    if (kind === 0) num(); else if (kind === 1) at += 8; else if (kind === 5) at += 4;
    else if (kind === 2) { const n = num(); yield [id, at, at + n]; at += n; } else throw new Error('Unknown AI file');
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
