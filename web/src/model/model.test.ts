import { test } from "node:test";
import assert from "node:assert/strict";
import { PARAMS, parseParamInput } from "./params.ts";
import { EDUPIC_PLANAR } from "./solver.ts";
import { PRESETS, REFERENCE_CONFIG } from "./presets.ts";
import { validityStatement } from "./validity.ts";
import type { HeuristicMetric, StabilityReport } from "../types/sim.ts";

const spec = (key: string) => {
  const s = PARAMS.find((p) => p.key === key);
  assert.ok(s, `missing spec ${key}`);
  return s;
};

test("every SimulationConfig key has exactly one ParamSpec", () => {
  const keys = Object.keys(REFERENCE_CONFIG).sort();
  const specKeys = PARAMS.map((p) => p.key as string).sort();
  assert.deepEqual(specKeys, keys);
});

test("gap round-trips mm↔m", () => {
  const g = spec("gap_m");
  assert.equal(g.fromDisplay(25), 0.025);
  assert.equal(g.toDisplay(0.025), 25);
});

test("frequency round-trips MHz↔Hz", () => {
  const f = spec("frequency_hz");
  assert.equal(f.fromDisplay(13.56), 13.56e6);
  assert.equal(f.toDisplay(13.56e6), 13.56);
});

test("parseParamInput rejects malformed and out-of-range input", () => {
  const p = spec("pressure_pa");
  for (const bad of ["", "  ", "1e", "-5", "13,56", "abc", "1000"]) {
    const r = parseParamInput(p, bad);
    assert.equal(r.ok, false, `accepted ${JSON.stringify(bad)}`);
    if (!r.ok) assert.ok(r.message.length > 0);
  }
});

test("parseParamInput rejects non-integers for integer params", () => {
  assert.equal(parseParamInput(spec("n_grid"), "400.5").ok, false);
});

test('parseParamInput accepts "13.56" for frequency → 13.56e6', () => {
  const r = parseParamInput(spec("frequency_hz"), "13.56");
  assert.deepEqual(r, { ok: true, si: 13.56e6 });
});

test("presets: only the reference is validated", () => {
  assert.deepEqual(
    PRESETS.map((p) => [p.id, p.validated]),
    [["ref-10pa", true], ["high-p-30pa", false], ["high-v-400v", false], ["fast-start", false]],
  );
  assert.equal(EDUPIC_PLANAR.toEngineConfig(REFERENCE_CONFIG).voltage_v, 250);
});

const metric = (label: string, ok: boolean | null): HeuristicMetric => ({
  label, value: 0.1, threshold: 0.2, ok, note: "",
});
const report = (failing?: string): StabilityReport => ({
  basis: "", density_center_m3: null, mean_energy_center_ev: null,
  plasma_freq_rad_s: null, debye_length_m: null, cfl_max_energy_ev: 0,
  omega_pe_dt_e: metric("ω_pe Δt", failing !== "ope"),
  dx_over_lambda_d: metric("Δx / λ_D", failing !== "dx"),
  max_nu_e_dt_e: metric("ν_e Δt", true),
  max_nu_i_dt_i: metric("ν_i Δt", true),
  all_heuristics_ok: !failing, disclaimer: "",
});

test("validityStatement: reference case", () => {
  const s = validityStatement(REFERENCE_CONFIG, EDUPIC_PLANAR, report());
  assert.ok(s.startsWith("Reference case"), s);
});

test("validityStatement: variation with passing heuristics", () => {
  const s = validityStatement({ ...REFERENCE_CONFIG, pressure_pa: 30 }, EDUPIC_PLANAR, report());
  assert.ok(s.includes("differs from the validated reference"), s);
  assert.ok(s.includes("heuristics pass"), s);
});

test("validityStatement: names the failing heuristic", () => {
  const s = validityStatement({ ...REFERENCE_CONFIG, pressure_pa: 30 }, EDUPIC_PLANAR, report("dx"));
  assert.ok(s.includes("Δx / λ_D"), s);
  assert.ok(!s.includes("heuristics pass"), s);
});

test("validityStatement: no report yet", () => {
  const s = validityStatement({ ...REFERENCE_CONFIG, pressure_pa: 30 }, EDUPIC_PLANAR, null);
  assert.ok(s.includes("differs from the validated reference"), s);
});

test("validityStatement never makes a bare validity claim", () => {
  for (const c of [REFERENCE_CONFIG, { ...REFERENCE_CONFIG, voltage_v: 400 }]) {
    for (const r of [report(), report("ope"), null]) {
      const s = validityStatement(c, EDUPIC_PLANAR, r);
      const bare = s.replace(/the validated (eduPIC )?(reference|configuration)/g, "");
      assert.ok(!/validated/i.test(bare), s);
    }
  }
});

import { paramTex } from "./params.ts";

test("paramTex shows integers exactly and the seed as an identifier", () => {
  const spec = (k: string) => PARAMS.find((p) => p.key === k)!;
  assert.equal(paramTex(spec("seed"), 20210917), "20210917");
  assert.equal(paramTex(spec("max_particles"), 500000), "500\\,000");
  assert.equal(paramTex(spec("pressure_pa"), 10), "10\\ \\mathrm{Pa}");
});
