import type { Scale } from "./scale.ts";

/** SVG path builder; non-finite points (and non-positive ones on log axes) break the line. */
export function linePath(sx: Scale, sy: Scale, x: ArrayLike<number>, y: ArrayLike<number>): string {
  let d = "";
  let pen = false;
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const xv = x[i];
    const yv = y[i];
    const ok = Number.isFinite(xv) && Number.isFinite(yv) && (!sx.log || xv > 0) && (!sy.log || yv > 0);
    if (!ok) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${sx.map(xv).toFixed(1)},${sy.map(yv).toFixed(1)}`;
    pen = true;
  }
  return d;
}
