import { test } from "node:test";
import assert from "node:assert/strict";
import { makeResultsExport, parseResultsImport } from "./exports.ts";
import type { DiagnosticsSnapshot } from "../types/sim.ts";

const snap = {
  schema_version: "1",
  cycle: 12,
  x_m: [0, 1],
  ne_inst_m3: [1, 2],
  ni_inst_m3: [1, 2],
  pot_inst_v: [0, 0],
  efield_inst_v_m: [0, 0],
  ne_avg_m3: null,
  ni_avg_m3: null,
  pot_avg_v: null,
  efield_avg_v_m: null,
  electron_energy: { energy_ev: [0.1], eepf: [1], eedf: [1], sample_count: 0 },
  ion_impact: { energy_ev: [1], powered_ifed: [0], grounded_ifed: [0], powered_count: 0, grounded_count: 0 },
} as unknown as DiagnosticsSnapshot;

test("results export round-trips through JSON", () => {
  const ex = makeResultsExport(snap, "Run at 10 Pa", "rf-plasma-engine 0.1.0");
  assert.equal(ex.export_format, "rf-plasma-lab.results.v1");
  assert.equal(ex.label, "Run at 10 Pa");
  assert.ok(!Number.isNaN(Date.parse(ex.exported_at_iso)));
  const back = parseResultsImport(JSON.stringify(ex));
  assert.ok(back.ok);
  if (back.ok) assert.equal(back.run.diagnostics.cycle, 12);
});

test("results import rejects invalid JSON", () => {
  const r = parseResultsImport("{not json");
  assert.equal(r.ok, false);
});

test("results import rejects the wrong format tag", () => {
  const r = parseResultsImport(JSON.stringify({ export_format: "something.else", diagnostics: snap }));
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.message, /format/i);
});

test("results import rejects a missing diagnostics block", () => {
  const r = parseResultsImport(JSON.stringify({ export_format: "rf-plasma-lab.results.v1", label: "x" }));
  assert.equal(r.ok, false);
});

test("results import fills a missing label", () => {
  const r = parseResultsImport(JSON.stringify({ export_format: "rf-plasma-lab.results.v1", diagnostics: snap }));
  assert.ok(r.ok);
  if (r.ok) assert.ok(r.run.label.length > 0);
});

test("results import rejects diagnostics without the profile arrays the views draw", () => {
  const broken = { ...snap, x_m: undefined };
  const r = parseResultsImport(JSON.stringify({ export_format: "rf-plasma-lab.results.v1", diagnostics: broken }));
  assert.equal(r.ok, false);
});

test("results import rejects profile arrays of mismatched length", () => {
  const broken = { ...snap, ne_inst_m3: [1, 2, 3] };
  const r = parseResultsImport(JSON.stringify({ export_format: "rf-plasma-lab.results.v1", diagnostics: broken }));
  assert.equal(r.ok, false);
});

test("results import rejects a missing energy distribution block", () => {
  const broken = { ...snap, electron_energy: undefined };
  const r = parseResultsImport(JSON.stringify({ export_format: "rf-plasma-lab.results.v1", diagnostics: broken }));
  assert.equal(r.ok, false);
});
