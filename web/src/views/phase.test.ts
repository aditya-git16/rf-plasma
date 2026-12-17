import { test } from "node:test";
import assert from "node:assert/strict";
import { meanHist, rebinV, stableHalfRange, type HistEntry } from "./phase.ts";

const sum = (a: ArrayLike<number>) => Array.from(a).reduce((s, v) => s + v, 0);

test("rebinV with the same range and rows is the identity", () => {
  const c = Float32Array.from([1, 2, 3, 4, 5, 6]); // nx = 2, nv = 3
  assert.deepEqual(Array.from(rebinV(c, 2, 3, -1, 1, 3, 1)), [1, 2, 3, 4, 5, 6]);
});

test("rebinV into a wider range puts counts in the matching rows and conserves them", () => {
  // nx = 1, nv = 2 over [-1, 1]: row 0 = [-1, 0), row 1 = [0, 1)
  const c = Float32Array.from([3, 5]);
  // target nv = 4 over [-2, 2]: rows [-2,-1) [-1,0) [0,1) [1,2)
  const r = rebinV(c, 1, 2, -1, 1, 4, 2);
  assert.deepEqual(Array.from(r), [0, 3, 5, 0]);
});

test("rebinV splits a source row across target rows by overlap", () => {
  const c = Float32Array.from([4]); // one row over [-1, 1]
  const r = rebinV(c, 1, 1, -1, 1, 2, 1); // two rows over [-1, 1]
  assert.deepEqual(Array.from(r), [2, 2]);
  assert.equal(sum(rebinV(Float32Array.from([1, 2, 3, 4, 5, 6, 7]), 1, 7, -3, 3, 5, 4)), 28);
});

test("rebinV drops counts outside a narrower target range", () => {
  const c = Float32Array.from([1, 1, 1, 1]); // rows over [-2, 2], each 1 wide
  const r = rebinV(c, 1, 4, -2, 2, 2, 1); // target [-1, 1]
  assert.deepEqual(Array.from(r), [1, 1]);
});

test("stableHalfRange grows at once and shrinks slowly", () => {
  assert.equal(stableHalfRange(0, 5), 5);
  assert.equal(stableHalfRange(5, 8), 8);
  const s = stableHalfRange(8, 2);
  assert.ok(s < 8 && s > 7.5, `shrank to ${s}`);
  assert.equal(stableHalfRange(8, 7.99), 8 * 0.98 > 7.99 ? 8 * 0.98 : 7.99);
});

const entry = (step: number, v: number): HistEntry => ({
  step,
  nx: 1,
  nv: 2,
  vmin: -1,
  vmax: 1,
  counts: Float32Array.from([v, v]),
});

test("meanHist averages entries within the window of the newest, on the common grid", () => {
  const r = meanHist([entry(0, 100), entry(90, 2), entry(100, 4)], 20, 2, 1);
  assert.ok(r);
  assert.equal(r.count, 2);
  assert.equal(r.spanSteps, 10);
  assert.deepEqual(Array.from(r.counts), [3, 3]);
});

test("meanHist: one entry, empty input, and a reset (step going backwards)", () => {
  assert.equal(meanHist([], 10, 2, 1), null);
  assert.equal(meanHist([entry(5, 1)], 10, 2, 1)?.count, 1);
  const r = meanHist([entry(900, 9), entry(3, 1), entry(5, 3)], 1000, 2, 1);
  assert.equal(r?.count, 2);
  assert.deepEqual(Array.from(r!.counts), [2, 2]);
});
