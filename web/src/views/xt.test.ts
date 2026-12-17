import { test } from "node:test";
import assert from "node:assert/strict";
import { sliceHist, sliceXt } from "./xt.ts";

// nPh = 2, nG = 3 → 6 cells per field; fields in order ne, pot, iz, energy.
const xt = new Float32Array([2, 3, 1.5, ...[1, 2, 3, 4, 5, 6], ...[10, 20, 30, 40, 50, 60], ...[0, 0, 7, 0, 0, 8], ...[9, 9, 9, 9, 9, 9]]);

test("sliceXt returns the requested field in row-major phase order", () => {
  const s = sliceXt(xt, "pot");
  assert.ok(s);
  assert.equal(s.nPh, 2);
  assert.equal(s.nG, 3);
  assert.equal(s.cycles, 1.5);
  assert.deepEqual(Array.from(s.data), [10, 20, 30, 40, 50, 60]);
  assert.deepEqual(Array.from(sliceXt(xt, "iz")!.data), [0, 0, 7, 0, 0, 8]);
});

test("sliceXt returns null without phases or with a short buffer", () => {
  assert.equal(sliceXt(new Float32Array([0, 400, 0]), "ne"), null);
  assert.equal(sliceXt(new Float32Array([2, 3, 1, 1, 2]), "ne"), null);
  assert.equal(sliceXt(null, "ne"), null);
});

test("sliceHist returns row-major counts and the velocity range", () => {
  const h = sliceHist(new Float32Array([2, 2, -1e6, 1e6, 1, 2, 3, 4]));
  assert.ok(h);
  assert.equal(h.nx, 2);
  assert.equal(h.nv, 2);
  assert.equal(h.vmin, -1e6);
  assert.deepEqual(Array.from(h.counts), [1, 2, 3, 4]);
});

test("sliceHist rejects empty or truncated buffers", () => {
  assert.equal(sliceHist(new Float32Array([2, 2, -1, 1])), null);
  assert.equal(sliceHist(null), null);
});
