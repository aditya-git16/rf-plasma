export type Rgb = [number, number, number];

function build(stops: Rgb[]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 4);
  const n = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * n;
    const k = Math.min(n - 1, Math.floor(t));
    const f = t - k;
    for (let c = 0; c < 3; c++) lut[4 * i + c] = Math.round(stops[k][c] + (stops[k + 1][c] - stops[k][c]) * f);
    lut[4 * i + 3] = 255;
  }
  return lut;
}

/** Scalar fields: white (low) → ink (high). */
export const GREY_LUT = build([
  [255, 255, 255],
  [17, 17, 17],
]);

/** Signed fields only (φ, E): muted blue → white → muted red, symmetric about zero. */
export const SIGNED_LUT = build([
  [48, 88, 140],
  [150, 172, 200],
  [255, 255, 255],
  [212, 160, 148],
  [158, 58, 44],
]);

export function lutIndex(t: number): number {
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.min(255, Math.round(t * 255)));
}

export function lutCss(lut: Uint8ClampedArray, t: number): string {
  const i = lutIndex(t) * 4;
  return `rgb(${lut[i]},${lut[i + 1]},${lut[i + 2]})`;
}
