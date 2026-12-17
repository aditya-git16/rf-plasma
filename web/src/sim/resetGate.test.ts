import { test } from "node:test";
import assert from "node:assert/strict";
import { createResetGate } from "./resetGate.ts";
import type { WorkerEvent } from "../types/sim.ts";

const frame = (timeUs: number): WorkerEvent => ({ type: "frame", buf: new Float32Array([0, 0, timeUs, 0]) }) as unknown as WorkerEvent;
const diag = (step: number, running: boolean): WorkerEvent =>
  ({ type: "diagnostics", snapshot: { step_total: step }, running, wallElapsedMs: 0, stepsPerSec: 0 }) as unknown as WorkerEvent;
const xt: WorkerEvent = { type: "xt" } as unknown as WorkerEvent;

test("without a pending reset every message passes", () => {
  const g = createResetGate();
  assert.equal(g.accept(diag(500, true)), true);
  assert.equal(g.accept(frame(3.2)), true);
});

test("after a reset, messages the old run posted earlier are dropped", () => {
  const g = createResetGate();
  g.begin();
  assert.equal(g.accept(diag(18000, true)), false);
  assert.equal(g.accept(frame(42.1)), false);
  assert.equal(g.accept(xt), false);
});

test("the reset's own first frame (t = 0) opens the gate for everything after it", () => {
  const g = createResetGate();
  g.begin();
  assert.equal(g.accept(frame(42.1)), false);
  assert.equal(g.accept(frame(0)), true);
  assert.equal(g.accept(diag(0, false)), true);
  assert.equal(g.accept(xt), true);
  assert.equal(g.accept(diag(40, true)), true);
});

test("a step-0 diagnostics message, ready or error also opens it", () => {
  for (const m of [diag(0, false), { type: "ready" } as WorkerEvent, { type: "error", message: "x" } as WorkerEvent]) {
    const g = createResetGate();
    g.begin();
    assert.equal(g.accept(m), true);
    assert.equal(g.accept(diag(10, true)), true);
  }
});
