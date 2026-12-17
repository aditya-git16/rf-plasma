import type { SimulationConfig } from "../types/sim.ts";
import { texInt, texQuantity } from "../ui/format.ts";

export type Section = "discharge" | "gas" | "solver" | "advanced";

/** One editable input, described once; the parameter list, validation and theory read from it. */
export interface ParamSpec {
  key: keyof SimulationConfig;
  label: string;
  /** KaTeX symbol, e.g. "V_0"; null when the parameter has no conventional symbol. */
  tex: string | null;
  section: Section;
  /** KaTeX unit in display units, e.g. "\\mathrm{mm}"; "" for dimensionless. */
  unitTex: string;
  toDisplay(si: number): number;
  fromDisplay(d: number): number;
  /** Inclusive bounds in display units. */
  min: number;
  max: number;
  integer: boolean;
  /** Significant digits shown. */
  sig: number;
  /** An identifier (the seed), shown as bare digits rather than a quantity. */
  ident?: boolean;
}

/** The value as TeX in display units: integers exactly, identifiers as bare digits. */
export function paramTex(spec: ParamSpec, si: number): string {
  const d = spec.toDisplay(si);
  if (spec.ident) return String(d);
  if (spec.integer) return spec.unitTex ? `${texInt(d)}\\ ${spec.unitTex}` : texInt(d);
  return texQuantity(d, spec.unitTex, spec.sig);
}

const identity = { toDisplay: (v: number) => v, fromDisplay: (v: number) => v };
// Multiply/divide by a power of ten without binary drift (0.025 m ↔ 25 mm exactly).
const scaled = (exp: number) => ({
  toDisplay: (v: number) => Number((v * 10 ** exp).toPrecision(12)),
  fromDisplay: (v: number) => Number((v / 10 ** exp).toPrecision(12)),
});

// Ranges follow the baseline ControlSidebar validation (commit 17df82e).
export const PARAMS: ParamSpec[] = [
  { key: "gap_m", label: "Gap", tex: "L", section: "discharge", unitTex: "\\mathrm{mm}", ...scaled(3), min: 1, max: 200, integer: false, sig: 4 },
  { key: "voltage_v", label: "Voltage", tex: "V_0", section: "discharge", unitTex: "\\mathrm{V}", ...identity, min: 0, max: 5000, integer: false, sig: 4 },
  { key: "frequency_hz", label: "Frequency", tex: "f", section: "discharge", unitTex: "\\mathrm{MHz}", ...scaled(-6), min: 0.1, max: 200, integer: false, sig: 4 },
  { key: "pressure_pa", label: "Pressure", tex: "p", section: "gas", unitTex: "\\mathrm{Pa}", ...identity, min: 0.1, max: 500, integer: false, sig: 4 },
  { key: "temperature_k", label: "Temperature", tex: "T_\\mathrm{g}", section: "gas", unitTex: "\\mathrm{K}", ...identity, min: 50, max: 3000, integer: false, sig: 4 },
  { key: "n_grid", label: "Cells", tex: "N_\\mathrm{G}", section: "solver", unitTex: "", ...identity, min: 10, max: 10000, integer: true, sig: 6 },
  { key: "n_steps_per_cycle", label: "Steps per cycle", tex: null, section: "solver", unitTex: "", ...identity, min: 20, max: 200000, integer: true, sig: 6 },
  { key: "weight", label: "Particle weight", tex: "W", section: "advanced", unitTex: "", ...identity, min: 1, max: 1e12, integer: false, sig: 4 },
  { key: "n_init", label: "Initial particles", tex: null, section: "advanced", unitTex: "", ...identity, min: 10, max: 500000, integer: true, sig: 6 },
  { key: "seed", label: "Random seed", tex: null, section: "advanced", unitTex: "", ...identity, min: 0, max: 4294967295, integer: true, sig: 10, ident: true },
  { key: "electrode_area_m2", label: "Electrode area", tex: "A", section: "advanced", unitTex: "\\mathrm{cm^2}", ...scaled(4), min: 0.01, max: 10000, integer: false, sig: 4 },
  { key: "max_particles", label: "Particle cap", tex: null, section: "advanced", unitTex: "", ...identity, min: 10, max: 5000000, integer: true, sig: 7 },
  { key: "n_sub", label: "Ion subcycling", tex: null, section: "advanced", unitTex: "", ...identity, min: 1, max: 1000, integer: true, sig: 4 },
  { key: "phase_space_sample_size", label: "Phase-space sample", tex: null, section: "advanced", unitTex: "", ...identity, min: 0, max: 20000, integer: true, sig: 5 },
];

const NUMBER = /^[+]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

export function parseParamInput(
  spec: ParamSpec,
  text: string,
): { ok: true; si: number } | { ok: false; message: string } {
  const t = text.trim();
  if (t === "") return { ok: false, message: "Enter a value." };
  if (t.includes(",")) return { ok: false, message: "Use a point as the decimal separator." };
  if (!NUMBER.test(t)) {
    return t.startsWith("-") && spec.min >= 0
      ? { ok: false, message: "Must not be negative." }
      : { ok: false, message: "Not a number." };
  }
  const d = Number(t);
  if (spec.integer && !Number.isInteger(d)) return { ok: false, message: "Must be a whole number." };
  if (d < spec.min || d > spec.max) {
    return { ok: false, message: `Allowed range is ${spec.min} to ${spec.max}.` };
  }
  return { ok: true, si: spec.fromDisplay(d) };
}
