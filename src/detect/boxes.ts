export const SIZE = 512;
export type Box = { x: number; y: number; w: number; h: number; score: number };
export type Person = Box & { color: [number, number, number] };

/** The average colour of a shirt. */
export function shirt(px: Uint8ClampedArray, b: Box): [number, number, number] {
  const s = [0, 0, 0]; let n = 0;
  for (let fy = 0.2; fy <= 0.42; fy += 0.04) for (let fx = 0.32; fx <= 0.68; fx += 0.06) {
    const x = Math.round((b.x + b.w * fx) * SIZE), y = Math.round((b.y + b.h * fy) * SIZE), i = (y * SIZE + x) * 4;
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
    s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; n++;
  }
  return n ? [s[0] / n, s[1] / n, s[2] / n] : [128, 128, 128];
}

/** The people in check.webp (our own made-up scene) as the full-size AI sees them: middle x, middle y, width, height. */
export const CHECK = [[0.586, 0.474, 0.052, 0.109], [0.524, 0.436, 0.038, 0.102], [0.278, 0.454, 0.046, 0.109], [0.412, 0.413, 0.042, 0.095], [0.789, 0.856, 0.079, 0.192], [0.218, 0.461, 0.065, 0.107], [0.768, 0.795, 0.066, 0.136], [0.237, 0.392, 0.05, 0.074]];
/** How many of the known people were found in the right place. */
export const agree = (known: number[][], seen: Box[]) => known.filter(([cx, cy, w, h]) => seen.some((b) => {
  const over = Math.max(0, Math.min(b.x + b.w, cx + w / 2) - Math.max(b.x, cx - w / 2)) * Math.max(0, Math.min(b.y + b.h, cy + h / 2) - Math.max(b.y, cy - h / 2)); return over / (b.w * b.h + w * h - over) > 0.6;
})).length;
