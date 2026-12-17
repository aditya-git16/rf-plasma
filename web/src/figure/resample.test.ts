import { test } from "node:test";
import assert from "node:assert/strict";
import { gaussianSmooth, resample } from "./resample.ts";

const sum = (a: ArrayLike<number>) => Array.from(a).reduce((s, v) => s + v, 0);

test("gaussianSmooth conserves the total count, also next to the edges", () => {
  const nx = 7, ny = 5;
  const d = new Float64Array(nx * ny);
  d[0] = 10; // corner
  d[2 * nx + 3] = 6; // centre
  const s = gaussianSmooth(d, nx, ny, 1);
  assert.ok(Math.abs(sum(s) - 16) < 1e-9, `sum ${sum(s)}`);
});

test("gaussianSmooth spreads a point symmetrically and keeps its peak at the source", () => {
  const nx = 9, ny = 9;
  const d = new Float64Array(nx * ny);
  d[4 * nx + 4] = 1;
  const s = gaussianSmooth(d, nx, ny, 1);
  assert.ok(Math.abs(s[4 * nx + 3] - s[4 * nx + 5]) < 1e-12);
  assert.ok(Math.abs(s[3 * nx + 4] - s[5 * nx + 4]) < 1e-12);
  assert.ok(s[4 * nx + 4] > s[4 * nx + 5] && s[4 * nx + 5] > 0);
  // 1D Gaussian weight ratio between neighbour and centre is exp(-1/2) for sigma = 1 bin.
  assert.ok(Math.abs(s[4 * nx + 5] / s[4 * nx + 4] - Math.exp(-0.5)) < 1e-9);
});

test("sigma 0 returns the input unchanged", () => {
  const d = Float64Array.from([1, 2, 3, 4]);
  assert.deepEqual(Array.from(gaussianSmooth(d, 2, 2, 0)), [1, 2, 3, 4]);
});

test("resample nearest reproduces each cell as a block", () => {
  const d = Float64Array.from([1, 2, 3, 4]); // row 0: 1 2, row 1: 3 4
  const r = resample(d, 2, 2, 4, 2, "nearest");
  assert.deepEqual(Array.from(r), [1, 1, 2, 2, 3, 3, 4, 4]);
});

test("resample bilinear hits cell values at cell centres and interpolates between, clamped at edges", () => {
  const d = Float64Array.from([0, 10]); // 2 x 1
  const r = resample(d, 2, 1, 4, 1, "bilinear");
  // output pixel centres at u = 0.125, 0.375, 0.625, 0.875 of the width -> source coords -0.25, 0.25, 0.75, 1.25
  assert.deepEqual(Array.from(r).map((v) => +v.toFixed(6)), [0, 2.5, 7.5, 10]);
});

test("NaN cells stay NaN in nearest mode and do not leak into bilinear neighbours", () => {
  const d = Float64Array.from([NaN, 4]);
  assert.ok(Number.isNaN(resample(d, 2, 1, 2, 1, "nearest")[0]));
  const b = resample(d, 2, 1, 4, 1, "bilinear");
  assert.equal(b[3], 4);
  assert.ok(Array.from(b).every((v) => Number.isNaN(v) || v === 4));
});
