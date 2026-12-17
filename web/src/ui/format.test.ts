import { test } from "node:test";
import assert from "node:assert/strict";
import { finiteExtent, texNumber, texQuantity } from "./format.ts";

test("texNumber: plain and scientific forms", () => {
  assert.equal(texNumber(250), "250");
  assert.equal(texNumber(2.069e21), "2.069 \\times 10^{21}");
  assert.equal(texNumber(1e-5), "1 \\times 10^{-5}");
  assert.equal(texNumber(0.0627), "0.0627");
  assert.equal(texNumber(-0), "0");
  assert.equal(texNumber(-3.5), "-3.5");
  assert.equal(texNumber(NaN), "\\text{—}");
  assert.equal(texNumber(Infinity), "\\text{—}");
});

test("texNumber respects significant digits", () => {
  assert.equal(texNumber(13.5600001, 4), "13.56");
  assert.equal(texNumber(73.7463, 4), "73.75");
});

test("texQuantity joins value and unit with a thin space", () => {
  assert.equal(texQuantity(250, "\\mathrm{V}"), "250\\ \\mathrm{V}");
  assert.equal(texQuantity(400, ""), "400");
});

test("finiteExtent skips non-finite values", () => {
  assert.deepEqual(finiteExtent([0, NaN, 3, Infinity, -Infinity]), [0, 3]);
});

test("finiteExtent falls back on empty input", () => {
  assert.deepEqual(finiteExtent([]), [0, 1]);
  assert.deepEqual(finiteExtent([NaN], [2, 5]), [2, 5]);
});

test("finiteExtent widens a degenerate range", () => {
  const [lo, hi] = finiteExtent([2, 2]);
  assert.ok(lo < 2 && hi > 2, `${lo} ${hi}`);
  const [lo0, hi0] = finiteExtent([0, 0]);
  assert.ok(lo0 < 0 && hi0 > 0);
});

import { texInt } from "./format.ts";

test("texInt groups thousands with thin spaces", () => {
  assert.equal(texInt(71265171), "71\\,265\\,171");
  assert.equal(texInt(999), "999");
  assert.equal(texInt(-12000), "-12\\,000");
  assert.equal(texInt(NaN), "\\text{—}");
});
