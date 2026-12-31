// 95% Wilson interval. It stays useful at 0 of n, where the simple formula gives a width of zero.
export function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 1];
  const z = 1.96, p = k / n, d = 1 + z ** 2 / n;
  const mid = (p + z ** 2 / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z ** 2 / (4 * n ** 2))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}
export const rate = (k: number, n: number) => {
  if (!n) return "no data";
  const [lo, hi] = wilson(k, n).map((x) => (100 * x).toFixed(0));
  return `${k}/${n} (${((100 * k) / n).toFixed(0)}%, 95% CI ${lo}–${hi}%)`;
};
