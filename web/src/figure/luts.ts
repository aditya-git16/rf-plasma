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

const hexStops = (...h: string[]): Rgb[] =>
  h.map((s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)]);

/** Viridis (matplotlib, CC0), nine anchors at t = 0, 1/8, …, 1; perceptually uniform. Scalar fields. */
export const VIRIDIS_LUT = build(
  hexStops("#440154", "#482878", "#3e4989", "#31688e", "#26828e", "#1f9e89", "#35b779", "#6ece58", "#fde725"),
);

/** Inferno (matplotlib, CC0), nine anchors; dark = few. Phase-space counts. */
export const INFERNO_LUT = build(
  hexStops("#000004", "#1f0c48", "#550f6d", "#88226a", "#ba3655", "#e35933", "#f98e09", "#f9cb35", "#fcffa4"),
);

/** Signed fields (φ, E): blue (negative) → white (0) → red (positive), ColorBrewer RdBu reversed. */
export const DIVERGING_LUT = build(
  hexStops("#2166ac", "#67a9cf", "#d1e5f0", "#f7f7f7", "#fddbc7", "#ef8a62", "#b2182b"),
);

/** Species colours (Okabe–Ito, colour-blind safe), used identically in every view. */
export const SPECIES = {
  electron: "#0072B2",
  ion: "#D55E00",
  compare: "#9a9a9a",
} as const;
