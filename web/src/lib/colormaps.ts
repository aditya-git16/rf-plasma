export type Rgb = [number, number, number];

function interpolateStops(stops: [number, Rgb][]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let lo = stops[0];
    let hi = stops[stops.length - 1];
    for (let s = 0; s < stops.length - 1; s++) {
      if (t >= stops[s][0] && t <= stops[s + 1][0]) {
        lo = stops[s];
        hi = stops[s + 1];
        break;
      }
    }
    const span = hi[0] - lo[0] || 1;
    const u = Math.max(0, Math.min(1, (t - lo[0]) / span));
    lut[i * 3] = Math.round(lo[1][0] + u * (hi[1][0] - lo[1][0]));
    lut[i * 3 + 1] = Math.round(lo[1][1] + u * (hi[1][1] - lo[1][1]));
    lut[i * 3 + 2] = Math.round(lo[1][2] + u * (hi[1][2] - lo[1][2]));
  }
  return lut;
}

// Perceptually uniform Inferno (matplotlib)
export const INFERNO_LUT = interpolateStops([
  [0.0, [0, 0, 4]],
  [0.14, [31, 12, 72]],
  [0.28, [85, 15, 109]],
  [0.43, [136, 34, 106]],
  [0.57, [186, 54, 85]],
  [0.72, [227, 89, 51]],
  [0.86, [249, 140, 10]],
  [1.0, [252, 255, 164]],
]);

// Perceptually uniform Viridis (matplotlib)
export const VIRIDIS_LUT = interpolateStops([
  [0.0, [68, 1, 84]],
  [0.14, [72, 40, 120]],
  [0.28, [62, 73, 137]],
  [0.43, [49, 104, 142]],
  [0.57, [38, 130, 142]],
  [0.72, [53, 183, 121]],
  [0.86, [144, 215, 67]],
  [1.0, [253, 231, 37]],
]);

// Diverging blue -> white -> red centered at 0.5
export const DIVERGING_LUT = interpolateStops([
  [0.0, [24, 72, 148]],
  [0.25, [92, 152, 216]],
  [0.5, [247, 248, 250]],
  [0.75, [226, 114, 78]],
  [1.0, [165, 24, 24]],
]);

// Cool electron energy map on dark background (0 -> 30 eV): deep blue -> cyan -> near-white
export const ELECTRON_ENERGY_LUT = interpolateStops([
  [0.0, [36, 94, 198]],
  [0.35, [56, 156, 238]],
  [0.7, [118, 224, 248]],
  [1.0, [240, 252, 255]],
]);

// Warm Ar+ ion energy map on dark background: dark red -> orange -> yellow
export const ION_ENERGY_LUT = interpolateStops([
  [0.0, [156, 40, 24]],
  [0.4, [224, 96, 36]],
  [0.75, [248, 168, 48]],
  [1.0, [255, 236, 140]],
]);

function buildCssLut(lut: Uint8ClampedArray): string[] {
  const arr = new Array<string>(256);
  for (let i = 0; i < 256; i++) {
    const k = i * 3;
    arr[i] = `rgb(${lut[k]},${lut[k + 1]},${lut[k + 2]})`;
  }
  return arr;
}

export const ELECTRON_CSS_LUT = buildCssLut(ELECTRON_ENERGY_LUT);
export const ION_CSS_LUT = buildCssLut(ION_ENERGY_LUT);

export function lutCss(lut: Uint8ClampedArray, t01: number): string {
  const idx = Math.max(0, Math.min(255, Math.round(t01 * 255))) * 3;
  return `rgb(${lut[idx]},${lut[idx + 1]},${lut[idx + 2]})`;
}

export function lutIndex(t01: number): number {
  const idx = (t01 * 255 + 0.5) | 0;
  return idx < 0 ? 0 : idx > 255 ? 255 : idx;
}
