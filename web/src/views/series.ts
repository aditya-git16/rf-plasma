import type { CountPoint } from "../types/sim.ts";

/** Drop the trailing run of values below frac × peak (empty energy bins), keeping interior zeros. */
export function trimTail(x: number[], y: number[], frac = 1e-4): { x: number[]; y: number[] } {
  let peak = 0;
  for (const v of y) if (Number.isFinite(v) && v > peak) peak = v;
  if (peak <= 0) return { x: [], y: [] };
  let end = y.length;
  while (end > 0 && !(y[end - 1] >= frac * peak)) end--;
  return { x: x.slice(0, end), y: y.slice(0, end) };
}

/** Per-cycle relative population change |ΔN|/N; steps starting from an empty population are skipped. */
export function relativeChange(h: CountPoint[]): { cycle: number; de: number; di: number }[] {
  const out: { cycle: number; de: number; di: number }[] = [];
  for (let k = 1; k < h.length; k++) {
    const a = h[k - 1];
    const b = h[k];
    if (a.n_e <= 0 || a.n_i <= 0) continue;
    out.push({ cycle: b.cycle, de: Math.abs(b.n_e - a.n_e) / a.n_e, di: Math.abs(b.n_i - a.n_i) / a.n_i });
  }
  return out;
}
