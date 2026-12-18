/**
 * Brinkmann sheath edge, ported from engine/src/diagnostics.rs (brinkmann_one_side): the edge s on one side
 * is where the electron content of the sheath, the integral of n_e from the electrode to s, equals the net
 * positive charge between s and the midplane, the integral of (n_i - n_e) from s to L/2. Trapezoid rule, linear
 * interpolation of the crossing. Returns the distance from the electrode in the units of dx, or NaN.
 */
export function brinkmannEdge(ne: ArrayLike<number>, ni: ArrayLike<number>, dx: number, fromRight: boolean): number {
  const n = ne.length;
  if (n < 3 || dx <= 0) return NaN;
  // As brinkmann_edges: no edge when the gap holds no electrons.
  let totE = 0.5 * (ne[0] + ne[n - 1]);
  for (let k = 1; k < n - 1; k++) totE += ne[k];
  if (totE * dx <= 0) return NaN;
  const e = (k: number) => (fromRight ? ne[n - 1 - k] : ne[k]);
  const i = (k: number) => (fromRight ? ni[n - 1 - k] : ni[k]);
  const half = Math.floor((n - 1) / 2);
  const xs: number[] = [];
  const ev: number[] = [];
  const net: number[] = [];
  for (let k = 0; k <= half; k++) {
    xs.push(k * dx);
    ev.push(e(k));
    net.push(i(k) - e(k));
  }
  if ((n - 1) % 2 === 1) {
    const a = 0.5 * (e(half) + e(half + 1));
    const b = 0.5 * (i(half) + i(half + 1));
    xs.push((n - 1) * 0.5 * dx);
    ev.push(a);
    net.push(b - a);
  }
  const m = xs.length;
  const cumE = new Array(m).fill(0);
  const cumN = new Array(m).fill(0);
  for (let k = 1; k < m; k++) {
    const seg = xs[k] - xs[k - 1];
    cumE[k] = cumE[k - 1] + 0.5 * (ev[k - 1] + ev[k]) * seg;
    cumN[k] = cumN[k - 1] + 0.5 * (net[k - 1] + net[k]) * seg;
  }
  const tot = cumN[m - 1];
  let gPrev = cumE[0] - tot;
  if (gPrev >= 0) return 0;
  for (let k = 1; k < m; k++) {
    const g = cumE[k] - (tot - cumN[k]);
    if (g >= 0) {
      const d = g - gPrev;
      const f = d > 0 ? Math.min(1, Math.max(0, -gPrev / d)) : 0;
      return xs[k - 1] + f * (xs[k] - xs[k - 1]);
    }
    gPrev = g;
  }
  return NaN;
}
