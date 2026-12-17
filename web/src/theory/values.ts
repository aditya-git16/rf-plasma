import type { DiagnosticsSnapshot, SimulationConfig } from "../types/sim.ts";
import { texInt, texQuantity } from "../ui/format.ts";

// Same constants as engine/src/constants.rs.
const K_BOLTZMANN = 1.38064852e-23;
const E_MASS = 9.10938356e-31;
const E_CHARGE = 1.60217662e-19;

const DASH = "\\text{—}";

/** TeX strings for the {{key}} placeholders in docs/theory, evaluated for the active case. */
export function theoryValues(c: SimulationConfig, s: DiagnosticsSnapshot | null): Record<string, string> {
  const period = 1 / c.frequency_hz;
  const dtE = period / c.n_steps_per_cycle;
  const dtI = c.n_sub * dtE;
  const dx = c.gap_m / (c.n_grid - 1);
  const ng = c.pressure_pa / (K_BOLTZMANN * c.temperature_k);
  const vMax = dx / dtE;
  const eCfl = (0.5 * E_MASS * vMax * vMax) / E_CHARGE;
  const st = s?.stability;
  const opt = (v: number | null | undefined, unit: string) => (v == null || !Number.isFinite(v) ? DASH : texQuantity(v, unit));

  return {
    V0: texQuantity(c.voltage_v, "\\mathrm{V}"),
    f: texQuantity(c.frequency_hz / 1e6, "\\mathrm{MHz}"),
    T_rf: texQuantity(period * 1e9, "\\mathrm{ns}"),
    p: texQuantity(c.pressure_pa, "\\mathrm{Pa}"),
    L: texQuantity(c.gap_m * 1000, "\\mathrm{mm}"),
    T_g: texQuantity(c.temperature_k, "\\mathrm{K}"),
    n_g: texQuantity(ng, "\\mathrm{m^{-3}}"),
    N_G: texInt(c.n_grid),
    N_T: texInt(c.n_steps_per_cycle),
    N_sub: texInt(c.n_sub),
    dx: texQuantity(dx * 1e6, "\\mu\\mathrm{m}"),
    dt_e: texQuantity(dtE, "\\mathrm{s}"),
    dt_i: texQuantity(dtI, "\\mathrm{s}"),
    W: texQuantity(c.weight, ""),
    A: texQuantity(c.electrode_area_m2, "\\mathrm{m^2}"),
    c_cic: texQuantity(c.weight / (c.electrode_area_m2 * dx), "\\mathrm{m^{-3}}"),
    E_cfl: texQuantity(eCfl, "\\mathrm{eV}"),
    seed: String(c.seed),
    n_e0: opt(st?.density_center_m3, "\\mathrm{m^{-3}}"),
    omega_pe_dt: st?.omega_pe_dt_e.value == null ? DASH : texQuantity(st.omega_pe_dt_e.value, "", 3),
    dx_lambda_d: st?.dx_over_lambda_d.value == null ? DASH : texQuantity(st.dx_over_lambda_d.value, "", 3),
  };
}

const warned = new Set<string>();

/** Replace {{key}} with values[key]; unknown keys become an em dash (warned once per key). */
export function substitute(md: string, values: Record<string, string>): string {
  return md.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_, key: string) => {
    if (key in values) return values[key];
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(`theory: unknown placeholder {{${key}}}`);
    }
    return DASH;
  });
}
