import type { SimulationConfig, StabilityReport } from "../types/sim.ts";
import type { SolverDescriptor } from "./solver.ts";

// Physical inputs that define the case; seed and diagnostic sampling do not change the physics.
const PHYSICAL: (keyof SimulationConfig)[] = [
  "voltage_v", "frequency_hz", "pressure_pa", "gap_m", "temperature_k",
  "electrode_area_m2", "weight", "n_grid", "n_steps_per_cycle", "n_sub", "n_init",
];

/** True when two cases share every physical input (seed and diagnostic sampling ignored). */
export const sameCase = (a: SimulationConfig, b: SimulationConfig) =>
  PHYSICAL.every((k) => Math.abs(a[k] - b[k]) <= 1e-9 * Math.max(1, Math.abs(b[k])));

/** One honest sentence about how far the evidence for this case reaches. */
export function validityStatement(
  c: SimulationConfig,
  solver: SolverDescriptor,
  s: StabilityReport | null,
): string {
  if (solver.referenceCases.some((r) => sameCase(c, r.config))) {
    return "Reference case: matches the validated eduPIC configuration.";
  }
  const head = "This case differs from the validated reference";
  if (!s) return `${head}; numerical heuristics are evaluated once the run starts.`;
  const metrics = [s.omega_pe_dt_e, s.dx_over_lambda_d, s.max_nu_e_dt_e, s.max_nu_i_dt_i];
  const failing = metrics.filter((m) => m.ok === false).map((m) => m.label);
  if (failing.length > 0) return `${head}; numerical heuristics fail: ${failing.join(", ")}.`;
  if (metrics.some((m) => m.ok === null)) return `${head}; numerical heuristics are not yet available.`;
  return `${head}; numerical heuristics pass.`;
}
