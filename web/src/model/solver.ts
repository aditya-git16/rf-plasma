import type { SimulationConfig } from "../types/sim.ts";
import { PARAMS, type ParamSpec } from "./params.ts";
import { REFERENCE_CONFIG } from "./presets.ts";

export interface SolverDescriptor {
  id: string;
  name: string;
  geometry: "planar-1d";
  engineVersion: string;
  params: ParamSpec[];
  referenceCases: { id: string; config: SimulationConfig; evidence: string }[];
  toEngineConfig(c: SimulationConfig): SimulationConfig;
}

export const EDUPIC_PLANAR: SolverDescriptor = {
  id: "edupic-planar-1d3v",
  name: "PIC/MCC, 1D3V, planar",
  geometry: "planar-1d",
  engineVersion: "0.1.0",
  params: PARAMS,
  referenceCases: [
    {
      id: "ref-10pa",
      config: REFERENCE_CONFIG,
      evidence: "README, Verification: 101-cycle agreement with upstream eduPIC",
    },
  ],
  // The current engine takes the case one-to-one.
  toEngineConfig: (c) => ({ ...c }),
};
