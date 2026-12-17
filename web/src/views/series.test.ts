import { test } from "node:test";
import assert from "node:assert/strict";
import { relativeChange, trimTail } from "./series.ts";
import type { CountPoint } from "../types/sim.ts";

test("trimTail cuts trailing values below the fraction of the peak", () => {
  const r = trimTail([0, 1, 2, 3, 4, 5], [1, 100, 50, 0.001, 0, 0], 1e-3);
  assert.deepEqual(r.x, [0, 1, 2]);
  assert.deepEqual(r.y, [1, 100, 50]);
});

test("trimTail keeps interior zeros and handles all-zero input", () => {
  assert.deepEqual(trimTail([0, 1, 2], [5, 0, 5]).y, [5, 0, 5]);
  assert.deepEqual(trimTail([0, 1], [0, 0]).y, []);
});

const pt = (cycle: number, n_e: number, n_i: number): CountPoint => ({ cycle, time_s: 0, n_e, n_i });

test("relativeChange gives |ΔN|/N per cycle", () => {
  const r = relativeChange([pt(1, 1000, 1000), pt(2, 1100, 900), pt(3, 1100, 900)]);
  assert.equal(r.length, 2);
  assert.equal(r[0].cycle, 2);
  assert.ok(Math.abs(r[0].de - 0.1) < 1e-12);
  assert.ok(Math.abs(r[0].di - 0.1) < 1e-12);
  assert.deepEqual([r[1].de, r[1].di], [0, 0]);
});

test("relativeChange skips steps from an empty population", () => {
  assert.deepEqual(relativeChange([pt(1, 0, 0), pt(2, 10, 10)]), []);
  assert.deepEqual(relativeChange([]), []);
});
