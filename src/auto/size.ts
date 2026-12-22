/** Length of (x, y). The same steps as Math.hypot in Chrome, so the same answer to the last digit, but without the slow general call. */
export function size(x: number, y: number): number {
  const a = Math.abs(x), b = Math.abs(y), m = a > b ? a : b; if (!(m > 0 && m < Infinity)) return Math.hypot(x, y);
  const u = a / m, v = b / m; return Math.sqrt(u * u + v * v) * m;
}
