import type { SimulationConfig } from "../types/sim.ts";
import { REFERENCE_CONFIG } from "../model/presets.ts";
import type { CaseDef, ReferenceFile, ResultFile, XtMaps } from "./standard.ts";

// Case definitions are small and bundled; references, their space-time maps and submitted results load on demand.
const CASE_FILES = import.meta.glob("../../../cases/*/case.json", { eager: true, import: "default" }) as Record<string, CaseDef>;
const REF_FILES = import.meta.glob(["../../../cases/*/references/*.json", "!../../../cases/*/references/*.xt.json"], { import: "default" }) as Record<
  string,
  () => Promise<ReferenceFile & { has_xt?: boolean }>
>;
const XT_FILES = import.meta.glob("../../../cases/*/references/*.xt.json", { import: "default" }) as Record<string, () => Promise<XtMaps>>;
const RESULT_FILES = import.meta.glob("../../../cases/*/results/*.json", { import: "default" }) as Record<string, () => Promise<ResultFile>>;

export const CASES: CaseDef[] = Object.values(CASE_FILES).sort((a, b) => a.order - b.order);

const caseOf = (path: string) => /cases\/([^/]+)\//.exec(path)?.[1] ?? "";
const base = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");

/** References of a case, ensembles first. */
export async function loadReferences(caseId: string): Promise<(ReferenceFile & { has_xt?: boolean })[]> {
  const loaders = Object.entries(REF_FILES).filter(([p]) => caseOf(p) === caseId);
  const refs = await Promise.all(loaders.map(([, f]) => f()));
  return refs.sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "ensemble" ? -1 : 1));
}

export function hasXt(caseId: string, refId: string): boolean {
  return Object.keys(XT_FILES).some((p) => caseOf(p) === caseId && base(p) === `${refId}.xt`);
}

export async function loadXt(caseId: string, refId: string): Promise<XtMaps | null> {
  const hit = Object.entries(XT_FILES).find(([p]) => caseOf(p) === caseId && base(p) === `${refId}.xt`);
  return hit ? hit[1]() : null;
}

export function submittedCount(caseId: string): number {
  return Object.keys(RESULT_FILES).filter((p) => caseOf(p) === caseId).length;
}

export async function loadSubmitted(caseId: string): Promise<ResultFile[]> {
  const loaders = Object.entries(RESULT_FILES).filter(([p]) => caseOf(p) === caseId);
  return Promise.all(loaders.map(([, f]) => f()));
}

/** Simulator settings that reproduce a case (the reference numerics). */
export function caseConfig(c: CaseDef): SimulationConfig {
  const ph = c.physics;
  return {
    ...REFERENCE_CONFIG,
    voltage_v: ph.drive.amplitude_v,
    frequency_hz: ph.drive.frequency_hz,
    pressure_pa: ph.pressure_pa,
    gap_m: ph.gap_m,
    temperature_k: ph.gas_temperature_k,
    electrode_area_m2: ph.electrode_area_m2,
    weight: ph.weight,
    n_grid: c.numerics_reference.n_grid,
    n_steps_per_cycle: c.numerics_reference.steps_per_cycle,
    n_sub: c.numerics_reference.ion_subcycling,
    n_init: c.initial.pairs,
    seed: 1,
  };
}

export function caseParams(c: CaseDef): string {
  const ph = c.physics;
  return `Ar · ${ph.drive.amplitude_v} V · ${+(ph.drive.frequency_hz / 1e6).toFixed(2)} MHz · ${ph.pressure_pa} Pa · ${+(ph.gap_m * 1e3).toFixed(1)} mm`;
}

/** Okabe-Ito colours for loaded results and for cases in overview plots. */
export const PALETTE = ["#0072B2", "#D55E00", "#009E73", "#CC79A7", "#E69F00", "#56B4E9", "#000000"];
