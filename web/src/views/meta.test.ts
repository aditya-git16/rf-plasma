import { test } from "node:test";
import assert from "node:assert/strict";
import { VIEW_META, emptyMessage } from "./meta.ts";
import type { SimState } from "../sim/useSimulation.ts";
import type { DiagnosticsSnapshot } from "../types/sim.ts";

const base: SimState = {
  snapshot: null, running: false, stepsPerSec: 0,
  xt: { live: null, accumulated: null }, hist: { e: null, i: null },
  checkpoint: null, error: null, speed: "3s", frames: 0,
};
const withSnap: SimState = { ...base, snapshot: {} as DiagnosticsSnapshot };

test("VIEW_META ids are unique and ordered as specified", () => {
  assert.deepEqual(
    VIEW_META.map((v) => v.id),
    ["profiles", "spacetime", "phase", "energy", "convergence", "particles", "numerics", "reactor"],
  );
});

test("only space–time subscribes to xt and only phase space to histograms", () => {
  const st = VIEW_META.find((v) => v.id === "spacetime");
  const ph = VIEW_META.find((v) => v.id === "phase");
  assert.equal(st?.needs.xt, true);
  assert.equal(ph?.needs.hist, true);
  assert.ok(VIEW_META.filter((v) => v.needs.xt).length === 1);
});

test("before any diagnostics every view has an empty-state sentence", () => {
  for (const v of VIEW_META) {
    const m = emptyMessage(v.id, base);
    assert.ok(m && m.length > 0, v.id);
  }
  assert.equal(emptyMessage("profiles", base), "Waiting for the first RF cycle.");
});

test("space–time stays empty until an xt buffer with phases arrives", () => {
  assert.ok(emptyMessage("spacetime", withSnap));
  const noPhases = new Float32Array([0, 400, 0]);
  assert.ok(emptyMessage("spacetime", { ...withSnap, xt: { live: noPhases, accumulated: null } }));
  const ok = new Float32Array([2, 3, 1, 0, 0, 0, 0, 0, 0]);
  assert.equal(emptyMessage("spacetime", { ...withSnap, xt: { live: ok, accumulated: null } }), null);
});

test("data present → no empty message", () => {
  assert.equal(emptyMessage("profiles", withSnap), null);
  assert.equal(emptyMessage("phase", { ...withSnap, hist: { e: new Float32Array(8), i: new Float32Array(8) } }), null);
});

test("the reactor view waits for the first frame, like the others", () => {
  assert.equal(VIEW_META.find((v) => v.id === "reactor")?.label, "Reactor 2D/3D");
});
