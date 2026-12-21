// Detects a moving camera or a cut by matching background blocks between frames.
export type Gray = { w: number; h: number; d: Uint8Array };
export const CHECK_W = 240, CHECK_H = 135;

export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Gray {
  const d = new Uint8Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = (rgba[i * 4] * 3 + rgba[i * 4 + 1] * 6 + rgba[i * 4 + 2]) / 10;
  return { w, h, d };
}

/** Typical background shift as a share of frame width. `lost` means the view changed completely. */
export function cameraShift(a: Gray, b: Gray, reach = 12): { shift: number; lost: boolean } {
  const size = 27, shifts: { s: number; err: number }[] = [];
  for (let by = reach; by + size + reach <= a.h; by += size) for (let bx = reach; bx + size + reach <= a.w; bx += size) {
    let lo = 255, hi = 0;
    for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) { const v = a.d[(by + y) * a.w + bx + x]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (hi - lo < 24) continue; // plain sky or grass cannot show movement
    let best = Infinity, sx = 0, sy = 0;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      let e = Math.hypot(dx, dy) * 6; // prefer no movement when it is a close call
      for (let y = 0; y < size && e < best; y += 2) for (let x = 0; x < size; x += 2)
        e += Math.abs(a.d[(by + y) * a.w + bx + x] - b.d[(by + y + dy) * b.w + bx + x + dx]);
      if (e < best) { best = e; sx = dx; sy = dy; }
    }
    shifts.push({ s: Math.hypot(sx, sy), err: best / (Math.ceil(size / 2) ** 2) });
  }
  if (shifts.length < 3) return { shift: 0, lost: false };
  const mid = (v: number[]) => v.sort((x, y) => x - y)[Math.floor(v.length / 2)];
  return { shift: mid(shifts.map((q) => q.s)) / a.w, lost: mid(shifts.map((q) => q.err)) > 22 };
}

export const MOVED = 0.0075; // about 14 pixels in a 1080p frame
