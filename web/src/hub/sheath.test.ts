import { test } from "node:test";
import assert from "node:assert/strict";
import { brinkmannEdge } from "./sheath.ts";

test("step profile: the edge sits where the depleted region ends", () => {
  // n_i = 1 everywhere; n_e = 0 within 0.2 of each electrode, 1 in between. Electron content of [0, s] equals
  // net charge in [s, 0.5]: for s <= 0.2 that is 0 = (0.2 - s), so s = 0.2.
  const n = 1001;
  const dx = 1 / (n - 1);
  const ni = new Array(n).fill(1);
  const ne = Array.from({ length: n }, (_, k) => (k * dx < 0.2 || k * dx > 0.8 ? 0 : 1));
  assert.ok(Math.abs(brinkmannEdge(ne, ni, dx, false) - 0.2) < 2 * dx);
  assert.ok(Math.abs(brinkmannEdge(ne, ni, dx, true) - 0.2) < 2 * dx);
});

test("quasi-neutral gap has a zero-width sheath; empty gap has none", () => {
  const ones = new Array(101).fill(1);
  assert.equal(brinkmannEdge(ones, ones, 0.01, false), 0);
  assert.ok(Number.isNaN(brinkmannEdge(new Array(101).fill(0), ones, 0.01, false)));
});
