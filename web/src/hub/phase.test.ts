import { test } from "node:test";
import assert from "node:assert/strict";
import { frameIndex, wrapPhase } from "./phase.ts";

test("wrapPhase maps a slightly negative elapsed time into [0, 1)", () => {
  // requestAnimationFrame timestamps can precede the performance.now() taken when the clock started
  const p = wrapPhase(-0.3 / 4000);
  assert.ok(p >= 0 && p < 1, `phase ${p}`);
  assert.equal(wrapPhase(1.25), 0.25);
  assert.equal(wrapPhase(0), 0);
});

test("frameIndex always returns a valid index", () => {
  assert.equal(frameIndex(-0.001, 100), 99);
  assert.equal(frameIndex(0, 100), 0);
  assert.equal(frameIndex(0.999, 100), 99);
  assert.equal(frameIndex(1, 100), 0);
  assert.equal(frameIndex(Number.NaN, 100), 0);
  assert.equal(frameIndex(0.5, 1), 0);
});
