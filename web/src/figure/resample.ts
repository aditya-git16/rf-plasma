/**
 * Display-side processing for gridded data (row-major, data[row * nx + col]).
 * Nothing here feeds back into the simulation or its exported diagnostics.
 */

/** 1D Gaussian scatter along one axis; each cell's mass is shared among in-range targets, so totals are conserved. */
function scatter1d(src: Float64Array, nx: number, ny: number, sigma: number, alongX: boolean): Float64Array {
  const out = new Float64Array(src.length);
  const r = Math.ceil(3 * sigma);
  const w = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-((k - r) ** 2) / (2 * sigma * sigma)));
  const n = alongX ? nx : ny;
  for (let line = 0; line < (alongX ? ny : nx); line++) {
    const at = (i: number) => (alongX ? line * nx + i : i * nx + line);
    for (let i = 0; i < n; i++) {
      const v = src[at(i)];
      if (v === 0 || !Number.isFinite(v)) continue;
      const lo = Math.max(0, i - r);
      const hi = Math.min(n - 1, i + r);
      let z = 0;
      for (let j = lo; j <= hi; j++) z += w[j - i + r];
      for (let j = lo; j <= hi; j++) out[at(j)] += (v * w[j - i + r]) / z;
    }
  }
  return out;
}

/**
 * Gaussian kernel smoothing with standard deviation `sigma` (in cells) on both axes: a kernel
 * density estimate when the input is a histogram. The total is conserved, including at the edges.
 * Non-finite cells are treated as empty.
 */
export function gaussianSmooth(data: ArrayLike<number>, nx: number, ny: number, sigma: number): Float64Array {
  const src = Float64Array.from(data);
  if (!(sigma > 0)) return src;
  return scatter1d(scatter1d(src, nx, ny, sigma, true), nx, ny, sigma, false);
}

/**
 * Resample an nx × ny grid to W × H output pixels. "nearest" shows each cell as a block;
 * "bilinear" interpolates between cell centres (clamped at the edges). A non-finite cell never
 * contaminates finite neighbours: bilinear renormalises over finite corners, and returns NaN only
 * when the nearest corner is itself non-finite.
 */
export function resample(
  data: ArrayLike<number>,
  nx: number,
  ny: number,
  W: number,
  H: number,
  mode: "nearest" | "bilinear",
): Float64Array {
  const out = new Float64Array(W * H);
  const sx = nx / W;
  const sy = ny / H;
  for (let j = 0; j < H; j++) {
    const fy = Math.min(ny - 1, Math.max(0, (j + 0.5) * sy - 0.5));
    const ny0 = Math.min(ny - 1, Math.floor((j + 0.5) * sy));
    const y0 = Math.floor(fy);
    const y1 = Math.min(ny - 1, y0 + 1);
    const ty = fy - y0;
    for (let i = 0; i < W; i++) {
      if (mode === "nearest") {
        out[j * W + i] = data[ny0 * nx + Math.min(nx - 1, Math.floor((i + 0.5) * sx))];
        continue;
      }
      const fx = Math.min(nx - 1, Math.max(0, (i + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(nx - 1, x0 + 1);
      const tx = fx - x0;
      const near = data[(ty < 0.5 ? y0 : y1) * nx + (tx < 0.5 ? x0 : x1)];
      if (!Number.isFinite(near)) {
        out[j * W + i] = NaN;
        continue;
      }
      let acc = 0;
      let wsum = 0;
      const add = (x: number, y: number, wt: number) => {
        if (wt <= 0) return;
        const v = data[y * nx + x];
        if (!Number.isFinite(v)) return;
        acc += v * wt;
        wsum += wt;
      };
      add(x0, y0, (1 - tx) * (1 - ty));
      add(x1, y0, tx * (1 - ty));
      add(x0, y1, (1 - tx) * ty);
      add(x1, y1, tx * ty);
      out[j * W + i] = acc / wsum;
    }
  }
  return out;
}
