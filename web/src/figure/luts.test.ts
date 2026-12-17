import { test } from "node:test";
import assert from "node:assert/strict";
import { DIVERGING_LUT, INFERNO_LUT, SPECIES, VIRIDIS_LUT } from "./luts.ts";

const rgb = (lut: Uint8ClampedArray, i: number) => [lut[4 * i], lut[4 * i + 1], lut[4 * i + 2]];
const hex = (lut: Uint8ClampedArray, i: number) =>
  "#" + rgb(lut, i).map((v) => v.toString(16).padStart(2, "0")).join("");

/** WCAG relative luminance. */
function lum(lut: Uint8ClampedArray, i: number): number {
  const [r, g, b] = rgb(lut, i).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("viridis runs from #440154 to #fde725", () => {
  assert.equal(hex(VIRIDIS_LUT, 0), "#440154");
  assert.equal(hex(VIRIDIS_LUT, 255), "#fde725");
});

for (const [name, lut] of [
  ["viridis", VIRIDIS_LUT],
  ["inferno", INFERNO_LUT],
] as const) {
  test(`${name} luminance increases monotonically`, () => {
    // Tolerance: one 8-bit rounding step (channels round independently; largest seen 2.5e-4).
    for (let i = 1; i < 256; i++) assert.ok(lum(lut, i) >= lum(lut, i - 1) - 1e-3, `${name} dips at ${i}`);
  });
}

test("diverging map is near-white at its centre and luminance-symmetric", () => {
  for (const v of rgb(DIVERGING_LUT, 128)) assert.ok(v >= 240, `centre ${rgb(DIVERGING_LUT, 128)}`);
  for (let i = 0; i < 128; i++) assert.ok(Math.abs(lum(DIVERGING_LUT, i) - lum(DIVERGING_LUT, 255 - i)) < 0.08, `asymmetric at ${i}`);
});

test("species colours are the Okabe–Ito blue and vermilion", () => {
  assert.equal(SPECIES.electron, "#0072B2");
  assert.equal(SPECIES.ion, "#D55E00");
  assert.equal(SPECIES.compare, "#9a9a9a");
});
