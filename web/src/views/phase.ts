/**
 * Display helpers for the phase-space view. The engine bins each histogram over its own
 * symmetric velocity range (±1.05·max|v_x|, capped at 5 v_rms), which changes from one histogram
 * to the next; these put successive histograms on one steady grid so they can be averaged and
 * shown without the axis jumping. Nothing here changes the simulation.
 */

export interface HistEntry {
  /** Simulation step at which the histogram was taken. */
  step: number;
  nx: number;
  nv: number;
  vmin: number;
  vmax: number;
  /** Row-major counts, counts[iv * nx + ix]. */
  counts: ArrayLike<number>;
}

/**
 * Re-bin the velocity axis of a histogram onto `nvOut` equal rows over [−half, half].
 * Each source row's count is split by overlap length, so counts are conserved inside the target
 * range; counts outside it are dropped (they would be off the axis).
 */
export function rebinV(
  counts: ArrayLike<number>,
  nx: number,
  nv: number,
  vmin: number,
  vmax: number,
  nvOut: number,
  half: number,
): Float64Array {
  const out = new Float64Array(nx * nvOut);
  const dvIn = (vmax - vmin) / nv;
  const dvOut = (2 * half) / nvOut;
  for (let r = 0; r < nv; r++) {
    const a = vmin + r * dvIn;
    const b = a + dvIn;
    const j0 = Math.max(0, Math.floor((a + half) / dvOut));
    const j1 = Math.min(nvOut - 1, Math.floor((b + half) / dvOut - 1e-12));
    for (let j = j0; j <= j1; j++) {
      const lo = Math.max(a, -half + j * dvOut);
      const hi = Math.min(b, -half + (j + 1) * dvOut);
      const f = (hi - lo) / dvIn;
      if (f <= 0) continue;
      for (let i = 0; i < nx; i++) out[j * nx + i] += counts[r * nx + i] * f;
    }
  }
  return out;
}

/** Steady axis half-range: follows an increase at once, otherwise shrinks by at most 2 % per update. */
export function stableHalfRange(prev: number, target: number, decay = 0.98): number {
  if (!(prev > 0) || target >= prev) return target;
  return Math.max(target, prev * decay);
}

/**
 * Mean of the histograms taken within `windowSteps` of the newest (the last entry), each
 * re-binned onto `nvOut` rows over [−half, half]. Stops at an entry later than the newest
 * (a reset) or outside the window; entries with a different nx are skipped.
 */
export function meanHist(
  entries: readonly HistEntry[],
  windowSteps: number,
  nvOut: number,
  half: number,
): { counts: Float64Array; nx: number; count: number; spanSteps: number } | null {
  const newest = entries[entries.length - 1];
  if (!newest) return null;
  const nx = newest.nx;
  const acc = new Float64Array(nx * nvOut);
  let count = 0;
  let oldest = newest.step;
  for (let k = entries.length - 1; k >= 0; k--) {
    const e = entries[k];
    if (e.step > newest.step || newest.step - e.step > windowSteps) break;
    if (e.nx !== nx) continue;
    const r = rebinV(e.counts, e.nx, e.nv, e.vmin, e.vmax, nvOut, half);
    for (let i = 0; i < acc.length; i++) acc[i] += r[i];
    count++;
    oldest = e.step;
  }
  for (let i = 0; i < acc.length; i++) acc[i] /= count;
  return { counts: acc, nx, count, spanSteps: newest.step - oldest };
}
