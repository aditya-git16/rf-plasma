import { test } from "node:test";
import assert from "node:assert/strict";
import { linearScale, logScale, minorTicks, niceDomain } from "./scale.ts";

test("linearScale maps domain ends to range ends", () => {
  const s = linearScale([0, 25], [72, 888]);
  assert.equal(s.map(0), 72);
  assert.equal(s.map(25), 888);
  assert.equal(s.log, false);
});

test("linearScale supports inverted ranges (y axes)", () => {
  const s = linearScale([0, 1], [500, 12]);
  assert.equal(s.map(1), 12);
});

test("logScale maps decades evenly", () => {
  const s = logScale([1, 1000], [0, 300]);
  assert.ok(Math.abs(s.map(10) - 100) < 1e-9);
  assert.ok(Math.abs(s.map(100) - 200) < 1e-9);
  assert.equal(s.log, true);
});

test("minorTicks subdivides each major interval into five, majors included", () => {
  const m = minorTicks([0, 5, 10], 5, [0, 10]);
  assert.equal(m.length, 11);
  assert.deepEqual(m.slice(0, 3), [0, 1, 2]);
});

test("minorTicks extends to the domain beyond the outer majors", () => {
  const m = minorTicks([1, 2], 1, [0.5, 2.5]);
  assert.ok(m.includes(0.6) && m.includes(2.4));
  assert.ok(m.every((v) => v >= 0.5 - 1e-9 && v <= 2.5 + 1e-9));
});

test("niceDomain rounds outward to tick steps", () => {
  assert.deepEqual(niceDomain([0.03, 1.13], 6), [0, 1.2]);
});

import { linePath } from "./path.ts";

test("linePath breaks at non-finite points and skips non-positive values on log axes", () => {
  const sx = linearScale([0, 3], [0, 3]);
  const lin = linePath(sx, linearScale([0, 3], [0, 3]), [0, 1, 2, 3], [0, NaN, 2, 3]);
  assert.equal((lin.match(/M/g) ?? []).length, 2);
  const lg = linePath(sx, logScale([1, 100], [0, 2]), [0, 1, 2], [0, 10, 100]);
  assert.equal(lg, "M1.0,1.0L2.0,2.0");
});
