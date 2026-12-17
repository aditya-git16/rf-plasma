import { test } from "node:test";
import assert from "node:assert/strict";
import { ignition } from "./ignition.ts";
import { PRESETS, REFERENCE_CONFIG } from "./presets.ts";

test("reference seed (1000 pairs): n = 2.8e13 m^-3, needs a 31 mm sheath, ignition active", () => {
  const r = ignition(REFERENCE_CONFIG, 1000);
  assert.ok(Math.abs(r.nMean - 2.8e13) / 2.8e13 < 1e-9);
  assert.ok(Math.abs(r.sheathMm - 31.4) < 0.1, `s = ${r.sheathMm}`);
  assert.equal(r.active, true);
});

test("ignition ends once the needed sheath fits in half the gap", () => {
  // Matches the engine probe: ~13.2 mm at cycle 10 (N_e = 5651), ~10.8 mm at cycle 15 (N_e = 8449).
  assert.equal(ignition(REFERENCE_CONFIG, 5651).active, true);
  assert.equal(ignition(REFERENCE_CONFIG, 8449).active, false);
});

test("no electrons yet counts as ignition, without dividing by zero", () => {
  const r = ignition(REFERENCE_CONFIG, 0);
  assert.equal(r.active, true);
  assert.equal(r.sheathMm, Infinity);
});

test("the fast-start preset seeds ~1e15 m^-3 and needs only ~5 mm of sheath", () => {
  const p = PRESETS.find((x) => x.id === "fast-start");
  assert.ok(p);
  assert.equal(p.validated, false);
  const { n_init, ...rest } = p.config;
  const { n_init: _ref, ...refRest } = REFERENCE_CONFIG;
  assert.deepEqual(rest, refRest, "only the seed differs from the reference");
  const r = ignition(p.config, n_init);
  assert.ok(r.nMean > 9e14 && r.nMean < 1.1e15, `n = ${r.nMean}`);
  assert.equal(r.active, false);
});
