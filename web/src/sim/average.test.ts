import { test } from "node:test";
import assert from "node:assert/strict";
import { averageFrames, type FrameGrids } from "./average.ts";

const fr = (timeUs: number, v: number, n = 3): FrameGrids => ({
  timeUs,
  ne: new Float32Array(n).fill(v),
  ni: new Float32Array(n).fill(2 * v),
  pot: new Float32Array(n).fill(-v),
  efield: new Float32Array(n).fill(v / 2),
});

test("averages only frames within the window of the newest", () => {
  const r = averageFrames([fr(0, 100), fr(8, 1), fr(9, 2), fr(10, 3)], 2.5);
  assert.ok(r);
  assert.equal(r.count, 3);
  assert.equal(r.spanUs, 2);
  assert.deepEqual(Array.from(r.ne), [2, 2, 2]);
  assert.deepEqual(Array.from(r.ni), [4, 4, 4]);
  assert.deepEqual(Array.from(r.pot), [-2, -2, -2]);
  assert.deepEqual(Array.from(r.efield), [1, 1, 1]);
});

test("a single frame returns itself", () => {
  const r = averageFrames([fr(5, 7)], 1);
  assert.ok(r);
  assert.equal(r.count, 1);
  assert.equal(r.spanUs, 0);
  assert.deepEqual(Array.from(r.ne), [7, 7, 7]);
});

test("no frames gives null", () => {
  assert.equal(averageFrames([], 1), null);
});

test("frames with a different grid from the newest are skipped", () => {
  const r = averageFrames([fr(9, 50, 5), fr(10, 3)], 5);
  assert.ok(r);
  assert.equal(r.count, 1);
  assert.equal(r.ne.length, 3);
});

test("time going backwards (a reset) drops the older run", () => {
  const r = averageFrames([fr(500, 9), fr(501, 9), fr(1, 1), fr(2, 3)], 1000);
  assert.ok(r);
  assert.equal(r.count, 2);
  assert.deepEqual(Array.from(r.ne), [2, 2, 2]);
});
