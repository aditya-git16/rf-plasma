/** RF phase t/T wrapped into [0, 1), also for slightly negative elapsed times. */
export function wrapPhase(x: number): number {
  const p = x - Math.floor(x);
  return p >= 1 ? 0 : p;
}

/** Index of the phase bin for phase p among n frames; always in 0..n-1. */
export function frameIndex(p: number, n: number): number {
  if (!Number.isFinite(p) || n <= 0) return 0;
  return Math.min(n - 1, Math.floor(wrapPhase(p) * n));
}
